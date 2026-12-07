package app.examens;

import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

/** Lecture et écriture de fichiers .xlsx et lecture de .csv, uniquement avec le JDK. */
public final class Xlsx {
    private Xlsx() { }

    // ------------------------------------------------------------------ écriture

    public static byte[] write(String sheetName, List<List<Object>> rows) throws IOException {
        String name = sheetName == null || sheetName.isBlank() ? "Feuille1" : sheetName.replaceAll("[\\\\/?*\\[\\]:]", " ").trim();
        if (name.length() > 31) name = name.substring(0, 31);
        if (name.isEmpty()) name = "Feuille1";

        int cols = 0;
        for (List<Object> r : rows) cols = Math.max(cols, r.size());
        double[] width = new double[cols];
        Arrays.fill(width, 8);
        for (List<Object> r : rows)
            for (int c = 0; c < r.size(); c++) {
                Object v = r.get(c);
                int len = v == null ? 0 : (v instanceof Number ? 8 : v.toString().length());
                width[c] = Math.max(width[c], Math.min(60, len + 3));
            }

        StringBuilder sh = new StringBuilder();
        sh.append("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>")
          .append("<worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\">")
          .append("<sheetViews><sheetView workbookViewId=\"0\"><pane ySplit=\"1\" topLeftCell=\"A2\" activePane=\"bottomLeft\" state=\"frozen\"/></sheetView></sheetViews>");
        if (cols > 0) {
            sh.append("<cols>");
            for (int c = 0; c < cols; c++)
                sh.append("<col min=\"").append(c + 1).append("\" max=\"").append(c + 1)
                  .append("\" width=\"").append(width[c]).append("\" customWidth=\"1\"/>");
            sh.append("</cols>");
        }
        sh.append("<sheetData>");
        for (int r = 0; r < rows.size(); r++) {
            sh.append("<row r=\"").append(r + 1).append("\">");
            List<Object> row = rows.get(r);
            for (int c = 0; c < row.size(); c++) {
                Object v = row.get(c);
                String ref = colName(c) + (r + 1);
                String style = r == 0 ? " s=\"1\"" : "";
                if (v == null || (v instanceof String s0 && s0.isEmpty())) {
                    if (r == 0) sh.append("<c r=\"").append(ref).append("\"").append(style).append("/>");
                } else if (v instanceof Number n) {
                    double d = n.doubleValue();
                    sh.append("<c r=\"").append(ref).append("\"").append(style).append("><v>")
                      .append(d == Math.rint(d) && Math.abs(d) < 1e15 ? String.valueOf((long) d) : String.valueOf(d))
                      .append("</v></c>");
                } else {
                    sh.append("<c r=\"").append(ref).append("\"").append(style).append(" t=\"inlineStr\"><is><t xml:space=\"preserve\">")
                      .append(xml(v.toString())).append("</t></is></c>");
                }
            }
            sh.append("</row>");
        }
        sh.append("</sheetData></worksheet>");

        String styles = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>"
            + "<styleSheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\">"
            + "<fonts count=\"2\"><font><sz val=\"11\"/><name val=\"Calibri\"/></font>"
            + "<font><b/><sz val=\"11\"/><color rgb=\"FFFFFFFF\"/><name val=\"Calibri\"/></font></fonts>"
            + "<fills count=\"3\"><fill><patternFill patternType=\"none\"/></fill><fill><patternFill patternType=\"gray125\"/></fill>"
            + "<fill><patternFill patternType=\"solid\"><fgColor rgb=\"FF4F46E5\"/><bgColor indexed=\"64\"/></patternFill></fill></fills>"
            + "<borders count=\"1\"><border><left/><right/><top/><bottom/><diagonal/></border></borders>"
            + "<cellStyleXfs count=\"1\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\"/></cellStyleXfs>"
            + "<cellXfs count=\"2\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\"/>"
            + "<xf numFmtId=\"0\" fontId=\"1\" fillId=\"2\" borderId=\"0\" xfId=\"0\" applyFont=\"1\" applyFill=\"1\"/></cellXfs>"
            + "<cellStyles count=\"1\"><cellStyle name=\"Normal\" xfId=\"0\" builtinId=\"0\"/></cellStyles></styleSheet>";

        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        try (ZipOutputStream z = new ZipOutputStream(bos, StandardCharsets.UTF_8)) {
            put(z, "[Content_Types].xml",
                "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>"
                + "<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\">"
                + "<Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/>"
                + "<Default Extension=\"xml\" ContentType=\"application/xml\"/>"
                + "<Override PartName=\"/xl/workbook.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml\"/>"
                + "<Override PartName=\"/xl/worksheets/sheet1.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/>"
                + "<Override PartName=\"/xl/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml\"/></Types>");
            put(z, "_rels/.rels",
                "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>"
                + "<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">"
                + "<Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"xl/workbook.xml\"/></Relationships>");
            put(z, "xl/workbook.xml",
                "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>"
                + "<workbook xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\">"
                + "<sheets><sheet name=\"" + xml(name) + "\" sheetId=\"1\" r:id=\"rId1\"/></sheets></workbook>");
            put(z, "xl/_rels/workbook.xml.rels",
                "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>"
                + "<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">"
                + "<Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet\" Target=\"worksheets/sheet1.xml\"/>"
                + "<Relationship Id=\"rId2\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles\" Target=\"styles.xml\"/></Relationships>");
            put(z, "xl/styles.xml", styles);
            put(z, "xl/worksheets/sheet1.xml", sh.toString());
        }
        return bos.toByteArray();
    }

    private static void put(ZipOutputStream z, String name, String content) throws IOException {
        z.putNextEntry(new ZipEntry(name));
        z.write(content.getBytes(StandardCharsets.UTF_8));
        z.closeEntry();
    }

    private static String colName(int c) {
        StringBuilder b = new StringBuilder();
        for (int n = c + 1; n > 0; n = (n - 1) / 26) b.insert(0, (char) ('A' + (n - 1) % 26));
        return b.toString();
    }

    /** Échappe le XML et retire les caractères interdits par la spécification. */
    private static String xml(String s) {
        StringBuilder b = new StringBuilder(s.length() + 8);
        for (int k = 0; k < s.length(); k++) {
            char c = s.charAt(k);
            if (c == '&') b.append("&amp;");
            else if (c == '<') b.append("&lt;");
            else if (c == '>') b.append("&gt;");
            else if (c == '"') b.append("&quot;");
            else if (c == '\t' || c == '\n' || c == '\r' || (c >= 0x20 && c != 0xFFFE && c != 0xFFFF)) b.append(c);
        }
        return b.toString();
    }

    // ------------------------------------------------------------------ lecture

    /** Lit un fichier importé (.xlsx, .csv, ou tableau HTML enregistré en .xls comme le font eSchool et beaucoup de logiciels) et renvoie ses lignes sous forme de texte. */
    public static List<List<String>> readTable(String filename, byte[] data) throws IOException {
        String f = filename == null ? "" : filename.toLowerCase(Locale.ROOT);
        if (data.length >= 4 && data[0] == 'P' && data[1] == 'K') return readXlsx(data);
        if (data.length >= 4 && (data[0] & 0xFF) == 0xD0 && (data[1] & 0xFF) == 0xCF && (data[2] & 0xFF) == 0x11 && (data[3] & 0xFF) == 0xE0)
            throw new IOException("Ce fichier est un ancien Excel (.xls binaire) : ouvrez-le dans Excel et enregistrez-le en .xlsx ou en .csv.");
        String head = new String(data, 0, Math.min(data.length, 4096), StandardCharsets.ISO_8859_1).toLowerCase(Locale.ROOT);
        if (head.contains("<table") || head.contains("<html") || head.contains("<!doctype") || (f.endsWith(".xls") && head.contains("<tr"))) {
            List<List<String>> t = readHtmlTable(data);
            if (t.isEmpty()) throw new IOException("Aucun tableau trouvé dans ce fichier. Enregistrez la liste en .xlsx ou en .csv.");
            return t;
        }
        if (f.endsWith(".xlsx") || f.endsWith(".xlsm")) return readXlsx(data);
        if (f.endsWith(".xls")) throw new IOException("Le format .xls (ancien Excel) n'est pas pris en charge : enregistrez le fichier en .xlsx ou en .csv.");
        return readCsv(data);
    }

    /** Lit le plus grand tableau d'un document HTML (<tr>/<td>/<th>). */
    public static List<List<String>> readHtmlTable(byte[] data) {
        String text = new String(data, StandardCharsets.UTF_8);
        if (text.indexOf('\uFFFD') >= 0) text = new String(data, java.nio.charset.Charset.forName("windows-1252"));
        text = text.replaceAll("(?is)<(script|style)[^>]*>.*?</\\1>", " ");
        java.util.regex.Matcher tm = java.util.regex.Pattern.compile("(?is)<table[^>]*>(.*?)</table>").matcher(text);
        List<List<String>> best = new ArrayList<>();
        List<String> chunks = new ArrayList<>();
        while (tm.find()) chunks.add(tm.group(1));
        if (chunks.isEmpty()) chunks.add(text);
        for (String chunk : chunks) {
            List<List<String>> rows = new ArrayList<>();
            java.util.regex.Matcher rm = java.util.regex.Pattern.compile("(?is)<tr[^>]*>(.*?)(?=</tr>|<tr[ >])").matcher(chunk);
            while (rm.find()) {
                List<String> row = new ArrayList<>();
                java.util.regex.Matcher cm = java.util.regex.Pattern.compile("(?is)<t[dh][^>]*>(.*?)(?=</t[dh]>|<t[dh][ >]|$)").matcher(rm.group(1));
                while (cm.find()) row.add(htmlText(cm.group(1)));
                if (row.stream().anyMatch(x -> !x.isBlank())) rows.add(row);
            }
            if (rows.size() > best.size()) best = rows;
        }
        return best;
    }

    private static String htmlText(String h) {
        String t = h.replaceAll("(?is)<br\\s*/?>", " ").replaceAll("(?s)<[^>]*>", "");
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("&(#x?[0-9a-fA-F]+|[a-zA-Z]+);").matcher(t);
        StringBuilder b = new StringBuilder();
        while (m.find()) {
            String e = m.group(1), r;
            try {
                if (e.startsWith("#x") || e.startsWith("#X")) r = new String(Character.toChars(Integer.parseInt(e.substring(2), 16)));
                else if (e.startsWith("#")) r = new String(Character.toChars(Integer.parseInt(e.substring(1))));
                else r = switch (e) { case "nbsp" -> " "; case "amp" -> "&"; case "lt" -> "<"; case "gt" -> ">"; case "quot" -> "\""; case "apos" -> "'";
                    case "eacute" -> "é"; case "egrave" -> "è"; case "ecirc" -> "ê"; case "euml" -> "ë"; case "agrave" -> "à"; case "acirc" -> "â"; case "ccedil" -> "ç";
                    case "icirc" -> "î"; case "iuml" -> "ï"; case "ocirc" -> "ô"; case "ugrave" -> "ù"; case "ucirc" -> "û"; case "Eacute" -> "É"; case "Egrave" -> "È"; case "Agrave" -> "À"; case "Ccedil" -> "Ç";
                    default -> m.group(); };
            } catch (RuntimeException x) { r = m.group(); }
            m.appendReplacement(b, java.util.regex.Matcher.quoteReplacement(r));
        }
        m.appendTail(b);
        return b.toString().replace('\u00A0', ' ').replaceAll("\\s+", " ").trim();
    }

    public static List<List<String>> readCsv(byte[] data) {
        String text = new String(data, StandardCharsets.UTF_8);
        if (text.startsWith("﻿")) text = text.substring(1);
        // Si ce n'est pas de l'UTF-8 valide (Excel français), on retombe sur Windows-1252.
        if (text.indexOf('�') >= 0) text = new String(data, java.nio.charset.Charset.forName("windows-1252"));
        int semi = 0, comma = 0, tab = 0;
        boolean inQ = false;
        for (int k = 0; k < text.length(); k++) {
            char c = text.charAt(k);
            if (c == '"') inQ = !inQ;
            else if (!inQ) {
                if (c == '\n') break;
                if (c == ';') semi++; else if (c == ',') comma++; else if (c == '\t') tab++;
            }
        }
        char sep = tab >= semi && tab >= comma && tab > 0 ? '\t' : (semi >= comma ? ';' : ',');
        List<List<String>> rows = new ArrayList<>();
        List<String> row = new ArrayList<>();
        StringBuilder cell = new StringBuilder();
        inQ = false;
        for (int k = 0; k < text.length(); k++) {
            char c = text.charAt(k);
            if (inQ) {
                if (c == '"') {
                    if (k + 1 < text.length() && text.charAt(k + 1) == '"') { cell.append('"'); k++; }
                    else inQ = false;
                } else cell.append(c);
            } else if (c == '"') inQ = true;
            else if (c == sep) { row.add(cell.toString()); cell.setLength(0); }
            else if (c == '\n' || c == '\r') {
                if (c == '\r' && k + 1 < text.length() && text.charAt(k + 1) == '\n') k++;
                row.add(cell.toString()); cell.setLength(0);
                if (!(row.size() == 1 && row.get(0).isBlank())) rows.add(row);
                row = new ArrayList<>();
            } else cell.append(c);
        }
        if (cell.length() > 0 || !row.isEmpty()) {
            row.add(cell.toString());
            if (!(row.size() == 1 && row.get(0).isBlank())) rows.add(row);
        }
        return rows;
    }

    public static List<List<String>> readXlsx(byte[] data) throws IOException {
        Map<String, byte[]> files = new HashMap<>();
        try (ZipInputStream z = new ZipInputStream(new ByteArrayInputStream(data))) {
            ZipEntry e;
            while ((e = z.getNextEntry()) != null) {
                String n = e.getName();
                if (n.equals("xl/sharedStrings.xml") || n.equals("xl/workbook.xml") || n.equals("xl/_rels/workbook.xml.rels")
                    || n.startsWith("xl/worksheets/")) {
                    files.put(n, z.readAllBytes());
                }
            }
        } catch (IOException e) {
            throw new IOException("Fichier Excel illisible (est-il bien au format .xlsx ?)");
        }
        String sheetPath = firstSheetPath(files);
        byte[] sheet = files.get(sheetPath);
        if (sheet == null) throw new IOException("Aucune feuille trouvée dans le fichier Excel");

        List<String> shared = new ArrayList<>();
        byte[] ss = files.get("xl/sharedStrings.xml");
        if (ss != null) {
            Document d = parse(ss);
            NodeList si = d.getElementsByTagName("si");
            for (int k = 0; k < si.getLength(); k++) shared.add(allText((Element) si.item(k)));
        }

        Document d = parse(sheet);
        NodeList rowsEl = d.getElementsByTagName("row");
        Map<Integer, List<String>> byIndex = new TreeMap<>();
        int auto = 0;
        for (int r = 0; r < rowsEl.getLength(); r++) {
            Element row = (Element) rowsEl.item(r);
            int ri = row.hasAttribute("r") ? Integer.parseInt(row.getAttribute("r")) - 1 : auto;
            auto = ri + 1;
            List<String> cells = new ArrayList<>();
            NodeList cs = row.getElementsByTagName("c");
            int next = 0;
            for (int k = 0; k < cs.getLength(); k++) {
                Element c = (Element) cs.item(k);
                int ci = c.hasAttribute("r") ? colIndex(c.getAttribute("r")) : next;
                while (cells.size() < ci) cells.add("");
                String t = c.getAttribute("t");
                String val;
                if ("inlineStr".equals(t)) val = allText(c);
                else {
                    String v = childText(c, "v");
                    if ("s".equals(t)) {
                        int idx = v.isEmpty() ? -1 : Integer.parseInt(v.trim());
                        val = idx >= 0 && idx < shared.size() ? shared.get(idx) : "";
                    } else if ("b".equals(t)) val = "1".equals(v.trim()) ? "VRAI" : "FAUX";
                    else val = tidyNumber(v);
                }
                if (ci < cells.size()) cells.set(ci, val); else cells.add(val);
                next = ci + 1;
            }
            byIndex.put(ri, cells);
        }
        List<List<String>> out = new ArrayList<>();
        for (List<String> r : byIndex.values()) {
            boolean empty = true;
            for (String s : r) if (!s.isBlank()) { empty = false; break; }
            if (!empty) out.add(r);
        }
        return out;
    }

    private static String tidyNumber(String v) {
        String s = v.trim();
        if (s.isEmpty()) return "";
        try {
            double d = Double.parseDouble(s);
            if (d == Math.rint(d) && Math.abs(d) < 1e15) return String.valueOf((long) d);
            // évite les artefacts binaires du type 12.300000000000001
            return new java.math.BigDecimal(d).round(new java.math.MathContext(12)).stripTrailingZeros().toPlainString();
        } catch (NumberFormatException e) { return s; }
    }

    private static String firstSheetPath(Map<String, byte[]> files) throws IOException {
        try {
            byte[] wb = files.get("xl/workbook.xml"), rels = files.get("xl/_rels/workbook.xml.rels");
            if (wb != null && rels != null) {
                NodeList sheets = parse(wb).getElementsByTagName("sheet");
                if (sheets.getLength() > 0) {
                    Element s = (Element) sheets.item(0);
                    String rid = s.getAttribute("r:id");
                    if (rid.isEmpty()) rid = s.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
                    NodeList rl = parse(rels).getElementsByTagName("Relationship");
                    for (int k = 0; k < rl.getLength(); k++) {
                        Element r = (Element) rl.item(k);
                        if (r.getAttribute("Id").equals(rid)) {
                            String t = r.getAttribute("Target");
                            return t.startsWith("/") ? t.substring(1) : "xl/" + t;
                        }
                    }
                }
            }
        } catch (RuntimeException ignored) { }
        return "xl/worksheets/sheet1.xml";
    }

    private static Document parse(byte[] xml) throws IOException {
        try {
            DocumentBuilderFactory f = DocumentBuilderFactory.newInstance();
            f.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            f.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            f.setNamespaceAware(false);
            DocumentBuilder b = f.newDocumentBuilder();
            try (InputStream in = new ByteArrayInputStream(xml)) { return b.parse(in); }
        } catch (Exception e) {
            throw new IOException("Fichier Excel illisible : " + e.getMessage());
        }
    }

    private static String allText(Element e) {
        StringBuilder b = new StringBuilder();
        NodeList ts = e.getElementsByTagName("t");
        for (int k = 0; k < ts.getLength(); k++) b.append(ts.item(k).getTextContent());
        return b.toString();
    }

    private static String childText(Element e, String tag) {
        for (Node n = e.getFirstChild(); n != null; n = n.getNextSibling())
            if (n instanceof Element c && c.getTagName().equals(tag)) return c.getTextContent();
        return "";
    }

    private static int colIndex(String ref) {
        int n = 0;
        for (int k = 0; k < ref.length(); k++) {
            char c = ref.charAt(k);
            if (c >= 'A' && c <= 'Z') n = n * 26 + (c - 'A' + 1);
            else if (c >= 'a' && c <= 'z') n = n * 26 + (c - 'a' + 1);
            else break;
        }
        return Math.max(0, n - 1);
    }
}
