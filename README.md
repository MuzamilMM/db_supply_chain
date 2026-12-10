# Procure-to-Stock Management System (CS 341 Database Systems, Fall 2026)

Team: Muzamil Sajjad (29350, database), Muhammad Umair (29341, backend), Ajeet Kumar (30559, frontend)

A purchasing system for a textile company: Indent -> Quotations -> Purchase Order -> 4-level approval -> Goods Receipt and inspection -> Invoice and payment. All business rules (BR1 to BR12) are enforced in PostgreSQL by triggers and stored procedures; the Express API calls them and the React screens show their messages.

```
procure_to_stock/
  backend/    Node.js + Express + pg REST API   (port 4000)
  frontend/   React + Vite user interface       (port 5173)
  backend/db/procure_to_stock.sql   tables, constraints, triggers, procedures, views, sample data
  backend/db/test_rules.sql         rule tests for the database (prints PASS / FAIL)
```

## What you need
PostgreSQL 14 or newer and Node.js 18 or newer.

## Run it (first time)
1. **Create an empty database**
   `createdb -U postgres procure_to_stock`  (or create it in pgAdmin)
2. **Backend**
   ```
   cd backend
   copy .env.example to .env     (Windows: copy .env.example .env | Mac/Linux: cp .env.example .env)
   edit .env: set PGUSER, PGPASSWORD and AUTH_SECRET
   npm install
   npm run init-db               loads the SQL script and sample data (resets all data)
   npm start                     API on http://localhost:4000/api
   ```
3. **Frontend** (second terminal)
   ```
   cd frontend
   npm install
   npm run dev                   open http://localhost:5173
   ```

## Sign in (sample data)
Demo account credentials are kept in the local-only `PASSWORDS.md` file and are not published in this repository. Change demo credentials before exposing a deployed instance publicly.

| Role | E-mail |
|---|---|
| Coordinator (Mechanical) | farhan.ali@example.com |
| Purchaser | ayesha.khan@example.com |
| Line Manager (approval level 1) | tariq.mehmood@example.com |
| General Manager (level 2) | sana.iqbal@example.com |
| Department GM, Mechanical (level 3) | kamran.yousuf@example.com |
| CSCO (level 4) | imran.sheikh@example.com |
| Store | rashid.mirza@example.com |
| Finance | zoya.malik@example.com |
| Administrator | admin@example.com |

## Try one purchase (indent to paid invoice)
1. Coordinator: **Indents** -> New indent (item and quantity).
2. Purchaser: **Quotations** -> pick the indent, add quotations from eligible suppliers with discount and negotiated rate -> Create order.
3. Line Manager, General Manager, Department GM, CSCO: **Approvals** -> Approve (in that order).
4. Purchaser: **Purchase orders** -> Send to supplier (delivery due date).
5. Store: **Goods receipt** -> Record delivery. Coordinator or Store: Confirm inspection (accepted quantity).
6. Finance: **Invoices** -> Book invoice -> Verify -> Mark paid.

## Tests
* Database rules: `psql -U postgres -d procure_to_stock -f backend/db/test_rules.sql` (after `npm run init-db`); every line should say PASS.
* API: `cd backend && npm test` (39 checks of the whole flow; **resets the database**).

## More detail
* `backend/README.md`: all API endpoints, roles and request bodies.
* `frontend/README.md`: structure of the screens.
* `backend/src/queries.js`: every SQL statement the application uses.
