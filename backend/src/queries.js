// EVERY SQL statement used by the application lives here, so the report can be
// generated from the same text (npm run export-queries).
// Fields: screen = application screen, crud = C/R/U/D, purpose = what it does.

const Q = {
  // ---------------- Login ----------------
  login: { screen: 'Login', crud: 'R', purpose: 'Check e-mail and password against the stored bcrypt hash',
    sql: `SELECT e.employee_id, e.name, e.role, e.email, e.dept_id, d.name AS department
FROM employee e JOIN department d ON d.dept_id = e.dept_id
WHERE lower(e.email) = lower($1) AND e.password_hash = crypt($2, e.password_hash)` },
  employeeById: { screen: 'Login', crud: 'R', purpose: 'Load the logged-in employee on every request (role check)',
    sql: `SELECT e.employee_id, e.name, e.role, e.email, e.dept_id, d.name AS department
FROM employee e JOIN department d ON d.dept_id = e.dept_id
WHERE e.employee_id = $1` },

  // ---------------- Dashboard ----------------
  dashboard: { screen: 'Dashboard', crud: 'R', purpose: 'Counts of work waiting at each stage of the purchase flow',
    sql: `SELECT
  (SELECT COUNT(*) FROM indent WHERE status IN ('open','quoted'))              AS open_indents,
  (SELECT COUNT(*) FROM purchase_order WHERE status = 'in_approval')           AS pos_in_approval,
  (SELECT COUNT(*) FROM purchase_order WHERE status = 'approved')              AS ready_to_send,
  (SELECT COUNT(*) FROM purchase_order WHERE status IN ('sent','partial'))     AS awaiting_delivery,
  (SELECT COUNT(*) FROM v_pending_inspection)                                  AS pending_inspection,
  (SELECT COUNT(*) FROM v_low_stock)                                           AS low_stock_items,
  (SELECT COUNT(*) FROM invoice WHERE status <> 'paid')                        AS unpaid_invoices` },

  // ---------------- Departments ----------------
  deptList: { screen: 'Departments', crud: 'R', purpose: 'List departments with monthly budget',
    sql: `SELECT * FROM department ORDER BY dept_id` },
  deptCreate: { screen: 'Departments', crud: 'C', purpose: 'Add a department',
    sql: `INSERT INTO department (name, monthly_budget) VALUES ($1, $2) RETURNING *` },
  deptUpdate: { screen: 'Departments', crud: 'U', purpose: 'Change department name or monthly budget',
    sql: `UPDATE department SET name = COALESCE($2, name), monthly_budget = COALESCE($3, monthly_budget)
WHERE dept_id = $1 RETURNING *` },
  deptDelete: { screen: 'Departments', crud: 'D', purpose: 'Delete a department that has no employees',
    sql: `DELETE FROM department WHERE dept_id = $1 RETURNING dept_id` },

  // ---------------- Employees ----------------
  empList: { screen: 'Employees', crud: 'R', purpose: 'List employees with their department',
    sql: `SELECT e.employee_id, e.dept_id, e.name, e.role, e.email, d.name AS department FROM employee e
JOIN department d ON d.dept_id = e.dept_id ORDER BY e.employee_id` },
  empCreate: { screen: 'Employees', crud: 'C', purpose: 'Add an employee with a role',
    sql: `INSERT INTO employee (dept_id, name, role, email, password_hash)
VALUES ($1, $2, $3, $4, crypt($5, gen_salt('bf'))) RETURNING employee_id, dept_id, name, role, email` },
  empUpdate: { screen: 'Employees', crud: 'U', purpose: 'Change department, name, role or e-mail',
    sql: `UPDATE employee SET dept_id = COALESCE($2, dept_id), name = COALESCE($3, name),
  role = COALESCE($4, role), email = COALESCE($5, email),
  password_hash = COALESCE(crypt($6::text, gen_salt('bf')), password_hash)
WHERE employee_id = $1 RETURNING employee_id, dept_id, name, role, email` },
  empDelete: { screen: 'Employees', crud: 'D', purpose: 'Delete an employee with no history',
    sql: `DELETE FROM employee WHERE employee_id = $1 RETURNING employee_id` },

  // ---------------- Items & stock ----------------
  itemList: { screen: 'Items and Stock', crud: 'R', purpose: 'List items with stock and a low-stock flag',
    sql: `SELECT *, (reorder_level > 0 AND stock_qty <= reorder_level) AS low_stock
FROM item ORDER BY item_id` },
  itemCreate: { screen: 'Items and Stock', crud: 'C', purpose: 'Add an item',
    sql: `INSERT INTO item (name, specs, unit, stock_qty, reorder_level, inspection_days)
VALUES ($1, $2, $3, COALESCE($4, 0), COALESCE($5, 0), COALESCE($6, 1)) RETURNING *` },
  itemUpdate: { screen: 'Items and Stock', crud: 'U', purpose: 'Change item details (stock changes only through receipts and issues)',
    sql: `UPDATE item SET name = COALESCE($2, name), specs = COALESCE($3, specs), unit = COALESCE($4, unit),
  reorder_level = COALESCE($5, reorder_level), inspection_days = COALESCE($6, inspection_days)
WHERE item_id = $1 RETURNING *` },
  itemDelete: { screen: 'Items and Stock', crud: 'D', purpose: 'Delete an item that was never requested',
    sql: `DELETE FROM item WHERE item_id = $1 RETURNING item_id` },
  itemIssue: { screen: 'Items and Stock', crud: 'U', purpose: 'Issue stock from the store (procedure sp_issue_item; may trigger a reorder indent)',
    sql: `SELECT sp_issue_item($1, $2)` },
  lowStock: { screen: 'Items and Stock', crud: 'R', purpose: 'Items at or below their reorder level (view v_low_stock)',
    sql: `SELECT * FROM v_low_stock ORDER BY name` },

  // ---------------- Suppliers ----------------
  supList: { screen: 'Suppliers', crud: 'R', purpose: 'List suppliers with eligibility status',
    sql: `SELECT *, (fbr_registered AND visit_done AND induction_status = 'approved') AS eligible
FROM supplier ORDER BY supplier_id` },
  supCreate: { screen: 'Suppliers', crud: 'C', purpose: 'Add a new supplier (induction starts as pending)',
    sql: `INSERT INTO supplier (name, phone, address, fbr_registered, visit_done, induction_status)
VALUES ($1, $2, $3, COALESCE($4, FALSE), COALESCE($5, FALSE), COALESCE($6, 'pending')) RETURNING *` },
  supUpdate: { screen: 'Suppliers', crud: 'U', purpose: 'Update supplier details, FBR, visit or induction status',
    sql: `UPDATE supplier SET name = COALESCE($2, name), phone = COALESCE($3, phone), address = COALESCE($4, address),
  fbr_registered = COALESCE($5, fbr_registered), visit_done = COALESCE($6, visit_done),
  induction_status = COALESCE($7, induction_status)
WHERE supplier_id = $1 RETURNING *` },
  supDelete: { screen: 'Suppliers', crud: 'D', purpose: 'Delete a supplier that never quoted',
    sql: `DELETE FROM supplier WHERE supplier_id = $1 RETURNING supplier_id` },

  // ---------------- Indents ----------------
  indentList: { screen: 'Indents', crud: 'R', purpose: 'List indents with item, requester, department, quotation count and ordered quantity',
    sql: `SELECT i.indent_id, i.item_id, it.name AS item, it.unit, i.qty, i.type, i.status, i.created_on,
       r.name AS requested_by_name, d.name AS department,
       (SELECT COUNT(*) FROM quotation q WHERE q.indent_id = i.indent_id) AS quotation_count,
       COALESCE((SELECT SUM(p.qty) FROM purchase_order p
                  WHERE p.indent_id = i.indent_id AND p.status NOT IN ('rejected','cancelled')), 0) AS ordered_qty
FROM indent i
JOIN item it ON it.item_id = i.item_id
JOIN employee r ON r.employee_id = i.requested_by
JOIN department d ON d.dept_id = r.dept_id
WHERE ($1::text IS NULL OR i.status = $1)
  AND ($2::int  IS NULL OR r.dept_id = $2)
ORDER BY i.created_on DESC, i.indent_id DESC` },
  indentGet: { screen: 'Indents', crud: 'R', purpose: 'Open one indent',
    sql: `SELECT i.indent_id, i.item_id, it.name AS item, it.unit, i.qty, i.type, i.status, i.created_on,
       r.name AS requested_by_name, d.name AS department,
       COALESCE((SELECT SUM(p.qty) FROM purchase_order p
                  WHERE p.indent_id = i.indent_id AND p.status NOT IN ('rejected','cancelled')), 0) AS ordered_qty
FROM indent i
JOIN item it ON it.item_id = i.item_id
JOIN employee r ON r.employee_id = i.requested_by
JOIN department d ON d.dept_id = r.dept_id
WHERE i.indent_id = $1` },
  indentCreate: { screen: 'Indents', crud: 'C', purpose: 'Raise an indent (trigger T1 allows only a coordinator, BR2)',
    sql: `INSERT INTO indent (item_id, requested_by, qty, type)
VALUES ($1, $2, $3, COALESCE($4, 'new')) RETURNING *` },
  indentUpdate: { screen: 'Indents', crud: 'U', purpose: "Change the quantity of the requester's own open indent",
    sql: `UPDATE indent SET qty = $2
WHERE indent_id = $1 AND status = 'open' AND requested_by = $3 RETURNING *` },
  indentDelete: { screen: 'Indents', crud: 'D', purpose: 'Withdraw an open indent that has no quotations',
    sql: `DELETE FROM indent
WHERE indent_id = $1 AND status = 'open' AND requested_by = $2
  AND NOT EXISTS (SELECT 1 FROM quotation q WHERE q.indent_id = indent.indent_id)
RETURNING indent_id` },
  indentReject: { screen: 'Indents', crud: 'U', purpose: 'Reject an indent that has no live purchase order',
    sql: `UPDATE indent SET status = 'rejected'
WHERE indent_id = $1 AND status IN ('open','quoted')
  AND NOT EXISTS (SELECT 1 FROM purchase_order p
                   WHERE p.indent_id = indent.indent_id AND p.status NOT IN ('rejected','cancelled'))
RETURNING *` },

  // ---------------- Quotations ----------------
  indentQuotations: { screen: 'Quotations', crud: 'R', purpose: 'Quotations of one indent with supplier name and savings against the 8% KPI',
    sql: `SELECT q.indent_id, q.supplier_id, s.name AS supplier, q.rfq_no, q.quoted_rate, q.discount,
       q.negotiated_rate, q.is_selected, q.quoted_on, n.savings_pct, n.meets_kpi
FROM quotation q
JOIN supplier s ON s.supplier_id = q.supplier_id
LEFT JOIN v_negotiation_savings n ON n.indent_id = q.indent_id AND n.rfq_no = q.rfq_no
WHERE q.indent_id = $1 ORDER BY q.quoted_rate` },
  quotationCreate: { screen: 'Quotations', crud: 'C', purpose: 'Record one supplier quotation (triggers T2 and T3 check eligibility and update the indent)',
    sql: `INSERT INTO quotation (indent_id, supplier_id, rfq_no, quoted_rate, discount, negotiated_rate)
VALUES ($1::int, $2::int, COALESCE($3, 'RFQ-' || $1::text || '-' || $2::text), $4, COALESCE($5, 0), $6)
RETURNING *` },
  quotationUpdate: { screen: 'Quotations', crud: 'U', purpose: 'Enter discount and negotiated rate (not after the quotation is selected)',
    sql: `UPDATE quotation SET quoted_rate = COALESCE($3, quoted_rate), discount = COALESCE($4, discount),
  negotiated_rate = COALESCE($5, negotiated_rate)
WHERE indent_id = $1 AND supplier_id = $2 AND NOT is_selected RETURNING *` },
  quotationDelete: { screen: 'Quotations', crud: 'D', purpose: 'Remove a quotation that was not selected',
    sql: `DELETE FROM quotation WHERE indent_id = $1 AND supplier_id = $2 AND NOT is_selected
RETURNING indent_id, supplier_id` },

  // ---------------- Purchase orders ----------------
  poList: { screen: 'Purchase Orders', crud: 'R', purpose: 'List purchase orders with progress (view v_po_summary)',
    sql: `SELECT * FROM v_po_summary
WHERE ($1::text IS NULL OR status = $1) AND ($2::text IS NULL OR department = $2)
ORDER BY po_id DESC` },
  poGet: { screen: 'Purchase Orders', crud: 'R', purpose: 'Open one purchase order',
    sql: `SELECT * FROM v_po_summary WHERE po_id = $1` },
  poApprovals: { screen: 'Purchase Orders', crud: 'R', purpose: 'The four approval levels of an order',
    sql: `SELECT a.level,
       CASE a.level WHEN 1 THEN 'Line Manager' WHEN 2 THEN 'General Manager'
                    WHEN 3 THEN 'Department GM' ELSE 'CSCO' END AS level_name,
       a.status, e.name AS approver, a.acted_on
FROM po_approval a LEFT JOIN employee e ON e.employee_id = a.approver_id
WHERE a.po_id = $1 ORDER BY a.level` },
  poReceipts: { screen: 'Purchase Orders', crud: 'R', purpose: 'Goods receipts of an order',
    sql: `SELECT g.po_id, g.grn_seq, g.received_qty, g.accepted_qty, g.rejected_qty, g.received_on,
       g.inspection_due_on, g.status, e.name AS confirmed_by_name
FROM goods_receipt g LEFT JOIN employee e ON e.employee_id = g.confirmed_by
WHERE g.po_id = $1 ORDER BY g.grn_seq` },
  poInvoices: { screen: 'Purchase Orders', crud: 'R', purpose: 'Invoices of an order',
    sql: `SELECT v.po_id, v.invoice_no, v.amount, v.invoice_date, v.status, v.paid_on, e.name AS booked_by_name
FROM invoice v JOIN employee e ON e.employee_id = v.booked_by
WHERE v.po_id = $1 ORDER BY v.invoice_date, v.invoice_no` },
  poCreate: { screen: 'Purchase Orders', crud: 'C', purpose: 'Create an order from the chosen quotation (procedure sp_create_po)',
    sql: `SELECT sp_create_po($1, $2, $3, $4) AS po_id` },
  poSend: { screen: 'Purchase Orders', crud: 'U', purpose: 'Send a fully approved order with its delivery due date (sp_send_po)',
    sql: `SELECT sp_send_po($1, $2)` },
  poCancel: { screen: 'Purchase Orders', crud: 'U', purpose: 'Cancel an order (sp_cancel_po, CSCO only)',
    sql: `SELECT sp_cancel_po($1, $2)` },

  // ---------------- Approvals ----------------
  pendingApprovals: { screen: 'Approvals', crud: 'R', purpose: "Orders waiting for the logged-in approver's level",
    sql: `SELECT p.po_id, a.level, it.name AS item, s.name AS supplier, d.name AS department,
       p.qty, p.rate, p.qty * p.rate AS po_value, p.po_date
FROM po_approval a
JOIN purchase_order p ON p.po_id = a.po_id
JOIN indent i ON i.indent_id = p.indent_id
JOIN item it ON it.item_id = i.item_id
JOIN supplier s ON s.supplier_id = p.supplier_id
JOIN employee r ON r.employee_id = i.requested_by
JOIN department d ON d.dept_id = r.dept_id
WHERE p.status = 'in_approval' AND a.status = 'pending' AND a.level = $1
  AND NOT EXISTS (SELECT 1 FROM po_approval b
                   WHERE b.po_id = a.po_id AND b.level < a.level AND b.status <> 'approved')
  AND (a.level <> 3 OR r.dept_id = $2)
  AND p.created_by <> $3
ORDER BY p.po_date, p.po_id` },
  poApprove: { screen: 'Approvals', crud: 'U', purpose: 'Approve or reject one level (sp_approve_po; triggers T7 and T8 enforce order, role and budget)',
    sql: `SELECT sp_approve_po($1, $2, $3, $4)` },

  // ---------------- Goods receipt ----------------
  receiptList: { screen: 'Goods Receipt', crud: 'R', purpose: 'List goods receipts with item and supplier',
    sql: `SELECT g.po_id, g.grn_seq, it.name AS item, s.name AS supplier, g.received_qty, g.accepted_qty,
       g.rejected_qty, g.received_on, g.inspection_due_on, g.status
FROM goods_receipt g
JOIN purchase_order p ON p.po_id = g.po_id
JOIN indent i ON i.indent_id = p.indent_id
JOIN item it ON it.item_id = i.item_id
JOIN supplier s ON s.supplier_id = p.supplier_id
WHERE ($1::text IS NULL OR g.status = $1)
ORDER BY g.po_id DESC, g.grn_seq DESC` },
  pendingInspection: { screen: 'Goods Receipt', crud: 'R', purpose: 'Receipts waiting for inspection (view v_pending_inspection)',
    sql: `SELECT * FROM v_pending_inspection ORDER BY days_left, po_id` },
  receiptCreate: { screen: 'Goods Receipt', crud: 'C', purpose: 'Record a delivery against a sent order (sp_receive_goods; trigger T9 sets number and inspection date)',
    sql: `SELECT sp_receive_goods($1, $2, COALESCE($3::date, CURRENT_DATE)) AS grn_seq` },
  receiptConfirm: { screen: 'Goods Receipt', crud: 'U', purpose: 'Confirm inspection: accepted and rejected quantity (sp_confirm_receipt; trigger T11 updates stock and PO status)',
    sql: `SELECT sp_confirm_receipt($1, $2, $3, $4, $5)` },
  receiptAutoPost: { screen: 'Goods Receipt', crud: 'U', purpose: 'Post receipts whose inspection window has ended (sp_auto_post_receipts)',
    sql: `SELECT sp_auto_post_receipts() AS posted` },

  // ---------------- Invoices ----------------
  invoiceList: { screen: 'Invoices', crud: 'R', purpose: 'List invoices with supplier and item',
    sql: `SELECT v.po_id, v.invoice_no, v.amount, v.invoice_date, v.status, v.paid_on,
       s.name AS supplier, it.name AS item, e.name AS booked_by_name
FROM invoice v
JOIN purchase_order p ON p.po_id = v.po_id
JOIN supplier s ON s.supplier_id = p.supplier_id
JOIN indent i ON i.indent_id = p.indent_id
JOIN item it ON it.item_id = i.item_id
JOIN employee e ON e.employee_id = v.booked_by
WHERE ($1::text IS NULL OR v.status = $1)
ORDER BY v.invoice_date DESC, v.po_id DESC` },
  invoiceBook: { screen: 'Invoices', crud: 'C', purpose: 'Book an invoice (sp_book_invoice; trigger T13 allows Finance only, accepted goods only)',
    sql: `SELECT sp_book_invoice($1, $2, $3, $4, COALESCE($5::date, CURRENT_DATE))` },
  invoiceStatus: { screen: 'Invoices', crud: 'U', purpose: 'Verify, then pay an invoice (sp_set_invoice_status; trigger T14 enforces the order)',
    sql: `SELECT sp_set_invoice_status($1, $2, $3)` },

  // ---------------- Reports ----------------
  repSupplierPerformance: { screen: 'Reports', crud: 'R', purpose: 'Supplier delivery performance (view v_supplier_performance)',
    sql: `SELECT * FROM v_supplier_performance ORDER BY on_time_pct DESC NULLS LAST, supplier` },
  repDepartmentSpend: { screen: 'Reports', crud: 'R', purpose: 'Department spend against monthly budget (view v_department_spend)',
    sql: `SELECT * FROM v_department_spend ORDER BY dept_id` },
  repNegotiation: { screen: 'Reports', crud: 'R', purpose: 'Negotiation savings against the 8% KPI (view v_negotiation_savings)',
    sql: `SELECT * FROM v_negotiation_savings ORDER BY indent_id, savings_pct DESC` },
  repOverdueIndents: { screen: 'Reports', crud: 'R', purpose: 'Indents waiting too long (view v_overdue_indents)',
    sql: `SELECT * FROM v_overdue_indents ORDER BY days_waiting DESC` },
};

module.exports = Q;
