package app.examens;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * Stockage des données : un fichier state.json écrit de façon atomique,
 * plus des sauvegardes horodatées (automatiques et manuelles) dans le sous-dossier backups.
 */
public final class Store {
    private static final DateTimeFormatter STAMP = DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss");
    private static final Pattern SAFE_NAME = Pattern.compile("[A-Za-z0-9._-]+\\.json");
    private static final int KEEP_AUTO = 40;
    private static final Duration AUTO_EVERY = Duration.ofMinutes(30);

    private final Path dir;
    private final Path state;
    private final Path backups;
    private long lastAutoBackup = 0;

    public Store(Path dir) throws IOException {
        this.dir = dir;
        this.state = dir.resolve("state.json");
        this.backups = dir.resolve("backups");
        Files.createDirectories(backups);
    }

    /** Dossier des données selon le système (APPDATA sous Windows). */
    public static Path defaultDir() {
        String override = System.getProperty("examens.data", System.getenv("EXAMENS_DATA"));
        if (override != null && !override.isBlank()) return Paths.get(override);
        String appData = System.getenv("APPDATA");
        if (appData != null && !appData.isBlank()) return Paths.get(appData, "ExamensBlancs");
        return Paths.get(System.getProperty("user.home"), ".examens-blancs");
    }

    public Path dir() { return dir; }

    public synchronized String read() throws IOException {
        if (!Files.exists(state)) return null;
        return Files.readString(state, StandardCharsets.UTF_8);
    }

    /** Valide puis écrit le JSON. Une sauvegarde automatique est faite si la dernière date de plus de 30 min. */
    public synchronized void write(String json) throws IOException {
        Object parsed = Json.parse(json);
        if (!(parsed instanceof Map)) throw new IllegalArgumentException("Les données doivent être un objet JSON");
        if (Files.exists(state)) autoBackupIfDue();
        Path tmp = dir.resolve("state.json.tmp");
        Files.writeString(tmp, json, StandardCharsets.UTF_8);
        try {
            Files.move(tmp, state, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } catch (AtomicMoveNotSupportedException e) {
            Files.move(tmp, state, StandardCopyOption.REPLACE_EXISTING);
        }
    }

    private void autoBackupIfDue() throws IOException {
        long now = System.currentTimeMillis();
        if (now - lastAutoBackup < AUTO_EVERY.toMillis()) return;
        lastAutoBackup = now;
        copyTo("auto-");
        pruneAuto();
    }

    /** Sauvegarde au démarrage de l'application (si des données existent). */
    public synchronized void backupOnStart() {
        try {
            if (Files.exists(state) && Files.size(state) > 2) {
                lastAutoBackup = System.currentTimeMillis();
                copyTo("auto-");
                pruneAuto();
            }
        } catch (IOException ignored) { }
    }

    public synchronized String createManualBackup() throws IOException {
        if (!Files.exists(state)) throw new IOException("Aucune donnée à sauvegarder pour le moment");
        return copyTo("manuel-");
    }

    private String copyTo(String prefix) throws IOException {
        String name = prefix + LocalDateTime.now().format(STAMP) + ".json";
        Path target = backups.resolve(name);
        int n = 1;
        while (Files.exists(target)) {
            name = prefix + LocalDateTime.now().format(STAMP) + "-" + (n++) + ".json";
            target = backups.resolve(name);
        }
        Files.copy(state, target);
        return name;
    }

    private void pruneAuto() throws IOException {
        List<Path> autos = new ArrayList<>();
        try (Stream<Path> s = Files.list(backups)) {
            s.filter(p -> p.getFileName().toString().startsWith("auto-")).forEach(autos::add);
        }
        autos.sort(Comparator.comparing((Path p) -> p.getFileName().toString()).reversed());
        for (int k = KEEP_AUTO; k < autos.size(); k++) Files.deleteIfExists(autos.get(k));
    }

    public synchronized List<Map<String, Object>> listBackups() throws IOException {
        List<Path> all = new ArrayList<>();
        try (Stream<Path> s = Files.list(backups)) {
            s.filter(p -> SAFE_NAME.matcher(p.getFileName().toString()).matches()).forEach(all::add);
        }
        all.sort(Comparator.comparing((Path p) -> p.getFileName().toString()).reversed());
        List<Map<String, Object>> out = new ArrayList<>();
        for (Path p : all) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("name", p.getFileName().toString());
            m.put("size", Files.size(p));
            m.put("modified", Files.getLastModifiedTime(p).toMillis());
            out.add(m);
        }
        return out;
    }

    /** Restaure une sauvegarde : l'état actuel est d'abord sauvegardé (« avant-restauration-… »). */
    public synchronized String restore(String name) throws IOException {
        if (name == null || !SAFE_NAME.matcher(name).matches()) throw new IllegalArgumentException("Nom de sauvegarde invalide");
        Path src = backups.resolve(name).normalize();
        if (!src.startsWith(backups) || !Files.isRegularFile(src)) throw new IOException("Sauvegarde introuvable");
        String json = Files.readString(src, StandardCharsets.UTF_8);
        Json.parse(json);
        if (Files.exists(state)) copyTo("avant-restauration-");
        write(json);
        return json;
    }
}
