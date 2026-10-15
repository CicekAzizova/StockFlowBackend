const express = require("express");

const db = require("../database");

const {
  authenticateToken,
  requireRole
} = require("../middleware/auth");

const router = express.Router();

router.use(authenticateToken);

// ==========================================
// FORMAT PRODUCT IMAGES
// ==========================================

function formatProduct(product) {
  if (!product) {
    return product;
  }

  let imageUrls = [];

  if (Array.isArray(product.image_urls)) {
    imageUrls = product.image_urls;
  } else if (typeof product.image_urls === "string") {
    try {
      const parsedImages = JSON.parse(product.image_urls);

      if (Array.isArray(parsedImages)) {
        imageUrls = parsedImages;
      }
    } catch (error) {
      imageUrls = [];
    }
  }

  // Backward compatibility with image_url
  if (
    imageUrls.length === 0 &&
    typeof product.image_url === "string" &&
    product.image_url.trim() !== ""
  ) {
    imageUrls = [product.image_url.trim()];
  }

  return {
    ...product,
    image_urls: imageUrls
  };
}

// ==========================================
// NORMALIZE IMAGE URLS
// ==========================================

function normalizeImageUrls(imageUrls, imageUrl) {
  if (Array.isArray(imageUrls)) {
    return imageUrls
      .filter(
        (url) =>
          typeof url === "string" &&
          url.trim() !== ""
      )
      .map((url) => url.trim());
  }

  if (
    typeof imageUrl === "string" &&
    imageUrl.trim() !== ""
  ) {
    return [imageUrl.trim()];
  }

  return [];
}

// ==========================================
// GET ALL PRODUCTS
// OWNER + SALES_ASSOCIATE
// ==========================================

router.get("/", (req, res) => {
  try {
    if (!req.user.storeId) {
      return res.status(403).json({
        message: "User is not linked to a store"
      });
    }

    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 5;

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

    const offset = (page - 1) * limit;

    const products = db.prepare(`
      SELECT
        products.id,
        products.name,
        products.sku,
        products.category,
        products.description,
        products.price,
        products.discount,
        products.cost_price,
        products.quantity,
        products.low_stock_limit,
        products.image_url,
        products.image_urls,
        products.created_at
      FROM products
      INNER JOIN users
        ON products.created_by = users.id
      WHERE users.store_id = ?
      ORDER BY products.id DESC
      LIMIT ? OFFSET ?
    `).all(
      req.user.storeId,
      limit,
      offset
    );

    const totalResult = db.prepare(`
      SELECT COUNT(*) AS total
      FROM products
      INNER JOIN users
        ON products.created_by = users.id
      WHERE users.store_id = ?
    `).get(req.user.storeId);

    const total = Number(totalResult.total);

    return res.json({
      items: products.map(formatProduct),
      page,
      limit,
      total,
      has_next: offset + products.length < total
    });

  } catch (error) {
    console.error("Get products error:", error);

    return res.status(500).json({
      message: "Failed to fetch products"
    });
  }
});

// ==========================================
// GET LOW STOCK PRODUCTS
// OWNER + SALES_ASSOCIATE
// ==========================================

router.get("/low-stock", (req, res) => {
  try {
    if (!req.user.storeId) {
      return res.status(403).json({
        message: "User is not linked to a store"
      });
    }

    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 5;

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

    const offset = (page - 1) * limit;

    const products = db.prepare(`
      SELECT
        products.id,
        products.name,
        products.sku,
        products.category,
        products.description,
        products.price,
        products.discount,
        products.cost_price,
        products.quantity,
        products.low_stock_limit,
        products.image_url,
        products.image_urls,
        products.created_at
      FROM products
      INNER JOIN users
        ON products.created_by = users.id
      WHERE users.store_id = ?
        AND products.quantity <= products.low_stock_limit
      ORDER BY products.quantity ASC
      LIMIT ? OFFSET ?
    `).all(
      req.user.storeId,
      limit,
      offset
    );

    const totalResult = db.prepare(`
      SELECT COUNT(*) AS total
      FROM products
      INNER JOIN users
        ON products.created_by = users.id
      WHERE users.store_id = ?
        AND products.quantity <= products.low_stock_limit
    `).get(req.user.storeId);

    const total = Number(totalResult.total);

    return res.json({
      items: products.map(formatProduct),
      page,
      limit,
      total,
      has_next: offset + products.length < total
    });

  } catch (error) {
    console.error("Get low stock products error:", error);

    return res.status(500).json({
      message: "Failed to fetch low stock products"
    });
  }
});

// ==========================================
// GET PRODUCT BY SKU (barcode scanner)
// OWNER + SALES_ASSOCIATE
// ==========================================

router.get("/by-sku", (req, res) => {
  try {
    if (!req.user.storeId) {
      return res.status(403).json({ message: "User is not linked to a store" });
    }

    const sku = String(req.query.sku ?? "").trim();
    if (!sku) {
      return res.status(400).json({ message: "SKU is required" });
    }

    const product = db.prepare(`
      SELECT
        products.id,
        products.name,
        products.sku,
        products.category,
        products.description,
        products.price,
        products.discount,
        products.cost_price,
        products.quantity,
        products.low_stock_limit,
        products.image_url,
        products.image_urls,
        products.created_at
      FROM products
      INNER JOIN users
        ON products.created_by = users.id
      WHERE users.store_id = ?
        AND products.sku = ? COLLATE NOCASE
      LIMIT 1
    `).get(req.user.storeId, sku);

    if (!product) {
      return res.status(404).json({ message: "Product not found" });
    }

    return res.json(formatProduct(product));
  } catch (error) {
    console.error("Get product by sku error:", error);
    return res.status(500).json({ message: "Failed to fetch product" });
  }
});

// ==========================================
// CREATE PRODUCT
// OWNER ONLY
// ==========================================

router.post("/", requireRole("OWNER"), (req, res) => {
  try {
    const {
      name,
      sku,
      category = "",
      description = "",
      price,
      discount = 0,
      cost_price = 0,
      quantity = 0,
      low_stock_limit = 5,
      image_urls,
      image_url = null
    } = req.body;

    // ==========================================
    // VALIDATION
    // ==========================================

    if (!name || !sku || price === undefined) {
      return res.status(400).json({
        message: "Name, SKU and price are required"
      });
    }

    const numericPrice = Number(price);
    const numericDiscount = Number(discount);
    const numericCostPrice = Number(cost_price);
    const numericQuantity = Number(quantity);
    const numericLowStockLimit = Number(low_stock_limit);

    if (
      !Number.isFinite(numericPrice) ||
      numericPrice < 0
    ) {
      return res.status(400).json({
        message: "Price must be a valid non-negative number"
      });
    }

    if (
      !Number.isFinite(numericDiscount) ||
      numericDiscount < 0 ||
      numericDiscount > 100
    ) {
      return res.status(400).json({
        message: "Discount must be between 0 and 100"
      });
    }

    if (
      !Number.isFinite(numericCostPrice) ||
      numericCostPrice < 0
    ) {
      return res.status(400).json({
        message: "Cost price must be a valid non-negative number"
      });
    }

    if (
      !Number.isInteger(numericQuantity) ||
      numericQuantity < 0
    ) {
      return res.status(400).json({
        message: "Quantity must be a non-negative integer"
      });
    }

    if (
      !Number.isInteger(numericLowStockLimit) ||
      numericLowStockLimit < 0
    ) {
      return res.status(400).json({
        message: "Low-stock threshold must be a non-negative integer"
      });
    }

    if (
      image_urls !== undefined &&
      !Array.isArray(image_urls)
    ) {
      return res.status(400).json({
        message: "image_urls must be an array"
      });
    }

    // ==========================================
    // IMAGE URLS
    // ==========================================

    const imageUrls = normalizeImageUrls(
      image_urls,
      image_url
    );

    const imageUrlsJson = JSON.stringify(imageUrls);
    const primaryImageUrl = imageUrls[0] || null;

    // ==========================================
    // INSERT PRODUCT
    // ==========================================

    const result = db.prepare(`
      INSERT INTO products (
        name,
        sku,
        category,
        description,
        price,
        discount,
        cost_price,
        quantity,
        low_stock_limit,
        image_url,
        image_urls,
        created_by
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      name.trim(),
      sku.trim(),
      category.trim(),
      description.trim(),
      numericPrice,
      numericDiscount,
      numericCostPrice,
      numericQuantity,
      numericLowStockLimit,
      primaryImageUrl,
      imageUrlsJson,
      req.user.userId
    );

    // ==========================================
    // RETURN CREATED PRODUCT
    // ==========================================

    const product = db.prepare(`
      SELECT
        products.id,
        products.name,
        products.sku,
        products.category,
        products.description,
        products.price,
        products.discount,
        products.cost_price,
        products.quantity,
        products.low_stock_limit,
        products.image_url,
        products.image_urls,
        products.created_at
      FROM products
      WHERE products.id = ?
    `).get(result.lastInsertRowid);

    res.status(201).json(formatProduct(product));
  } catch (error) {
    console.error("Product creation error:", error);

    if (String(error.message).includes("UNIQUE")) {
      return res.status(409).json({
        message: "SKU already exists"
      });
    }

    res.status(500).json({
      message: "Product creation failed"
    });
  }
});

// ==========================================
// UPDATE PRODUCT
// OWNER ONLY
// ==========================================

router.put("/:id", requireRole("OWNER"), (req, res) => {
  try {
    const {
      name,
      sku,
      category = "",
      description = "",
      price,
      discount = 0,
      cost_price = 0,
      quantity,
      low_stock_limit = 5,
      image_urls,
      image_url = null
    } = req.body;

    // ==========================================
    // VALIDATION
    // ==========================================

    if (!name || !sku || price === undefined) {
      return res.status(400).json({
        message: "Name, SKU and price are required"
      });
    }

    const numericPrice = Number(price);
    const numericDiscount = Number(discount);
    const numericCostPrice = Number(cost_price);
    // When quantity is not sent, the current stock is kept.
    const numericQuantity = quantity === undefined ? null : Number(quantity);
    const numericLowStockLimit = Number(low_stock_limit);

    if (
      !Number.isFinite(numericPrice) ||
      numericPrice < 0
    ) {
      return res.status(400).json({
        message: "Price must be a valid non-negative number"
      });
    }

    if (
      !Number.isFinite(numericDiscount) ||
      numericDiscount < 0 ||
      numericDiscount > 100
    ) {
      return res.status(400).json({
        message: "Discount must be between 0 and 100"
      });
    }

    if (
      !Number.isFinite(numericCostPrice) ||
      numericCostPrice < 0
    ) {
      return res.status(400).json({
        message: "Cost price must be a valid non-negative number"
      });
    }

    if (
      numericQuantity !== null &&
      (!Number.isInteger(numericQuantity) || numericQuantity < 0)
    ) {
      return res.status(400).json({
        message: "Quantity must be a non-negative integer"
      });
    }

    if (
      !Number.isInteger(numericLowStockLimit) ||
      numericLowStockLimit < 0
    ) {
      return res.status(400).json({
        message: "Low-stock threshold must be a non-negative integer"
      });
    }

    if (
      image_urls !== undefined &&
      !Array.isArray(image_urls)
    ) {
      return res.status(400).json({
        message: "image_urls must be an array"
      });
    }

    // ==========================================
    // IMAGE URLS
    // ==========================================

    const imageUrls = normalizeImageUrls(
      image_urls,
      image_url
    );

    const imageUrlsJson = JSON.stringify(imageUrls);
    const primaryImageUrl = imageUrls[0] || null;

    // ==========================================
    // UPDATE PRODUCT
    // ==========================================

    const result = db.prepare(`
      UPDATE products
      SET
        name = ?,
        sku = ?,
        category = ?,
        description = ?,
        price = ?,
        discount = ?,
        cost_price = ?,
        quantity = COALESCE(?, quantity),
        low_stock_limit = ?,
        image_url = ?,
        image_urls = ?
      WHERE id = ?
        AND created_by IN (
          SELECT id
          FROM users
          WHERE store_id = ?
        )
    `).run(
      name.trim(),
      sku.trim(),
      category.trim(),
      description.trim(),
      numericPrice,
      numericDiscount,
      numericCostPrice,
      numericQuantity,
      numericLowStockLimit,
      primaryImageUrl,
      imageUrlsJson,
      Number(req.params.id),
      req.user.storeId
    );

    if (!result.changes) {
      return res.status(404).json({
        message: "Product not found"
      });
    }

    // ==========================================
    // RETURN UPDATED PRODUCT
    // ==========================================

    const product = db.prepare(`
      SELECT
        id,
        name,
        sku,
        category,
        description,
        price,
        discount,
        cost_price,
        quantity,
        low_stock_limit,
        image_url,
        image_urls,
        created_at
      FROM products
      WHERE id = ?
    `).get(Number(req.params.id));

    res.json(formatProduct(product));
  } catch (error) {
    console.error("Product update error:", error);

    if (String(error.message).includes("UNIQUE")) {
      return res.status(409).json({
        message: "SKU already exists"
      });
    }

    res.status(500).json({
      message: "Product update failed"
    });
  }
});

// ==========================================
// DELETE PRODUCT
// OWNER ONLY
// ==========================================

router.delete("/:id", requireRole("OWNER"), (req, res) => {
  try {
    const result = db.prepare(`
      DELETE FROM products
      WHERE id = ?
        AND created_by IN (
          SELECT id
          FROM users
          WHERE store_id = ?
        )
    `).run(
      Number(req.params.id),
      req.user.storeId
    );

    if (!result.changes) {
      return res.status(404).json({
        message: "Product not found"
      });
    }

    res.json({
      message: "Product deleted successfully"
    });
  } catch (error) {
    console.error("Product deletion error:", error);

    res.status(500).json({
      message: "Product deletion failed"
    });
  }
});

// ==========================================
// UPDATE STOCK
// OWNER ONLY
// ==========================================

router.patch("/:id/stock", requireRole("OWNER"), (req, res) => {
  try {
    const { quantity } = req.body;

    if (
      !Number.isInteger(quantity) ||
      quantity < 0
    ) {
      return res.status(400).json({
        message: "Quantity must be a non-negative integer"
      });
    }

    const result = db.prepare(`
      UPDATE products
      SET quantity = ?
      WHERE id = ?
        AND created_by IN (
          SELECT id
          FROM users
          WHERE store_id = ?
        )
    `).run(
      quantity,
      Number(req.params.id),
      req.user.storeId
    );

    if (!result.changes) {
      return res.status(404).json({
        message: "Product not found"
      });
    }

    res.json({
      message: "Stock updated successfully"
    });
  } catch (error) {
    console.error("Stock update error:", error);

    res.status(500).json({
      message: "Stock update failed"
    });
  }
});

module.exports = router;