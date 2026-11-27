package app.examens;

import java.awt.Desktop;
import java.io.File;
import java.net.URI;
import java.util.ArrayList;
import java.util.List;

/** Ouvre l'application dans une fenêtre dédiée (mode « application » d'Edge/Chrome) ou, à défaut, dans le navigateur. */
public final class Launcher {
    private Launcher() { }

    public static void open(String url) {
        for (String exe : candidates()) {
            try {
                new ProcessBuilder(exe, "--app=" + url, "--window-size=1360,900")
                    .redirectErrorStream(true)
                    .redirectOutput(ProcessBuilder.Redirect.DISCARD)
                    .start();
                return;
            } catch (Exception ignored) { }
        }
        try {
            if (Desktop.isDesktopSupported() && Desktop.getDesktop().isSupported(Desktop.Action.BROWSE)) {
                Desktop.getDesktop().browse(URI.create(url));
                return;
            }
        } catch (Exception ignored) { }
        System.out.println("Ouvrez cette adresse dans votre navigateur : " + url);
    }

    private static List<String> candidates() {
        List<String> l = new ArrayList<>();
        String os = System.getProperty("os.name", "").toLowerCase();
        if (os.contains("win")) {
            String[] bases = {System.getenv("ProgramFiles(x86)"), System.getenv("ProgramFiles"), System.getenv("LOCALAPPDATA")};
            String[] rel = {"Microsoft\\Edge\\Application\\msedge.exe", "Google\\Chrome\\Application\\chrome.exe"};
            for (String r : rel)
                for (String b : bases) {
                    if (b == null) continue;
                    File f = new File(b, r);
                    if (f.isFile()) l.add(f.getAbsolutePath());
                }
        } else if (!os.contains("mac")) {
            for (String n : new String[]{"microsoft-edge", "google-chrome", "chromium", "chromium-browser"}) l.add(n);
        }
        return l;
    }
}
