const express = require('express');
const { run } = require('../db');
const Q = require('../queries');
const { wrap, allow, need } = require('../middleware');

const router = express.Router();

// ================= Goods receipt =================
router.get('/receipts', wrap(async (req, res) => {
  res.json(await run(Q.receiptList, [req.query.status || null]));
}));

router.get('/receipts/pending-inspection', wrap(async (req, res) => {
  res.json(await run(Q.pendingInspection));
}));

// Store records a delivery against a sent order (sp_receive_goods)
router.post('/purchase-orders/:id/receipts', allow('store'), need('received_qty'), wrap(async (req, res) => {
  const [{ grn_seq }] = await run(Q.receiptCreate, [req.params.id, req.body.received_qty, req.body.received_on ?? null]);
  res.status(201).json({ po_id: Number(req.params.id), grn_seq });
}));

// The user (coordinator) or store confirms inspection (sp_confirm_receipt)
router.post('/receipts/:po/:seq/confirm', allow('coordinator', 'store'), need('accepted_qty', 'rejected_qty'), wrap(async (req, res) => {
  await run(Q.receiptConfirm, [req.params.po, req.params.seq, req.body.accepted_qty, req.body.rejected_qty, req.user.employee_id]);
  const rows = await run(Q.receiptList, [null]);
  res.json(rows.find((r) => String(r.po_id) === req.params.po && String(r.grn_seq) === req.params.seq));
}));

// Post receipts whose inspection window has ended (sp_auto_post_receipts)
router.post('/receipts/auto-post', allow('store', 'admin'), wrap(async (req, res) => {
  const [{ posted }] = await run(Q.receiptAutoPost);
  res.json({ posted });
}));

// ================= Invoices =================
router.get('/invoices', wrap(async (req, res) => {
  res.json(await run(Q.invoiceList, [req.query.status || null]));
}));

// Finance books an invoice (sp_book_invoice)
router.post('/invoices', allow('finance'), need('po_id', 'invoice_no', 'amount'), wrap(async (req, res) => {
  const { po_id, invoice_no, amount, invoice_date } = req.body;
  await run(Q.invoiceBook, [po_id, invoice_no, req.user.employee_id, amount, invoice_date ?? null]);
  res.status(201).json({ po_id: Number(po_id), invoice_no, status: 'submitted' });
}));

// Verify, then pay (sp_set_invoice_status). Body: { status: 'verified' | 'paid' }
router.post('/invoices/:po/:no/status', allow('finance'), need('status'), wrap(async (req, res) => {
  await run(Q.invoiceStatus, [req.params.po, req.params.no, req.body.status]);
  const rows = await run(Q.invoiceList, [null]);
  res.json(rows.find((r) => String(r.po_id) === req.params.po && r.invoice_no === req.params.no));
}));

// ================= Dashboard and reports =================
router.get('/dashboard', wrap(async (req, res) => res.json((await run(Q.dashboard))[0])));
router.get('/reports/supplier-performance', wrap(async (req, res) => res.json(await run(Q.repSupplierPerformance))));
router.get('/reports/department-spend', wrap(async (req, res) => res.json(await run(Q.repDepartmentSpend))));
router.get('/reports/negotiation-savings', wrap(async (req, res) => res.json(await run(Q.repNegotiation))));
router.get('/reports/overdue-indents', wrap(async (req, res) => res.json(await run(Q.repOverdueIndents))));

module.exports = router;
