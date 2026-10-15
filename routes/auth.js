const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const db = require("../database");
const { JWT_SECRET } = require("../middleware/auth");

const router = express.Router();

// ==========================================
// REGISTER OWNER + CREATE STORE
// ==========================================
router.post("/register", async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      phone = "",
      store_name,
      store_address,
      store_phone
    } = req.body;

    // ==========================================
    // VALIDATION
    // ==========================================
    if (
      !name ||
      !email ||
      !password ||
      !phone ||
      !store_name ||
      !store_address ||
      !store_phone
    ) {
      return res.status(400).json({
        message: "All fields are required"
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        message: "Password must contain at least 6 characters"
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // ==========================================
    // CHECK EXISTING USER
    // ==========================================
    const existingUser = db
      .prepare("SELECT id FROM users WHERE email = ?")
      .get(normalizedEmail);

    if (existingUser) {
      return res.status(409).json({
        message: "Email is already registered"
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    // ==========================================
    // CREATE STORE + OWNER
    // ==========================================
    const createOwnerAndStore = db.transaction(() => {
      const storeResult = db
        .prepare(`
          INSERT INTO stores (
            name,
            address,
            phone
          )
          VALUES (?, ?, ?)
        `)
        .run(
          store_name.trim(),
          store_address.trim(),
          store_phone.trim()
        );

      const userResult = db
        .prepare(`
          INSERT INTO users (
            name,
            email,
            phone,
            password,
            role,
            store_id
          )
          VALUES (?, ?, ?, ?, 'OWNER', ?)
        `)
        .run(
          name.trim(),
          normalizedEmail,
          phone.trim(),
          hashedPassword,
          storeResult.lastInsertRowid
        );

      return {
        userId: userResult.lastInsertRowid,
        storeId: storeResult.lastInsertRowid
      };
    });

    const result = createOwnerAndStore();

    // ==========================================
    // CREATE JWT
    // ==========================================
    const token = jwt.sign(
      {
        userId: result.userId,
        role: "OWNER",
        storeId: result.storeId
      },
      JWT_SECRET,
      {
        expiresIn: "1h"
      }
    );

    // ==========================================
    // RESPONSE
    // ==========================================
    res.status(201).json({
      id: result.userId,
      name: name.trim(),
      email: normalizedEmail,
      phone: phone.trim(),
      store_name: store_name.trim(),
      store_address: store_address.trim(),
      store_phone: store_phone.trim(),
      created_at: new Date().toISOString(),
      token
    });

  } catch (error) {
    console.error("Registration error:", error);

    res.status(500).json({
      message: "Registration failed"
    });
  }
});

// ==========================================
// LOGIN
// ==========================================
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    // ==========================================
    // VALIDATION
    // ==========================================
    if (!email || !password) {
      return res.status(400).json({
        message: "Email and password are required"
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // ==========================================
    // FIND USER
    // ==========================================
    const user = db
      .prepare("SELECT * FROM users WHERE email = ?")
      .get(normalizedEmail);

    // ==========================================
    // CHECK CREDENTIALS
    // ==========================================
    if (
      !user ||
      !(await bcrypt.compare(password, user.password))
    ) {
      return res.status(401).json({
        message: "Invalid email or password"
      });
    }

    // ==========================================
    // CREATE JWT
    // ==========================================
    const token = jwt.sign(
      {
        userId: user.id,
        role: user.role,
        storeId: user.store_id
      },
      JWT_SECRET,
      {
        expiresIn: "1h"
      }
    );

    // ==========================================
    // GET STORE
    // ==========================================
    let store = null;

    if (user.store_id) {
      store = db
        .prepare(`
          SELECT id, name, address, phone
          FROM stores
          WHERE id = ?
        `)
        .get(user.store_id);
    }

    // ==========================================
    // RESPONSE
    // ==========================================
    res.json({
      message: "Login successful",
      token,

      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        store_name: store ? store.name : null
      }
    });

  } catch (error) {
    console.error("Login error:", error);

    res.status(500).json({
      message: "Login failed"
    });
  }
});

module.exports = router;