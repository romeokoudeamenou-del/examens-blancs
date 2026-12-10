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
    private final Path years;
    private long lastAutoBackup = 0;
    private long rev = 1;
    private int lastStudents = -1;
    private String recovered = null;
    private String externalDir = "";
    private String externalError = null;

    /** Écriture refusée : les données ont été modifiées ailleurs (autre fenêtre) depuis la lecture. */
    public static final class Conflict extends RuntimeException {
        public Conflict() { super("Les données ont été modifiées dans une autre fenêtre. Rechargez la page."); }
    }

    public Store(Path dir) throws IOException {
        this.dir = dir;
        this.state = dir.resolve("state.json");
        this.backups = dir.resolve("backups");
        this.years = dir.resolve("annees");
        Files.createDirectories(backups);
        Files.createDirectories(years);
        loadSettings();
    }

    public synchronized long rev() { return rev; }

    /** Nom de la sauvegarde utilisée après une réparation (ou « aucune »), une seule fois. */
    public synchronized String takeRecovered() { String r = recovered; recovered = null; return r; }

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
        String s;
        try {
            s = Files.readString(state, StandardCharsets.UTF_8);
            if (Json.parse(s) instanceof Map) return s;
        } catch (Exception e) {
            Log.error("state.json illisible", e);
        }
        return recover();
    }

    /** state.json est abîmé : on le met de côté et on reprend la dernière sauvegarde valide. */
    private String recover() throws IOException {
        String stamp = LocalDateTime.now().format(STAMP);
        Files.move(state, backups.resolve("corrompu-" + stamp + ".json"), StandardCopyOption.REPLACE_EXISTING);
        List<Path> all = new ArrayList<>();
        try (Stream<Path> st = Files.list(backups)) {
            st.filter(p -> SAFE_NAME.matcher(p.getFileName().toString()).matches() && !p.getFileName().toString().startsWith("corrompu-")).forEach(all::add);
        }
        all.sort(Comparator.comparing((Path p) -> p.getFileName().toString()).reversed());
        for (Path p : all) {
            try {
                String j = Files.readString(p, StandardCharsets.UTF_8);
                if (Json.parse(j) instanceof Map) {
                    Files.writeString(state, j, StandardCharsets.UTF_8);
                    recovered = p.getFileName().toString();
                    Log.info("Données réparées depuis " + recovered);
                    return j;
                }
            } catch (Exception ignored) { /* sauvegarde suivante */ }
        }
        recovered = "aucune";
        Log.info("state.json abîmé et aucune sauvegarde valide");
        return null;
    }

    private static int studentCount(Object parsed) {
        return parsed instanceof Map<?, ?> m && m.get("students") instanceof List<?> l ? l.size() : -1;
    }

    /** Valide puis écrit le JSON. Une sauvegarde automatique est faite si la dernière date de plus de 30 min. */
    public synchronized long write(String json) throws IOException { return write(json, null); }

    /** Lit l'état complet, le transforme (droits limités d'un utilisateur) puis l'écrit, le tout de façon atomique. */
    @SuppressWarnings("unchecked")
    public synchronized long writeMerged(java.util.function.Function<Map<String, Object>, Map<String, Object>> fn, Long baseRev) throws IOException {
        if (baseRev != null && baseRev != rev) throw new Conflict();
        String cur = read();
        Map<String, Object> st = cur == null ? new LinkedHashMap<>() : (Map<String, Object>) Json.parse(cur);
        return write(Json.stringify(fn.apply(st)), null);
    }

    public synchronized long write(String json, Long baseRev) throws IOException {
        Object parsed = Json.parse(json);
        if (!(parsed instanceof Map)) throw new IllegalArgumentException("Les données doivent être un objet JSON");
        if (baseRev != null && baseRev != rev) throw new Conflict();
        int n = studentCount(parsed);
        if (Files.exists(state)) {
            if (lastStudents < 0) { try { lastStudents = studentCount(Json.parse(Files.readString(state, StandardCharsets.UTF_8))); } catch (Exception ignored) { } }
            if (lastStudents >= 5 && n >= 0 && n * 2 < lastStudents) { copyTo("avant-reduction-"); Log.info("Forte baisse du nombre d'élèves (" + lastStudents + " → " + n + ") : sauvegarde de sécurité"); }
            autoBackupIfDue();
        }
        lastStudents = n;
        Path tmp = dir.resolve("state.json.tmp");
        Files.writeString(tmp, json, StandardCharsets.UTF_8);
        try {
            Files.move(tmp, state, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } catch (AtomicMoveNotSupportedException e) {
            Files.move(tmp, state, StandardCopyOption.REPLACE_EXISTING);
        }
        return ++rev;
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

    // ------------------------------------------------------------------ années scolaires archivées

    private static String slug(String s) {
        String t = java.text.Normalizer.normalize(s == null ? "" : s, java.text.Normalizer.Form.NFD).replaceAll("\\p{M}", "").replaceAll("[^A-Za-z0-9_-]+", "-").replaceAll("^-+|-+$", "");
        return t.isEmpty() ? "annee" : (t.length() > 40 ? t.substring(0, 40) : t);
    }

    /** Range une copie complète des données actuelles dans le dossier des années archivées. */
    public synchronized String archiveYear(String label) throws IOException {
        if (!Files.exists(state)) throw new IOException("Aucune donnée à archiver pour le moment");
        String base = slug(label), name = base + "--" + LocalDateTime.now().format(STAMP) + ".json";
        Path target = years.resolve(name);
        int n = 1;
        while (Files.exists(target)) { name = base + "--" + LocalDateTime.now().format(STAMP) + "-" + (n++) + ".json"; target = years.resolve(name); }
        Files.copy(state, target);
        mirror(target);
        return name;
    }

    @SuppressWarnings("unchecked")
    public synchronized List<Map<String, Object>> listYears() throws IOException {
        List<Path> all;
        try (Stream<Path> s = Files.list(years)) { all = s.filter(p -> p.getFileName().toString().endsWith(".json")).collect(java.util.stream.Collectors.toList()); }
        all.sort(Comparator.comparing((Path p) -> p.getFileName().toString()).reversed());
        List<Map<String, Object>> out = new ArrayList<>();
        for (Path p : all) {
            Map<String, Object> o = new LinkedHashMap<>();
            o.put("name", p.getFileName().toString());
            o.put("size", Files.size(p));
            o.put("modified", Files.getLastModifiedTime(p).toMillis());
            try {
                Object j = Json.parse(Files.readString(p, StandardCharsets.UTF_8));
                if (j instanceof Map<?, ?> m) {
                    Object cfg = m.get("cfg");
                    o.put("year", cfg instanceof Map<?, ?> c && c.get("year") != null ? c.get("year").toString() : "");
                    Object st = m.get("students");
                    o.put("students", st instanceof List<?> l ? l.size() : 0);
                }
            } catch (Exception e) { o.put("year", "(illisible)"); o.put("students", 0); }
            out.add(o);
        }
        return out;
    }

    public synchronized String readYear(String name) throws IOException {
        Path src = years.resolve(name == null ? "" : name).normalize();
        if (!src.startsWith(years) || !Files.isRegularFile(src)) throw new IOException("Archive introuvable");
        return Files.readString(src, StandardCharsets.UTF_8);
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
        mirror(target);
        return name;
    }

    // ------------------------------------------------------------------ copie externe (clé USB, autre dossier)

    private void loadSettings() {
        try {
            Path f = dir.resolve("settings.json");
            if (Files.exists(f) && Json.parse(Files.readString(f, StandardCharsets.UTF_8)) instanceof Map<?, ?> m && m.get("externalDir") != null)
                externalDir = String.valueOf(m.get("externalDir"));
        } catch (Exception e) { Log.error("settings.json illisible", e); }
    }

    public synchronized Map<String, Object> settings() {
        Map<String, Object> o = new LinkedHashMap<>();
        o.put("externalDir", externalDir);
        o.put("externalError", externalError);
        return o;
    }

    /** Définit (ou efface, si vide) le dossier de copie externe ; le dossier est créé et testé. */
    public synchronized void setExternalDir(String d) throws IOException {
        d = d == null ? "" : d.trim();
        if (!d.isEmpty()) {
            Path p = Paths.get(d);
            Files.createDirectories(p);
            Path t = p.resolve(".test-ecriture");
            Files.writeString(t, "ok");
            Files.delete(t);
        }
        externalDir = d;
        externalError = null;
        Files.writeString(dir.resolve("settings.json"), Json.stringify(Map.of("externalDir", d)), StandardCharsets.UTF_8);
    }

    private void mirror(Path src) {
        if (externalDir.isEmpty()) return;
        try {
            Path ext = Paths.get(externalDir);
            Files.createDirectories(ext);
            Files.copy(src, ext.resolve(src.getFileName().toString()), StandardCopyOption.REPLACE_EXISTING);
            List<Path> autos = new ArrayList<>();
            try (Stream<Path> s = Files.list(ext)) {
                s.filter(p -> p.getFileName().toString().startsWith("auto-") && SAFE_NAME.matcher(p.getFileName().toString()).matches()).forEach(autos::add);
            }
            autos.sort(Comparator.comparing((Path p) -> p.getFileName().toString()).reversed());
            for (int k = KEEP_AUTO; k < autos.size(); k++) Files.deleteIfExists(autos.get(k));
            externalError = null;
        } catch (Exception e) {
            externalError = String.valueOf(e.getMessage());
            Log.error("Copie externe impossible vers " + externalDir, e);
        }
    }

    /** Copie immédiate de l'état actuel vers le dossier externe. */
    public synchronized String backupExternalNow() throws IOException {
        if (externalDir.isEmpty()) throw new IllegalArgumentException("Aucun dossier externe n'est défini");
        if (!Files.exists(state)) throw new IOException("Aucune donnée à sauvegarder pour le moment");
        copyTo("manuel-");
        if (externalError != null) throw new IOException("Copie externe impossible : " + externalError);
        return externalDir;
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
