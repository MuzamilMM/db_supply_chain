const express = require('express');
const { run } = require('../db');
const Q = require('../queries');
const { wrap, allow, need, found } = require('../middleware');

const router = express.Router();

const LEVEL_OF_ROLE = { line_manager: 1, gm: 2, dept_gm: 3, csco: 4 };

// List purchase orders (optionally ?status=). A coordinator sees only his department.
router.get('/purchase-orders', wrap(async (req, res) => {
  const dept = req.user.role === 'coordinator' ? req.user.department : null;
  res.json(await run(Q.poList, [req.query.status || null, dept]));
}));

// Orders waiting for the logged-in approver (own level only)
router.get('/approvals/pending', allow('line_manager', 'gm', 'dept_gm', 'csco'), wrap(async (req, res) => {
  const level = LEVEL_OF_ROLE[req.user.role];
  res.json(await run(Q.pendingApprovals, [level, req.user.dept_id, req.user.employee_id]));
}));

// One order with approvals, receipts and invoices
router.get('/purchase-orders/:id', wrap(async (req, res) => {
  const rows = await run(Q.poGet, [req.params.id]);
  if (!found(rows, res, 'Purchase order not found')) return;
  const [approvals, receipts, invoices] = await Promise.all([
    run(Q.poApprovals, [req.params.id]),
    run(Q.poReceipts, [req.params.id]),
    run(Q.poInvoices, [req.params.id]),
  ]);
  res.json({ ...rows[0], approvals, receipts, invoices });
}));

// Create an order from the chosen quotation (sp_create_po)
router.post('/purchase-orders', allow('purchaser'), need('indent_id', 'supplier_id', 'qty'), wrap(async (req, res) => {
  const { indent_id, supplier_id, qty } = req.body;
  const [{ po_id }] = await run(Q.poCreate, [indent_id, supplier_id, qty, req.user.employee_id]);
  const [po] = await run(Q.poGet, [po_id]);
  res.status(201).json(po);
}));

// Approve or reject one level (sp_approve_po). Body: { level, approve: true|false }
router.post('/purchase-orders/:id/approve', allow('line_manager', 'gm', 'dept_gm', 'csco'), need('level'), wrap(async (req, res) => {
  const approve = req.body.approve === undefined ? true : Boolean(req.body.approve);
  await run(Q.poApprove, [req.params.id, req.body.level, req.user.employee_id, approve]);
  const [po] = await run(Q.poGet, [req.params.id]);
  res.json(po);
}));

// Send an approved order with its delivery due date (sp_send_po)
router.post('/purchase-orders/:id/send', allow('purchaser'), need('delivery_due'), wrap(async (req, res) => {
  await run(Q.poSend, [req.params.id, req.body.delivery_due]);
  const [po] = await run(Q.poGet, [req.params.id]);
  res.json(po);
}));

// Cancel an order (sp_cancel_po, CSCO only)
router.post('/purchase-orders/:id/cancel', allow('csco'), wrap(async (req, res) => {
  await run(Q.poCancel, [req.params.id, req.user.employee_id]);
  const [po] = await run(Q.poGet, [req.params.id]);
  res.json(po);
}));

module.exports = router;
