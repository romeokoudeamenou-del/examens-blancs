package app.examens;

import javax.swing.*;
import java.awt.*;
import java.net.BindException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;

/**
 * Point d'entrée. Démarre le serveur local, affiche une icône dans la zone de notification
 * (ou une petite fenêtre de contrôle) et ouvre l'interface.
 *
 * Options : --no-browser (ne pas ouvrir la fenêtre), --headless (aucune interface Java), --port=N, --data=DOSSIER
 */
public final class Main {
    public static final String VERSION = "1.6.0";
    private static final int DEFAULT_PORT = 8765;

    private static Server server;
    private static TrayIcon tray;
    private static JFrame fallback;

    public static void main(String[] args) throws Exception {
        boolean noBrowser = false, headlessFlag = false;
        boolean cloud = "1".equals(System.getenv("EB_CLOUD"));
        int port = DEFAULT_PORT;
        try { if (System.getenv("PORT") != null) port = Integer.parseInt(System.getenv("PORT").trim()); } catch (NumberFormatException ignored) { }
        if (System.getenv("EB_DATA") != null && !System.getenv("EB_DATA").isBlank()) System.setProperty("examens.data", System.getenv("EB_DATA"));
        for (String a : args) {
            if (a.equals("--cloud")) cloud = true;
            else if (a.equals("--no-browser")) noBrowser = true;
            else if (a.equals("--headless")) headlessFlag = true;
            else if (a.startsWith("--port=")) port = Integer.parseInt(a.substring(7));
            else if (a.startsWith("--data=")) System.setProperty("examens.data", a.substring(7));
        }
        if (cloud) { headlessFlag = true; noBrowser = true; }
        boolean headless = headlessFlag || GraphicsEnvironment.isHeadless();
        if (headless) noBrowser = noBrowser || headlessFlag;

        Store store = new Store(Store.defaultDir());
        Auth auth = new Auth(store.dir(), cloud);
        Log.init(store.dir());
        if (cloud) auth.bootstrapAdmin(System.getenv("EB_ADMIN_USER"), System.getenv("EB_ADMIN_PASSWORD"));
        Log.info("Démarrage " + VERSION + " (Java " + System.getProperty("java.version") + ")");
        try { store.read(); } catch (Exception e) { Log.error("Lecture initiale des données", e); }
        Thread.setDefaultUncaughtExceptionHandler((t, e) -> Log.error("Exception non gérée dans " + t.getName(), e));
        try {
            server = new Server(store, port, Main::quit, auth);
        } catch (BindException busy) {
            if (cloud) throw busy; // en ligne : pas de port de remplacement
            // Port occupé : si c'est déjà Examens Blancs, on ouvre simplement la fenêtre existante.
            if (isOurs(port)) {
                if (!noBrowser) Launcher.open("http://localhost:" + port + "/");
                return;
            }
            server = new Server(store, 0, Main::quit, auth);
        }
        store.backupOnStart();
        server.start();
        System.out.println("Examens Blancs " + VERSION + " : " + server.url() + "  (données : " + store.dir() + ")");
        Runtime.getRuntime().addShutdownHook(new Thread(() -> { if (server != null) server.stop(); }));

        if (!headless) setupUi(store);
        if (!noBrowser) Launcher.open(server.url());
        if (headless) Thread.currentThread().join(); // reste actif
    }

    private static boolean isOurs(int port) {
        try {
            HttpClient c = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build();
            HttpResponse<String> r = c.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/ping"))
                .timeout(Duration.ofSeconds(2)).build(), HttpResponse.BodyHandlers.ofString());
            return r.statusCode() == 200 && r.body().contains("examens-blancs");
        } catch (Exception e) { return false; }
    }

    private static void setupUi(Store store) {
        try { UIManager.setLookAndFeel(UIManager.getSystemLookAndFeelClassName()); } catch (Exception ignored) { }
        Image icon = Icons.draw(64);
        if (SystemTray.isSupported()) {
            try {
                PopupMenu menu = new PopupMenu();
                MenuItem open = new MenuItem("Ouvrir Examens Blancs");
                open.addActionListener(e -> Launcher.open(server.url()));
                MenuItem data = new MenuItem("Ouvrir le dossier des données");
                data.addActionListener(e -> {
                    try { Desktop.getDesktop().open(store.dir().toFile()); } catch (Exception ignored) { }
                });
                MenuItem quit = new MenuItem("Quitter");
                quit.addActionListener(e -> quit());
                menu.add(open); menu.add(data); menu.addSeparator(); menu.add(quit);
                tray = new TrayIcon(icon, "Examens Blancs", menu);
                tray.setImageAutoSize(true);
                tray.addActionListener(e -> Launcher.open(server.url()));
                SystemTray.getSystemTray().add(tray);
                return;
            } catch (Exception ignored) { /* on retombe sur la fenêtre de contrôle */ }
        }
        SwingUtilities.invokeLater(() -> {
            fallback = new JFrame("Examens Blancs");
            fallback.setIconImage(icon);
            fallback.setDefaultCloseOperation(WindowConstants.DO_NOTHING_ON_CLOSE);
            fallback.addWindowListener(new java.awt.event.WindowAdapter() {
                @Override public void windowClosing(java.awt.event.WindowEvent e) { quit(); }
            });
            JPanel p = new JPanel(new GridLayout(0, 1, 8, 8));
            p.setBorder(BorderFactory.createEmptyBorder(16, 20, 16, 20));
            p.add(new JLabel("<html><b>Examens Blancs est en cours d'exécution.</b><br>" + server.url() + "</html>"));
            JButton o = new JButton("Ouvrir l'application");
            o.addActionListener(e -> Launcher.open(server.url()));
            JButton q = new JButton("Quitter");
            q.addActionListener(e -> quit());
            p.add(o); p.add(q);
            fallback.setContentPane(p);
            fallback.pack();
            fallback.setLocationRelativeTo(null);
            fallback.setVisible(true);
        });
    }

    public static void quit() {
        if (tray != null) SystemTray.getSystemTray().remove(tray);
        if (server != null) server.stop();
        System.exit(0);
    }
}
