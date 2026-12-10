// End-to-end test of the API: resets the database from db/procure_to_stock.sql,
// then walks one purchase from indent to paid invoice and checks the rules.
// Usage: npm test   (the database in .env must exist; it will be reset!)
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { pool } = require('../src/db');
const app = require('../src/server');
const { sign } = require('../src/token');

let base; let passed = 0; let failed = 0;

async function call(method, url, user, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (user) headers.authorization = `Bearer ${sign(user)}`;
  const res = await fetch(base + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let data = null;
  try { data = await res.json(); } catch (e) { /* no body */ }
  return { status: res.status, data };
}

async function test(name, fn) {
  try { await fn(); passed++; console.log('PASS ', name); }
  catch (e) { failed++; console.log('FAIL ', name, '->', e.message); }
}

// employee ids from the sample data
const PURCHASER = 1, LM = 3, GM = 4, CSCO = 5, COORD_MECH = 6, DGM_MECH = 8,
      STORE = 10, FINANCE = 11, ADMIN = 12, COORD_PROD = 13;
const inDays = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

(async () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'db', 'procure_to_stock.sql'), 'utf8');
  await pool.query(sql);
  const server = app.listen(0);
  base = `http://localhost:${server.address().port}/api`;

  let indentId, poId, grn1, grn2;

  await test('health: database connected', async () => {
    const r = await call('GET', '/health'); assert.equal(r.data.database, 'connected');
  });
  await test('login with the right password returns role and token', async () => {
    const r = await call('POST', '/login', null, { email: 'Farhan.Ali@example.com', password: 'Farhan@2026' });
    assert.equal(r.data.role, 'coordinator'); assert.ok(r.data.token);
  });
  await test('wrong password gives 401', async () => {
    const r = await call('POST', '/login', null, { email: 'farhan.ali@example.com', password: 'wrong-pass' });
    assert.equal(r.status, 401);
  });
  await test('no login header gives 401', async () => {
    assert.equal((await call('GET', '/items')).status, 401);
  });
  await test('role guard: purchaser cannot raise an indent (403)', async () => {
    assert.equal((await call('POST', '/indents', PURCHASER, { item_id: 1, qty: 10 })).status, 403);
  });

  await test('coordinator raises an indent', async () => {
    const r = await call('POST', '/indents', COORD_MECH, { item_id: 1, qty: 100 });
    assert.equal(r.status, 201); indentId = r.data.indent_id; assert.equal(r.data.status, 'open');
  });
  await test('indent: coordinator edits and deletes own open indent', async () => {
    const c = await call('POST', '/indents', COORD_PROD, { item_id: 3, qty: 10 });
    const u = await call('PUT', `/indents/${c.data.indent_id}`, COORD_PROD, { qty: 20 });
    assert.equal(Number(u.data.qty), 20);
    const d = await call('DELETE', `/indents/${c.data.indent_id}`, COORD_PROD);
    assert.equal(d.status, 200);
  });
  await test('business rule BR3 reaches the user: ineligible supplier cannot quote', async () => {
    const r = await call('POST', `/indents/${indentId}/quotations`, PURCHASER, { supplier_id: 5, quoted_rate: 12 });
    assert.equal(r.status, 400); assert.ok(r.data.error.includes('BR3'));
  });
  await test('purchaser records two quotations with negotiated rates', async () => {
    const a = await call('POST', `/indents/${indentId}/quotations`, PURCHASER, { supplier_id: 1, quoted_rate: 12, negotiated_rate: 11 });
    const b = await call('POST', `/indents/${indentId}/quotations`, PURCHASER, { supplier_id: 2, quoted_rate: 13 });
    assert.equal(a.status, 201); assert.equal(b.status, 201);
    assert.equal(a.data.rfq_no, `RFQ-${indentId}-1`);
  });
  await test('quotation: negotiated rate above quoted rate is refused', async () => {
    const r = await call('PUT', `/indents/${indentId}/quotations/2`, PURCHASER, { negotiated_rate: 999 });
    assert.equal(r.status, 400);
  });
  await test('quotation: update and delete an unselected quotation', async () => {
    const u = await call('PUT', `/indents/${indentId}/quotations/2`, PURCHASER, { negotiated_rate: 12, discount: 1 });
    assert.equal(Number(u.data.negotiated_rate), 12);
    const d = await call('DELETE', `/indents/${indentId}/quotations/2`, PURCHASER);
    assert.equal(d.status, 200);
    // add it back so the order still has two quotations (BR4)
    const b = await call('POST', `/indents/${indentId}/quotations`, PURCHASER, { supplier_id: 2, quoted_rate: 13, negotiated_rate: 12 });
    assert.equal(b.status, 201);
  });
  await test('indent detail shows quotations with savings', async () => {
    const r = await call('GET', `/indents/${indentId}`, PURCHASER);
    assert.equal(r.data.quotations.length, 2); assert.equal(r.data.status, 'quoted');
  });

  await test('purchaser creates the order from the chosen quotation', async () => {
    const r = await call('POST', '/purchase-orders', PURCHASER, { indent_id: indentId, supplier_id: 1, qty: 100 });
    assert.equal(r.status, 201); poId = r.data.po_id;
    assert.equal(Number(r.data.rate), 11); assert.equal(r.data.status, 'in_approval');
  });
  await test('order for a supplier who did not quote is refused (BR6)', async () => {
    const r = await call('POST', '/purchase-orders', PURCHASER, { indent_id: indentId, supplier_id: 8, qty: 1 });
    assert.equal(r.status, 400); assert.ok(r.data.error.includes('no quotation'));
  });
  await test('approvals: pending list for the Line Manager shows the order', async () => {
    const r = await call('GET', '/approvals/pending', LM);
    assert.ok(r.data.some((p) => p.po_id === poId));
  });
  await test('approvals: CSCO cannot approve before the earlier levels (BR7)', async () => {
    const r = await call('POST', `/purchase-orders/${poId}/approve`, CSCO, { level: 4 });
    assert.equal(r.status, 400); assert.ok(r.data.error.includes('BR7'));
  });
  await test('approvals: four levels approve in order', async () => {
    await call('POST', `/purchase-orders/${poId}/approve`, LM, { level: 1 });
    await call('POST', `/purchase-orders/${poId}/approve`, GM, { level: 2 });
    await call('POST', `/purchase-orders/${poId}/approve`, DGM_MECH, { level: 3 });
    const r = await call('POST', `/purchase-orders/${poId}/approve`, CSCO, { level: 4 });
    assert.equal(r.status, 200); assert.equal(r.data.status, 'approved');
  });
  await test('goods cannot be received before the order is sent (BR9)', async () => {
    const r = await call('POST', `/purchase-orders/${poId}/receipts`, STORE, { received_qty: 10 });
    assert.equal(r.status, 400);
  });
  await test('purchaser sends the approved order', async () => {
    const r = await call('POST', `/purchase-orders/${poId}/send`, PURCHASER, { delivery_due: inDays(15) });
    assert.equal(r.data.status, 'sent');
  });

  await test('store records a partial delivery (60 of 100)', async () => {
    const r = await call('POST', `/purchase-orders/${poId}/receipts`, STORE, { received_qty: 60 });
    assert.equal(r.status, 201); grn1 = r.data.grn_seq; assert.equal(grn1, 1);
  });
  await test('receiving more than ordered is refused (BR9)', async () => {
    const r = await call('POST', `/purchase-orders/${poId}/receipts`, STORE, { received_qty: 50 });
    assert.equal(r.status, 400); assert.ok(r.data.error.includes('BR9'));
  });
  await test('pending inspection list shows the receipt', async () => {
    const r = await call('GET', '/receipts/pending-inspection', STORE);
    assert.ok(r.data.some((x) => x.po_id === poId && x.grn_seq === grn1));
  });
  await test('inspection: accepted + rejected must equal received', async () => {
    const r = await call('POST', `/receipts/${poId}/${grn1}/confirm`, COORD_MECH, { accepted_qty: 50, rejected_qty: 5 });
    assert.equal(r.status, 400);
  });
  await test('inspection: confirm 55 accepted, 5 rejected; stock goes up by 55', async () => {
    const before = Number((await call('GET', '/items', STORE)).data.find((i) => i.item_id === 1).stock_qty);
    const r = await call('POST', `/receipts/${poId}/${grn1}/confirm`, COORD_MECH, { accepted_qty: 55, rejected_qty: 5 });
    assert.equal(r.data.status, 'posted');
    const items = (await call('GET', '/items', STORE)).data;
    assert.equal(Number(items.find((i) => i.item_id === 1).stock_qty), before + 55);
    const po = (await call('GET', `/purchase-orders/${poId}`, STORE)).data;
    assert.equal(po.status, 'partial');
  });
  await test('invoice cannot be booked by a non-Finance user (BR12)', async () => {
    assert.equal((await call('POST', '/invoices', STORE, { po_id: poId, invoice_no: 'X', amount: 100 })).status, 403);
  });
  await test('second delivery of 45, accepted in full, closes the order', async () => {
    const r = await call('POST', `/purchase-orders/${poId}/receipts`, STORE, { received_qty: 45 });
    grn2 = r.data.grn_seq; assert.equal(grn2, 2);
    await call('POST', `/receipts/${poId}/${grn2}/confirm`, COORD_MECH, { accepted_qty: 45, rejected_qty: 0 });
    const po = (await call('GET', `/purchase-orders/${poId}`, STORE)).data;
    assert.equal(po.status, 'closed'); assert.equal(po.receipts.length, 2);
    assert.equal(po.approvals.length, 4);
  });

  await test('Finance books, verifies and pays an invoice', async () => {
    const b = await call('POST', '/invoices', FINANCE, { po_id: poId, invoice_no: 'INV-T-1', amount: 1100 });
    assert.equal(b.status, 201);
    const skip = await call('POST', `/invoices/${poId}/INV-T-1/status`, FINANCE, { status: 'paid' });
    assert.equal(skip.status, 400); assert.ok(skip.data.error.includes('BR11'));
    await call('POST', `/invoices/${poId}/INV-T-1/status`, FINANCE, { status: 'verified' });
    const p = await call('POST', `/invoices/${poId}/INV-T-1/status`, FINANCE, { status: 'paid' });
    assert.equal(p.data.status, 'paid'); assert.ok(p.data.paid_on);
  });
  await test('invoice list and filter', async () => {
    const r = await call('GET', '/invoices?status=paid', FINANCE);
    assert.ok(r.data.some((i) => i.invoice_no === 'INV-T-1'));
  });

  await test('stock: issuing to the reorder level raises a reorder indent', async () => {
    const r = await call('POST', '/items/7/issue', STORE, { qty: 28 });
    assert.equal(Number(r.data.stock_qty), 12);
    const low = (await call('GET', '/stock/low', STORE)).data;
    assert.ok(low.some((i) => i.item_id === 7));
    const ind = (await call('GET', '/indents?status=open', STORE)).data;
    assert.ok(ind.some((i) => i.item_id === 7 && i.type === 'reorder'));
  });
  await test('stock: issuing more than available is refused', async () => {
    assert.equal((await call('POST', '/items/8/issue', STORE, { qty: 100 })).status, 400);
  });

  await test('only the CSCO can cancel an order (403 for others)', async () => {
    assert.equal((await call('POST', `/purchase-orders/${poId}/cancel`, PURCHASER)).status, 403);
  });
  await test('auto-post endpoint runs', async () => {
    const r = await call('POST', '/receipts/auto-post', STORE); assert.equal(r.status, 200);
  });

  await test('master data: admin creates, updates and deletes a department', async () => {
    const c = await call('POST', '/departments', ADMIN, { name: 'Test Dept', monthly_budget: 1000 });
    assert.equal(c.status, 201);
    const u = await call('PUT', `/departments/${c.data.dept_id}`, ADMIN, { monthly_budget: 2500 });
    assert.equal(Number(u.data.monthly_budget), 2500);
    assert.equal((await call('DELETE', `/departments/${c.data.dept_id}`, ADMIN)).status, 200);
  });
  await test('master data: non-admin cannot change departments (403)', async () => {
    assert.equal((await call('POST', '/departments', PURCHASER, { name: 'X', monthly_budget: 1 })).status, 403);
  });
  await test('master data: duplicate e-mail gives 409', async () => {
    const r = await call('POST', '/employees', ADMIN, { dept_id: 1, name: 'Dup', role: 'purchaser', email: 'Ayesha.Khan@example.com', password: 'Test@12345' });
    assert.equal(r.status, 409);
  });
  await test('master data: supplier induction only by LM / CSCO / admin', async () => {
    assert.equal((await call('PUT', '/suppliers/5', PURCHASER, { induction_status: 'approved' })).status, 403);
    const ok = await call('PUT', '/suppliers/5', CSCO, { fbr_registered: true, visit_done: true, induction_status: 'approved' });
    assert.equal(ok.data.induction_status, 'approved');
  });
  await test('master data: items create/update/delete and supplier create', async () => {
    const c = await call('POST', '/items', PURCHASER, { name: 'Test Item', unit: 'pcs', reorder_level: 5 });
    assert.equal(c.status, 201);
    const u = await call('PUT', `/items/${c.data.item_id}`, PURCHASER, { specs: 'test spec' });
    assert.equal(u.data.specs, 'test spec');
    assert.equal((await call('DELETE', `/items/${c.data.item_id}`, ADMIN)).status, 200);
    const s = await call('POST', '/suppliers', PURCHASER, { name: 'New Supplier Ltd' });
    assert.equal(s.data.induction_status, 'pending');
  });

  await test('dashboard and reports return data', async () => {
    const d = await call('GET', '/dashboard', LM);
    assert.ok(d.data.open_indents !== undefined);
    for (const p of ['supplier-performance', 'department-spend', 'negotiation-savings', 'overdue-indents']) {
      const r = await call('GET', `/reports/${p}`, LM);
      assert.equal(r.status, 200); assert.ok(Array.isArray(r.data));
    }
  });
  await test('purchase order list filters by status and coordinator sees own department', async () => {
    const all = (await call('GET', '/purchase-orders', LM)).data;
    const closed = (await call('GET', '/purchase-orders?status=closed', LM)).data;
    assert.ok(closed.length >= 2 && closed.length < all.length);
    const mine = (await call('GET', '/purchase-orders', COORD_PROD)).data;
    assert.ok(mine.every((p) => p.department === 'Production'));
  });

  console.log(`\n${passed} passed, ${failed} failed`);
  server.close();
  await pool.end();
  process.exit(failed ? 1 : 0);
})();
