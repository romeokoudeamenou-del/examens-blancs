package app.examens;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.awt.Desktop;
import java.awt.GraphicsEnvironment;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.Executors;

/** Serveur HTTP local : sert l'interface (resources /web) et expose l'API de stockage, d'import et d'export. */
public final class Server {
    private static final int MAX_BODY = 40 * 1024 * 1024;
    private static final Map<String, String> MIME = Map.of(
        "html", "text/html; charset=utf-8", "css", "text/css; charset=utf-8", "js", "text/javascript; charset=utf-8",
        "json", "application/json; charset=utf-8", "png", "image/png", "svg", "image/svg+xml", "ico", "image/x-icon");

    private final HttpServer http;
    private final Store store;
    private final Runnable onQuit;
    private final int port;

    public Server(Store store, int requestedPort, Runnable onQuit) throws IOException {
        this.store = store;
        this.onQuit = onQuit;
        this.http = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), requestedPort), 0);
        this.port = http.getAddress().getPort();
        http.setExecutor(Executors.newCachedThreadPool(r -> { Thread t = new Thread(r, "http"); t.setDaemon(true); return t; }));
        http.createContext("/", this::wrap);
    }

    public int port() { return port; }
    public String url() { return "http://localhost:" + port + "/"; }
    public void start() { http.start(); }
    public void stop() { http.stop(0); }

    // ------------------------------------------------------------------ routage

    private void wrap(HttpExchange ex) throws IOException {
        try {
            if (!hostOk(ex)) { sendJson(ex, 403, Map.of("error", "Hôte non autorisé")); return; }
            String path = ex.getRequestURI().getPath();
            String m = ex.getRequestMethod();
            boolean read = m.equals("GET") || m.equals("HEAD");
            if (path.startsWith("/api/")) {
                if (!read && !"examens".equals(ex.getRequestHeaders().getFirst("X-App"))) {
                    sendJson(ex, 403, Map.of("error", "Requête refusée")); return;
                }
                api(ex, path, m);
            } else if (read) staticFile(ex, path);
            else sendJson(ex, 405, Map.of("error", "Méthode non autorisée"));
        } catch (Store.Conflict e) {
            sendJson(ex, 409, Map.of("error", e.getMessage(), "conflict", true));
        } catch (IllegalArgumentException e) {
            sendJson(ex, 400, Map.of("error", e.getMessage()));
        } catch (Exception e) {
            Log.error("Erreur sur " + ex.getRequestMethod() + " " + ex.getRequestURI().getPath(), e);
            sendJson(ex, 500, Map.of("error", String.valueOf(e.getMessage())));
        } finally {
            ex.close();
        }
    }

    /** Protège contre le « DNS rebinding » : seul localhost sur notre port est accepté. */
    private boolean hostOk(HttpExchange ex) {
        String h = ex.getRequestHeaders().getFirst("Host");
        if (h == null) return false;
        return h.equalsIgnoreCase("localhost:" + port) || h.equals("127.0.0.1:" + port) || h.equals("[::1]:" + port);
    }

    @SuppressWarnings("unchecked")
    private void api(HttpExchange ex, String path, String m) throws IOException {
        switch (path) {
            case "/api/ping" -> sendJson(ex, 200, Map.of("ok", true, "app", "examens-blancs", "version", Main.VERSION));
            case "/api/info" -> {
                Map<String, Object> o = new LinkedHashMap<>();
                o.put("version", Main.VERSION);
                o.put("dataDir", store.dir().toString());
                o.put("port", port);
                o.put("java", System.getProperty("java.version"));
                o.put("os", System.getProperty("os.name"));
                sendJson(ex, 200, o);
            }
            case "/api/state" -> {
                if (m.equals("GET")) {
                    String s = store.read();
                    ex.getResponseHeaders().set("X-Rev", String.valueOf(store.rev()));
                    String rec = store.takeRecovered();
                    if (rec != null) ex.getResponseHeaders().set("X-Recovered", rec);
                    if (s == null) { ex.sendResponseHeaders(204, -1); return; }
                    send(ex, 200, MIME.get("json"), s.getBytes(StandardCharsets.UTF_8));
                } else if (m.equals("PUT") || m.equals("POST")) {
                    String br = ex.getRequestHeaders().getFirst("X-Base-Rev");
                    Long base = null;
                    try { if (br != null) base = Long.parseLong(br.trim()); } catch (NumberFormatException ignored) { }
                    long r = store.write(new String(body(ex), StandardCharsets.UTF_8), base);
                    sendJson(ex, 200, Map.of("ok", true, "savedAt", System.currentTimeMillis(), "rev", r));
                } else sendJson(ex, 405, Map.of("error", "Méthode non autorisée"));
            }
            case "/api/backups" -> sendJson(ex, 200, Map.of("backups", store.listBackups()));
            case "/api/backups/create" -> sendJson(ex, 200, Map.of("ok", true, "name", store.createManualBackup()));
            case "/api/backups/restore" -> {
                Object o = Json.parse(new String(body(ex), StandardCharsets.UTF_8));
                String name = o instanceof Map<?, ?> mm ? String.valueOf(mm.get("name")) : null;
                String restored = store.restore(name);
                ex.getResponseHeaders().set("X-Rev", String.valueOf(store.rev()));
                send(ex, 200, MIME.get("json"), restored.getBytes(StandardCharsets.UTF_8));
            }
            case "/api/settings" -> {
                if (m.equals("GET")) { sendJson(ex, 200, store.settings()); return; }
                Object o = Json.parse(new String(body(ex), StandardCharsets.UTF_8));
                try {
                    store.setExternalDir(o instanceof Map<?, ?> mm && mm.get("externalDir") != null ? mm.get("externalDir").toString() : "");
                } catch (IOException e) { throw new IllegalArgumentException("Dossier inutilisable : " + e.getMessage()); }
                sendJson(ex, 200, store.settings());
            }
            case "/api/backups/external" -> {
                try { sendJson(ex, 200, Map.of("ok", true, "dir", store.backupExternalNow())); }
                catch (IOException e) { throw new IllegalArgumentException(e.getMessage()); }
            }
            case "/api/pick-dir" -> {
                if (GraphicsEnvironment.isHeadless()) { sendJson(ex, 501, Map.of("error", "Sélection impossible ici : saisissez le chemin")); return; }
                String[] chosen = new String[1];
                try {
                    javax.swing.SwingUtilities.invokeAndWait(() -> {
                        javax.swing.JFileChooser fc = new javax.swing.JFileChooser();
                        fc.setDialogTitle("Dossier de copie de sécurité (clé USB, disque externe…)");
                        fc.setFileSelectionMode(javax.swing.JFileChooser.DIRECTORIES_ONLY);
                        if (fc.showOpenDialog(null) == javax.swing.JFileChooser.APPROVE_OPTION) chosen[0] = fc.getSelectedFile().getAbsolutePath();
                    });
                } catch (Exception e) { throw new IOException(e); }
                sendJson(ex, 200, Map.of("path", chosen[0] == null ? "" : chosen[0]));
            }
            case "/api/log" -> {
                Log.client(new String(body(ex), StandardCharsets.UTF_8));
                sendJson(ex, 200, Map.of("ok", true));
            }
            case "/api/export/xlsx" -> {
                Object o = Json.parse(new String(body(ex), StandardCharsets.UTF_8));
                if (!(o instanceof Map<?, ?> mm) || !(mm.get("rows") instanceof List<?> rows))
                    throw new IllegalArgumentException("Données d'export invalides");
                List<List<Object>> table = new ArrayList<>();
                for (Object r : rows) table.add(r instanceof List<?> l ? new ArrayList<>((List<Object>) l) : new ArrayList<>());
                byte[] x = Xlsx.write(mm.get("sheet") == null ? null : mm.get("sheet").toString(), table);
                send(ex, 200, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", x);
            }
            case "/api/import" -> {
                String fn = ex.getRequestHeaders().getFirst("X-Filename");
                fn = fn == null ? "" : URLDecoder.decode(fn, StandardCharsets.UTF_8);
                try {
                    sendJson(ex, 200, Map.of("rows", Xlsx.readTable(fn, body(ex))));
                } catch (IOException e) {
                    throw new IllegalArgumentException(e.getMessage());
                }
            }
            case "/api/open-data-dir" -> {
                if (GraphicsEnvironment.isHeadless() || !Desktop.isDesktopSupported()) {
                    sendJson(ex, 501, Map.of("error", "Ouverture du dossier impossible sur cet appareil")); return;
                }
                Desktop.getDesktop().open(store.dir().toFile());
                sendJson(ex, 200, Map.of("ok", true));
            }
            case "/api/quit" -> {
                sendJson(ex, 200, Map.of("ok", true));
                new Thread(onQuit, "quit").start();
            }
            default -> sendJson(ex, 404, Map.of("error", "Route inconnue"));
        }
    }

    // ------------------------------------------------------------------ fichiers statiques

    private void staticFile(HttpExchange ex, String path) throws IOException {
        if (path.equals("/")) path = "/index.html";
        if (path.contains("..") || path.contains("\\") || path.contains("//")) { sendJson(ex, 400, Map.of("error", "Chemin invalide")); return; }
        try (InputStream in = Server.class.getResourceAsStream("/web" + path)) {
            if (in == null) { sendJson(ex, 404, Map.of("error", "Introuvable")); return; }
            String ext = path.substring(path.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
            ex.getResponseHeaders().set("Cache-Control", "no-cache");
            send(ex, 200, MIME.getOrDefault(ext, "application/octet-stream"), in.readAllBytes());
        }
    }

    // ------------------------------------------------------------------ utilitaires

    private static byte[] body(HttpExchange ex) throws IOException {
        byte[] b = ex.getRequestBody().readNBytes(MAX_BODY + 1);
        if (b.length > MAX_BODY) throw new IllegalArgumentException("Données trop volumineuses");
        return b;
    }

    private static void sendJson(HttpExchange ex, int code, Object o) throws IOException {
        send(ex, code, MIME.get("json"), Json.stringify(o).getBytes(StandardCharsets.UTF_8));
    }

    private static void send(HttpExchange ex, int code, String type, byte[] data) throws IOException {
        ex.getResponseHeaders().set("Content-Type", type);
        ex.getResponseHeaders().set("X-Content-Type-Options", "nosniff");
        if (ex.getRequestMethod().equals("HEAD")) { ex.sendResponseHeaders(code, -1); return; }
        ex.sendResponseHeaders(code, data.length);
        try (OutputStream os = ex.getResponseBody()) { os.write(data); }
    }
}
