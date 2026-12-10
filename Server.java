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

    private HttpServer http;
    private final Auth auth;
    private final Store store;
    private final Runnable onQuit;
    private final int port;

    public Server(Store store, int requestedPort, Runnable onQuit, Auth auth) throws IOException {
        this.store = store;
        this.onQuit = onQuit;
        this.auth = auth;
        this.http = create(requestedPort);
        this.port = http.getAddress().getPort();
    }

    private HttpServer create(int p) throws IOException {
        InetAddress addr = auth.lan() ? new InetSocketAddress(p).getAddress() : InetAddress.getLoopbackAddress();
        HttpServer h = HttpServer.create(new InetSocketAddress(addr, p), 0);
        h.setExecutor(Executors.newCachedThreadPool(r -> { Thread t = new Thread(r, "http"); t.setDaemon(true); return t; }));
        h.createContext("/", this::wrap);
        return h;
    }

    /** Réécoute sur la bonne interface après l'activation ou la désactivation du mode réseau. */
    private void rebind() {
        new Thread(() -> {
            try {
                Thread.sleep(400);
                synchronized (this) { http.stop(0); http = create(port); http.start(); }
                Log.info("Serveur relancé (mode réseau : " + auth.lan() + ")");
            } catch (Exception e) { Log.error("Relance du serveur impossible", e); }
        }, "rebind").start();
    }

    private record Who(String name, String role, boolean local, Set<String> classes, Set<String> subjects) {
        boolean admin() { return role.equals("admin"); }
        boolean write() { return !role.equals("lecture"); }
        /** Compte avec limites de travail (classes ou matières). */
        boolean limited() { return !admin() && (!classes.isEmpty() || !subjects.isEmpty()); }
    }

    public int port() { return port; }
    public String url() { return "http://localhost:" + port + "/"; }
    public void start() { http.start(); }
    public void stop() { http.stop(0); }

    // ------------------------------------------------------------------ routage

    private void wrap(HttpExchange ex) throws IOException {
        try {
            if (!hostOk(ex)) { sendJson(ex, 403, Map.of("error", "Hôte non autorisé")); return; }
            var rh = ex.getResponseHeaders();
            rh.set("X-Frame-Options", "DENY");
            rh.set("Referrer-Policy", "no-referrer");
            rh.set("Content-Security-Policy", "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
            if (secure(ex)) rh.set("Strict-Transport-Security", "max-age=31536000");
            String path = ex.getRequestURI().getPath();
            String m = ex.getRequestMethod();
            boolean read = m.equals("GET") || m.equals("HEAD");
            if (path.startsWith("/api/")) {
                if (!read && !"examens".equals(ex.getRequestHeaders().getFirst("X-App"))) {
                    sendJson(ex, 403, Map.of("error", "Requête refusée")); return;
                }
                Who who = who(ex);
                boolean open = path.equals("/api/ping") || path.equals("/api/login") || path.equals("/api/whoami");
                if (who == null && !open) { sendJson(ex, 401, Map.of("error", "Connexion requise", "login", true)); return; }
                api(ex, path, m, who);
            } else if (read) staticFile(ex, path);
            else sendJson(ex, 405, Map.of("error", "Méthode non autorisée"));
        } catch (SecurityException e) {
            sendJson(ex, 403, Map.of("error", e.getMessage()));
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
        if (auth.cloud()) return true; // derrière un proxy HTTPS : le nom d'hôte est celui du site
        if (!ex.getRemoteAddress().getAddress().isLoopbackAddress()) return auth.lan() && h.endsWith(":" + port);
        return h.equalsIgnoreCase("localhost:" + port) || h.equals("127.0.0.1:" + port) || h.equals("[::1]:" + port);
    }

    /** Adresse du client (derrière un proxy : premier élément de X-Forwarded-For). */
    private String ip(HttpExchange ex) {
        if (auth.cloud()) {
            String f = ex.getRequestHeaders().getFirst("X-Forwarded-For");
            if (f != null && !f.isBlank()) return f.split(",")[0].trim();
        }
        return ex.getRemoteAddress().getAddress().getHostAddress();
    }

    private boolean secure(HttpExchange ex) { return auth.cloud() && "https".equalsIgnoreCase(ex.getRequestHeaders().getFirst("X-Forwarded-Proto")); }

    private static String cookie(HttpExchange ex) {
        String c = ex.getRequestHeaders().getFirst("Cookie");
        if (c == null) return null;
        for (String part : c.split(";")) { String t = part.trim(); if (t.startsWith("eb_session=")) return t.substring(11); }
        return null;
    }

    /** Poste local : administrateur d'office. Poste distant : compte connecté (mode réseau uniquement). */
    private Who who(HttpExchange ex) {
        if (!auth.cloud() && ex.getRemoteAddress().getAddress().isLoopbackAddress()) return new Who("Poste principal", "admin", true, Set.of(), Set.of());
        if (!auth.lan()) return null;
        Auth.Session s = auth.session(cookie(ex));
        return s == null ? null : new Who(s.name(), s.role(), false, new HashSet<>(s.classes()), new HashSet<>(s.subjects()));
    }

    private static void need(boolean ok) { if (!ok) throw new SecurityException("Droits insuffisants pour cette action"); }

    @SuppressWarnings("unchecked")
    private void api(HttpExchange ex, String path, String m, Who who) throws IOException {
        boolean adminOnly = Set.of("/api/backups", "/api/backups/create", "/api/backups/restore", "/api/settings", "/api/backups/external", "/api/years", "/api/years/archive", "/api/years/read", "/api/lan", "/api/users", "/api/users/delete").contains(path);
        if (adminOnly) need(who.admin());
        if (Set.of("/api/quit", "/api/open-data-dir", "/api/pick-dir").contains(path)) need(who.local());
        switch (path) {
            case "/api/whoami" -> {
                Map<String, Object> o = new LinkedHashMap<>();
                o.put("user", who == null ? null : who.name()); o.put("role", who == null ? null : who.role());
                o.put("local", who != null && who.local()); o.put("lan", auth.lan()); o.put("cloud", auth.cloud());
                o.put("classes", who == null ? List.of() : new ArrayList<>(who.classes())); o.put("subjects", who == null ? List.of() : new ArrayList<>(who.subjects()));
                sendJson(ex, 200, o);
            }
            case "/api/login" -> {
                Object o = Json.parse(new String(body(ex), StandardCharsets.UTF_8));
                if (!(o instanceof Map<?, ?> mm)) throw new IllegalArgumentException("Requête invalide");
                if (!auth.lan()) throw new IllegalArgumentException("Le mode réseau n'est pas activé");
                String token = auth.login(str(mm.get("name")), str(mm.get("password")), ip(ex));
                ex.getResponseHeaders().add("Set-Cookie", "eb_session=" + token + "; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200" + (secure(ex) ? "; Secure" : ""));
                Auth.Session s = auth.session(token);
                sendJson(ex, 200, Map.of("ok", true, "name", s.name(), "role", s.role()));
            }
            case "/api/logout" -> {
                auth.logout(cookie(ex));
                ex.getResponseHeaders().add("Set-Cookie", "eb_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0");
                sendJson(ex, 200, Map.of("ok", true));
            }
            case "/api/rev" -> sendJson(ex, 200, Map.of("rev", store.rev()));
            case "/api/lan" -> {
                if (m.equals("POST") || m.equals("PUT")) {
                    need(who.local());
                    Object o = Json.parse(new String(body(ex), StandardCharsets.UTF_8));
                    boolean on = o instanceof Map<?, ?> mm && Boolean.TRUE.equals(mm.get("enabled"));
                    if (on != auth.lan()) { auth.setLan(on); rebind(); }
                }
                Map<String, Object> o = new LinkedHashMap<>();
                List<String> urls = new ArrayList<>();
                if (auth.lan()) for (String a : Auth.addresses()) urls.add("http://" + a + ":" + port + "/");
                o.put("enabled", auth.lan()); o.put("urls", urls); o.put("users", auth.list()); o.put("local", who.local()); o.put("cloud", auth.cloud());
                sendJson(ex, 200, o);
            }
            case "/api/users" -> {
                Object o = Json.parse(new String(body(ex), StandardCharsets.UTF_8));
                if (!(o instanceof Map<?, ?> mm)) throw new IllegalArgumentException("Requête invalide");
                auth.put(str(mm.get("name")), str(mm.get("role")), mm.get("password") == null ? null : mm.get("password").toString(), strList(mm.get("classes")), strList(mm.get("subjects")));
                sendJson(ex, 200, Map.of("users", auth.list()));
            }
            case "/api/users/delete" -> {
                Object o = Json.parse(new String(body(ex), StandardCharsets.UTF_8));
                auth.delete(o instanceof Map<?, ?> mm ? str(mm.get("name")) : "");
                sendJson(ex, 200, Map.of("users", auth.list()));
            }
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
                    if (!who.admin() && !who.classes().isEmpty()) s = Json.stringify(Limits.view((Map<String, Object>) Json.parse(s), who.classes()));
                    send(ex, 200, MIME.get("json"), s.getBytes(StandardCharsets.UTF_8));
                } else if (m.equals("PUT") || m.equals("POST")) {
                    need(who.write());
                    String br = ex.getRequestHeaders().getFirst("X-Base-Rev");
                    Long base = null;
                    try { if (br != null) base = Long.parseLong(br.trim()); } catch (NumberFormatException ignored) { }
                    String bodyText = new String(body(ex), StandardCharsets.UTF_8);
                    long r;
                    if (who.limited()) {
                        Object in = Json.parse(bodyText);
                        if (!(in instanceof Map<?, ?>)) throw new IllegalArgumentException("Les données doivent être un objet JSON");
                        r = store.writeMerged(st -> Limits.apply(st, (Map<String, Object>) in, who.classes(), who.subjects()), base);
                    } else r = store.write(bodyText, base);
                    sendJson(ex, 200, Map.of("ok", true, "savedAt", System.currentTimeMillis(), "rev", r));
                } else sendJson(ex, 405, Map.of("error", "Méthode non autorisée"));
            }
            case "/api/years" -> sendJson(ex, 200, Map.of("years", store.listYears()));
            case "/api/years/archive" -> {
                Object o = Json.parse(new String(body(ex), StandardCharsets.UTF_8));
                sendJson(ex, 200, Map.of("ok", true, "name", store.archiveYear(o instanceof Map<?, ?> mm && mm.get("year") != null ? mm.get("year").toString() : "")));
            }
            case "/api/years/read" -> {
                Object o = Json.parse(new String(body(ex), StandardCharsets.UTF_8));
                String txt = store.readYear(o instanceof Map<?, ?> mm ? String.valueOf(mm.get("name")) : null);
                send(ex, 200, MIME.get("json"), txt.getBytes(StandardCharsets.UTF_8));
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
                if (auth.cloud()) throw new IllegalArgumentException("Non disponible sur le serveur en ligne");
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
            case "/api/export/pdf" -> {
                Object o = Json.parse(new String(body(ex), StandardCharsets.UTF_8));
                if (!(o instanceof Map<?, ?> mm) || !(mm.get("rows") instanceof List<?>)) throw new IllegalArgumentException("Données d'export invalides");
                send(ex, 200, "application/pdf", Pdf.render(mm));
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

    private static String str(Object o) { return o == null ? null : o.toString(); }

    private static List<String> strList(Object o) {
        List<String> l = new ArrayList<>();
        if (o instanceof List<?> x) for (Object e : x) if (e != null && !e.toString().isBlank()) l.add(e.toString());
        return l;
    }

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
