# Procure-to-Stock backend (Node.js + Express + PostgreSQL)

Backend for the CS 341 project. The database (tables, triggers, procedures, views, sample data) is Muzamil's `db/procure_to_stock.sql`. This server calls it; all business rules stay in the database.

## Setup (once)
1. Install PostgreSQL and Node.js 18 or newer.
2. Create an empty database: `createdb procure_to_stock` (or create it in pgAdmin).
3. Copy `.env.example` to `.env` and set `AUTH_SECRET` to a long random value (for example, generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`). For local PostgreSQL, set `PGUSER` and `PGPASSWORD`; for a cloud provider, set `DATABASE_URL` and, if required, `PGSSLMODE=require`.
4. `npm install`
5. `npm run init-db` (loads the SQL script; **resets** all data)
6. `npm start` -> API on http://localhost:4000/api

Other commands: `npm test` (39 automated checks, resets the database), `npm run export-queries` (regenerates `queries_for_report.tex` for the report), `npm run dev` (restarts on file change).

## For the frontend (Ajeet)
* Base URL: `http://localhost:4000/api`. CORS is on. Bodies and responses are JSON.
* **Login:** `POST /login` with `{email, password}` returns the employee details and a signed `token`. Store the token; the login screen does not expose an employee dropdown.
* **Every other request** must send `Authorization: Bearer <token>`. Tokens expire after eight hours. Missing or expired tokens give 401; wrong roles give 403.
* **Errors** are `{ "error": "message" }`. For business-rule failures (status 400) the message is the database rule text (for example "... (BR3)"), so show it to the user as it is. 409 means a duplicate, related-record problem, or a concurrent transaction that can be retried.
* Decimals and counts arrive as strings (for example `"11.50"`, `"3"`); convert with Number() for display.
* Roles: `coordinator, purchaser, line_manager, gm, dept_gm, csco, store, finance, admin`.

## Endpoints (all under /api)
| Method | Path | Roles | Body / notes |
|---|---|---|---|
| GET | /health | everyone | |
| POST | /login | everyone | `{email, password}` |
| GET | /dashboard | any | counts for the home screen |
| GET/POST/PUT/DELETE | /departments[/:id] | read any, change admin | `{name, monthly_budget}` |
| GET/POST/PUT/DELETE | /employees[/:id] | read any, change admin | `{dept_id, name, role, email}` |
| GET/POST/PUT/DELETE | /items[/:id] | change: purchaser, store, admin | `{name, specs, unit, stock_qty, reorder_level, inspection_days}` |
| POST | /items/:id/issue | store | `{qty}` (may auto-create a reorder indent) |
| GET | /stock/low | any | items at or below reorder level |
| GET/POST/PUT/DELETE | /suppliers[/:id] | purchaser, admin; induction_status: line_manager, csco, admin | `{name, phone, address, fbr_registered, visit_done, induction_status}` |
| GET | /indents?status= | any (coordinator sees own department) | |
| GET | /indents/:id | any | indent plus its quotations |
| POST | /indents | coordinator, store | `{item_id, qty, type?}`; requester = logged-in employee |
| PUT, DELETE | /indents/:id | coordinator, store | `{qty}`; own open indent only |
| POST | /indents/:id/reject | purchaser, line_manager, csco, admin | |
| GET | /indents/:id/quotations | any | |
| POST | /indents/:id/quotations | purchaser | `{supplier_id, quoted_rate, discount?, negotiated_rate?, rfq_no?}` |
| PUT, DELETE | /indents/:id/quotations/:supplierId | purchaser | `{quoted_rate?, discount?, negotiated_rate?}`; not after selection |
| GET | /purchase-orders?status= | any | list (view v_po_summary) |
| GET | /purchase-orders/:id | any | order plus `approvals`, `receipts`, `invoices` |
| POST | /purchase-orders | purchaser | `{indent_id, supplier_id, qty}` (selects that quotation) |
| GET | /approvals/pending | the four approver roles | orders waiting at the user's level |
| POST | /purchase-orders/:id/approve | the four approver roles | `{level, approve: true/false}`; level 1 line_manager, 2 gm, 3 dept_gm, 4 csco |
| POST | /purchase-orders/:id/send | purchaser | `{delivery_due: "YYYY-MM-DD"}` |
| POST | /purchase-orders/:id/cancel | csco | |
| GET | /receipts?status=, /receipts/pending-inspection | any | |
| POST | /purchase-orders/:id/receipts | store | `{received_qty, received_on?}` |
| POST | /receipts/:po/:seq/confirm | coordinator, store | `{accepted_qty, rejected_qty}` |
| POST | /receipts/auto-post | store, admin | posts receipts past their inspection window |
| GET | /invoices?status= | any | |
| POST | /invoices | finance | `{po_id, invoice_no, amount, invoice_date?}` |
| POST | /invoices/:po/:no/status | finance | `{status: "verified"}` then `{status: "paid"}` |
| GET | /reports/supplier-performance, /department-spend, /negotiation-savings, /overdue-indents | any | |

## Sample logins (from the sample data)
coordinator Mechanical `farhan.ali@example.com` | purchaser `ayesha.khan@example.com` | line manager `tariq.mehmood@example.com` | GM `sana.iqbal@example.com` | dept GM Mechanical `kamran.yousuf@example.com` | CSCO `imran.sheikh@example.com` | store `rashid.mirza@example.com` | finance `zoya.malik@example.com` | admin `admin@example.com`

## Files
* `src/queries.js` all SQL in one place (the report's Section 7 is generated from it)
* `src/routes/*.js` the endpoints, `src/middleware.js` login, role check and error mapping
* `db/` Muzamil's SQL script and his rule tests
* `tests/smoke.js` end-to-end API test
