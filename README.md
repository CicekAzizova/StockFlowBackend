# StockFlow Backend

Node.js + Express REST API for the StockFlow iOS app. Data is stored in SQLite (`better-sqlite3`).

## Requirements

- Node.js 18 or newer
- npm

## Run locally

1. Extract this folder.
2. Open a terminal in `StockFlowBackend`.
3. Install dependencies and start the API:

```bash
npm install
npm start
```

The API listens on port `3000`. On first run, `database.js` creates `stockflow.db` and required tables/migrations automatically. Existing local database files are intentionally not included in this source archive; keep your own database backup before replacing an existing backend.

Set a private JWT secret before starting the server outside local development:

```bash
export JWT_SECRET="replace-with-a-long-random-secret"
npm start
```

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

This is an educational MVP. Before production deployment, configure HTTPS, a strong secret manager, backups, rate limiting, request logging, and stricter upload validation/storage. Do not commit local database files, credentials, or uploaded user data to a public repository.
