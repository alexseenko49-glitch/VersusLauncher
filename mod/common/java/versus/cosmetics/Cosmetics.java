package versus.cosmetics;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.fabricmc.loader.api.FabricLoader;

import java.io.InputStreamReader;
import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Общая логика для всех версий Minecraft: читает фигуры и выбор игрока, считает анимацию.
 * Ничего не отправляет по сети — косметика существует только на экране владельца.
 */
public final class Cosmetics {
    /** Куда рисовать: у каждой версии игры своя реализация. */
    public interface Sink {
        void vertex(float x, float y, float z, float nx, float ny, float nz, int rgb, boolean glow);
    }

    /** Положение части тела: сдвиг в пикселях модели и повороты. */
    public static final class Bone {
        final float x, y, z, xRot, yRot, zRot;

        public Bone(float x, float y, float z, float xRot, float yRot, float zRot) {
            this.x = x; this.y = y; this.z = z;
            this.xRot = xRot; this.yRot = yRot; this.zRot = zRot;
        }
    }

    private static final class Box {
        final float[] p = new float[6];
        int rgb;
        int faces;
        boolean glow;
    }

    private static final class Part {
        String attach;
        final List<float[]> ops = new ArrayList<>();
        final List<Box> boxes = new ArrayList<>();
    }

    private static final class Item {
        String slot;
        final List<Part> parts = new ArrayList<>();
    }

    private static final Path CONFIG = FabricLoader.getInstance().getConfigDir().resolve("versuslauncher-cosmetics.json");
    private static final long START = System.nanoTime();
    private static Map<String, Item> catalog;
    private static List<Item> active = new ArrayList<>();
    private static long checked;
    private static long stamp = -1;

    // Углы граней: индексы координат (0..2 — минимум, 3..5 — максимум).
    private static final int[][] FACES = {
        {0, 1, 2, 0, 1, 5, 0, 4, 5, 0, 4, 2}, {3, 1, 5, 3, 1, 2, 3, 4, 2, 3, 4, 5},
        {0, 1, 2, 3, 1, 2, 3, 1, 5, 0, 1, 5}, {0, 4, 5, 3, 4, 5, 3, 4, 2, 0, 4, 2},
        {3, 1, 2, 0, 1, 2, 0, 4, 2, 3, 4, 2}, {0, 1, 5, 3, 1, 5, 3, 4, 5, 0, 4, 5},
    };
    private static final float[][] NORMALS = {{-1, 0, 0}, {1, 0, 0}, {0, -1, 0}, {0, 1, 0}, {0, 0, -1}, {0, 0, 1}};

    private Cosmetics() {
    }

    /** Есть ли что рисовать. Раз в секунду перечитывает выбор, чтобы менять косметику прямо во время игры. */
    public static boolean ready() {
        long now = System.currentTimeMillis();
        if (now - checked > 1000) {
            checked = now;
            try {
                long m = Files.exists(CONFIG) ? Files.getLastModifiedTime(CONFIG).toMillis() : 0;
                if (m != stamp) {
                    stamp = m;
                    active = m == 0 ? new ArrayList<>() : load();
                }
            } catch (Exception e) {
                // Файл мог быть прочитан в момент записи: попробуем ещё раз через секунду.
                stamp = -1;
                System.err.println("[VersusCosmetics] " + e);
            }
        }
        return !active.isEmpty();
    }

    private static List<Item> load() throws Exception {
        if (catalog == null) catalog = readCatalog();
        List<Item> out = new ArrayList<>();
        try (Reader r = Files.newBufferedReader(CONFIG, StandardCharsets.UTF_8)) {
            JsonObject o = parse(r);
            if (!o.get("enabled").getAsBoolean()) return out;
            for (JsonElement e : o.getAsJsonArray("items")) {
                Item i = catalog.get(e.getAsString());
                if (i != null) out.add(i);
            }
        }
        System.out.println("[VersusCosmetics] active: " + out.size());
        return out;
    }

    @SuppressWarnings("deprecation") // новый parseReader появился только в Gson из 1.18
    private static JsonObject parse(Reader r) {
        return new JsonParser().parse(r).getAsJsonObject();
    }

    private static Map<String, Item> readCatalog() throws Exception {
        Map<String, Item> map = new HashMap<>();
        try (Reader r = new InputStreamReader(Cosmetics.class.getResourceAsStream("/versus/cosmetics.json"), StandardCharsets.UTF_8)) {
            for (JsonElement e : parse(r).getAsJsonArray("items")) {
                JsonObject o = e.getAsJsonObject();
                Item item = new Item();
                item.slot = o.get("slot").getAsString();
                for (JsonElement pe : o.getAsJsonArray("parts")) {
                    JsonObject po = pe.getAsJsonObject();
                    Part part = new Part();
                    part.attach = po.get("attach").getAsString();
                    for (JsonElement op : po.getAsJsonArray("ops")) part.ops.add(floats(op.getAsJsonArray()));
                    for (JsonElement be : po.getAsJsonArray("boxes")) {
                        JsonArray a = be.getAsJsonArray();
                        Box b = new Box();
                        for (int i = 0; i < 6; i++) b.p[i] = a.get(i).getAsFloat();
                        b.rgb = a.get(6).getAsInt();
                        b.faces = a.get(7).getAsInt();
                        b.glow = a.get(8).getAsInt() != 0;
                        part.boxes.add(b);
                    }
                    item.parts.add(part);
                }
                map.put(o.get("id").getAsString(), item);
            }
        }
        return map;
    }

    private static float[] floats(JsonArray a) {
        float[] f = new float[a.size()];
        for (int i = 0; i < f.length; i++) f[i] = a.get(i).getAsFloat();
        return f;
    }

    /** @param hideBack на игроке элитры — вещи на спине не рисуем, чтобы не пересекались */
    public static void draw(Sink sink, Bone body, Bone head, boolean hideBack) {
        double t = (System.nanoTime() - START) / 1e9;
        float[] c = new float[3];
        for (Item item : active) {
            if (hideBack && item.slot.equals("back")) continue;
            for (Part part : item.parts) {
                float[] m = {1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0};
                Bone b = part.attach.equals("body") ? body : part.attach.equals("head") ? head : null;
                if (b != null) {
                    translate(m, b.x, b.y, b.z);
                    rotate(m, 2, b.zRot);
                    rotate(m, 1, b.yRot);
                    rotate(m, 0, b.xRot);
                }
                for (float[] op : part.ops) apply(m, op, t);
                for (Box box : part.boxes) {
                    for (int f = 0; f < 6; f++) {
                        if ((box.faces & 1 << f) == 0) continue;
                        float[] n = NORMALS[f];
                        float nx = m[0] * n[0] + m[1] * n[1] + m[2] * n[2];
                        float ny = m[4] * n[0] + m[5] * n[1] + m[6] * n[2];
                        float nz = m[8] * n[0] + m[9] * n[1] + m[10] * n[2];
                        float len = (float) Math.sqrt(nx * nx + ny * ny + nz * nz);
                        if (len < 1e-6f) continue;
                        for (int v = 0; v < 4; v++) {
                            for (int k = 0; k < 3; k++) c[k] = box.p[FACES[f][v * 3 + k]];
                            sink.vertex((m[0] * c[0] + m[1] * c[1] + m[2] * c[2] + m[3]) / 16f,
                                (m[4] * c[0] + m[5] * c[1] + m[6] * c[2] + m[7]) / 16f,
                                (m[8] * c[0] + m[9] * c[1] + m[10] * c[2] + m[11]) / 16f,
                                nx / len, ny / len, nz / len, box.rgb, box.glow);
                        }
                    }
                }
            }
        }
    }

    /** op: [тип 0-сдвиг 1-поворот 2-масштаб, ось, база, амплитуда, скорость, фаза, вращение в секунду] */
    private static void apply(float[] m, float[] op, double t) {
        float v = (float) (op[2] + op[3] * Math.sin(op[4] * t + op[5]) + (op[6] * t) % (Math.PI * 2));
        int axis = (int) op[1];
        if (op[0] == 0) translate(m, axis == 0 ? v : 0, axis == 1 ? v : 0, axis == 2 ? v : 0);
        else if (op[0] == 1) rotate(m, axis, v);
        else for (int r = 0; r < 12; r += 4) for (int k = 0; k < 3; k++) m[r + k] *= axis == 3 || axis == k ? v : 1;
    }

    private static void translate(float[] m, float x, float y, float z) {
        for (int r = 0; r < 12; r += 4) m[r + 3] += m[r] * x + m[r + 1] * y + m[r + 2] * z;
    }

    private static void rotate(float[] m, int axis, float a) {
        if (a == 0) return;
        float s = (float) Math.sin(a);
        float c = (float) Math.cos(a);
        int i = (axis + 1) % 3;
        int j = (axis + 2) % 3;
        for (int r = 0; r < 12; r += 4) {
            float p = m[r + i];
            float q = m[r + j];
            m[r + i] = p * c + q * s;
            m[r + j] = q * c - p * s;
        }
    }
}
