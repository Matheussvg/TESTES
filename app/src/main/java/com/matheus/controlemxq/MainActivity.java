package com.matheus.controlemxq;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.RouteInfo;
import android.net.wifi.WifiManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import com.matheus.controlemxq.net.NetScanner;

import java.net.Inet4Address;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

public final class MainActivity extends Activity implements Tv.Listener {

    private Tv tv;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private SharedPreferences prefs;
    private boolean resumed;

    // tela de conexão
    private View connectScreen;
    private EditText ipField;
    private TextView connectStatus, phoneInfo;
    private TextView scanButton;
    private LinearLayout foundList;
    private NetScanner scanner;
    private TextView noRemoteBody;

    // tela do controle
    private View remoteScreen;
    private View statusDot;
    private TextView topTitle, topStatus;
    private final View[] pages = new View[5];
    private final TextView[] tabButtons = new TextView[5];
    private int currentTab = 0;

    // aba Tela
    private ImageView screenImage;
    private TextView screenInfo, liveButton;
    private boolean live, shotInFlight;
    private int devW, devH;
    private float downX, downY;
    private long downAt;

    // aba Apps
    private LinearLayout appsList;
    private TextView appsStatus;
    private boolean appsLoaded;

    // aba Teclado
    private EditText kbField;
    private String kbLast = "";
    private boolean kbSuppress;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().setStatusBarColor(Ui.BG);
        getWindow().setNavigationBarColor(Ui.BG);
        prefs = getSharedPreferences("controle", MODE_PRIVATE);
        tv = Tv.get(this);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Ui.BG);
        connectScreen = buildConnectScreen();
        remoteScreen = buildRemoteScreen();
        root.addView(connectScreen);
        root.addView(remoteScreen);
        setContentView(root);

        showRemote(tv.getState() == Tv.State.CONNECTED);
        tv.setListener(this);

        String last = prefs.getString("ip", "");
        if (tv.getState() == Tv.State.DISCONNECTED && !last.isEmpty()) tv.connect(last);
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        if (live && currentTab == 2) requestShot();
    }

    @Override
    protected void onPause() {
        super.onPause();
        resumed = false;
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        tv.setListener(null);
        if (scanner != null) scanner.cancel();
    }

    @Override
    public void onBackPressed() {
        if (remoteScreen.getVisibility() == View.VISIBLE && currentTab != 0) {
            selectTab(0);
        } else {
            moveTaskToBack(true); // mantém a conexão viva
        }
    }

    // ================================================================ estado da conexão

    @Override
    public void onState(Tv.State s, String msg) {
        switch (s) {
            case CONNECTED:
                prefs.edit().putString("ip", tv.getHost()).apply();
                String model = tv.getModel().isEmpty() ? "TV box" : tv.getModel();
                topTitle.setText(model);
                topStatus.setText("Conectado • " + tv.getHost());
                topStatus.setTextColor(Ui.MUTED);
                statusDot.setBackground(Ui.oval(Ui.OK));
                connectStatus.setText("Conectado!");
                connectStatus.setTextColor(Ui.OK);
                showRemote(true);
                if (currentTab == 2 && live) requestShot();
                break;
            case CONNECTING:
            case WAITING_APPROVAL:
                connectStatus.setText(msg);
                connectStatus.setTextColor(s == Tv.State.WAITING_APPROVAL ? Ui.WARN : Ui.MUTED);
                topStatus.setText(msg);
                topStatus.setTextColor(Ui.WARN);
                statusDot.setBackground(Ui.oval(Ui.WARN));
                break;
            case DISCONNECTED:
                shotInFlight = false;
                statusDot.setBackground(Ui.oval(Ui.DANGER));
                if (msg == null || msg.isEmpty()) {
                    connectStatus.setText("");
                    showRemote(false);
                } else {
                    connectStatus.setText(msg);
                    connectStatus.setTextColor(Ui.DANGER);
                    topStatus.setText("Desconectado — toque aqui para reconectar");
                    topStatus.setTextColor(Ui.DANGER);
                }
                break;
        }
    }

    private void showRemote(boolean remote) {
        Ui.setVisible(remoteScreen, remote);
        Ui.setVisible(connectScreen, !remote);
        if (!remote) hideKeyboard();
    }

    // ================================================================ tela de conexão

    private View buildConnectScreen() {
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        LinearLayout col = Ui.column(this);
        int p = dp(20);
        col.setPadding(p, dp(28), p, p);
        scroll.addView(col);

        col.addView(Ui.label(this, "Controle MXQ", 30, Ui.TEXT, true));
        col.addView(Ui.label(this, "Controle a sua TV box pelo Wi-Fi", 15, Ui.MUTED, false));

        LinearLayout step2 = card(col, "Encontrar a TV no Wi-Fi");
        phoneInfo = Ui.label(this, "", 13, Ui.MUTED, false);
        step2.addView(phoneInfo);

        ipField = new EditText(this);
        ipField.setHint("IP da TV box — ex.: 192.168.0.25");
        ipField.setHintTextColor(Ui.MUTED);
        ipField.setTextColor(Ui.TEXT);
        ipField.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        ipField.setSingleLine(true);
        ipField.setBackground(Ui.shape(Ui.CARD_HI, dp(12)));
        ipField.setPadding(dp(14), dp(12), dp(14), dp(12));
        ipField.setText(prefs.getString("ip", ""));
        ipField.setImeOptions(EditorInfo.IME_ACTION_GO);
        ipField.setOnEditorActionListener((v, actionId, e) -> {
            connectTyped();
            return true;
        });
        step2.addView(ipField, Ui.matchWrap(this, 10));

        TextView connect = Ui.button(this, "Conectar", Ui.ACCENT);
        connect.setOnClickListener(v -> connectTyped());
        connect.setBackground(Ui.ripple(Ui.shape(Ui.CARD_HI, dp(16))));
        step2.addView(connect, Ui.matchWrap(this, 10));

        scanButton = Ui.button(this, "Procurar a TV no Wi-Fi", Ui.ACCENT);
        scanButton.setOnClickListener(v -> scan());
        step2.addView(scanButton, Ui.matchWrap(this, 10));

        foundList = Ui.column(this);
        step2.addView(foundList, Ui.matchWrap(this, 4));

        connectStatus = Ui.label(this, "", 14, Ui.MUTED, true);
        step2.addView(connectStatus, Ui.matchWrap(this, 10));

        buildNoRemoteHelp(col);

        LinearLayout step1 = card(col, "Com o controle original: ativar o ADB");
        TextView how = Ui.label(this,
                "• Abra Configurações → Sobre (ou \"Sobre o dispositivo\") e clique 7 vezes em \"Número da versão\" / \"Build\".\n"
                        + "• Volte e entre em Opções do desenvolvedor → ative \"Depuração USB\" (em algumas MXQ aparece como \"Depuração ADB\", \"ADB debugging\" ou \"Depuração pela rede\").\n"
                        + "• Deixe o celular e a TV box no mesmo Wi-Fi (ou a box no cabo do mesmo roteador).",
                14, Ui.TEXT, false);
        how.setLineSpacing(0, 1.25f);
        step1.addView(how);

        TextView tip = Ui.label(this,
                "Na primeira conexão a TV mostra \"Permitir depuração?\". Use o controle original para marcar "
                        + "\"Sempre permitir deste computador\" e confirmar. Depois disso não pergunta mais.\n\n"
                        + "O IP da TV fica em Configurações → Rede (ou Sobre → Status).",
                13, Ui.MUTED, false);
        tip.setLineSpacing(0, 1.2f);
        col.addView(tip, Ui.matchWrap(this, 16));

        updatePhoneInfo();
        return scroll;
    }

    private LinearLayout card(LinearLayout parent, String title) {
        LinearLayout c = Ui.column(this);
        c.setBackground(Ui.shape(Ui.CARD, dp(18)));
        c.setPadding(dp(16), dp(14), dp(16), dp(16));
        TextView t = Ui.label(this, title, 16, Ui.TEXT, true);
        c.addView(t);
        LinearLayout.LayoutParams lp = Ui.matchWrap(this, 18);
        parent.addView(c, lp);
        LinearLayout body = Ui.column(this);
        c.addView(body, Ui.matchWrap(this, 8));
        return body;
    }

    private void connectTyped() {
        String ip = ipField.getText().toString().trim();
        if (ip.isEmpty()) {
            connectStatus.setText("Digite o IP ou toque em \"Procurar a TV na rede\".");
            connectStatus.setTextColor(Ui.WARN);
            return;
        }
        hideKeyboard();
        tv.connect(ip);
    }

    private String phoneIp() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return null;
        String fallback = null;
        for (Network n : cm.getAllNetworks()) {
            LinkProperties lp = cm.getLinkProperties(n);
            NetworkCapabilities nc = cm.getNetworkCapabilities(n);
            if (lp == null) continue;
            for (LinkAddress la : lp.getLinkAddresses()) {
                if (!(la.getAddress() instanceof Inet4Address) || la.getAddress().isLoopbackAddress()) continue;
                String ip = la.getAddress().getHostAddress();
                boolean wifi = nc != null && (nc.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                        || nc.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET));
                if (wifi) return ip;
                if (fallback == null) fallback = ip;
            }
        }
        return fallback;
    }

    private void updatePhoneInfo() {
        String ip = phoneIp();
        phoneInfo.setText(ip == null ? "Celular sem Wi-Fi: conecte no mesmo Wi-Fi da TV." : "Seu celular: " + ip);
    }

    /** Procura todos os aparelhos do Wi-Fi e destaca a TV box (ADB, DLNA, MAC da etiqueta). */
    private void scan() {
        updatePhoneInfo();
        final String me = phoneIp();
        if (me == null) {
            connectStatus.setText("Conecte o celular no Wi-Fi primeiro.");
            connectStatus.setTextColor(Ui.WARN);
            return;
        }
        if (scanner != null) scanner.cancel();
        final NetScanner sc = new NetScanner(me, gatewayIp());
        scanner = sc;
        foundList.removeAllViews();
        scanButton.setText("Procurando…");
        scanButton.setEnabled(false);
        connectStatus.setText("");
        final WifiManager.MulticastLock lock = multicastLock();
        new Thread(() -> {
            try {
                sc.scan(new NetScanner.Callback() {
                    @Override public void onProgress(final String text) {
                        ui.post(() -> { if (scanner == sc) scanButton.setText(text); });
                    }

                    @Override public void onDone(final List<NetScanner.Device> devices) {
                        ui.post(() -> { if (scanner == sc) showScanResults(devices); });
                    }
                });
            } finally {
                if (lock != null && lock.isHeld()) lock.release();
            }
        }).start();
    }

    private WifiManager.MulticastLock multicastLock() {
        try {
            WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wm == null) return null;
            WifiManager.MulticastLock l = wm.createMulticastLock("controle-mxq-ssdp");
            l.setReferenceCounted(false);
            l.acquire();
            return l;
        } catch (Exception e) {
            return null;
        }
    }

    private String gatewayIp() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return "";
        for (Network n : cm.getAllNetworks()) {
            LinkProperties lp = cm.getLinkProperties(n);
            if (lp == null) continue;
            for (RouteInfo r : lp.getRoutes()) {
                if (r.isDefaultRoute() && r.getGateway() instanceof Inet4Address) {
                    return r.getGateway().getHostAddress();
                }
            }
        }
        return "";
    }

    private void showScanResults(List<NetScanner.Device> devices) {
        scanButton.setText("Procurar de novo");
        scanButton.setEnabled(true);
        foundList.removeAllViews();
        boolean anyAdb = false, anyBox = false;
        int shown = 0;
        for (NetScanner.Device d : devices) {
            if (d.adbOpen) anyAdb = true;
            if (d.score >= 3) anyBox = true;
            if (shown++ < 15) foundList.addView(deviceCard(d), Ui.matchWrap(this, 8));
        }
        TextView summary = Ui.label(this, "", 13, Ui.MUTED, false);
        summary.setLineSpacing(0, 1.2f);
        if (devices.isEmpty()) {
            summary.setText("Nenhum aparelho respondeu. O celular está no Wi-Fi certo? A TV box está ligada e conectada?");
        } else {
            summary.setText(devices.size() + " aparelhos no Wi-Fi" + (devices.size() > 15 ? " (mostrando os 15 mais prováveis)" : "") + ".");
        }
        foundList.addView(summary, 0, Ui.matchWrap(this, 6));
        if (anyAdb) {
            connectStatus.setText("Achei TV com controle pela rede aberto. Toque em Conectar.");
            connectStatus.setTextColor(Ui.OK);
        } else {
            connectStatus.setText(anyBox
                    ? "Achei a TV box, mas o controle pela rede (ADB) dela está desligado. Veja \"Estou sem o controle remoto\" abaixo."
                    : "Nenhum aparelho com controle pela rede aberto. Veja \"Estou sem o controle remoto\" abaixo.");
            connectStatus.setTextColor(Ui.WARN);
            Ui.setVisible(noRemoteBody, true);
        }
    }

    private View deviceCard(final NetScanner.Device d) {
        LinearLayout c = Ui.column(this);
        c.setBackground(Ui.shape(Ui.CARD_HI, dp(14)));
        c.setPadding(dp(14), dp(12), dp(14), dp(12));

        String badge = "";
        int badgeColor = Ui.MUTED;
        if (d.matchesLabelMac()) { badge = "★ SUA MXQ PRO (MAC da etiqueta)"; badgeColor = Ui.OK; }
        else if (d.isGateway) { badge = "Roteador"; }
        else if (d.score >= 8) { badge = "Muito provável que seja a TV box"; badgeColor = Ui.OK; }
        else if (d.score >= 3) { badge = "Pode ser a TV box"; badgeColor = Ui.WARN; }
        if (!badge.isEmpty()) c.addView(Ui.label(this, badge, 12, badgeColor, true));

        c.addView(Ui.label(this, d.title(), 16, Ui.TEXT, true));
        TextView info = Ui.label(this, d.describe(), 12, Ui.MUTED, false);
        info.setLineSpacing(0, 1.15f);
        c.addView(info);

        if (!d.isGateway) {
            TextView state = Ui.label(this, d.adbOpen
                    ? "Controle pela rede ABERTO — dá para controlar."
                    : "Controle pela rede fechado (ADB desligado nesta box).", 12, d.adbOpen ? Ui.OK : Ui.DANGER, true);
            c.addView(state, Ui.matchWrap(this, 6));
            TextView b = Ui.button(this, d.adbOpen ? "Conectar" : "Tentar conectar mesmo assim",
                    d.adbOpen ? Ui.ACCENT : Ui.CARD);
            b.setMinHeight(dp(44));
            b.setOnClickListener(v -> {
                ipField.setText(d.ip);
                tv.connect(d.ip);
            });
            c.addView(b, Ui.matchWrap(this, 8));
        }
        return c;
    }

    private View buildNoRemoteHelp(LinearLayout parent) {
        LinearLayout c = Ui.column(this);
        c.setBackground(Ui.shape(Ui.CARD, dp(18)));
        c.setPadding(dp(16), dp(14), dp(16), dp(16));
        TextView head = Ui.label(this, "Estou sem o controle remoto  ▾", 16, Ui.TEXT, true);
        c.addView(head);
        noRemoteBody = Ui.label(this,
                "Pelo Wi-Fi, o celular só consegue comandar a box se o \"controle pela rede\" (ADB) dela estiver aberto. "
                        + "Muitas MXQ já vêm assim de fábrica: se a busca mostrar \"ABERTO\", é só conectar.\n\n"
                        + "Se aparecer fechado, você precisa ligar a opção uma única vez, sem o controle:\n\n"
                        + "1. Ligue um MOUSE USB comum (ou teclado USB) na porta USB da box. Aparece uma setinha na tela e você clica como num PC. "
                        + "No teclado: setas para andar, Enter para OK, Esc para voltar.\n"
                        + "2. Configurações → Sobre → clique 7 vezes em \"Número da versão\".\n"
                        + "3. Volte → Opções do desenvolvedor → ative \"Depuração USB\" / \"ADB\".\n"
                        + "4. Toque em \"Procurar de novo\" aqui no app → Conectar → na TV, clique com o mouse em \"Sempre permitir\" e OK.\n\n"
                        + "A box não aparece na busca? Ela pode não estar no seu Wi-Fi ainda. Ligue um cabo de rede do roteador na box: "
                        + "ela entra na rede sozinha, sem precisar configurar nada.\n\n"
                        + "Sem mouse em casa? Um mouse USB simples custa pouco, e serve também um teclado USB de computador. "
                        + "Também dá para comprar um controle de reposição \"MXQ PRO\" — eles são todos iguais.",
                14, Ui.TEXT, false);
        noRemoteBody.setLineSpacing(0, 1.25f);
        Ui.setVisible(noRemoteBody, false);
        c.addView(noRemoteBody, Ui.matchWrap(this, 10));
        c.setOnClickListener(v -> Ui.setVisible(noRemoteBody, noRemoteBody.getVisibility() != View.VISIBLE));
        parent.addView(c, Ui.matchWrap(this, 18));
        return c;
    }

    // ================================================================ tela do controle

    private View buildRemoteScreen() {
        LinearLayout col = Ui.column(this);

        // barra de cima
        LinearLayout top = Ui.row(this);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setPadding(dp(18), dp(14), dp(12), dp(10));
        statusDot = new View(this);
        statusDot.setBackground(Ui.oval(Ui.OK));
        top.addView(statusDot, new LinearLayout.LayoutParams(dp(10), dp(10)));
        LinearLayout titles = Ui.column(this);
        titles.setPadding(dp(12), 0, 0, 0);
        topTitle = Ui.label(this, "TV box", 18, Ui.TEXT, true);
        topStatus = Ui.label(this, "", 12, Ui.MUTED, false);
        titles.addView(topTitle);
        titles.addView(topStatus);
        titles.setOnClickListener(v -> {
            if (tv.getState() == Tv.State.DISCONNECTED) {
                String ip = prefs.getString("ip", "");
                if (!ip.isEmpty()) tv.connect(ip);
            }
        });
        top.addView(titles, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView leave = Ui.button(this, "Trocar TV", Ui.CARD);
        leave.setTextSize(13);
        leave.setMinHeight(dp(40));
        leave.setOnClickListener(v -> {
            live = false;
            tv.disconnect();
        });
        top.addView(leave);
        col.addView(top);

        FrameLayout content = new FrameLayout(this);
        pages[0] = buildRemotePage();
        pages[1] = buildTouchpadPage();
        pages[2] = buildScreenPage();
        pages[3] = buildAppsPage();
        pages[4] = buildKeyboardPage();
        for (View p : pages) content.addView(p);
        col.addView(content, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        // abas de baixo
        LinearLayout tabs = Ui.row(this);
        tabs.setBackgroundColor(Ui.CARD);
        tabs.setPadding(dp(4), dp(6), dp(4), dp(6));
        String[] names = {"Controle", "Touchpad", "Tela", "Apps", "Teclado"};
        for (int i = 0; i < names.length; i++) {
            final int idx = i;
            TextView t = Ui.label(this, names[i], 13, Ui.MUTED, true);
            t.setGravity(Gravity.CENTER);
            t.setPadding(0, dp(12), 0, dp(12));
            t.setOnClickListener(v -> selectTab(idx));
            tabButtons[i] = t;
            tabs.addView(t, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        }
        col.addView(tabs);
        selectTab(0);
        return col;
    }

    private void selectTab(int idx) {
        currentTab = idx;
        for (int i = 0; i < pages.length; i++) {
            Ui.setVisible(pages[i], i == idx);
            tabButtons[i].setTextColor(i == idx ? Ui.ACCENT : Ui.MUTED);
            tabButtons[i].setBackground(i == idx ? Ui.shape(Ui.CARD_HI, dp(12)) : null);
        }
        if (idx != 4) hideKeyboard();
        if (idx == 2) requestShot();
        if (idx == 3 && !appsLoaded) loadApps();
    }

    // ---------------------------------------------------------------- aba Controle

    private View buildRemotePage() {
        ScrollView scroll = new ScrollView(this);
        LinearLayout col = Ui.column(this);
        col.setGravity(Gravity.CENTER_HORIZONTAL);
        col.setPadding(dp(14), dp(4), dp(14), dp(16));
        scroll.addView(col);

        LinearLayout r1 = Ui.row(this);
        TextView power = Ui.button(this, "Desligar", Ui.DANGER);
        power.setOnClickListener(v -> confirmPower());
        TextView settings = Ui.button(this, "Ajustes", Ui.CARD);
        settings.setOnClickListener(v -> { haptic(v); tv.openSettings(); });
        TextView menu = keyButton("Menu", KeyEvent.KEYCODE_MENU, Ui.CARD);
        r1.addView(power, Ui.weight(this, 5));
        r1.addView(settings, Ui.weight(this, 5));
        r1.addView(menu, Ui.weight(this, 5));
        col.addView(r1, Ui.matchWrap(this, 0));

        // D-pad
        FrameLayout pad = new FrameLayout(this);
        pad.setBackground(Ui.oval(Ui.CARD));
        int size = dp(276);
        LinearLayout.LayoutParams padLp = new LinearLayout.LayoutParams(size, size);
        padLp.topMargin = dp(14);
        padLp.bottomMargin = dp(10);
        col.addView(pad, padLp);
        addArrow(pad, "▲", KeyEvent.KEYCODE_DPAD_UP, Gravity.TOP | Gravity.CENTER_HORIZONTAL);
        addArrow(pad, "▼", KeyEvent.KEYCODE_DPAD_DOWN, Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        addArrow(pad, "◀", KeyEvent.KEYCODE_DPAD_LEFT, Gravity.LEFT | Gravity.CENTER_VERTICAL);
        addArrow(pad, "▶", KeyEvent.KEYCODE_DPAD_RIGHT, Gravity.RIGHT | Gravity.CENTER_VERTICAL);
        TextView ok = Ui.round(this, "OK", Ui.ACCENT, 104, 22);
        ok.setOnClickListener(v -> { haptic(v); tv.key(KeyEvent.KEYCODE_DPAD_CENTER); });
        ok.setOnLongClickListener(v -> {
            v.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS);
            tv.longKey(KeyEvent.KEYCODE_DPAD_CENTER);
            return true;
        });
        pad.addView(ok, new FrameLayout.LayoutParams(dp(104), dp(104), Gravity.CENTER));

        LinearLayout r2 = Ui.row(this);
        r2.addView(keyButton("↩ Voltar", KeyEvent.KEYCODE_BACK, Ui.CARD_HI), Ui.weight(this, 5));
        r2.addView(keyButton("⌂ Início", KeyEvent.KEYCODE_HOME, Ui.CARD_HI), Ui.weight(this, 5));
        r2.addView(keyButton("Recentes", KeyEvent.KEYCODE_APP_SWITCH, Ui.CARD_HI), Ui.weight(this, 5));
        col.addView(r2, Ui.matchWrap(this, 4));

        LinearLayout r3 = Ui.row(this);
        TextView volDown = keyButton("Vol −", KeyEvent.KEYCODE_VOLUME_DOWN, Ui.CARD);
        holdRepeat(volDown, KeyEvent.KEYCODE_VOLUME_DOWN);
        TextView volUp = keyButton("Vol +", KeyEvent.KEYCODE_VOLUME_UP, Ui.CARD);
        holdRepeat(volUp, KeyEvent.KEYCODE_VOLUME_UP);
        r3.addView(volDown, Ui.weight(this, 5));
        r3.addView(keyButton("Mudo", KeyEvent.KEYCODE_VOLUME_MUTE, Ui.CARD), Ui.weight(this, 5));
        r3.addView(volUp, Ui.weight(this, 5));
        col.addView(r3, Ui.matchWrap(this, 4));

        LinearLayout r4 = Ui.row(this);
        r4.addView(keyButton("◀◀", KeyEvent.KEYCODE_MEDIA_REWIND, Ui.CARD), Ui.weight(this, 5));
        r4.addView(keyButton("▶ ❚❚", KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, Ui.CARD), Ui.weight(this, 5));
        r4.addView(keyButton("▶▶", KeyEvent.KEYCODE_MEDIA_FAST_FORWARD, Ui.CARD), Ui.weight(this, 5));
        col.addView(r4, Ui.matchWrap(this, 4));

        TextView hint = Ui.label(this, "Segure as setas ou o volume para repetir. Segure OK para o menu de opções.",
                12, Ui.MUTED, false);
        hint.setGravity(Gravity.CENTER);
        col.addView(hint, Ui.matchWrap(this, 10));
        return scroll;
    }

    private void addArrow(FrameLayout pad, String label, int code, int gravity) {
        TextView b = Ui.round(this, label, Color.TRANSPARENT, 84, 24);
        b.setTextColor(Ui.TEXT);
        holdRepeat(b, code);
        pad.addView(b, new FrameLayout.LayoutParams(dp(84), dp(84), gravity));
    }

    private TextView keyButton(String label, final int code, int color) {
        TextView b = Ui.button(this, label, color);
        b.setOnClickListener(v -> { haptic(v); tv.key(code); });
        return b;
    }

    /** Toque envia 1 vez; segurando, repete enquanto o dedo estiver no botão. */
    private void holdRepeat(final View v, final int code) {
        v.setOnClickListener(null);
        v.setOnTouchListener(new View.OnTouchListener() {
            final Runnable repeat = new Runnable() {
                @Override public void run() {
                    tv.keyRepeat(code);
                    ui.postDelayed(this, 120);
                }
            };

            @Override
            public boolean onTouch(View view, MotionEvent e) {
                switch (e.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        view.setPressed(true);
                        haptic(view);
                        tv.key(code);
                        ui.postDelayed(repeat, 420);
                        return true;
                    case MotionEvent.ACTION_UP:
                    case MotionEvent.ACTION_CANCEL:
                        view.setPressed(false);
                        ui.removeCallbacks(repeat);
                        return true;
                    default:
                        return true;
                }
            }
        });
    }

    private void confirmPower() {
        new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                .setTitle("Desligar a TV box?")
                .setMessage("Ela entra em espera e o Wi-Fi dela desliga. Para ligar de novo use o controle original "
                        + "ou o botão da box — pela rede não dá para religar.")
                .setPositiveButton("Desligar", (d, w) -> tv.key(KeyEvent.KEYCODE_POWER))
                .setNegativeButton("Cancelar", null)
                .show();
    }

    // ---------------------------------------------------------------- aba Touchpad

    private View buildTouchpadPage() {
        LinearLayout col = Ui.column(this);
        col.setPadding(dp(14), dp(4), dp(14), dp(12));
        col.addView(new TouchpadView(this, tv),
                new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        LinearLayout r = Ui.row(this);
        r.addView(keyButton("↩", KeyEvent.KEYCODE_BACK, Ui.CARD_HI), Ui.weight(this, 4));
        r.addView(keyButton("⌂", KeyEvent.KEYCODE_HOME, Ui.CARD_HI), Ui.weight(this, 4));
        r.addView(keyButton("▶ ❚❚", KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, Ui.CARD), Ui.weight(this, 4));
        TextView vd = keyButton("Vol −", KeyEvent.KEYCODE_VOLUME_DOWN, Ui.CARD);
        holdRepeat(vd, KeyEvent.KEYCODE_VOLUME_DOWN);
        TextView vu = keyButton("Vol +", KeyEvent.KEYCODE_VOLUME_UP, Ui.CARD);
        holdRepeat(vu, KeyEvent.KEYCODE_VOLUME_UP);
        r.addView(vd, Ui.weight(this, 4));
        r.addView(vu, Ui.weight(this, 4));
        col.addView(r, Ui.matchWrap(this, 8));
        return col;
    }

    // ---------------------------------------------------------------- aba Tela (espelho + toque)

    private View buildScreenPage() {
        LinearLayout col = Ui.column(this);
        col.setPadding(dp(14), dp(4), dp(14), dp(12));

        LinearLayout r = Ui.row(this);
        TextView refresh = Ui.button(this, "Atualizar", Ui.CARD_HI);
        refresh.setOnClickListener(v -> { haptic(v); requestShot(); });
        liveButton = Ui.button(this, "Ao vivo: desligado", Ui.CARD);
        liveButton.setOnClickListener(v -> {
            live = !live;
            liveButton.setText(live ? "Ao vivo: ligado" : "Ao vivo: desligado");
            liveButton.setBackground(Ui.ripple(Ui.shape(live ? Ui.ACCENT : Ui.CARD, dp(16))));
            if (live) requestShot();
        });
        r.addView(refresh, Ui.weight(this, 4));
        r.addView(liveButton, Ui.weight(this, 4));
        col.addView(r);

        screenImage = new ImageView(this);
        screenImage.setScaleType(ImageView.ScaleType.FIT_CENTER);
        screenImage.setBackground(Ui.shape(Color.BLACK, dp(12)));
        screenImage.setOnTouchListener((v, e) -> onScreenTouch(e));
        col.addView(screenImage, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        screenInfo = Ui.label(this, "Toque na imagem para tocar na TV. Arraste para rolar.", 12, Ui.MUTED, false);
        screenInfo.setGravity(Gravity.CENTER);
        col.addView(screenInfo, Ui.matchWrap(this, 6));

        LinearLayout r2 = Ui.row(this);
        r2.addView(keyButton("↩ Voltar", KeyEvent.KEYCODE_BACK, Ui.CARD_HI), Ui.weight(this, 4));
        r2.addView(keyButton("OK", KeyEvent.KEYCODE_DPAD_CENTER, Ui.ACCENT), Ui.weight(this, 4));
        r2.addView(keyButton("⌂ Início", KeyEvent.KEYCODE_HOME, Ui.CARD_HI), Ui.weight(this, 4));
        col.addView(r2, Ui.matchWrap(this, 4));
        return col;
    }

    private void requestShot() {
        if (shotInFlight || tv.getState() != Tv.State.CONNECTED) return;
        shotInFlight = true;
        tv.screenshot(png -> {
            shotInFlight = false;
            showShot(png);
            if (live && resumed && currentTab == 2 && remoteScreen.getVisibility() == View.VISIBLE) {
                ui.postDelayed(this::requestShot, 200);
            }
        });
    }

    private void showShot(byte[] png) {
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(png, 0, png.length, o);
        if (o.outWidth <= 0) {
            screenInfo.setText("A TV não enviou a imagem (algumas boxes bloqueiam a captura).");
            return;
        }
        devW = o.outWidth;
        devH = o.outHeight;
        int sample = 1;
        while (devW / sample > 960) sample *= 2;
        BitmapFactory.Options d = new BitmapFactory.Options();
        d.inSampleSize = sample;
        d.inPreferredConfig = Bitmap.Config.RGB_565;
        Bitmap bmp = BitmapFactory.decodeByteArray(png, 0, png.length, d);
        if (bmp != null) screenImage.setImageBitmap(bmp);
        screenInfo.setText("Tela da TV: " + devW + "×" + devH + " — toque para clicar, arraste para rolar."
                + " (Vídeo de apps como Netflix pode aparecer preto.)");
    }

    private boolean onScreenTouch(MotionEvent e) {
        switch (e.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                downX = e.getX();
                downY = e.getY();
                downAt = System.currentTimeMillis();
                return true;
            case MotionEvent.ACTION_UP:
                int[] a = toDevice(downX, downY);
                int[] b = toDevice(e.getX(), e.getY());
                if (a == null || b == null) return true;
                haptic(screenImage);
                float dist = (float) Math.hypot(e.getX() - downX, e.getY() - downY);
                if (dist < dp(12)) {
                    tv.tap(a[0], a[1]);
                } else {
                    int ms = (int) Math.max(120, Math.min(1500, System.currentTimeMillis() - downAt));
                    tv.swipe(a[0], a[1], b[0], b[1], ms);
                }
                if (!live) ui.postDelayed(this::requestShot, 700);
                return true;
            default:
                return true;
        }
    }

    /** Converte um ponto da ImageView (FIT_CENTER) para coordenadas da tela da TV. */
    private int[] toDevice(float x, float y) {
        if (screenImage.getDrawable() == null || devW == 0) return null;
        float bw = screenImage.getDrawable().getIntrinsicWidth();
        float bh = screenImage.getDrawable().getIntrinsicHeight();
        float vw = screenImage.getWidth(), vh = screenImage.getHeight();
        float scale = Math.min(vw / bw, vh / bh);
        float ox = (vw - bw * scale) / 2f, oy = (vh - bh * scale) / 2f;
        float px = (x - ox) / (bw * scale), py = (y - oy) / (bh * scale);
        if (px < 0 || py < 0 || px > 1 || py > 1) return null;
        return new int[]{Math.round(px * (devW - 1)), Math.round(py * (devH - 1))};
    }

    // ---------------------------------------------------------------- aba Apps

    private static final Map<String, String> KNOWN = new HashMap<>();
    static {
        KNOWN.put("com.google.android.youtube.tv", "YouTube");
        KNOWN.put("com.google.android.youtube", "YouTube");
        KNOWN.put("com.netflix.mediaclient", "Netflix");
        KNOWN.put("com.netflix.ninja", "Netflix");
        KNOWN.put("com.amazon.avod.thirdpartyclient", "Prime Video");
        KNOWN.put("com.globo.globotv", "Globoplay");
        KNOWN.put("com.spotify.tv.android", "Spotify");
        KNOWN.put("com.spotify.music", "Spotify");
        KNOWN.put("com.disney.disneyplus", "Disney+");
        KNOWN.put("com.wbd.stream", "Max");
        KNOWN.put("com.hbo.hbonow", "HBO Max");
        KNOWN.put("org.xbmc.kodi", "Kodi");
        KNOWN.put("com.android.chrome", "Chrome");
        KNOWN.put("com.android.vending", "Play Store");
        KNOWN.put("com.android.settings", "Configurações");
        KNOWN.put("com.pluto.tv", "Pluto TV");
        KNOWN.put("tv.pluto.android", "Pluto TV");
        KNOWN.put("com.twitch.android.app", "Twitch");
        KNOWN.put("com.google.android.apps.youtube.music", "YouTube Music");
        KNOWN.put("com.android.music", "Música");
        KNOWN.put("com.droidlogic.mediacenter", "Media Center");
        KNOWN.put("com.android.gallery3d", "Galeria");
    }

    private View buildAppsPage() {
        ScrollView scroll = new ScrollView(this);
        LinearLayout col = Ui.column(this);
        col.setPadding(dp(14), dp(4), dp(14), dp(16));
        scroll.addView(col);

        LinearLayout r = Ui.row(this);
        TextView reload = Ui.button(this, "Atualizar lista", Ui.CARD_HI);
        reload.setOnClickListener(v -> loadApps());
        TextView settings = Ui.button(this, "Configurações", Ui.CARD);
        settings.setOnClickListener(v -> { haptic(v); tv.openSettings(); });
        r.addView(reload, Ui.weight(this, 4));
        r.addView(settings, Ui.weight(this, 4));
        col.addView(r);

        appsStatus = Ui.label(this, "", 13, Ui.MUTED, false);
        col.addView(appsStatus, Ui.matchWrap(this, 8));
        appsList = Ui.column(this);
        col.addView(appsList, Ui.matchWrap(this, 4));
        return scroll;
    }

    private void loadApps() {
        appsStatus.setText("Lendo os apps da TV…");
        tv.shell("pm list packages -3; echo ---; pm list packages", out -> {
            appsLoaded = true;
            String[] parts = out.split("---");
            Set<String> chosen = new LinkedHashSet<>(parsePackages(parts[0]));
            if (parts.length > 1) {
                for (String p : parsePackages(parts[1])) if (KNOWN.containsKey(p)) chosen.add(p);
            }
            List<String[]> apps = new ArrayList<>();
            for (String p : chosen) apps.add(new String[]{labelFor(p), p});
            Collections.sort(apps, (x, y) -> x[0].compareToIgnoreCase(y[0]));
            appsList.removeAllViews();
            for (final String[] app : apps) {
                TextView b = Ui.button(this, app[0] + "\n" + app[1], Ui.CARD);
                b.setTypeface(android.graphics.Typeface.DEFAULT);
                b.setGravity(Gravity.CENTER_VERTICAL | Gravity.LEFT);
                b.setPadding(dp(16), dp(8), dp(16), dp(8));
                b.setOnClickListener(v -> {
                    haptic(v);
                    tv.launch(app[1]);
                    appsStatus.setText("Abrindo " + app[0] + "…");
                });
                appsList.addView(b, Ui.matchWrap(this, 8));
            }
            appsStatus.setText(apps.isEmpty() ? "Nenhum app encontrado." : apps.size() + " apps — toque para abrir na TV.");
        });
    }

    private static List<String> parsePackages(String text) {
        List<String> l = new ArrayList<>();
        for (String line : text.split("\n")) {
            line = line.trim();
            if (line.startsWith("package:")) l.add(line.substring(8).trim());
        }
        return l;
    }

    private static String labelFor(String pkg) {
        String k = KNOWN.get(pkg);
        if (k != null) return k;
        String[] parts = pkg.split("\\.");
        String last = parts[parts.length - 1];
        if ((last.equals("tv") || last.equals("android") || last.equals("app") || last.equals("mobile"))
                && parts.length > 1) {
            last = parts[parts.length - 2];
        }
        return last.isEmpty() ? pkg : Character.toUpperCase(last.charAt(0)) + last.substring(1);
    }

    // ---------------------------------------------------------------- aba Teclado

    private View buildKeyboardPage() {
        ScrollView scroll = new ScrollView(this);
        LinearLayout col = Ui.column(this);
        col.setPadding(dp(14), dp(4), dp(14), dp(16));
        scroll.addView(col);

        TextView info = Ui.label(this,
                "Primeiro selecione um campo de texto na TV (busca do YouTube, Wi-Fi, login…). "
                        + "O que você digitar aqui aparece na TV na hora.",
                14, Ui.TEXT, false);
        info.setLineSpacing(0, 1.2f);
        col.addView(info);

        kbField = new EditText(this);
        kbField.setHint("Digite aqui…");
        kbField.setHintTextColor(Ui.MUTED);
        kbField.setTextColor(Ui.TEXT);
        kbField.setTextSize(18);
        kbField.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        kbField.setImeOptions(EditorInfo.IME_ACTION_SEND);
        kbField.setBackground(Ui.shape(Ui.CARD_HI, dp(12)));
        kbField.setPadding(dp(14), dp(14), dp(14), dp(14));
        kbField.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int st, int c, int a) { }
            @Override public void onTextChanged(CharSequence s, int st, int b, int c) { }
            @Override public void afterTextChanged(Editable e) {
                if (kbSuppress) return;
                String now = e.toString();
                String prev = kbLast;
                kbLast = now;
                int common = 0;
                int max = Math.min(prev.length(), now.length());
                while (common < max && prev.charAt(common) == now.charAt(common)) common++;
                for (int i = 0; i < prev.length() - common; i++) tv.key(KeyEvent.KEYCODE_DEL);
                if (now.length() > common) tv.text(now.substring(common));
            }
        });
        kbField.setOnEditorActionListener((v, actionId, e) -> {
            tv.key(KeyEvent.KEYCODE_ENTER);
            return true;
        });
        col.addView(kbField, Ui.matchWrap(this, 12));

        LinearLayout r = Ui.row(this);
        r.addView(keyButton("Enter ⏎", KeyEvent.KEYCODE_ENTER, Ui.ACCENT), Ui.weight(this, 4));
        TextView del = keyButton("⌫ Apagar", KeyEvent.KEYCODE_DEL, Ui.CARD_HI);
        holdRepeat(del, KeyEvent.KEYCODE_DEL);
        r.addView(del, Ui.weight(this, 4));
        col.addView(r, Ui.matchWrap(this, 6));

        LinearLayout r2 = Ui.row(this);
        TextView clear = Ui.button(this, "Limpar só aqui", Ui.CARD);
        clear.setOnClickListener(v -> {
            kbSuppress = true;
            kbField.setText("");
            kbLast = "";
            kbSuppress = false;
        });
        TextView paste = Ui.button(this, "Colar na TV", Ui.CARD);
        paste.setOnClickListener(v -> {
            ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            ClipData clip = cm == null ? null : cm.getPrimaryClip();
            if (clip != null && clip.getItemCount() > 0 && clip.getItemAt(0).getText() != null) {
                haptic(v);
                tv.text(clip.getItemAt(0).getText().toString());
            }
        });
        r2.addView(clear, Ui.weight(this, 4));
        r2.addView(paste, Ui.weight(this, 4));
        col.addView(r2, Ui.matchWrap(this, 2));

        LinearLayout r3 = Ui.row(this);
        r3.addView(keyButton("◀", KeyEvent.KEYCODE_DPAD_LEFT, Ui.CARD), Ui.weight(this, 4));
        r3.addView(keyButton("▲", KeyEvent.KEYCODE_DPAD_UP, Ui.CARD), Ui.weight(this, 4));
        r3.addView(keyButton("▼", KeyEvent.KEYCODE_DPAD_DOWN, Ui.CARD), Ui.weight(this, 4));
        r3.addView(keyButton("▶", KeyEvent.KEYCODE_DPAD_RIGHT, Ui.CARD), Ui.weight(this, 4));
        col.addView(r3, Ui.matchWrap(this, 2));

        TextView note = Ui.label(this,
                "Acentos são trocados pela letra simples (é → e), porque o Android da TV só aceita texto ASCII por este meio.",
                12, Ui.MUTED, false);
        col.addView(note, Ui.matchWrap(this, 10));
        return scroll;
    }

    // ================================================================ utilidades

    private void haptic(View v) {
        v.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
    }

    private void hideKeyboard() {
        InputMethodManager imm = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
        View f = getCurrentFocus();
        if (imm != null && f != null) imm.hideSoftInputFromWindow(f.getWindowToken(), 0);
    }

    private int dp(float v) {
        return Ui.dp(this, v);
    }
}
