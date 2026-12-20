package com.matheus.controlemxq.net;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.FileReader;
import java.io.InputStream;
import java.net.ConnectException;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URL;
import java.nio.charset.Charset;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Procura todos os aparelhos do Wi-Fi e tenta descobrir qual é a TV box:
 *  - testa portas TCP (ADB 5555, Cast 8008/8009, HTTP, AirPlay, UPnP);
 *  - pergunta via SSDP/UPnP (DLNA) o nome, fabricante e modelo de cada aparelho;
 *  - nome na rede (DNS reverso) e MAC pela tabela ARP (quando o Android deixa ler).
 * Java puro: roda e é testável fora do Android.
 */
public final class NetScanner {

    public static final int ADB_PORT = 5555;
    /** Portas testadas. A primeira (ADB) é a que permite o controle. */
    static final int[] PROBE_FIRST = {ADB_PORT, 80, 8008};
    static final int[] PROBE_MORE = {8009, 8080, 7000, 49152, 1925, 9080};

    /** Início do MAC da etiqueta da sua MXQ (A8:22:04:BF:F9:B8). */
    public static String labelMac = "a8:22:04:bf:f9:b8";

    public static final class Device {
        public String ip;
        public boolean adbOpen, isGateway;
        public final Set<Integer> openPorts = new LinkedHashSet<>();
        public String hostname = "", ssdpName = "", manufacturer = "", model = "", server = "", mac = "";
        public int score;

        public String title() {
            if (isGateway) return "Roteador";
            if (!ssdpName.isEmpty()) return ssdpName;
            if (!model.isEmpty()) return (manufacturer.isEmpty() ? "" : manufacturer + " ") + model;
            if (!hostname.isEmpty()) return hostname;
            return "Aparelho sem nome";
        }

        public boolean matchesLabelMac() {
            return !mac.isEmpty() && mac.equalsIgnoreCase(labelMac);
        }

        /** Primeiros 3 bytes iguais ao MAC da etiqueta = mesmo fabricante da placa de rede. */
        public boolean sameVendorAsLabel() {
            return mac.length() >= 8 && labelMac.length() >= 8
                    && mac.substring(0, 8).equalsIgnoreCase(labelMac.substring(0, 8));
        }

        public String describe() {
            StringBuilder sb = new StringBuilder(ip);
            if (!mac.isEmpty()) sb.append(" • ").append(mac.toUpperCase(Locale.ROOT));
            if (!hostname.isEmpty() && !hostname.equals(title())) sb.append(" • ").append(hostname);
            if (!manufacturer.isEmpty() && !title().contains(manufacturer)) sb.append(" • ").append(manufacturer);
            if (!server.isEmpty()) sb.append("\n").append(server);
            List<String> svc = new ArrayList<>();
            for (int p : openPorts) svc.add(portName(p));
            if (!svc.isEmpty()) sb.append("\nServiços: ").append(join(svc));
            return sb.toString();
        }
    }

    public interface Callback {
        void onProgress(String text);
        void onDone(List<Device> devices);
    }

    private static final Charset UTF8 = Charset.forName("UTF-8");
    private static final Pattern BOX_WORDS = Pattern.compile(
            "android|mxq|amlogic|droidlogic|rockchip|allwinner|tv ?box|mbox|s905|rk3|h313|h616|aikeweida|mediacenter",
            Pattern.CASE_INSENSITIVE);

    private final String selfIp, gatewayIp;
    private volatile boolean cancelled;

    public NetScanner(String selfIp, String gatewayIp) {
        this.selfIp = selfIp;
        this.gatewayIp = gatewayIp;
    }

    public void cancel() { cancelled = true; }

    /** Bloqueia até terminar (~6–10 s). Chame fora da thread de interface. */
    public List<Device> scan(Callback cb) {
        final Map<String, Device> found = new ConcurrentHashMap<>();
        final String prefix = selfIp.substring(0, selfIp.lastIndexOf('.') + 1);

        // 1) SSDP em paralelo com a varredura de portas
        final Map<String, String[]> ssdp = new ConcurrentHashMap<>();
        Thread ssdpThread = new Thread(new Runnable() {
            @Override public void run() { ssdpDiscover(ssdp, 3500); }
        });
        ssdpThread.start();

        // 2) portas
        cb.onProgress("Procurando aparelhos no Wi-Fi…");
        ExecutorService pool = Executors.newFixedThreadPool(64);
        final AtomicInteger left = new AtomicInteger(254);
        for (int i = 1; i <= 254; i++) {
            final String ip = prefix + i;
            pool.execute(new Runnable() {
                @Override public void run() {
                    if (!cancelled && !ip.equals(selfIp)) {
                        Device d = probe(ip);
                        if (d != null) found.put(ip, d);
                    }
                    left.decrementAndGet();
                }
            });
        }
        pool.shutdown();
        try {
            while (!pool.awaitTermination(500, TimeUnit.MILLISECONDS)) {
                cb.onProgress("Testando a rede… " + (254 - left.get()) * 100 / 254 + "%");
                if (cancelled) pool.shutdownNow();
            }
            ssdpThread.join(5000);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }

        // 3) tabela ARP (Android 9 ou anterior deixa ler; nos mais novos vem vazia)
        Map<String, String> arp = readArp();
        for (Map.Entry<String, String> e : arp.entrySet()) {
            if (!e.getKey().startsWith(prefix) || e.getKey().equals(selfIp)) continue;
            Device d = found.get(e.getKey());
            if (d == null) {
                d = new Device();
                d.ip = e.getKey();
                found.put(d.ip, d);
            }
            d.mac = e.getValue();
        }

        // 4) SSDP: nome/fabricante/modelo
        cb.onProgress("Lendo nomes dos aparelhos…");
        for (Map.Entry<String, String[]> e : ssdp.entrySet()) {
            if (e.getKey().equals(selfIp)) continue;
            Device d = found.get(e.getKey());
            if (d == null) {
                d = new Device();
                d.ip = e.getKey();
                found.put(d.ip, d);
            }
            d.server = e.getValue()[1];
            fillFromDescription(d, e.getValue()[0]);
        }

        // 5) nome na rede (DNS reverso), com limite de tempo
        ExecutorService dns = Executors.newFixedThreadPool(16);
        List<Future<?>> jobs = new ArrayList<>();
        for (final Device d : found.values()) {
            jobs.add(dns.submit(new Runnable() {
                @Override public void run() {
                    try {
                        String h = InetAddress.getByName(d.ip).getCanonicalHostName();
                        if (h != null && !h.equals(d.ip)) d.hostname = h;
                    } catch (Exception ignored) {
                    }
                }
            }));
        }
        long deadline = System.currentTimeMillis() + 2500;
        for (Future<?> f : jobs) {
            try {
                f.get(Math.max(1, deadline - System.currentTimeMillis()), TimeUnit.MILLISECONDS);
            } catch (Exception ignored) {
            }
        }
        dns.shutdownNow();

        // 6) pontuação: quem tem mais cara de TV box vem primeiro
        List<Device> list = new ArrayList<>(found.values());
        for (Device d : list) {
            d.isGateway = d.ip.equals(gatewayIp);
            String text = d.hostname + " " + d.ssdpName + " " + d.manufacturer + " " + d.model + " " + d.server;
            d.score = 0;
            if (d.adbOpen) d.score += 5;
            if (d.matchesLabelMac()) d.score += 20;
            else if (d.sameVendorAsLabel()) d.score += 8;
            if (BOX_WORDS.matcher(text).find()) d.score += 3;
            if (d.openPorts.contains(8008) || d.openPorts.contains(8009)) d.score += 1;
            if (d.isGateway) d.score -= 50;
        }
        Collections.sort(list, (a, b) -> {
            if (a.score != b.score) return b.score - a.score;
            return lastOctet(a.ip) - lastOctet(b.ip);
        });
        cb.onDone(list);
        return list;
    }

    // ------------------------------------------------------------------ portas

    /** Conexão aceita = porta aberta; recusada = aparelho existe, porta fechada; tempo esgotado = nada ali. */
    private Device probe(String ip) {
        Device d = new Device();
        d.ip = ip;
        boolean alive = false;
        for (int p : PROBE_FIRST) {
            int r = tryPort(ip, p, 400);
            if (r != 0) alive = true;
            if (r == 1) d.openPorts.add(p);
        }
        if (!alive) return null;
        for (int p : PROBE_MORE) {
            if (cancelled) break;
            if (tryPort(ip, p, 300) == 1) d.openPorts.add(p);
        }
        d.adbOpen = d.openPorts.contains(ADB_PORT);
        return d;
    }

    /** 1 = aberta, -1 = recusada (aparelho existe), 0 = sem resposta. */
    static int tryPort(String ip, int port, int timeoutMs) {
        Socket s = new Socket();
        try {
            s.connect(new InetSocketAddress(ip, port), timeoutMs);
            return 1;
        } catch (ConnectException e) {
            String m = String.valueOf(e.getMessage());
            return m.contains("refused") || m.contains("ECONNREFUSED") ? -1 : 0;
        } catch (Exception e) {
            return 0;
        } finally {
            try { s.close(); } catch (Exception ignored) { }
        }
    }

    // ------------------------------------------------------------------ SSDP / UPnP

    static void ssdpDiscover(Map<String, String[]> out, int durationMs) {
        String[] targets = {"ssdp:all", "urn:schemas-upnp-org:device:MediaRenderer:1", "upnp:rootdevice"};
        DatagramSocket sock = null;
        try {
            sock = new DatagramSocket();
            sock.setSoTimeout(400);
            InetAddress group = InetAddress.getByName(ssdpHost);
            long end = System.currentTimeMillis() + durationMs;
            int sent = 0;
            byte[] buf = new byte[4096];
            while (System.currentTimeMillis() < end) {
                if (sent < 3) {
                    String req = "M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\n"
                            + "MX: 2\r\nST: " + targets[sent] + "\r\n\r\n";
                    byte[] b = req.getBytes(UTF8);
                    sock.send(new DatagramPacket(b, b.length, group, ssdpPort));
                    sent++;
                }
                DatagramPacket p = new DatagramPacket(buf, buf.length);
                try {
                    sock.receive(p);
                } catch (java.net.SocketTimeoutException t) {
                    continue;
                }
                String ip = p.getAddress().getHostAddress();
                String msg = new String(p.getData(), 0, p.getLength(), UTF8);
                String loc = header(msg, "LOCATION");
                String server = header(msg, "SERVER");
                String[] prev = out.get(ip);
                if (prev == null || (prev[0].isEmpty() && !loc.isEmpty())) {
                    out.put(ip, new String[]{loc, server});
                }
            }
        } catch (Exception ignored) {
        } finally {
            if (sock != null) sock.close();
        }
    }

    // trocáveis nos testes
    static String ssdpHost = "239.255.255.250";
    static int ssdpPort = 1900;

    static String header(String msg, String name) {
        for (String line : msg.split("\r?\n")) {
            int c = line.indexOf(':');
            if (c > 0 && line.substring(0, c).trim().equalsIgnoreCase(name)) return line.substring(c + 1).trim();
        }
        return "";
    }

    static void fillFromDescription(Device d, String location) {
        if (location == null || location.isEmpty()) return;
        try {
            HttpURLConnection c = (HttpURLConnection) new URL(location).openConnection();
            c.setConnectTimeout(1500);
            c.setReadTimeout(1500);
            InputStream in = c.getInputStream();
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] b = new byte[4096];
            int r;
            while ((r = in.read(b)) > 0 && bo.size() < 128 * 1024) bo.write(b, 0, r);
            in.close();
            c.disconnect();
            String xml = new String(bo.toByteArray(), UTF8);
            d.ssdpName = tag(xml, "friendlyName");
            d.manufacturer = tag(xml, "manufacturer");
            d.model = (tag(xml, "modelName") + " " + tag(xml, "modelNumber")).trim();
        } catch (Exception ignored) {
        }
    }

    static String tag(String xml, String name) {
        Matcher m = Pattern.compile("<(?:\\w+:)?" + name + ">\\s*([^<]*?)\\s*</", Pattern.CASE_INSENSITIVE).matcher(xml);
        return m.find() ? m.group(1).replace("&amp;", "&") : "";
    }

    // ------------------------------------------------------------------ ARP

    static String arpPath = "/proc/net/arp";

    static Map<String, String> readArp() {
        Map<String, String> m = new ConcurrentHashMap<>();
        BufferedReader r = null;
        try {
            r = new BufferedReader(new FileReader(arpPath));
            String line;
            while ((line = r.readLine()) != null) {
                String[] f = line.trim().split("\\s+");
                if (f.length < 4 || !f[0].matches("\\d+\\.\\d+\\.\\d+\\.\\d+")) continue;
                String mac = f[3].toLowerCase(Locale.ROOT);
                if (mac.matches("([0-9a-f]{2}:){5}[0-9a-f]{2}") && !mac.equals("00:00:00:00:00:00")) m.put(f[0], mac);
            }
        } catch (Exception ignored) {
        } finally {
            try { if (r != null) r.close(); } catch (Exception ignored) { }
        }
        return m;
    }

    // ------------------------------------------------------------------ utilidades

    static String portName(int p) {
        switch (p) {
            case ADB_PORT: return "ADB (controle) ✓";
            case 80: case 8080: return "Web " + p;
            case 8008: case 8009: return "Cast " + p;
            case 7000: return "AirPlay";
            case 49152: return "UPnP/DLNA";
            case 1925: return "Smart TV (Philips)";
            case 9080: return "Web 9080";
            default: return String.valueOf(p);
        }
    }

    static String join(List<String> l) {
        StringBuilder sb = new StringBuilder();
        for (String s : l) {
            if (sb.length() > 0) sb.append(", ");
            sb.append(s);
        }
        return sb.toString();
    }

    private static int lastOctet(String ip) {
        try {
            return Integer.parseInt(ip.substring(ip.lastIndexOf('.') + 1));
        } catch (Exception e) {
            return 0;
        }
    }
}
