package app.examens;

import java.awt.*;
import java.awt.geom.Ellipse2D;
import java.awt.geom.Path2D;
import java.awt.geom.RoundRectangle2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import javax.imageio.ImageIO;

/** Dessine l'icône de l'application (aucun fichier image nécessaire) et sait générer icon.png / icon.ico. */
public final class Icons {
    private Icons() { }

    public static BufferedImage draw(int size) {
        BufferedImage img = new BufferedImage(size, size, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = img.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        g.setRenderingHint(RenderingHints.KEY_STROKE_CONTROL, RenderingHints.VALUE_STROKE_PURE);
        double s = size / 256.0;
        g.scale(s, s);

        g.setPaint(new GradientPaint(0, 0, new Color(0x0B2447), 256, 256, new Color(0x1F4E9C)));
        g.fill(new RoundRectangle2D.Double(8, 8, 240, 240, 56, 56));
        g.setColor(new Color(0xD4A017));
        g.setStroke(new BasicStroke(5));
        g.draw(new RoundRectangle2D.Double(20, 20, 216, 216, 40, 40));

        // feuille d'examen
        g.setColor(new Color(0, 0, 0, 40));
        g.fill(new RoundRectangle2D.Double(60, 52, 136, 164, 18, 18));
        g.setColor(Color.WHITE);
        g.fill(new RoundRectangle2D.Double(56, 44, 136, 164, 18, 18));
        g.setColor(new Color(0xB8C4DC));
        for (int k = 0; k < 3; k++) g.fill(new RoundRectangle2D.Double(76, 70 + k * 26, k == 2 ? 60 : 96, 11, 6, 6));

        // pastille de validation
        g.setColor(new Color(0xD4A017));
        g.fill(new Ellipse2D.Double(122, 130, 90, 90));
        g.setColor(Color.WHITE);
        g.setStroke(new BasicStroke(13, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
        Path2D check = new Path2D.Double();
        check.moveTo(143, 176);
        check.lineTo(162, 195);
        check.lineTo(194, 156);
        g.draw(check);
        g.dispose();
        return img;
    }

    /** Génère icon.png (256 px) et icon.ico (16, 32, 48, 256 px) dans le dossier donné. */
    public static void main(String[] args) throws IOException {
        System.setProperty("java.awt.headless", "true");
        Path out = Paths.get(args.length > 0 ? args[0] : ".");
        Files.createDirectories(out);
        ImageIO.write(draw(256), "png", out.resolve("icon.png").toFile());
        int[] sizes = {16, 32, 48, 256};
        byte[][] pngs = new byte[sizes.length][];
        for (int k = 0; k < sizes.length; k++) {
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            ImageIO.write(draw(sizes[k]), "png", b);
            pngs[k] = b.toByteArray();
        }
        ByteArrayOutputStream ico = new ByteArrayOutputStream();
        DataOutputStream d = new DataOutputStream(ico);
        ByteBuffer head = ByteBuffer.allocate(6 + 16 * sizes.length).order(ByteOrder.LITTLE_ENDIAN);
        head.putShort((short) 0).putShort((short) 1).putShort((short) sizes.length);
        int offset = 6 + 16 * sizes.length;
        for (int k = 0; k < sizes.length; k++) {
            head.put((byte) (sizes[k] >= 256 ? 0 : sizes[k])).put((byte) (sizes[k] >= 256 ? 0 : sizes[k]));
            head.put((byte) 0).put((byte) 0).putShort((short) 1).putShort((short) 32);
            head.putInt(pngs[k].length).putInt(offset);
            offset += pngs[k].length;
        }
        d.write(head.array());
        for (byte[] p : pngs) d.write(p);
        Files.write(out.resolve("icon.ico"), ico.toByteArray());
        System.out.println("Icônes générées dans " + out.toAbsolutePath());
    }
}
