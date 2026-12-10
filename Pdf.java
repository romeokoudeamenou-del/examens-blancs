package app.examens;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.Charset;
import java.text.Normalizer;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.zip.Deflater;

/**
 * Générateur PDF minimal (sans dépendance) pour les classements et documents :
 * bandeau en dégradé, cartes de statistiques, podium, tableau zébré avec barres de moyenne et pastilles de mention.
 */
public final class Pdf {
    private double W = 595.28, H = 841.89;
    private static final double M = 40, FOOT = 46;
    private static final Charset CP1252 = Charset.forName("windows-1252");
    private static final int NAVY = 0x12263F, BLUE = 0x2457A6, GOLD = 0xC9A227, INK = 0x1F2937, MUT = 0x6B7280, ZEBRA = 0xF3F6FA, LINE = 0xE3E8EF,
        OK = 0x15803D, KO = 0xB91C1C, OKBG = 0xDCFCE7, KOBG = 0xFEE2E2, TRACK = 0xE6ECF5;
    private static final int[] MEDAL = {0xD4A017, 0x9AA5B1, 0xB9773E}, MEDALBG = {0xFFF6D6, 0xF1F3F5, 0xFBEEE2};

    // Largeurs Helvetica (1/1000 em) pour les caractères 32 à 126
    private static final int[] HV = {278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584};
    private static final int[] HB = {278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584};

    private final List<StringBuilder> pages = new ArrayList<>();
    private StringBuilder pg;
    private final byte[] logoRgb; private final int logoW, logoH;

    private byte[] sigRgb; private int sigW, sigH;
    private Pdf(byte[] rgb, int w, int h) { logoRgb = rgb; logoW = w; logoH = h; }

    // ------------------------------------------------------------------ primitives

    private static String col(int c) { return String.format(Locale.ROOT, "%.3f %.3f %.3f", ((c >> 16) & 255) / 255.0, ((c >> 8) & 255) / 255.0, (c & 255) / 255.0); }
    private static String n(double v) { return String.format(Locale.ROOT, "%.2f", v); }

    private static double width(String s, boolean bold, double size) {
        int[] t = bold ? HB : HV; double w = 0;
        for (char ch : s.toCharArray()) {
            if (ch >= 32 && ch <= 126) w += t[ch - 32];
            else {
                String b = Normalizer.normalize(String.valueOf(ch), Normalizer.Form.NFD);
                char c0 = b.charAt(0);
                w += c0 >= 32 && c0 <= 126 ? t[c0 - 32] : 556;
            }
        }
        return w * size / 1000.0;
    }

    private static String fit(String s, boolean bold, double size, double max) {
        if (width(s, bold, size) <= max) return s;
        while (s.length() > 1 && width(s + "...", bold, size) > max) s = s.substring(0, s.length() - 1);
        return s.trim() + "...";
    }

    private static String esc(String s) {
        byte[] b = s.getBytes(CP1252);
        StringBuilder o = new StringBuilder();
        for (byte x : b) {
            int c = x & 255;
            if (c == '(' || c == ')' || c == '\\') o.append('\\').append((char) c);
            else if (c < 32 || c > 126) o.append(String.format("\\%03o", c));
            else o.append((char) c);
        }
        return o.toString();
    }

    private void rect(double x, double y, double w, double h, int c) {
        pg.append(col(c)).append(" rg ").append(n(x)).append(' ').append(n(H - y - h)).append(' ').append(n(w)).append(' ').append(n(h)).append(" re f\n");
    }

    private void circle(double cx, double cy, double r, int c) {
        double k = 0.5523 * r, y = H - cy;
        pg.append(col(c)).append(" rg ").append(n(cx + r)).append(' ').append(n(y)).append(" m ")
          .append(n(cx + r)).append(' ').append(n(y + k)).append(' ').append(n(cx + k)).append(' ').append(n(y + r)).append(' ').append(n(cx)).append(' ').append(n(y + r)).append(" c ")
          .append(n(cx - k)).append(' ').append(n(y + r)).append(' ').append(n(cx - r)).append(' ').append(n(y + k)).append(' ').append(n(cx - r)).append(' ').append(n(y)).append(" c ")
          .append(n(cx - r)).append(' ').append(n(y - k)).append(' ').append(n(cx - k)).append(' ').append(n(y - r)).append(' ').append(n(cx)).append(' ').append(n(y - r)).append(" c ")
          .append(n(cx + k)).append(' ').append(n(y - r)).append(' ').append(n(cx + r)).append(' ').append(n(y - k)).append(' ').append(n(cx + r)).append(' ').append(n(y)).append(" c f\n");
    }

    /** Texte ; ancre : 'l' (x = bord gauche), 'c' (x = centre), 'r' (x = bord droit). y = ligne de base, mesurée depuis le haut. */
    private void text(double x, double y, String s, boolean bold, double size, int c, char anchor) {
        if (s == null || s.isEmpty()) return;
        double w = width(s, bold, size);
        double px = anchor == 'c' ? x - w / 2 : anchor == 'r' ? x - w : x;
        pg.append("BT /").append(bold ? "F2" : "F1").append(' ').append(n(size)).append(" Tf ").append(col(c)).append(" rg ")
          .append(n(px)).append(' ').append(n(H - y)).append(" Td (").append(esc(s)).append(") Tj ET\n");
    }

    private static int lerp(int a, int b, double t) {
        int r = (int) Math.round(((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t), g = (int) Math.round(((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t), bl = (int) Math.round((a & 255) * (1 - t) + (b & 255) * t);
        return (r << 16) | (g << 8) | bl;
    }

    private void band(double h) {
        int strips = 90; double sw = W / strips;
        for (int i = 0; i < strips; i++) rect(i * sw, 0, sw + 0.8, h, lerp(NAVY, BLUE, (double) i / (strips - 1)));
        // motif décoratif discret
        circle(W - 40, h * 0.25, h * 0.55, lerp(NAVY, BLUE, 0.88)); circle(W - 105, h * 0.9, h * 0.32, lerp(NAVY, BLUE, 0.8));
        rect(0, h, W, 3.5, GOLD);
    }

    private void logo(double x, double y, double box) {
        if (logoRgb == null) return;
        double s = Math.min(box / logoW, box / logoH), w = logoW * s, h = logoH * s;
        rect(x - 4, y - 4, box + 8, box + 8, 0xFFFFFF);
        pg.append("q ").append(n(w)).append(" 0 0 ").append(n(h)).append(' ').append(n(x + (box - w) / 2)).append(' ').append(n(H - y - (box - h) / 2 - h)).append(" cm /Im1 Do Q\n");
    }

    // ------------------------------------------------------------------ mise en page

    private static String str(Object o) { return o == null ? "" : o.toString(); }
    private static double num(Object o, double d) { return o instanceof Number x ? x.doubleValue() : d; }
    private static List<?> list(Object o) { return o instanceof List<?> l ? l : List.of(); }
    private static Map<?, ?> map(Object o) { return o instanceof Map<?, ?> m ? m : Map.of(); }

    public static byte[] render(Map<?, ?> spec) throws IOException {
        Pdf p = loadLogo(str(spec.get("logo")));
        Pdf sg = loadLogo(str(spec.get("sig")));
        p.sigRgb = sg.logoRgb; p.sigW = sg.logoW; p.sigH = sg.logoH;
        p.layout(spec);
        return p.write();
    }

    private static Pdf loadLogo(String dataUrl) {
        try {
            int i = dataUrl.indexOf("base64,");
            if (i < 0) return new Pdf(null, 0, 0);
            BufferedImage src = ImageIO.read(new ByteArrayInputStream(Base64.getMimeDecoder().decode(dataUrl.substring(i + 7))));
            if (src == null) return new Pdf(null, 0, 0);
            double s = Math.min(1.0, 220.0 / Math.max(src.getWidth(), src.getHeight()));
            int w = Math.max(1, (int) Math.round(src.getWidth() * s)), h = Math.max(1, (int) Math.round(src.getHeight() * s));
            BufferedImage dst = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
            Graphics2D g = dst.createGraphics();
            g.setColor(Color.WHITE); g.fillRect(0, 0, w, h);
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            g.drawImage(src, 0, 0, w, h, null); g.dispose();
            byte[] rgb = new byte[w * h * 3]; int k = 0;
            for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) { int v = dst.getRGB(x, y); rgb[k++] = (byte) (v >> 16); rgb[k++] = (byte) (v >> 8); rgb[k++] = (byte) v; }
            return new Pdf(rgb, w, h);
        } catch (Exception e) { return new Pdf(null, 0, 0); }
    }

    private void newPage(boolean first, String school, String title) {
        pg = new StringBuilder(); pages.add(pg);
        if (!first) {
            band(34);
            text(M, 22, school, true, 10, 0xFFFFFF, 'l');
            text(W - M, 22, title, false, 9.5, 0xF2D675, 'r');
        }
    }

    private void layout(Map<?, ?> spec) {
        String school = str(spec.get("school")), title = str(spec.get("title")), sub = str(spec.get("subtitle"));
        List<?> cols = list(spec.get("columns")), rows = list(spec.get("rows")), vals = list(spec.get("vals")), stats = list(spec.get("stats")), podium = list(spec.get("podium"));
        double pass = num(spec.get("pass"), 10), max = num(spec.get("max"), 20);
        int barCol = (int) num(spec.get("barCol"), -1), pillCol = (int) num(spec.get("pillCol"), -1);
        boolean medals = Boolean.TRUE.equals(spec.get("medals")), toned = Boolean.TRUE.equals(spec.get("toned"));

        if (Boolean.TRUE.equals(spec.get("landscape")) || cols.size() > 7) { W = 841.89; H = 595.28; }
        newPage(true, school, title);
        band(112);
        boolean hasLogo = logoRgb != null;
        if (hasLogo) logo(M, 26, 58);
        double tx = hasLogo ? M + 74 : M;
        text(tx, 40, fit(school.toUpperCase(Locale.ROOT), true, 11, W - tx - M - 20), true, 11, 0xF2D675, 'l');
        text(tx, 72, fit(title, true, 24, W - tx - M - 20), true, 24, 0xFFFFFF, 'l');
        text(tx, 95, fit(sub, false, 11, W - tx - M - 20), false, 11, 0xDCE6F7, 'l');

        double y = 136;
        if (!stats.isEmpty()) {
            int cnt = Math.min(4, stats.size()); double gap = 10, cw = (W - 2 * M - gap * (cnt - 1)) / cnt;
            for (int i = 0; i < cnt; i++) {
                List<?> st = list(stats.get(i)); double x = M + i * (cw + gap);
                rect(x, y, cw, 48, ZEBRA); rect(x, y, 4, 48, i % 2 == 0 ? NAVY : GOLD);
                text(x + 14, y + 18, str(st.size() > 0 ? st.get(0) : ""), false, 8.5, MUT, 'l');
                text(x + 14, y + 39, fit(str(st.size() > 1 ? st.get(1) : ""), true, 18, cw - 22), true, 18, NAVY, 'l');
            }
            y += 48 + 18;
        }
        if (!podium.isEmpty()) y = podium(podium, y, max, pass);

        // ---- tableau
        double total = 0; double[] cw = new double[cols.size()];
        for (int i = 0; i < cols.size(); i++) total += cw[i] = num(map(cols.get(i)).get("w"), 1);
        for (int i = 0; i < cw.length; i++) cw[i] = cw[i] / total * (W - 2 * M);
        double rowH = 21, headH = 25;
        boolean headDone = false;
        for (int r = 0; r <= rows.size(); r++) {
            boolean needHead = !headDone;
            double need = r == rows.size() ? 0 : rowH;
            if (y + need + (needHead ? headH : 0) > H - FOOT) {
                newPage(false, school, title); y = 52; headDone = false; needHead = true;
            }
            if (needHead) { tableHead(cols, cw, y, headH); y += headH; headDone = true; }
            if (r == rows.size()) break;
            List<?> row = list(rows.get(r));
            Object vv = r < vals.size() ? vals.get(r) : null;
            Double v = vv instanceof Number x ? x.doubleValue() : null;
            boolean good = v != null && v >= pass;
            int rank = row.isEmpty() ? 0 : (int) Math.round(num(parse(str(row.get(0))), 0));
            boolean top = medals && rank >= 1 && rank <= 3;
            rect(M, y, W - 2 * M, rowH, top ? MEDALBG[rank - 1] : (r % 2 == 0 ? 0xFFFFFF : ZEBRA));
            if (top) rect(M, y, 3.5, rowH, MEDAL[rank - 1]);
            rect(M, y + rowH - 0.5, W - 2 * M, 0.5, LINE);
            double x = M;
            for (int c = 0; c < cols.size(); c++) {
                Map<?, ?> cd = map(cols.get(c)); String a = str(cd.get("a")); String s = c < row.size() ? str(row.get(c)) : "";
                double l = x, rgt = x + cw[c];
                if (c == 0 && top) {
                    circle((l + rgt) / 2, y + rowH / 2, 7.2, MEDAL[rank - 1]);
                    text((l + rgt) / 2, y + rowH / 2 + 3.3, s, true, 9, 0xFFFFFF, 'c');
                } else if (c == pillCol && !s.isEmpty()) {
                    double pw = Math.min(cw[c] - 8, width(s, true, 8.5) + 14);
                    rect((l + rgt) / 2 - pw / 2, y + 4, pw, rowH - 8, toned ? (good ? OKBG : KOBG) : TRACK);
                    text((l + rgt) / 2, y + rowH / 2 + 3, fit(s, true, 8.5, pw - 6), true, 8.5, toned ? (good ? 0x166534 : 0x991B1B) : NAVY, 'c');
                } else if (c == barCol && v != null) {
                    double bw = Math.max(0, cw[c] - 58), pct = Math.max(0, Math.min(1, v / max));
                    rect(l + 8, y + rowH / 2 - 3, bw, 6, TRACK);
                    if (pct > 0) rect(l + 8, y + rowH / 2 - 3, bw * pct, 6, good ? 0x2E8B57 : 0xD9534F);
                    text(rgt - 8, y + rowH / 2 + 3.6, s, true, 10, toned ? (good ? OK : KO) : INK, 'r');
                } else {
                    boolean b = Boolean.TRUE.equals(cd.get("b")) || (c == 0 && top);
                    int color = c == 1 ? INK : INK;
                    String t = fit(s, b, 10, cw[c] - 14);
                    char an = "c".equals(a) ? 'c' : "r".equals(a) ? 'r' : 'l';
                    double ax = an == 'c' ? (l + rgt) / 2 : an == 'r' ? rgt - 8 : l + 8;
                    text(ax, y + rowH / 2 + 3.6, t, b, 10, color, an);
                }
                x += cw[c];
            }
            y += rowH;
        }
        // ---- signature
        String head = str(spec.get("head"));
        if (Boolean.TRUE.equals(spec.get("sign"))) {
            if (y + 70 > H - FOOT) { newPage(false, school, title); y = 60; }
            y += 26;
            text(W - M, y, "Fait le " + LocalDate.now().format(DateTimeFormatter.ofPattern("dd/MM/yyyy")), false, 10, INK, 'r');
            text(W - M, y + 16, "Le Chef d'établissement" , true, 10, NAVY, 'r');
            if (!head.isEmpty()) text(W - M, y + 56, head, false, 10, INK, 'r');
            rect(W - M - 150, y + 44, 150, 0.8, MUT);
            if (sigRgb != null) {
                double bw = 120, bh = 34, sc = Math.min(bw / sigW, bh / sigH), dw = sigW * sc, dh = sigH * sc;
                pg.append("q ").append(n(dw)).append(" 0 0 ").append(n(dh)).append(' ').append(n(W - M - 75 - dw / 2)).append(' ').append(n(H - (y + 43) )).append(" cm /Im2 Do Q\n");
            }
        }
        // ---- pieds de page
        String who = "Généré le " + LocalDate.now().format(DateTimeFormatter.ofPattern("dd/MM/yyyy")) + " · Examens Blancs";
        for (int i = 0; i < pages.size(); i++) {
            pg = pages.get(i);
            rect(M, H - 34, W - 2 * M, 0.8, GOLD);
            text(M, H - 20, who, false, 8.5, MUT, 'l');
            text(W - M, H - 20, "Page " + (i + 1) + " / " + pages.size(), false, 8.5, MUT, 'r');
        }
    }

    private static Double parse(String s) { try { return Double.parseDouble(s.replace(',', '.').trim()); } catch (Exception e) { return 0.0; } }

    private void tableHead(List<?> cols, double[] cw, double y, double h) {
        rect(M, y, W - 2 * M, h, NAVY); rect(M, y + h - 2, W - 2 * M, 2, GOLD);
        double x = M;
        for (int c = 0; c < cols.size(); c++) {
            String a = str(map(cols.get(c)).get("a")), s = str(map(cols.get(c)).get("h"));
            char an = "c".equals(a) ? 'c' : "r".equals(a) ? 'r' : 'l';
            double ax = an == 'c' ? x + cw[c] / 2 : an == 'r' ? x + cw[c] - 8 : x + 8;
            text(ax, y + h / 2 + 3.2, fit(s, true, 9.5, cw[c] - 12), true, 9.5, 0xFFFFFF, an);
            x += cw[c];
        }
    }

    private double podium(List<?> pod, double y, double max, double pass) {
        double[] heights = {58, 44, 34}; int[] order = {1, 0, 2};
        double bw = 128, gap = 10, total = bw * 3 + gap * 2, x0 = (W - total) / 2, baseY = y + 128;
        rect(M, y - 4, W - 2 * M, 140, 0xF8FAFD);
        text(W / 2, y + 12, "PODIUM", true, 9, MUT, 'c');
        for (int slot = 0; slot < 3; slot++) {
            int i = order[slot]; if (i >= pod.size()) continue;
            Map<?, ?> p = map(pod.get(i)); double x = x0 + slot * (bw + gap), h = heights[i];
            rect(x, baseY - h, bw, h, MEDAL[i]);
            rect(x, baseY - h, bw, 4, lerp(MEDAL[i], 0xFFFFFF, 0.45));
            text(x + bw / 2, baseY - h / 2 + 11, str(p.get("r")), true, 30, 0xFFFFFF, 'c');
            double cy = baseY - h - 56;
            circle(x + bw / 2, cy + 12, 9, MEDAL[i]);
            text(x + bw / 2, cy + 15.5, String.valueOf(i + 1), true, 10, 0xFFFFFF, 'c');
            text(x + bw / 2, cy + 34, fit(str(p.get("n")), true, 10.5, bw - 8), true, 10.5, NAVY, 'c');
            Object av = p.get("v");
            text(x + bw / 2, cy + 47, str(p.get("a")), true, 11, av instanceof Number nn && nn.doubleValue() >= pass ? OK : KO, 'c');
        }
        return y + 148;
    }

    // ------------------------------------------------------------------ écriture du fichier

    private byte[] write() throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        List<Integer> off = new ArrayList<>();
        out.write("%PDF-1.4\n%âãÏÓ\n".getBytes(java.nio.charset.StandardCharsets.ISO_8859_1));
        int np = pages.size();
        int firstPage = 7;
        StringBuilder kids = new StringBuilder();
        for (int i = 0; i < np; i++) kids.append(firstPage + 2 * i).append(" 0 R ");
        obj(out, off, 1, "<< /Type /Catalog /Pages 2 0 R >>");
        obj(out, off, 2, "<< /Type /Pages /Kids [" + kids + "] /Count " + np + " >>");
        obj(out, off, 3, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
        obj(out, off, 4, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
        if (logoRgb != null) {
            byte[] z = deflate(logoRgb);
            stream(out, off, 5, "<< /Type /XObject /Subtype /Image /Width " + logoW + " /Height " + logoH + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length " + z.length + " >>", z);
        } else obj(out, off, 5, "null");
        if (sigRgb != null) {
            byte[] z = deflate(sigRgb);
            stream(out, off, 6, "<< /Type /XObject /Subtype /Image /Width " + sigW + " /Height " + sigH + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length " + z.length + " >>", z);
        } else obj(out, off, 6, "null");
        String res = "/Resources << /Font << /F1 3 0 R /F2 4 0 R >>" + ((logoRgb != null || sigRgb != null) ? " /XObject << " + (logoRgb != null ? "/Im1 5 0 R " : "") + (sigRgb != null ? "/Im2 6 0 R " : "") + ">>" : "") + " >>";
        for (int i = 0; i < np; i++) {
            obj(out, off, firstPage + 2 * i, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + n(W) + " " + n(H) + "] " + res + " /Contents " + (firstPage + 2 * i + 1) + " 0 R >>");
            byte[] z = deflate(pages.get(i).toString().getBytes(java.nio.charset.StandardCharsets.ISO_8859_1));
            stream(out, off, firstPage + 2 * i + 1, "<< /Filter /FlateDecode /Length " + z.length + " >>", z);
        }
        int xref = out.size(), count = off.size() + 1;
        StringBuilder x = new StringBuilder("xref\n0 " + count + "\n0000000000 65535 f \n");
        for (int o : off) x.append(String.format(Locale.ROOT, "%010d 00000 n \n", o));
        x.append("trailer\n<< /Size ").append(count).append(" /Root 1 0 R /Info << /Producer (Examens Blancs) >> >>\nstartxref\n").append(xref).append("\n%%EOF\n");
        out.write(x.toString().getBytes(java.nio.charset.StandardCharsets.ISO_8859_1));
        return out.toByteArray();
    }

    private static void obj(ByteArrayOutputStream out, List<Integer> off, int id, String body) throws IOException {
        off.add(out.size());
        out.write((id + " 0 obj\n" + body + "\nendobj\n").getBytes(java.nio.charset.StandardCharsets.ISO_8859_1));
    }

    private static void stream(ByteArrayOutputStream out, List<Integer> off, int id, String dict, byte[] data) throws IOException {
        off.add(out.size());
        out.write((id + " 0 obj\n" + dict + "\nstream\n").getBytes(java.nio.charset.StandardCharsets.ISO_8859_1));
        out.write(data);
        out.write("\nendstream\nendobj\n".getBytes(java.nio.charset.StandardCharsets.ISO_8859_1));
    }

    private static byte[] deflate(byte[] in) {
        Deflater d = new Deflater(6); d.setInput(in); d.finish();
        ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] buf = new byte[8192];
        while (!d.finished()) o.write(buf, 0, d.deflate(buf));
        d.end();
        return o.toByteArray();
    }
}
