
const Database = require("better-sqlite3");

const db = new Database("stockflow.db");

db.pragma("foreign_keys = ON");

// ==========================================
// STORES TABLE
// ==========================================
db.exec(`
  CREATE TABLE IF NOT EXISTS stores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    address TEXT NOT NULL,
    phone TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);

// ==========================================
// USERS TABLE
// ==========================================
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    surname TEXT DEFAULT '',
    email TEXT UNIQUE NOT NULL,
    phone TEXT DEFAULT '',
    password TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('OWNER', 'SALES_ASSOCIATE')),
    store_id INTEGER,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);

// ==========================================
// USERS MIGRATION
// ==========================================
const userColumns = db
  .prepare("PRAGMA table_info(users)")
  .all();

const hasStoreId = userColumns.some(
  column => column.name === "store_id"
);

if (!hasStoreId) {
  db.exec(`
    ALTER TABLE users
    ADD COLUMN store_id INTEGER
  `);
}

const hasFin = userColumns.some(column => column.name === "fin");

if (!hasFin) {
  db.exec(`
    ALTER TABLE users
    ADD COLUMN fin TEXT
  `);
}

// ==========================================
// PRODUCTS TABLE
// ==========================================
db.exec(`
  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    sku TEXT UNIQUE NOT NULL,
    category TEXT DEFAULT '',
    description TEXT DEFAULT '',
    price REAL NOT NULL CHECK(price >= 0),
    discount REAL NOT NULL DEFAULT 0 CHECK(discount >= 0 AND discount <= 100),
    cost_price REAL DEFAULT 0 CHECK(cost_price >= 0),
    quantity INTEGER NOT NULL DEFAULT 0 CHECK(quantity >= 0),
    low_stock_limit INTEGER NOT NULL DEFAULT 5 CHECK(low_stock_limit >= 0),
    image_url TEXT DEFAULT NULL,
    created_by INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY(created_by)
      REFERENCES users(id)
  );
`);

// ==========================================
// PRODUCTS MIGRATION
// ==========================================
const productColumns = db
  .prepare("PRAGMA table_info(products)")
  .all();

const hasCategory = productColumns.some(
  column => column.name === "category"
);

const hasDiscount = productColumns.some(
  column => column.name === "discount"
);

const hasImageUrl = productColumns.some(
  column => column.name === "image_url"
);

const hasImageUrls = productColumns.some(
  column => column.name === "image_urls"
);

if (!hasCategory) {
  db.exec(`
    ALTER TABLE products
    ADD COLUMN category TEXT DEFAULT ''
  `);
}

if (!hasDiscount) {
  db.exec(`
    ALTER TABLE products
    ADD COLUMN discount REAL NOT NULL DEFAULT 0
  `);
}

if (!hasImageUrl) {
  db.exec(`
    ALTER TABLE products
    ADD COLUMN image_url TEXT DEFAULT NULL
  `);
}

if (!hasImageUrls) {
  db.exec(`
    ALTER TABLE products
    ADD COLUMN image_urls TEXT DEFAULT '[]'
  `);

  // Move existing image_url values into image_urls
  db.exec(`
    UPDATE products
    SET image_urls = CASE
      WHEN image_url IS NOT NULL AND image_url != ''
      THEN json_array(image_url)
      ELSE '[]'
    END
  `);
}

// ==========================================
// SALES TABLE
// ==========================================
db.exec(`
  CREATE TABLE IF NOT EXISTS sales (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    quantity INTEGER NOT NULL CHECK(quantity > 0),
    unit_price REAL NOT NULL CHECK(unit_price >= 0),
    total_price REAL NOT NULL CHECK(total_price >= 0),
    sold_by INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY(product_id)
      REFERENCES products(id),

    FOREIGN KEY(sold_by)
      REFERENCES users(id)
  );
`);

console.log("Database connected successfully");

module.exports = db;
