const express = require("express");
const db = require("../database");
const { authenticateToken } = require("../middleware/auth");

const router = express.Router();
router.use(authenticateToken);

// Complete a sale only for a product in the signed-in user's store.
router.post("/", (req, res) => {
  const productId = Number(req.body?.product_id);
  const quantity = Number(req.body?.quantity);
  if (!Number.isInteger(productId) || productId <= 0 || !Number.isInteger(quantity) || quantity <= 0) {
    return res.status(400).json({ message: "Valid product_id and positive quantity are required" });
  }
  if (!req.user.storeId) return res.status(403).json({ message: "User is not linked to a store" });

 const transaction = db.transaction(() => {
  const product = db.prepare(`
    SELECT products.id, products.price, products.discount, products.quantity
    FROM products
    JOIN users AS creator ON creator.id = products.created_by
    WHERE products.id = ? AND creator.store_id = ?
  `).get(productId, req.user.storeId);
  if (!product) throw new Error("PRODUCT_NOT_FOUND");
  if (product.quantity < quantity) throw new Error("INSUFFICIENT_STOCK");

  // Apply the product discount (percent) to the unit price.
  const unitPrice = Math.round(product.price * (100 - product.discount)) / 100;
  const totalPrice = Math.round(unitPrice * quantity * 100) / 100;

  db.prepare("UPDATE products SET quantity = quantity - ? WHERE id = ?")
    .run(quantity, productId);
  const result = db.prepare(`
    INSERT INTO sales (product_id, quantity, unit_price, total_price, sold_by)
    VALUES (?, ?, ?, ?, ?)
  `).run(productId, quantity, unitPrice, totalPrice, req.user.userId);
  return { saleId: result.lastInsertRowid, totalPrice };
});

  try {
    const result = transaction();
    return res.status(201).json({ message: "Sale completed successfully", ...result });
  } catch (error) {
    if (error.message === "PRODUCT_NOT_FOUND") return res.status(404).json({ message: "Product not found" });
    if (error.message === "INSUFFICIENT_STOCK") return res.status(400).json({ message: "Insufficient stock" });
    console.error("Sale error:", error);
    return res.status(500).json({ message: "Sale failed" });
  }
});

// Get sales summary for the current month.
// OWNER: all sales in the store.
// SALES_ASSOCIATE: only the associate's own sales.
router.get("/summary", (req, res) => {
  try {
    if (!req.user.storeId) {
      return res.status(403).json({ message: "User is not linked to a store" });
    }

    const summary = db.prepare(`
      SELECT
        COALESCE(SUM(
          CASE
            WHEN date(sales.created_at, '+4 hours') =
                 date('now', '+4 hours')
            THEN sales.total_price
            ELSE 0
          END
        ), 0) AS today_sales,

        COALESCE(SUM(
          CASE
            WHEN date(sales.created_at, '+4 hours') =
                 date('now', '+4 hours')
            THEN 1
            ELSE 0
          END
        ), 0) AS today_orders,

        COALESCE(SUM(sales.total_price), 0) AS total_sales,

        COUNT(sales.id) AS total_orders

      FROM sales
      JOIN users AS seller
        ON seller.id = sales.sold_by

      WHERE seller.store_id = ?
        AND date(sales.created_at, '+4 hours') >=
            date('now', '+4 hours', 'start of month')
        AND (? = 'OWNER' OR sales.sold_by = ?)
    `).get(
      req.user.storeId,
      req.user.role,
      req.user.userId
    );

    return res.json({
      today_sales: Number(summary.today_sales),
      today_orders: Number(summary.today_orders),
      total_sales: Number(summary.total_sales),
      total_orders: Number(summary.total_orders)
    });

  } catch (error) {
    console.error("Get summary error:", error);

    return res.status(500).json({
      message: "Failed to fetch sales summary"
    });
  }
});

// Owners see store sales; associates see only their own sales.
// Optional ?seller_id= narrows the list to one seller.
router.get("/", (req, res) => {
  try {
    if (!req.user.storeId) {
      return res.status(403).json({
        message: "User is not linked to a store"
      });
    }

    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 5;
    const sellerId = req.query.seller_id === undefined
      ? null
      : Number(req.query.seller_id);

    if (!Number.isInteger(page) || page <= 0) {
      return res.status(400).json({
        message: "Page must be a positive integer"
      });
    }

    if (!Number.isInteger(limit) || limit <= 0) {
      return res.status(400).json({
        message: "Limit must be a positive integer"
      });
    }

    if (sellerId !== null && (!Number.isInteger(sellerId) || sellerId <= 0)) {
      return res.status(400).json({
        message: "seller_id must be a positive integer"
      });
    }

    const offset = (page - 1) * limit;

    const sales = db.prepare(`
      SELECT
        sales.id,
        sales.product_id,
        products.name AS product_name,
        sales.quantity,
        sales.unit_price,
        sales.total_price,
        sales.sold_by,
        users.name AS seller_name,
        sales.created_at
      FROM sales
      JOIN products
        ON products.id = sales.product_id
      JOIN users
        ON users.id = sales.sold_by
      WHERE users.store_id = ?
        AND (? = 'OWNER' OR sales.sold_by = ?)
        AND (? IS NULL OR sales.sold_by = ?)
      ORDER BY sales.created_at DESC
      LIMIT ? OFFSET ?
    `).all(
      req.user.storeId,
      req.user.role,
      req.user.userId,
      sellerId,
      sellerId,
      limit,
      offset
    );

    const totalResult = db.prepare(`
      SELECT COUNT(*) AS total
      FROM sales
      JOIN users
        ON users.id = sales.sold_by
      WHERE users.store_id = ?
        AND (? = 'OWNER' OR sales.sold_by = ?)
        AND (? IS NULL OR sales.sold_by = ?)
    `).get(
      req.user.storeId,
      req.user.role,
      req.user.userId,
      sellerId,
      sellerId
    );

    const total = Number(totalResult.total);

    return res.json({
      items: sales,
      page,
      limit,
      total,
      has_next: offset + sales.length < total
    });

  } catch (error) {
    console.error("Get sales error:", error);

    return res.status(500).json({
      message: "Failed to fetch sales"
    });
  }
});

router.get("/my-sales", (req, res) => {
  try {
    const sales = db.prepare(`
      SELECT sales.id, sales.product_id, products.name AS product_name,
             sales.quantity, sales.unit_price, sales.total_price, sales.created_at
      FROM sales
      JOIN products ON products.id = sales.product_id
      WHERE sales.sold_by = ?
      ORDER BY sales.id DESC
    `).all(req.user.userId);
    return res.json(sales);
  } catch (error) {
    console.error("Get my sales error:", error);
    return res.status(500).json({ message: "Failed to fetch your sales" });
  }
});

module.exports = router;