const express = require('express');
const { run } = require('../db');
const Q = require('../queries');
const { sign } = require('../token');
const { wrap, allow, need, found } = require('../middleware');

// ---------- Login (no auth header needed) ----------
const publicRouter = express.Router();

// Log in with e-mail and password; the same message for both mistakes
publicRouter.post('/login', need('email', 'password'), wrap(async (req, res) => {
  const rows = await run(Q.login, [req.body.email, String(req.body.password)]);
  if (!rows.length) return res.status(401).json({ error: 'Wrong e-mail or password.' });
  res.json({ ...rows[0], token: sign(rows[0].employee_id) });
}));

const weak = (p) => typeof p !== 'string' || p.length < 8 || p.length > 72;
const WEAK = 'Password must be 8 to 72 characters.';

// ---------- Master data (needs login) ----------
const router = express.Router();

// Departments: admin maintains, everybody reads
router.get('/departments', wrap(async (req, res) => res.json(await run(Q.deptList))));
router.post('/departments', allow('admin'), need('name', 'monthly_budget'), wrap(async (req, res) => {
  const { name, monthly_budget } = req.body;
  res.status(201).json((await run(Q.deptCreate, [name, monthly_budget]))[0]);
}));
router.put('/departments/:id', allow('admin'), wrap(async (req, res) => {
  const { name, monthly_budget } = req.body;
  const rows = await run(Q.deptUpdate, [req.params.id, name ?? null, monthly_budget ?? null]);
  if (found(rows, res, 'Department not found')) res.json(rows[0]);
}));
router.delete('/departments/:id', allow('admin'), wrap(async (req, res) => {
  const rows = await run(Q.deptDelete, [req.params.id]);
  if (found(rows, res, 'Department not found')) res.json({ deleted: rows[0].dept_id });
}));

// Employees: admin maintains, everybody reads
router.get('/employees', wrap(async (req, res) => res.json(await run(Q.empList))));
router.post('/employees', allow('admin'), need('dept_id', 'name', 'role', 'email', 'password'), wrap(async (req, res) => {
  const { dept_id, name, role, email, password } = req.body;
  if (weak(password)) return res.status(400).json({ error: WEAK });
  res.status(201).json((await run(Q.empCreate, [dept_id, name, role, email, password]))[0]);
}));
router.put('/employees/:id', allow('admin'), wrap(async (req, res) => {
  const { dept_id, name, role, email } = req.body;
  const password = req.body.password || null; // blank keeps the current password
  if (password && weak(password)) return res.status(400).json({ error: WEAK });
  const rows = await run(Q.empUpdate, [req.params.id, dept_id ?? null, name ?? null, role ?? null, email ?? null, password]);
  if (found(rows, res, 'Employee not found')) res.json(rows[0]);
}));
router.delete('/employees/:id', allow('admin'), wrap(async (req, res) => {
  const rows = await run(Q.empDelete, [req.params.id]);
  if (found(rows, res, 'Employee not found')) res.json({ deleted: rows[0].employee_id });
}));

// Items and stock
router.get('/items', wrap(async (req, res) => res.json(await run(Q.itemList))));
router.get('/stock/low', wrap(async (req, res) => res.json(await run(Q.lowStock))));
router.post('/items', allow('admin', 'purchaser', 'store'), need('name', 'unit'), wrap(async (req, res) => {
  const { name, specs, unit, stock_qty, reorder_level, inspection_days } = req.body;
  res.status(201).json((await run(Q.itemCreate, [name, specs ?? null, unit, stock_qty ?? null, reorder_level ?? null, inspection_days ?? null]))[0]);
}));
router.put('/items/:id', allow('admin', 'purchaser', 'store'), wrap(async (req, res) => {
  const { name, specs, unit, reorder_level, inspection_days } = req.body;
  const rows = await run(Q.itemUpdate, [req.params.id, name ?? null, specs ?? null, unit ?? null, reorder_level ?? null, inspection_days ?? null]);
  if (found(rows, res, 'Item not found')) res.json(rows[0]);
}));
router.delete('/items/:id', allow('admin'), wrap(async (req, res) => {
  const rows = await run(Q.itemDelete, [req.params.id]);
  if (found(rows, res, 'Item not found')) res.json({ deleted: rows[0].item_id });
}));
// Store issues material to the user; the database refuses to go below zero and may raise a reorder indent
router.post('/items/:id/issue', allow('store'), need('qty'), wrap(async (req, res) => {
  await run(Q.itemIssue, [req.params.id, req.body.qty]);
  const items = await run(Q.itemList);
  res.json(items.find((i) => String(i.item_id) === String(req.params.id)));
}));

// Suppliers: purchaser and admin maintain; line manager and CSCO sign the induction
router.get('/suppliers', wrap(async (req, res) => res.json(await run(Q.supList))));
router.post('/suppliers', allow('admin', 'purchaser'), need('name'), wrap(async (req, res) => {
  const { name, phone, address, fbr_registered, visit_done, induction_status } = req.body;
  res.status(201).json((await run(Q.supCreate, [name, phone ?? null, address ?? null, fbr_registered ?? null, visit_done ?? null, induction_status ?? null]))[0]);
}));
router.put('/suppliers/:id', allow('admin', 'purchaser', 'line_manager', 'csco'), wrap(async (req, res) => {
  const { name, phone, address, fbr_registered, visit_done, induction_status } = req.body;
  // only the people who sign the induction may change its status
  if (induction_status !== undefined && !['admin', 'line_manager', 'csco'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Only the Line Manager, CSCO or admin can change the induction status.' });
  }
  const rows = await run(Q.supUpdate, [req.params.id, name ?? null, phone ?? null, address ?? null,
    fbr_registered ?? null, visit_done ?? null, induction_status ?? null]);
  if (found(rows, res, 'Supplier not found')) res.json(rows[0]);
}));
router.delete('/suppliers/:id', allow('admin'), wrap(async (req, res) => {
  const rows = await run(Q.supDelete, [req.params.id]);
  if (found(rows, res, 'Supplier not found')) res.json({ deleted: rows[0].supplier_id });
}));

module.exports = { publicRouter, router };
