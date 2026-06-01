import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import healthRouter from "./health";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import { db } from "@workspace/db";
import {
  menuItemsTable, categoriesTable, tablesTable, waiterCallsTable, settingsTable,
} from "@workspace/db/schema";
import { eq, sql } from "drizzle-orm";

/* ── In-memory cache (menu & categories change rarely) ── */
const cache: Record<string, { data: unknown; ts: number }> = {};
const CACHE_TTL = 30_000;

function cached<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const hit = cache[key];
  if (hit && Date.now() - hit.ts < CACHE_TTL) return Promise.resolve(hit.data as T);
  return fetcher().then(data => { cache[key] = { data, ts: Date.now() }; return data; });
}

function bustCache(...keys: string[]) { for (const k of keys) delete cache[k]; }

/* ── Image upload storage ── */
const imagesDir = path.resolve(process.cwd(), "artifacts/restoran-menu/public/images");
fs.mkdirSync(imagesDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, imagesDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || ".png";
    cb(null, `upload-${Date.now()}${ext}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith("image/")) cb(null, true);
    else cb(new Error("Only image files allowed"));
  },
});

const router: IRouter = Router();
router.use(healthRouter);

const generateToken = (role: string) => {
  const exp = Date.now() + 24 * 60 * 60 * 1000;
  return Buffer.from(JSON.stringify({ role, exp })).toString("base64");
};

const verifyToken = (token: string) => {
  try {
    const payload = JSON.parse(Buffer.from(token, "base64").toString("utf-8"));
    if (payload.exp < Date.now()) return null;
    return payload;
  } catch { return null; }
};

const authMiddleware = (roles: string[]) => (req: Request, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) { res.status(401).json({ error: "Unauthorized" }); return; }
  const payload = verifyToken(authHeader.split(" ")[1]);
  if (!payload || !roles.includes(payload.role)) { res.status(403).json({ error: "Forbidden" }); return; }
  (req as any).user = payload;
  next();
};

/* ── Upload ── */
router.post("/upload", authMiddleware(["admin"]), upload.single("image"), (req, res) => {
  if (!req.file) { res.status(400).json({ error: "No file provided" }); return; }
  res.json({ url: `/images/${req.file.filename}` });
});

/* ── Auth ── */
router.post("/auth/login", (req, res) => {
  const { role, pin } = req.body;
  if (role === "waiter" && pin === "1234") res.json({ token: generateToken("waiter"), role: "waiter" });
  else if (role === "admin" && pin === "9999") res.json({ token: generateToken("admin"), role: "admin" });
  else res.status(401).json({ error: "Invalid PIN" });
});

/* ── Tables ── */
router.get("/tables", async (_req, res) => {
  const tables = await db.select().from(tablesTable).orderBy(tablesTable.number);
  res.json(tables.map(t => ({ ...t, activeOrderCount: 0 })));
});

router.post("/tables", authMiddleware(["admin"]), async (req, res) => {
  const { location } = req.body;
  const existing = await db.select().from(tablesTable);
  const nextNumber = existing.length > 0 ? Math.max(...existing.map(t => t.number)) + 1 : 1;
  const [row] = await db.insert(tablesTable).values({
    id: nextNumber.toString(),
    number: nextNumber,
    location: location || "İç Salon",
    status: "available",
  }).returning();
  res.status(201).json({ ...row, activeOrderCount: 0 });
});

router.put("/tables/:id", authMiddleware(["admin"]), async (req, res) => {
  const { location, status } = req.body;
  const [row] = await db.update(tablesTable)
    .set({ ...(location !== undefined && { location }), ...(status !== undefined && { status }) })
    .where(eq(tablesTable.id, req.params.id))
    .returning();
  if (!row) { res.status(404).json({ error: "Table not found" }); return; }
  res.json({ ...row, activeOrderCount: 0 });
});

router.delete("/tables/:id", authMiddleware(["admin"]), async (req, res) => {
  const result = await db.delete(tablesTable).where(eq(tablesTable.id, req.params.id)).returning();
  if (!result.length) { res.status(404).json({ error: "Table not found" }); return; }
  res.status(204).send();
});

router.get("/tables/:id", async (req, res) => {
  const [table] = await db.select().from(tablesTable).where(eq(tablesTable.id, req.params.id));
  if (!table) { res.status(404).json({ error: "Table not found" }); return; }
  res.json({ ...table, activeOrderCount: 0, activeOrders: [] });
});

/* ── Menu ── */
router.get("/menu", async (req, res) => {
  const showHidden = req.query.showHidden === "1";
  const key = showHidden ? "menu:all" : "menu:visible";
  const items = await cached(key, () => db.select().from(menuItemsTable));
  res.set("Cache-Control", "public, max-age=30, stale-while-revalidate=300");
  res.json(showHidden ? items : items.filter(m => !m.hidden));
});

router.post("/menu", authMiddleware(["admin"]), async (req, res) => {
  const body = req.body;
  const id = body.id || Math.random().toString(36).substr(2, 9);
  const [row] = await db.insert(menuItemsTable).values({ ...body, id }).returning();
  bustCache("menu:all", "menu:visible");
  res.status(201).json(row);
});

router.put("/menu/:id", authMiddleware(["admin"]), async (req, res) => {
  const [row] = await db.update(menuItemsTable)
    .set({ ...req.body, id: req.params.id })
    .where(eq(menuItemsTable.id, req.params.id))
    .returning();
  if (!row) { res.status(404).json({ error: "Menu item not found" }); return; }
  bustCache("menu:all", "menu:visible");
  res.json(row);
});

router.patch("/menu/:id", authMiddleware(["admin"]), async (req, res) => {
  const [row] = await db.update(menuItemsTable)
    .set(req.body)
    .where(eq(menuItemsTable.id, req.params.id))
    .returning();
  if (!row) { res.status(404).json({ error: "Menu item not found" }); return; }
  bustCache("menu:all", "menu:visible");
  res.json(row);
});

router.delete("/menu/:id", authMiddleware(["admin"]), async (req, res) => {
  const result = await db.delete(menuItemsTable).where(eq(menuItemsTable.id, req.params.id)).returning();
  if (!result.length) { res.status(404).json({ error: "Menu item not found" }); return; }
  bustCache("menu:all", "menu:visible");
  res.status(204).send();
});

/* ── Categories ── */
router.get("/categories", async (_req, res) => {
  const cats = await cached("categories", () => db.select().from(categoriesTable));
  res.set("Cache-Control", "public, max-age=60, stale-while-revalidate=600");
  res.json(cats.filter(c => c.id !== "all").sort((a, b) => a.order - b.order));
});

router.post("/categories", authMiddleware(["admin"]), async (req, res) => {
  const { id, name, order } = req.body;
  if (!id || !name?.tr) { res.status(400).json({ error: "id and name.tr are required" }); return; }
  const all = await db.select().from(categoriesTable);
  if (all.some(c => c.id === id)) { res.status(409).json({ error: "Category id already exists" }); return; }
  const [row] = await db.insert(categoriesTable).values({ id, name, order: order ?? all.length }).returning();
  bustCache("categories");
  res.status(201).json(row);
});

router.put("/categories/:id", authMiddleware(["admin"]), async (req, res) => {
  const [row] = await db.update(categoriesTable)
    .set({ ...req.body, id: req.params.id })
    .where(eq(categoriesTable.id, req.params.id))
    .returning();
  if (!row) { res.status(404).json({ error: "Category not found" }); return; }
  bustCache("categories");
  res.json(row);
});

router.delete("/categories/:id", authMiddleware(["admin"]), async (req, res) => {
  const result = await db.delete(categoriesTable).where(eq(categoriesTable.id, req.params.id)).returning();
  if (!result.length) { res.status(404).json({ error: "Category not found" }); return; }
  bustCache("categories");
  res.status(204).send();
});

/* ── Waiter Calls ── */
router.post("/waiter-call", async (req, res) => {
  const { tableId } = req.body;
  if (!tableId) { res.status(400).json({ error: "tableId is required" }); return; }
  await db.insert(waiterCallsTable)
    .values({ tableId, createdAt: new Date(), count: 1 })
    .onConflictDoUpdate({
      target: waiterCallsTable.tableId,
      set: { count: sql`${waiterCallsTable.count} + 1`, createdAt: new Date() },
    });
  res.status(201).json({ success: true });
});

router.get("/waiter-calls", async (_req, res) => {
  const TWO_MINUTES = 2 * 60 * 1000;
  const cutoff = new Date(Date.now() - TWO_MINUTES);
  const calls = await db.select().from(waiterCallsTable);
  const active = calls.filter(c => new Date(c.createdAt) >= cutoff);
  const stale = calls.filter(c => new Date(c.createdAt) < cutoff);
  if (stale.length > 0) {
    for (const c of stale) {
      await db.delete(waiterCallsTable).where(eq(waiterCallsTable.tableId, c.tableId));
    }
  }
  res.json(active);
});

router.delete("/waiter-calls/:tableId", async (req, res) => {
  const result = await db.delete(waiterCallsTable)
    .where(eq(waiterCallsTable.tableId, req.params.tableId))
    .returning();
  if (!result.length) { res.status(404).json({ error: "Call not found" }); return; }
  res.status(204).send();
});

/* ── Settings ── */
router.get("/settings", async (_req, res) => {
  const rows = await db.select().from(settingsTable);
  const map: Record<string, string | null> = {};
  for (const r of rows) map[r.key] = r.value ?? null;
  res.json({ logo: map.logo ?? null, restaurantName: map.restaurantName ?? "AL-RISALA" });
});

router.put("/settings", authMiddleware(["admin"]), async (req, res) => {
  const { logo, restaurantName } = req.body;
  if (logo !== undefined) {
    await db.insert(settingsTable).values({ key: "logo", value: logo })
      .onConflictDoUpdate({ target: settingsTable.key, set: { value: logo } });
  }
  if (restaurantName !== undefined) {
    await db.insert(settingsTable).values({ key: "restaurantName", value: restaurantName })
      .onConflictDoUpdate({ target: settingsTable.key, set: { value: restaurantName } });
  }
  const rows = await db.select().from(settingsTable);
  const map: Record<string, string | null> = {};
  for (const r of rows) map[r.key] = r.value ?? null;
  res.json({ logo: map.logo ?? null, restaurantName: map.restaurantName ?? "AL-RISALA" });
});

/* ── QR ── */
router.get("/qr", async (req, res) => {
  const origin = req.headers.origin || `https://${req.headers.host}` || "";
  const tables = await db.select().from(tablesTable).orderBy(tablesTable.number);
  res.json(tables.map(t => ({
    tableId: t.id,
    tableNumber: t.number,
    url: `${origin}/masa/${t.id}`,
  })));
});

/* ── Bundle (menu + categories + settings in one request) ── */
router.get("/bundle", async (_req, res) => {
  const [menuItems, cats, settingRows] = await Promise.all([
    cached("menu:visible", () => db.select().from(menuItemsTable)),
    cached("categories",   () => db.select().from(categoriesTable)),
    cached("settings",     () => db.select().from(settingsTable)),
  ]);
  const settingsMap: Record<string, string | null> = {};
  for (const r of settingRows as { key: string; value: string | null }[]) settingsMap[r.key] = r.value ?? null;
  res.set("Cache-Control", "public, max-age=30, stale-while-revalidate=300");
  res.json({
    menu:       (menuItems as { hidden?: boolean }[]).filter((m) => !m.hidden),
    categories: (cats as { id: string; order: number }[]).filter(c => c.id !== "all").sort((a, b) => a.order - b.order),
    settings:   { logo: settingsMap.logo ?? null, restaurantName: settingsMap.restaurantName ?? "AL-RISALA" },
  });
});

export default router;
