package app.examens;

import java.io.IOException;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;

/** Journal simple : fichier app.log dans le dossier des données (rotation à 1 Mo, une archive app.log.1). */
public final class Log {
    private static final long MAX = 1024 * 1024;
    private static Path file;

    private Log() { }

    public static synchronized void init(Path dir) { file = dir.resolve("app.log"); }

    public static void info(String msg) { write("INFO ", msg); }

    public static void error(String msg, Throwable t) {
        if (t == null) { write("ERREUR ", msg); return; }
        StringWriter sw = new StringWriter();
        t.printStackTrace(new PrintWriter(sw));
        write("ERREUR ", msg + "\n" + sw);
    }

    /** Message venu de l'interface (erreur JavaScript) : longueur limitée. */
    public static void client(String msg) { write("INTERFACE ", msg.length() > 2000 ? msg.substring(0, 2000) : msg); }

    private static synchronized void write(String level, String msg) {
        if (file == null) return;
        try {
            if (Files.exists(file) && Files.size(file) > MAX)
                Files.move(file, file.resolveSibling("app.log.1"), StandardCopyOption.REPLACE_EXISTING);
            String line = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss")) + " " + level + msg + System.lineSeparator();
            Files.writeString(file, line, StandardCharsets.UTF_8, StandardOpenOption.CREATE, StandardOpenOption.APPEND);
        } catch (IOException ignored) { /* le journal ne doit jamais faire échouer l'application */ }
    }
}
