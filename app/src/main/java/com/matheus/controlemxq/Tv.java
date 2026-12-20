package com.matheus.controlemxq;

import android.content.Context;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import com.matheus.controlemxq.adb.AdbClient;
import com.matheus.controlemxq.adb.AdbKeys;

import java.io.IOException;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Conexão com a TV box. Todos os comandos rodam numa única thread, em ordem.
 * Teclas e textos seguidos são agrupados num único comando para responder mais rápido.
 */
public final class Tv {

    public enum State { DISCONNECTED, CONNECTING, WAITING_APPROVAL, CONNECTED }

    public interface Listener {
        void onState(State state, String message);
    }

    public interface Result<T> {
        void ok(T value);
    }

    public static final int PORT = 5555;

    private static Tv instance;

    public static synchronized Tv get(Context ctx) {
        if (instance == null) instance = new Tv(ctx.getApplicationContext());
        return instance;
    }

    private final Context app;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private final List<Object> pending = new ArrayList<>();
    private boolean drainQueued, busy;

    private volatile AdbClient client;
    private volatile String host;
    private volatile State state = State.DISCONNECTED;
    private volatile String model = "";
    private AdbKeys keys;
    private Listener listener;

    private Tv(Context app) {
        this.app = app;
    }

    public void setListener(Listener l) {
        listener = l;
        if (l != null) l.onState(state, "");
    }

    public State getState() { return state; }
    public String getHost() { return host; }
    public String getModel() { return model; }

    private void setState(final State s, final String msg) {
        state = s;
        main.post(new Runnable() {
            @Override public void run() {
                if (listener != null) listener.onState(s, msg);
            }
        });
    }

    // ---------------------------------------------------------------- conexão

    public void connect(final String newHost) {
        host = newHost.trim();
        worker.execute(new Runnable() {
            @Override public void run() {
                closeClient();
                try {
                    openClient();
                } catch (IOException e) {
                    setState(State.DISCONNECTED, describe(e));
                }
            }
        });
    }

    public void disconnect() {
        worker.execute(new Runnable() {
            @Override public void run() {
                host = null;
                closeClient();
                setState(State.DISCONNECTED, "");
            }
        });
    }

    private void openClient() throws IOException {
        setState(State.CONNECTING, "Conectando em " + host + "…");
        if (keys == null) {
            try {
                keys = AdbKeys.loadOrCreate(app.getFilesDir(), "controle-mxq@" + Build.MODEL.replace(' ', '_'));
            } catch (Exception e) {
                throw new IOException("Não consegui criar a chave: " + e.getMessage());
            }
        }
        client = AdbClient.connect(host, PORT, keys, new AdbClient.AuthListener() {
            @Override public void onWaitingForApproval() {
                setState(State.WAITING_APPROVAL,
                        "Olhe para a TV: marque \"Sempre permitir\" e aperte OK em \"Permitir depuração\".");
            }
        });
        try {
            model = client.shell("getprop ro.product.model").trim();
        } catch (IOException ignored) {
            model = "";
        }
        setState(State.CONNECTED, "");
    }

    private void closeClient() {
        AdbClient c = client;
        client = null;
        if (c != null) c.close();
    }

    /** Executa um serviço; se a conexão caiu, reconecta uma vez e tenta de novo. */
    private byte[] exec(String service) throws IOException {
        AdbClient c = client;
        if (c == null) {
            if (host == null) throw new IOException("Não conectado");
            openClient();
            c = client;
        }
        try {
            return c.exec(service);
        } catch (AdbClient.ServiceRejectedException e) {
            throw e;
        } catch (IOException first) {
            closeClient();
            openClient();
            return client.exec(service);
        }
    }

    private String shellNow(String cmd) throws IOException {
        return new String(exec("shell:" + cmd), "UTF-8").replace("\r", "");
    }

    private static String describe(IOException e) {
        String m = e.getMessage();
        if (e instanceof java.net.ConnectException || (m != null && m.contains("ECONNREFUSED")))
            return "A TV recusou a conexão na porta 5555. Ative a Depuração ADB na TV box.";
        if (e instanceof java.net.SocketTimeoutException)
            return "A TV não respondeu. Confira o IP e se os dois estão no mesmo Wi-Fi.";
        if (e instanceof java.net.NoRouteToHostException || e instanceof java.net.UnknownHostException)
            return "IP não encontrado na rede.";
        return m == null ? e.toString() : m;
    }

    // ---------------------------------------------------------------- fila de teclas/texto

    /** Aperta uma tecla (códigos KeyEvent.KEYCODE_*). */
    public void key(int keyCode) {
        enqueue(keyCode);
    }

    /** Para repetição ao segurar: só envia se não houver nada na fila (evita "passar do ponto"). */
    public void keyRepeat(int keyCode) {
        synchronized (pending) {
            if (busy || !pending.isEmpty()) return;
        }
        enqueue(keyCode);
    }

    public void text(String s) {
        String clean = asciiFold(s);
        if (clean.isEmpty()) return;
        enqueue(clean);
    }

    private void enqueue(Object op) {
        synchronized (pending) {
            pending.add(op);
            if (drainQueued) return;
            drainQueued = true;
        }
        worker.execute(new Runnable() {
            @Override public void run() { drain(); }
        });
    }

    private void drain() {
        List<Object> ops;
        synchronized (pending) {
            ops = new ArrayList<>(pending);
            pending.clear();
            drainQueued = false;
            busy = true;
        }
        try {
            StringBuilder cmd = new StringBuilder();
            StringBuilder keys = null;
            for (Object o : ops) {
                if (o instanceof Integer) {
                    if (keys == null) keys = new StringBuilder("input keyevent");
                    keys.append(' ').append(o);
                } else {
                    if (keys != null) { join(cmd, keys.toString()); keys = null; }
                    join(cmd, "input text " + shellQuote(((String) o).replace(" ", "%s")));
                }
            }
            if (keys != null) join(cmd, keys.toString());
            if (cmd.length() > 0) exec("shell:" + cmd);
        } catch (IOException e) {
            closeClient();
            setState(State.DISCONNECTED, describe(e));
        } finally {
            synchronized (pending) { busy = false; }
        }
    }

    private static void join(StringBuilder sb, String c) {
        if (sb.length() > 0) sb.append(" ; ");
        sb.append(c);
    }

    static String shellQuote(String s) {
        return "'" + s.replace("'", "'\\''") + "'";
    }

    /** "input text" só aceita ASCII: tira acentos (é → e) e descarta o resto. */
    static String asciiFold(String s) {
        String n = Normalizer.normalize(s, Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < n.length() && sb.length() < 800; i++) {
            char c = n.charAt(i);
            if (c >= 32 && c < 127) sb.append(c);
        }
        return sb.toString();
    }

    // ---------------------------------------------------------------- comandos avulsos

    public void longKey(int keyCode) {
        run("input keyevent --longpress " + keyCode);
    }

    public void tap(int x, int y) {
        run("input tap " + x + " " + y);
    }

    public void swipe(int x1, int y1, int x2, int y2, int ms) {
        run("input swipe " + x1 + " " + y1 + " " + x2 + " " + y2 + " " + ms);
    }

    public void launch(String pkg) {
        if (!pkg.matches("[A-Za-z0-9._]+")) return;
        run("monkey -p " + pkg + " -c android.intent.category.LEANBACK_LAUNCHER 1 2>&1 | grep -q 'No activities'"
                + " && monkey -p " + pkg + " -c android.intent.category.LAUNCHER 1");
    }

    public void openSettings() {
        run("am start -a android.settings.SETTINGS");
    }

    public void run(final String cmd) {
        worker.execute(new Runnable() {
            @Override public void run() {
                try {
                    exec("shell:" + cmd);
                } catch (IOException e) {
                    closeClient();
                    setState(State.DISCONNECTED, describe(e));
                }
            }
        });
    }

    public void shell(final String cmd, final Result<String> result) {
        worker.execute(new Runnable() {
            @Override public void run() {
                try {
                    final String out = shellNow(cmd);
                    main.post(new Runnable() {
                        @Override public void run() { result.ok(out); }
                    });
                } catch (IOException e) {
                    closeClient();
                    setState(State.DISCONNECTED, describe(e));
                }
            }
        });
    }

    /** Captura a tela da TV em PNG. */
    public void screenshot(final Result<byte[]> result) {
        worker.execute(new Runnable() {
            @Override public void run() {
                byte[] png;
                try {
                    try {
                        png = exec("exec:screencap -p");
                    } catch (AdbClient.ServiceRejectedException old) {
                        // Android muito antigo: sem "exec:", o shell troca \n por \r\n
                        png = fixCrLf(exec("shell:screencap -p"));
                    }
                } catch (IOException e) {
                    closeClient();
                    setState(State.DISCONNECTED, describe(e));
                    return;
                }
                final byte[] out = png;
                main.post(new Runnable() {
                    @Override public void run() { result.ok(out); }
                });
            }
        });
    }

    private static byte[] fixCrLf(byte[] d) {
        byte[] o = new byte[d.length];
        int j = 0;
        for (int i = 0; i < d.length; i++) {
            if (d[i] == '\r' && i + 1 < d.length && d[i + 1] == '\n') continue;
            o[j++] = d[i];
        }
        byte[] r = new byte[j];
        System.arraycopy(o, 0, r, 0, j);
        return r;
    }
}
