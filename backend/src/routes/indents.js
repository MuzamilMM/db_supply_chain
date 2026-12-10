const express = require('express');
const { run } = require('../db');
const Q = require('../queries');
const { wrap, allow, need, found } = require('../middleware');

const router = express.Router();

// List indents. A coordinator sees only the indents of his own department.
router.get('/indents', wrap(async (req, res) => {
  const dept = req.user.role === 'coordinator' ? req.user.dept_id : null;
  res.json(await run(Q.indentList, [req.query.status || null, dept]));
}));

// One indent with its quotations
router.get('/indents/:id', wrap(async (req, res) => {
  const rows = await run(Q.indentGet, [req.params.id]);
  if (!found(rows, res, 'Indent not found')) return;
  const quotations = await run(Q.indentQuotations, [req.params.id]);
  res.json({ ...rows[0], quotations });
}));

// Raise an indent: the logged-in coordinator (or store, for a reorder) is the requester
router.post('/indents', allow('coordinator', 'store'), need('item_id', 'qty'), wrap(async (req, res) => {
  const { item_id, qty, type } = req.body;
  res.status(201).json((await run(Q.indentCreate, [item_id, req.user.employee_id, qty, type ?? null]))[0]);
}));

// Change quantity of own open indent
router.put('/indents/:id', allow('coordinator', 'store'), need('qty'), wrap(async (req, res) => {
  const rows = await run(Q.indentUpdate, [req.params.id, req.body.qty, req.user.employee_id]);
  if (found(rows, res, 'Only your own open indent can be changed')) res.json(rows[0]);
}));

// Withdraw own open indent without quotations
router.delete('/indents/:id', allow('coordinator', 'store'), wrap(async (req, res) => {
  const rows = await run(Q.indentDelete, [req.params.id, req.user.employee_id]);
  if (found(rows, res, 'Only your own open indent without quotations can be deleted')) res.json({ deleted: rows[0].indent_id });
}));

// Reject an indent
router.post('/indents/:id/reject', allow('purchaser', 'line_manager', 'csco', 'admin'), wrap(async (req, res) => {
  const rows = await run(Q.indentReject, [req.params.id]);
  if (found(rows, res, 'Indent cannot be rejected (not found, already rejected, or it has a live order)')) res.json(rows[0]);
}));

// ---------- Quotations (one RFQ per supplier) ----------
router.get('/indents/:id/quotations', wrap(async (req, res) => {
  res.json(await run(Q.indentQuotations, [req.params.id]));
}));

router.post('/indents/:id/quotations', allow('purchaser'), need('supplier_id', 'quoted_rate'), wrap(async (req, res) => {
  const { supplier_id, quoted_rate, discount, negotiated_rate, rfq_no } = req.body;
  const rows = await run(Q.quotationCreate, [req.params.id, supplier_id, rfq_no ?? null, quoted_rate, discount ?? null, negotiated_rate ?? null]);
  res.status(201).json(rows[0]);
}));

router.put('/indents/:id/quotations/:supplierId', allow('purchaser'), wrap(async (req, res) => {
  const { quoted_rate, discount, negotiated_rate } = req.body;
  const rows = await run(Q.quotationUpdate, [req.params.id, req.params.supplierId, quoted_rate ?? null, discount ?? null, negotiated_rate ?? null]);
  if (found(rows, res, 'Quotation not found, or it is already selected for an order')) res.json(rows[0]);
}));

router.delete('/indents/:id/quotations/:supplierId', allow('purchaser'), wrap(async (req, res) => {
  const rows = await run(Q.quotationDelete, [req.params.id, req.params.supplierId]);
  if (found(rows, res, 'Quotation not found, or it is already selected for an order')) res.json({ deleted: rows[0] });
}));

module.exports = router;
