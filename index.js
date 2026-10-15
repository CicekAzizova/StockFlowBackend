const express = require("express");
const swaggerUi = require("swagger-ui-express");

require("./database");

const authRoutes = require("./routes/auth");
const userRoutes = require("./routes/users");
const productRoutes = require("./routes/products");
const salesRoutes = require("./routes/sales");
const uploadRoutes = require("./routes/uploads");
const path = require("path");

const app = express();
const PORT = 3000;

app.use(express.json());

const swaggerDocument = {
  openapi: "3.0.0",
  info: {
    title: "StockFlow API",
    version: "1.0.0",
    description: "StockFlow inventory and sales management API"
  },
  servers: [
    {
      url: "http://localhost:3000"
    }
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT"
      }
    }
  },
  paths: {
    "/health": {
      get: {
        summary: "Check backend status",
        responses: {
          200: {
            description: "Backend is running"
          }
        }
      }
    },

    "/auth/register": {
      post: {
        summary: "Register Owner",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["name", "email", "password"],
                properties: {
                  name: { type: "string", example: "Test Owner" },
                  surname: { type: "string", example: "Smith" },
                  email: { type: "string", example: "owner@test.com" },
                  phone: { type: "string", example: "+994501234567" },
                  password: { type: "string", example: "Test123456" }
                }
              }
            }
          }
        },
        responses: {
          201: { description: "Owner registered successfully" },
          400: { description: "Invalid data" },
          409: { description: "Email already exists" }
        }
      }
    },

    "/auth/login": {
      post: {
        summary: "Login",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email", "password"],
                properties: {
                  email: { type: "string", example: "owner@test.com" },
                  password: { type: "string", example: "Test123456" }
                }
              }
            }
          }
        },
        responses: {
          200: { description: "Login successful" },
          401: { description: "Invalid credentials" }
        }
      }
    },

    "/users": {
      get: {
        summary: "Get users",
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: "Users returned successfully" },
          401: { description: "Unauthorized" },
          403: { description: "Owner access required" }
        }
      }
    },

    "/users/sales-associate": {
      post: {
        summary: "Create Sales Associate",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["name", "email", "password"],
                properties: {
                  name: { type: "string", example: "John" },
                  surname: { type: "string", example: "Smith" },
                  email: { type: "string", example: "seller@test.com" },
                  phone: { type: "string", example: "+994501234567" },
                  password: { type: "string", example: "Seller123" }
                }
              }
            }
          }
        },
        responses: {
          201: { description: "Sales Associate created" },
          401: { description: "Unauthorized" },
          403: { description: "Owner access required" }
        }
      }
    },

    "/users/sales-associate/{id}": {
      get: {
        summary: "Get Sales Associate details",
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "integer" },
            description: "Sales Associate user ID"
          }
        ],
        responses: {
          200: { description: "Sales Associate details returned successfully" },
          400: { description: "Invalid ID or owner store not found" },
          401: { description: "Unauthorized" },
          403: { description: "Owner access required" },
          404: { description: "Sales Associate not found" }
        }
      }
    },

    "/products": {
      get: {
        summary: "Get all products",
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: "Products returned successfully" }
        }
      },

      post: {
        summary: "Create product",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["name", "sku", "price"],
                properties: {
                  name: { type: "string", example: "iPhone 15" },
                  sku: { type: "string", example: "IPH15-001" },
                  description: { type: "string", example: "Apple iPhone 15" },
                  price: { type: "number", example: 1800 },
                  cost_price: { type: "number", example: 1500 },
                  quantity: { type: "integer", example: 10 },
                  low_stock_limit: { type: "integer", example: 5 }
                }
              }
            }
          }
        },
        responses: {
          201: { description: "Product created" },
          403: { description: "Owner access required" }
        }
      }
    },

    "/products/{id}": {
      get: {
        summary: "Get product by ID",
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "integer" }
          }
        ],
        responses: {
          200: { description: "Product returned" },
          404: { description: "Product not found" }
        }
      },

      put: {
        summary: "Update product",
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "integer" }
          }
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["name", "sku", "price"],
                properties: {
                  name: { type: "string", example: "iPhone 15 Pro" },
                  sku: { type: "string", example: "IPH15P-001" },
                  description: { type: "string", example: "Updated product" },
                  price: { type: "number", example: 2100 },
                  cost_price: { type: "number", example: 1750 },
                  low_stock_limit: { type: "integer", example: 5 }
                }
              }
            }
          }
        },
        responses: {
          200: { description: "Product updated" },
          404: { description: "Product not found" }
        }
      },

      delete: {
        summary: "Delete product",
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "integer" }
          }
        ],
        responses: {
          200: { description: "Product deleted" },
          404: { description: "Product not found" }
        }
      }
    },

    "/products/{id}/stock": {
      patch: {
        summary: "Update stock quantity",
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "integer" }
          }
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["quantity"],
                properties: {
                  quantity: { type: "integer", example: 25 }
                }
              }
            }
          }
        },
        responses: {
          200: { description: "Stock updated" },
          404: { description: "Product not found" }
        }
      }
    },

    "/sales/summary": {
      get: {
        summary: "Get current month sales summary",
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: "Sales summary returned" },
          401: { description: "Unauthorized" },
          403: { description: "User is not linked to a store" }
        }
      }
    },

    "/sales": {
      get: {
        summary: "Get all sales",
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: "Sales returned successfully" }
        }
      },

      post: {
        summary: "Create sale",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["product_id", "quantity"],
                properties: {
                  product_id: { type: "integer", example: 1 },
                  quantity: { type: "integer", example: 2 }
                }
              }
            }
          }
        },
        responses: {
          201: { description: "Sale completed" },
          400: { description: "Insufficient stock or invalid data" }
        }
      }
    },

    "/sales/my-sales": {
      get: {
        summary: "Get current user's sales",
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: "User sales returned" }
        }
      }
    }
  }
};

app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerDocument));

app.get("/health", (req, res) => {
  res.json({
    status: "OK",
    message: "StockFlow backend is running"
  });
});

app.use("/auth", authRoutes);
app.use("/users", userRoutes);
app.use("/products", productRoutes);
app.use("/sales", salesRoutes);
app.use("/uploads", express.static(path.join(__dirname, "uploads")));
app.use("/uploads", uploadRoutes);

app.use((req, res) => {
  res.status(404).json({
    message: "Route not found"
  });
});

app.listen(PORT, () => {
  console.log(`StockFlow backend is running on port ${PORT}`);
});