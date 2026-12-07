package app.examens;

import java.util.*;

/**
 * Limites de travail d'un utilisateur : classes visibles et matières modifiables.
 * Le serveur filtre ce que l'utilisateur lit et refuse toute écriture hors de ses limites.
 */
public final class Limits {
    private Limits() { }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> map(Object o) { return o instanceof Map<?, ?> m ? (Map<String, Object>) m : new LinkedHashMap<>(); }

    @SuppressWarnings("unchecked")
    private static List<Object> list(Object o) { return o instanceof List<?> l ? (List<Object>) l : new ArrayList<>(); }

    private static boolean ok(Set<String> allowed, String v) { return allowed.isEmpty() || allowed.contains(v); }

    private static String cls(Object student) { return String.valueOf(map(student).get("classe")); }

    private static Map<String, Object> viewCfg(Object cfg0, Set<String> classes) {
        Map<String, Object> cfg = new LinkedHashMap<>(map(cfg0));
        if (!classes.isEmpty()) {
            List<Object> cl = new ArrayList<>(); for (Object c : list(cfg.get("classes"))) if (classes.contains(String.valueOf(c))) cl.add(c);
            cfg.put("classes", cl);
            for (String k : List.of("cs", "teachers", "tit")) {
                Map<String, Object> m = new LinkedHashMap<>(map(cfg.get(k)));
                m.keySet().removeIf(x -> !classes.contains(x));
                cfg.put(k, m);
            }
        }
        cfg.put("lock", ""); // le code d'accès local n'est pas divulgué
        return cfg;
    }

    /** Ce que l'utilisateur a le droit de voir : seulement ses classes. */
    public static Map<String, Object> view(Map<String, Object> state, Set<String> classes) {
        Map<String, Object> out = new LinkedHashMap<>(state);
        out.put("cfg", viewCfg(state.get("cfg"), classes));
        List<Object> st = new ArrayList<>();
        for (Object s : list(state.get("students"))) if (ok(classes, cls(s))) st.add(s);
        out.put("students", st);
        return out;
    }

    private static SecurityException deny(String why) { return new SecurityException(why); }

    /** Applique à l'état complet les modifications faites dans la vue limitée ; refuse toute modification hors des droits. */
    public static Map<String, Object> apply(Map<String, Object> stored, Map<String, Object> in, Set<String> classes, Set<String> subjects) {
        if (!Objects.equals(in.get("cfg"), viewCfg(stored.get("cfg"), classes))) throw deny("Seul l'administrateur peut modifier les paramètres de l'établissement");
        if (!Objects.equals(in.get("exams"), stored.get("exams"))) throw deny("Seul l'administrateur peut créer, modifier ou supprimer un examen");
        Map<String, Object> out = new LinkedHashMap<>(stored);
        for (Object e : list(stored.get("exams"))) if (Objects.equals(map(e).get("id"), in.get("cur"))) out.put("cur", in.get("cur"));

        Map<String, Map<String, Object>> oldById = new LinkedHashMap<>(), inById = new LinkedHashMap<>();
        for (Object s : list(stored.get("students"))) oldById.put(String.valueOf(map(s).get("id")), map(s));
        for (Object s : list(in.get("students"))) {
            Map<String, Object> st = map(s); String id = String.valueOf(st.get("id"));
            if (!ok(classes, cls(st))) throw deny("Classe non autorisée : " + cls(st));
            Map<String, Object> old = oldById.get(id);
            if (old == null) { if (!subjects.isEmpty()) throw deny("Votre compte ne permet pas d'ajouter des élèves"); }
            else {
                if (!ok(classes, cls(old))) throw deny("Classe non autorisée : " + cls(old));
                if (!subjects.isEmpty()) for (String k : List.of("nom", "classe", "matricule"))
                    if (!Objects.equals(old.get(k), st.get(k))) throw deny("Votre compte ne permet pas de modifier l'identité d'un élève");
                for (String k : List.of("marks", "det", "ap")) {
                    Map<String, Object> a = map(old.get(k)), b = map(st.get(k));
                    Set<String> exams = new LinkedHashSet<>(a.keySet()); exams.addAll(b.keySet());
                    for (String ex : exams) {
                        Map<String, Object> x = map(a.get(ex)), y = map(b.get(ex));
                        Set<String> subs = new LinkedHashSet<>(x.keySet()); subs.addAll(y.keySet());
                        for (String sub : subs)
                            if (!Objects.equals(x.get(sub), y.get(sub)) && !ok(subjects, sub)) throw deny("Matière non autorisée pour votre compte : " + sub);
                    }
                }
            }
            inById.put(id, st);
        }
        List<Object> res = new ArrayList<>();
        for (var e : oldById.entrySet()) {
            Map<String, Object> old = e.getValue();
            if (!ok(classes, cls(old))) { res.add(old); continue; }
            Map<String, Object> neu = inById.get(e.getKey());
            if (neu != null) res.add(neu);
            else if (!subjects.isEmpty()) throw deny("Votre compte ne permet pas de supprimer des élèves");
        }
        for (var e : inById.entrySet()) if (!oldById.containsKey(e.getKey())) res.add(e.getValue());
        out.put("students", res);

        List<Object> log = new ArrayList<>(list(stored.get("log")));
        for (Object l : list(in.get("log"))) if (!log.contains(l)) log.add(0, l);
        out.put("log", log.size() > 2000 ? new ArrayList<>(log.subList(0, 2000)) : log);
        return out;
    }
}
