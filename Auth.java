package app.examens;

import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import java.io.IOException;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.SecureRandom;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Comptes et sessions pour le mode réseau (postes de l'établissement connectés au même serveur).
 * Rôles : admin (tout), saisie (lit et écrit les notes), lecture (consulte et exporte).
 * Le poste qui héberge l'application (connexion locale) est toujours administrateur.
 */
public final class Auth {
    public record Session(String name, String role, long exp, List<String> classes, List<String> subjects) { }
    private record U(String role, String salt, String hash, List<String> classes, List<String> subjects) { }

    private static final SecureRandom RNG = new SecureRandom();
    private static final long TTL = 12L * 3600 * 1000;
    private static final Set<String> ROLES = Set.of("admin", "saisie", "lecture");

    private final Path file;
    private final Map<String, U> users = new LinkedHashMap<>();
    private final Map<String, Session> sessions = new ConcurrentHashMap<>();
    private final Map<String, long[]> fails = new ConcurrentHashMap<>(); // ip -> {échecs, verrouillé jusqu'à}
    private boolean lan;
    private final boolean cloud;

    public Auth(Path dir) { this(dir, false); }

    /** cloud = serveur en ligne : connexion toujours exigée, aucun poste n'est « local ». */
    public Auth(Path dir, boolean cloud) {
        this.cloud = cloud;
        file = dir.resolve("users.json");
        try {
            if (Files.exists(file) && Json.parse(Files.readString(file, StandardCharsets.UTF_8)) instanceof Map<?, ?> m) {
                lan = Boolean.TRUE.equals(m.get("lan"));
                if (m.get("users") instanceof List<?> l) for (Object o : l)
                    if (o instanceof Map<?, ?> u) users.put(String.valueOf(u.get("name")), new U(String.valueOf(u.get("role")), String.valueOf(u.get("salt")), String.valueOf(u.get("hash")), strs(u.get("classes")), strs(u.get("subjects"))));
            }
        } catch (Exception e) { Log.error("users.json illisible", e); }
    }

    private static List<String> strs(Object o) {
        List<String> l = new ArrayList<>();
        if (o instanceof List<?> x) for (Object e : x) if (e != null && !e.toString().isBlank()) l.add(e.toString());
        return l;
    }

    public boolean cloud() { return cloud; }

    public synchronized boolean lan() { return cloud || lan; }

    public synchronized void setLan(boolean on) throws IOException { if (cloud) return; lan = on; save(); }

    private void save() throws IOException {
        List<Object> l = new ArrayList<>();
        for (var e : users.entrySet()) {
            U u = e.getValue();
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("name", e.getKey()); m.put("role", u.role()); m.put("salt", u.salt()); m.put("hash", u.hash()); m.put("classes", u.classes()); m.put("subjects", u.subjects());
            l.add(m);
        }
        Path tmp = file.resolveSibling("users.json.tmp");
        Files.writeString(tmp, Json.stringify(Map.of("lan", lan, "users", l)), StandardCharsets.UTF_8);
        Files.move(tmp, file, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
    }

    private static String hash(String pw, String salt) {
        try {
            byte[] h = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(new PBEKeySpec(pw.toCharArray(), HexFormat.of().parseHex(salt), 120_000, 256)).getEncoded();
            return HexFormat.of().formatHex(h);
        } catch (Exception e) { throw new IllegalStateException(e); }
    }

    private static String rand(int n) { byte[] b = new byte[n]; RNG.nextBytes(b); return HexFormat.of().formatHex(b); }

    public synchronized void put(String name, String role, String password, List<String> classes, List<String> subjects) throws IOException {
        name = name == null ? "" : name.trim();
        if (name.length() < 2 || name.length() > 40) throw new IllegalArgumentException("Le nom d'utilisateur doit avoir de 2 à 40 caractères");
        if (!ROLES.contains(role)) throw new IllegalArgumentException("Rôle invalide");
        U old = users.get(name);
        List<String> cl = role.equals("admin") ? List.of() : classes == null ? List.of() : classes, su = role.equals("admin") ? List.of() : subjects == null ? List.of() : subjects;
        if (password == null || password.isEmpty()) {
            if (old == null) throw new IllegalArgumentException("Le mot de passe est obligatoire");
            users.put(name, new U(role, old.salt(), old.hash(), cl, su));
        } else {
            int min = cloud ? 8 : 6;
            if (password.length() < min) throw new IllegalArgumentException("Le mot de passe doit avoir au moins " + min + " caractères");
            String salt = rand(16);
            users.put(name, new U(role, salt, hash(password, salt), cl, su));
        }
        save();
    }

    /** Serveur en ligne : crée le premier administrateur s'il n'existe aucun compte (mot de passe aléatoire affiché une seule fois si non fourni). */
    public synchronized void bootstrapAdmin(String user, String password) throws IOException {
        if (!users.isEmpty()) return;
        String u = user == null || user.isBlank() ? "admin" : user.trim();
        String pw = password;
        boolean generated = pw == null || pw.length() < 8;
        if (generated) pw = rand(8);
        put(u, "admin", pw, List.of(), List.of());
        System.out.println(generated
            ? "COMPTE ADMINISTRATEUR CRÉÉ : identifiant « " + u + " », mot de passe « " + pw + " » (notez-le et changez-le après la première connexion)."
            : "Compte administrateur « " + u + " » créé.");
        Log.info("Compte administrateur créé : " + u);
    }

    public synchronized void delete(String name) throws IOException {
        if (users.remove(name) != null) { sessions.values().removeIf(s -> s.name().equals(name)); save(); }
    }

    public synchronized List<Map<String, Object>> list() {
        List<Map<String, Object>> l = new ArrayList<>();
        for (var e : users.entrySet()) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("name", e.getKey()); m.put("role", e.getValue().role()); m.put("classes", e.getValue().classes()); m.put("subjects", e.getValue().subjects());
            l.add(m);
        }
        return l;
    }

    /** Vérifie l'identifiant ; retourne un jeton de session. Limite les essais par adresse (5 échecs → 60 s). */
    public String login(String name, String password, String ip) {
        long now = System.currentTimeMillis();
        long[] f = fails.computeIfAbsent(ip, k -> new long[2]);
        if (f[1] > now) throw new IllegalArgumentException("Trop d'essais : patientez une minute");
        U u;
        synchronized (this) { u = name == null ? null : users.get(name); }
        boolean ok = u != null && password != null && MessageDigestEq(hash(password, u.salt()), u.hash());
        if (!ok) {
            if (++f[0] >= 5) { f[0] = 0; f[1] = now + 60_000; }
            Log.info("Connexion refusée pour « " + name + " » depuis " + ip);
            throw new IllegalArgumentException("Identifiant ou mot de passe incorrect");
        }
        f[0] = 0;
        String token = rand(32);
        sessions.put(token, new Session(name, u.role(), now + TTL, u.classes(), u.subjects()));
        Log.info("Connexion de « " + name + " » (" + u.role() + ") depuis " + ip);
        return token;
    }

    private static boolean MessageDigestEq(String a, String b) { return java.security.MessageDigest.isEqual(a.getBytes(StandardCharsets.UTF_8), b.getBytes(StandardCharsets.UTF_8)); }

    public Session session(String token) {
        if (token == null) return null;
        Session s = sessions.get(token);
        if (s == null) return null;
        if (s.exp() < System.currentTimeMillis()) { sessions.remove(token); return null; }
        // le compte a pu être supprimé ou changé de rôle
        synchronized (this) {
            U u = users.get(s.name());
            if (u == null) { sessions.remove(token); return null; }
            return new Session(s.name(), u.role(), s.exp(), u.classes(), u.subjects());
        }
    }

    public void logout(String token) { if (token != null) sessions.remove(token); }

    /** Adresses IPv4 du poste sur le réseau local. */
    public static List<String> addresses() {
        List<String> out = new ArrayList<>();
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback() || ni.isVirtual()) continue;
                for (InetAddress a : Collections.list(ni.getInetAddresses()))
                    if (a instanceof java.net.Inet4Address && !a.isLinkLocalAddress()) out.add(a.getHostAddress());
            }
        } catch (Exception ignored) { }
        return out;
    }
}
