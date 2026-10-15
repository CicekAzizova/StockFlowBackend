# StockFlow Backend

Node.js + Express REST API for the StockFlow iOS app. Data is stored in SQLite (`better-sqlite3`).

## Requirements

- Node.js 18 or newer
- npm

## Run locally

```bash
git clone https://github.com/CicekAzizova/StockFlowBackend.git
cd StockFlowBackend
npm install
npm start
```

The API listens on `http://localhost:3000`. The repository includes a demo database (`stockflow.db`) with sample products, sales and the test accounts below, plus the product images in `uploads/`. If `stockflow.db` is missing, `database.js` creates it and the required tables automatically.

## Test accounts

| Role | Email | Password |
|------|-------|----------|
| Owner | owner@gmail.com | 123456 |
| Sales associate | seller2@test.com | 1234567 |

## Main endpoints

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| GET | `/health` | Public | Health check |
| POST | `/auth/register` | Public | Register Owner and create store |
| POST | `/auth/login` | Public | Login |
| GET | `/users/me` | Authenticated | Current profile |
| GET | `/users` | Owner | List users in Owner's store |
| POST | `/users/sales-associate` | Owner | Create Sales Associate |
| DELETE | `/users/:id` | Owner | Delete associate in Owner's store (only if no sales history) |
| GET | `/products` | Authenticated | List store products |
| GET | `/products/:id` | Authenticated | Get store product |
| POST | `/products` | Owner | Create product |
| PUT | `/products/:id` | Owner | Update product |
| DELETE | `/products/:id` | Owner | Delete product |
| PATCH | `/products/:id/stock` | Owner | Update stock |
| POST | `/sales` | Authenticated | Record a sale from own store |
| GET | `/sales` | Authenticated | Owner: store sales; Associate: own sales |
| GET | `/sales/my-sales` | Authenticated | Current user's sales |
| POST | `/uploads/images` | Authenticated | Upload product image |

Protected endpoints require `Authorization: Bearer <token>`.

## Create Sales Associate request

The endpoint accepts both `first_name` / `last_name` and legacy `name` / `surname` keys. Example:

```json
{
  "first_name": "Aysel",
  "last_name": "Aliyeva",
  "fin": "ABC1234",
  "phone": "+994501234567",
  "email": "aysel@example.com",
  "password": "Secret123"
}
```

A successful response is `201 Created` with a `salesAssociate` object. Passwords are hashed and never returned. Email and FIN must be unique. Associates are attached to the authenticated Owner's store.

## Notes

Set a private JWT secret before starting the server outside local development:

```bash
export JWT_SECRET="replace-with-a-long-random-secret"
npm start
```

This is an educational MVP. Before production deployment, configure HTTPS, a strong secret manager, backups, rate limiting, request logging, and stricter upload validation/storage. The demo database and images are included only for evaluation of this student project.
