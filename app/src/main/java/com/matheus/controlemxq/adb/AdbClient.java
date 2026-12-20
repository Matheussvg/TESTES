package com.matheus.controlemxq.adb;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.Closeable;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.Charset;
import java.security.GeneralSecurityException;

/**
 * Cliente mínimo do protocolo ADB via TCP (porta 5555), o mesmo que o "adb connect" usa.
 * Um comando por vez (exec é synchronized), o que basta para um controle remoto.
 */
public final class AdbClient implements Closeable {

    static final int A_CNXN = 0x4e584e43;
    static final int A_AUTH = 0x48545541;
    static final int A_OPEN = 0x4e45504f;
    static final int A_OKAY = 0x59414b4f;
    static final int A_CLSE = 0x45534c43;
    static final int A_WRTE = 0x45545257;
    static final int A_STLS = 0x534c5453;

    static final int VERSION = 0x01000000;
    static final int MAX_PAYLOAD = 256 * 1024;

    static final int AUTH_TOKEN = 1;
    static final int AUTH_SIGNATURE = 2;
    static final int AUTH_RSAPUBLICKEY = 3;

    private static final Charset UTF8 = Charset.forName("UTF-8");

    public interface AuthListener {
        /** A TV está mostrando "Permitir depuração?" e aguarda o usuário. */
        void onWaitingForApproval();
    }

    /** O adbd recusou abrir o serviço pedido (ex.: "exec:" em Android muito antigo). */
    public static final class ServiceRejectedException extends IOException {
        public ServiceRejectedException(String s) { super(s); }
    }

    static final class Message {
        int command, arg0, arg1;
        byte[] data;
    }

    private final Socket socket;
    private final DataInputStream in;
    private final OutputStream out;
    private int nextLocalId = 1;
    private String banner = "";

    private AdbClient(Socket socket) throws IOException {
        this.socket = socket;
        this.in = new DataInputStream(new BufferedInputStream(socket.getInputStream(), 64 * 1024));
        this.out = socket.getOutputStream();
    }

    public static AdbClient connect(String host, int port, AdbKeys keys, AuthListener listener)
            throws IOException {
        Socket s = new Socket();
        s.connect(new InetSocketAddress(host, port), 4000);
        s.setTcpNoDelay(true);
        s.setSoTimeout(10000);
        AdbClient c = new AdbClient(s);
        try {
            c.handshake(keys, listener);
            s.setSoTimeout(20000);
            return c;
        } catch (IOException e) {
            c.close();
            throw e;
        }
    }

    private void handshake(AdbKeys keys, AuthListener listener) throws IOException {
        send(A_CNXN, VERSION, MAX_PAYLOAD, "host::\0".getBytes(UTF8));
        boolean sentSignature = false, sentPublicKey = false;
        while (true) {
            Message m;
            try {
                m = read();
            } catch (SocketTimeoutException e) {
                throw new IOException(sentPublicKey
                        ? "A TV não confirmou a permissão a tempo. Tente de novo e aperte OK em \"Permitir\"."
                        : "A TV não respondeu ao ADB.");
            }
            switch (m.command) {
                case A_CNXN:
                    banner = new String(m.data, UTF8);
                    return;
                case A_AUTH:
                    if (m.arg0 != AUTH_TOKEN) break;
                    try {
                        if (!sentSignature) {
                            sentSignature = true;
                            send(A_AUTH, AUTH_SIGNATURE, 0, keys.sign(m.data));
                        } else if (!sentPublicKey) {
                            sentPublicKey = true;
                            send(A_AUTH, AUTH_RSAPUBLICKEY, 0, keys.publicKeyPayload());
                            socket.setSoTimeout(90000); // tempo para a pessoa aceitar na TV
                            if (listener != null) listener.onWaitingForApproval();
                        } else {
                            throw new IOException("A TV recusou a conexão.");
                        }
                    } catch (GeneralSecurityException e) {
                        throw new IOException("Falha ao assinar: " + e.getMessage());
                    }
                    break;
                case A_STLS:
                    throw new IOException("Esta TV pede ADB com TLS (depuração sem fio do Android 11+), que este app ainda não suporta.");
                default:
                    break;
            }
        }
    }

    public String getBanner() { return banner; }

    /**
     * Abre um serviço (ex.: "shell:input keyevent 3" ou "exec:screencap -p"),
     * junta toda a saída e devolve quando o adbd fecha o stream.
     */
    public synchronized byte[] exec(String service) throws IOException {
        int localId = nextLocalId++;
        if (nextLocalId > 0x7ffffff0) nextLocalId = 1;
        send(A_OPEN, localId, 0, (service + "\0").getBytes(UTF8));
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        int remoteId = 0;
        while (true) {
            Message m = read();
            if (m.arg1 != localId) continue; // sobra de um stream antigo
            switch (m.command) {
                case A_OKAY:
                    remoteId = m.arg0;
                    break;
                case A_WRTE:
                    remoteId = m.arg0;
                    buf.write(m.data, 0, m.data.length);
                    send(A_OKAY, localId, remoteId, null);
                    break;
                case A_CLSE:
                    if (remoteId == 0) {
                        throw new ServiceRejectedException("Serviço recusado: " + service);
                    }
                    send(A_CLSE, localId, remoteId, null);
                    return buf.toByteArray();
                default:
                    break;
            }
        }
    }

    public String shell(String command) throws IOException {
        return new String(exec("shell:" + command), UTF8).replace("\r", "");
    }

    private void send(int cmd, int arg0, int arg1, byte[] data) throws IOException {
        int len = data == null ? 0 : data.length;
        int sum = 0;
        for (int i = 0; i < len; i++) sum += data[i] & 0xff;
        ByteBuffer b = ByteBuffer.allocate(24 + len).order(ByteOrder.LITTLE_ENDIAN);
        b.putInt(cmd).putInt(arg0).putInt(arg1).putInt(len).putInt(sum).putInt(~cmd);
        if (len > 0) b.put(data);
        synchronized (out) {
            out.write(b.array());
            out.flush();
        }
    }

    private Message read() throws IOException {
        byte[] h = new byte[24];
        in.readFully(h);
        ByteBuffer b = ByteBuffer.wrap(h).order(ByteOrder.LITTLE_ENDIAN);
        Message m = new Message();
        m.command = b.getInt();
        m.arg0 = b.getInt();
        m.arg1 = b.getInt();
        int len = b.getInt();
        b.getInt(); // checksum (o adbd moderno manda 0)
        int magic = b.getInt();
        if (magic != ~m.command) throw new IOException("Resposta ADB inválida");
        if (len < 0 || len > 16 * 1024 * 1024) throw new IOException("Pacote ADB grande demais");
        m.data = new byte[len];
        in.readFully(m.data);
        return m;
    }

    @Override
    public void close() {
        try {
            socket.close();
        } catch (IOException ignored) {
        }
    }
}
