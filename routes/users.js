const express = require("express");
const bcrypt = require("bcryptjs");
const db = require("../database");
const { authenticateToken, requireRole } = require("../middleware/auth");

const router = express.Router();
router.use(authenticateToken);

// Current user's profile (OWNER and SALES_ASSOCIATE).
router.get("/me", (req, res) => {
  try {
    const user = db.prepare(`
      SELECT users.id, users.name, users.surname, users.fin,
             users.email, users.phone, users.role,
             stores.name AS store_name
      FROM users
      LEFT JOIN stores ON users.store_id = stores.id
      WHERE users.id = ?
    `).get(req.user.userId);

    if (!user) return res.status(404).json({ message: "User not found" });
    return res.json(user);
  } catch (error) {
    console.error("Get profile error:", error);
    return res.status(500).json({ message: "Failed to fetch user profile" });
  }
});

// All routes below this point are OWNER-only.
router.use(requireRole("OWNER"));

function getOwnerStoreId(userId) {
  const owner = db.prepare(`
    SELECT store_id FROM users WHERE id = ? AND role = 'OWNER'
  `).get(userId);
  return owner?.store_id ?? null;
}

// List Sales Associates for the authenticated owner's store.
// The response is intentionally shaped to match SalesAssociateResponse in Swift.
// TeamView can use:
// - response.count -> Sales Associates count
// - total_sales_this_month -> Team header total sales
// - today_sales -> each associate's Today's Sales
router.get("/", (req, res) => {
  try {
    const storeId = getOwnerStoreId(req.user.userId);
    if (!storeId) {
      return res.status(400).json({ message: "Owner store not found" });
    }

    const totalSales = db.prepare(`
      SELECT COALESCE(SUM(s.total_price), 0) AS total_sales
      FROM sales AS s
      JOIN users AS seller ON seller.id = s.sold_by
      WHERE seller.store_id = ?
        AND date(s.created_at, '+4 hours') >= date('now', '+4 hours', 'start of month')
    `).get(storeId);

    const salesAssociates = db.prepare(`
      SELECT
        u.id,
        u.name,
        u.surname,
        u.fin,
        u.email,
        u.phone,
        u.role,
        u.store_id,
        u.created_at,
        COALESCE((
          SELECT SUM(s.total_price)
          FROM sales AS s
          WHERE s.sold_by = u.id
            AND date(s.created_at, '+4 hours') = date('now', '+4 hours')
        ), 0) AS today_sales
      FROM users AS u
      WHERE u.store_id = ?
        AND u.role = 'SALES_ASSOCIATE'
      ORDER BY u.id DESC
    `).all(storeId);

    return res.json(salesAssociates.map(associate => ({
      id: associate.id,
      name: associate.name,
      surname: associate.surname,
      fin: associate.fin,
      email: associate.email,
      phone: associate.phone,
      role: associate.role,
      store_id: associate.store_id,
      created_at: associate.created_at,
      today_sales: Number(associate.today_sales),
      total_sales_this_month: Number(totalSales.total_sales)
    })));
  } catch (error) {
    console.error("Get sales associates error:", error);
    return res.status(500).json({ message: "Failed to fetch sales associates" });
  }
});

// Create a Sales Associate in the current owner's store.
router.post("/sales-associate", async (req, res) => {
  try {
    const body = req.body ?? {};
    // Accept both Swift snake_case keys and legacy API keys.
    const name = String(body.first_name ?? body.name ?? "").trim();
    const surname = String(body.last_name ?? body.surname ?? "").trim();
    const fin = String(body.fin ?? "").trim().toUpperCase();
    const email = String(body.email ?? "").trim().toLowerCase();
    const phone = String(body.phone ?? "").trim();
    const password = typeof body.password === "string" ? body.password : "";

    if (!name || !surname || !fin || !email || !phone || !password) {
      return res.status(400).json({ message: "All fields are required" });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ message: "A valid email is required" });
    }
    if (password.length < 6) {
      return res.status(400).json({ message: "Password must contain at least 6 characters" });
    }
    if (!/^[A-Z0-9]{5,12}$/.test(fin)) {
      return res.status(400).json({ message: "FIN must contain 5 to 12 letters or digits" });
    }

    const storeId = getOwnerStoreId(req.user.userId);
    if (!storeId) return res.status(400).json({ message: "Owner store not found" });

    const existing = db.prepare(`
      SELECT id FROM users WHERE email = ? OR fin = ? LIMIT 1
    `).get(email, fin);
    if (existing) {
      return res.status(409).json({ message: "Email or FIN is already registered" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const result = db.prepare(`
      INSERT INTO users (name, surname, fin, email, phone, password, role, store_id)
      VALUES (?, ?, ?, ?, ?, ?, 'SALES_ASSOCIATE', ?)
    `).run(name, surname, fin, email, phone, hashedPassword, storeId);

    const salesAssociate = db.prepare(`
      SELECT id, name, surname, fin, email, phone, role, store_id, created_at
      FROM users WHERE id = ? AND store_id = ?
    `).get(result.lastInsertRowid, storeId);

    // Keep the create response compatible with the same
    // SalesAssociateResponse model used by TeamView.
    return res.status(201).json({
      id: salesAssociate.id,
      name: salesAssociate.name,
      surname: salesAssociate.surname,
      fin: salesAssociate.fin,
      email: salesAssociate.email,
      phone: salesAssociate.phone,
      role: salesAssociate.role,
      store_id: salesAssociate.store_id,
      created_at: salesAssociate.created_at,
      today_sales: 0,
      total_sales_this_month: Number(db.prepare(`
        SELECT COALESCE(SUM(s.total_price), 0) AS total_sales
        FROM sales AS s
        JOIN users AS seller ON seller.id = s.sold_by
        WHERE seller.store_id = ?
          AND date(s.created_at, '+4 hours') >= date('now', '+4 hours', 'start of month')
      `).get(storeId).total_sales)
    });
  } catch (error) {
    console.error("Create sales associate error:", error);
    if (String(error.message).includes("UNIQUE constraint failed")) {
      return res.status(409).json({ message: "Email or FIN is already registered" });
    }
    return res.status(500).json({ message: "Sales associate creation failed" });
  }
});

// Get one Sales Associate with profile, sales overview, history, recent sales and products.
// OWNER can view only associates belonging to the owner's store.
router.get("/sales-associate/:id", (req, res) => {
  try {
    const associateId = Number(req.params.id);
    if (!Number.isInteger(associateId) || associateId <= 0) {
      return res.status(400).json({ message: "Invalid sales associate id" });
    }

    const storeId = getOwnerStoreId(req.user.userId);
    if (!storeId) {
      return res.status(400).json({ message: "Owner store not found" });
    }

    const associate = db.prepare(`
      SELECT
        id,
        name,
        surname,
        fin,
        email,
        phone,
        role,
        store_id,
        created_at
      FROM users
      WHERE id = ?
        AND role = 'SALES_ASSOCIATE'
        AND store_id = ?
    `).get(associateId, storeId);

    if (!associate) {
      return res.status(404).json({ message: "Sales associate not found" });
    }

    // The sales table stores UTC timestamps. SQLite's +4 hours conversion
    // is used consistently for Azerbaijan local-date calculations.
    const overview = db.prepare(`
      SELECT
        COALESCE(SUM(s.total_price), 0) AS total_sales,
        COUNT(s.id) AS total_transactions
      FROM sales AS s
      WHERE s.sold_by = ?
    `).get(associateId);

    const periods = db.prepare(`
      SELECT
        COALESCE(SUM(CASE
          WHEN date(s.created_at, '+4 hours') = date('now', '+4 hours')
          THEN s.total_price ELSE 0 END), 0) AS today_sales,
        COALESCE(SUM(CASE
          WHEN date(s.created_at, '+4 hours') >= date('now', '+4 hours', '-13 days', 'weekday 1')
           AND date(s.created_at, '+4 hours') < date('now', '+4 hours', '-6 days', 'weekday 1')
          THEN s.total_price ELSE 0 END), 0) AS previous_week_sales,
        COALESCE(SUM(CASE
          WHEN date(s.created_at, '+4 hours') >= date('now', '+4 hours', '-6 days', 'weekday 1')
          THEN s.total_price ELSE 0 END), 0) AS this_week_sales,
        COALESCE(SUM(CASE
          WHEN date(s.created_at, '+4 hours') >= date('now', '+4 hours', 'start of month')
          THEN s.total_price ELSE 0 END), 0) AS this_month_sales,
        COUNT(CASE
          WHEN date(s.created_at, '+4 hours') >= date('now', '+4 hours', '-6 days', 'weekday 1')
          THEN 1 END) AS this_week_transactions,
        COUNT(CASE
          WHEN date(s.created_at, '+4 hours') >= date('now', '+4 hours', 'start of month')
          THEN 1 END) AS this_month_transactions
      FROM sales AS s
      WHERE s.sold_by = ?
    `).get(associateId);

    // Daily sales for the current week, Monday through today.
    const salesHistory = db.prepare(`
      SELECT
        date(s.created_at, '+4 hours') AS date,
        COALESCE(SUM(s.total_price), 0) AS total_sales,
        COUNT(s.id) AS total_transactions
      FROM sales AS s
      WHERE s.sold_by = ?
        AND date(s.created_at, '+4 hours') >= date('now', '+4 hours', '-6 days', 'weekday 1')
      GROUP BY date(s.created_at, '+4 hours')
      ORDER BY date ASC
    `).all(associateId);

    const recentSales = db.prepare(`
      SELECT
        s.id,
        s.product_id,
        p.name AS product_name,
        p.sku,
        s.quantity,
        s.unit_price,
        s.total_price,
        s.created_at
      FROM sales AS s
      JOIN products AS p ON p.id = s.product_id
      WHERE s.sold_by = ?
      ORDER BY s.id DESC
      LIMIT 10
    `).all(associateId);

    const products = db.prepare(`
      SELECT
        p.id,
        p.name,
        p.sku,
        COUNT(s.id) AS transaction_count,
        COALESCE(SUM(s.quantity), 0) AS units_sold,
        COALESCE(SUM(s.total_price), 0) AS total_sales
      FROM sales AS s
      JOIN products AS p ON p.id = s.product_id
      WHERE s.sold_by = ?
      GROUP BY p.id, p.name, p.sku
      ORDER BY total_sales DESC
    `).all(associateId);

    return res.json({
      id: associate.id,
      name: associate.name,
      surname: associate.surname,
      fin: associate.fin,
      email: associate.email,
      phone: associate.phone,
      role: associate.role,
      store_id: associate.store_id,
      created_at: associate.created_at,
      overview: {
        total_sales: Number(overview.total_sales),
        total_transactions: Number(overview.total_transactions)
      },
      periods: {
        today: {
          total_sales: Number(periods.today_sales)
        },
        this_week: {
          total_sales: Number(periods.this_week_sales),
          total_transactions: Number(periods.this_week_transactions)
        },
        this_month: {
          total_sales: Number(periods.this_month_sales),
          total_transactions: Number(periods.this_month_transactions)
        }
      },
      sales_history: salesHistory.map(item => ({
        date: item.date,
        total_sales: Number(item.total_sales),
        total_transactions: Number(item.total_transactions)
      })),
      recent_sales: recentSales.map(item => ({
        id: item.id,
        product_id: item.product_id,
        product_name: item.product_name,
        sku: item.sku,
        quantity: item.quantity,
        unit_price: Number(item.unit_price),
        total_price: Number(item.total_price),
        created_at: item.created_at
      })),
      products: products.map(item => ({
        id: item.id,
        name: item.name,
        sku: item.sku,
        transaction_count: Number(item.transaction_count),
        units_sold: Number(item.units_sold),
        total_sales: Number(item.total_sales)
      }))
    });
  } catch (error) {
    console.error("Get sales associate detail error:", error);
    return res.status(500).json({
      message: "Failed to fetch sales associate details"
    });
  }
});

// An owner can delete only Sales Associates from their own store.
router.delete("/:id", (req, res) => {
  try {
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ message: "Invalid user id" });
    }
    if (userId === Number(req.user.userId)) {
      return res.status(400).json({ message: "You cannot delete yourself" });
    }

    const storeId = getOwnerStoreId(req.user.userId);
    if (!storeId) return res.status(400).json({ message: "Owner store not found" });

    const associate = db.prepare(`
      SELECT id FROM users
      WHERE id = ? AND role = 'SALES_ASSOCIATE' AND store_id = ?
    `).get(userId, storeId);
    if (!associate) return res.status(404).json({ message: "Sales associate not found" });

    // Preserve referential integrity and historical sales records.
    const hasSales = db.prepare("SELECT id FROM sales WHERE sold_by = ? LIMIT 1").get(userId);
    if (hasSales) {
      return res.status(409).json({
        message: "Sales associate has sales history and cannot be deleted"
      });
    }

    const result = db.prepare(`
      DELETE FROM users
      WHERE id = ? AND role = 'SALES_ASSOCIATE' AND store_id = ?
    `).run(userId, storeId);
    if (!result.changes) return res.status(404).json({ message: "Sales associate not found" });
    return res.json({ message: "Sales associate deleted successfully" });
  } catch (error) {
    console.error("Delete sales associate error:", error);
    return res.status(500).json({ message: "Sales associate deletion failed" });
  }
});

module.exports = router;
