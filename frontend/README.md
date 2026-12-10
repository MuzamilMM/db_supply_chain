# Procure-to-Stock frontend (React + Vite)

Frontend for the CS 341 project. It talks only to the Express API (backend folder) and never to PostgreSQL directly.

## Run (backend must already be running on port 4000)
1. Install Node.js 18 or newer.
2. In this folder: `npm install`
3. `npm run dev`
4. Open http://localhost:5173

In development Vite forwards `/api` to http://localhost:4000 (see `vite.config.js`). To use another API address set `VITE_API_URL`.

## Sign in (sample data)
coordinator `farhan.ali@example.com` | purchaser `ayesha.khan@example.com` | line manager `tariq.mehmood@example.com` | GM `sana.iqbal@example.com` | dept GM Mechanical `kamran.yousuf@example.com` | CSCO `imran.sheikh@example.com` | store `rashid.mirza@example.com` | finance `zoya.malik@example.com` | admin `admin@example.com`

Demo passwords follow `FirstName@2026`; see the root `PASSWORDS.md` for the complete list.

## Structure
* `src/api.js` all calls to the API (adds the signed bearer token)
* `src/auth.jsx` login session, `src/roles.js` which screens each role sees
* `src/ui.jsx` shared parts (status chip, modal, form field, error box, toast)
* `src/pages/` the 13 screens: Login, Dashboard, Departments, Employees, Items, Suppliers, Indents, Quotations, PurchaseOrders, Approvals, Receipts, Invoices, Reports
