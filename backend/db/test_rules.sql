-- Rule tests: run AFTER procure_to_stock.sql. Prints PASS or FAIL per rule, then rolls back.

BEGIN;

-- must_fail: the statement has to be blocked
CREATE OR REPLACE FUNCTION pg_temp.must_fail(p_name TEXT, p_sql TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    BEGIN
        EXECUTE p_sql;
        RAISE NOTICE 'FAIL  % : the statement was accepted but should have been blocked', p_name;
    EXCEPTION WHEN OTHERS THEN
        RAISE NOTICE 'PASS  % -> %', p_name, SQLERRM;
    END;
END $$;

CREATE OR REPLACE FUNCTION pg_temp.must_fail_with_state(p_name TEXT, p_sql TEXT, p_state TEXT)
RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    BEGIN
        EXECUTE p_sql;
        RAISE EXCEPTION 'expected SQLSTATE %, but the statement was accepted', p_state;
    EXCEPTION WHEN OTHERS THEN
        IF SQLSTATE = p_state THEN
            RAISE NOTICE 'PASS  % -> SQLSTATE %', p_name, p_state;
        ELSE
            RAISE NOTICE 'FAIL  % : expected SQLSTATE %, got % (%)', p_name, p_state, SQLSTATE, SQLERRM;
        END IF;
    END;
END $$;

-- must_be_true: the condition has to hold
CREATE OR REPLACE FUNCTION pg_temp.must_be_true(p_name TEXT, p_sql TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE v BOOLEAN;
BEGIN
    EXECUTE p_sql INTO v;
    IF v THEN RAISE NOTICE 'PASS  %', p_name; ELSE RAISE NOTICE 'FAIL  % : condition is false', p_name; END IF;
END $$;

-- make the tests independent of the day the sample data was loaded:
-- put the pending receipt of PO 2 back inside its inspection window
ALTER TABLE goods_receipt DISABLE TRIGGER trg_receipt_before_update;
UPDATE goods_receipt SET inspection_due_on = CURRENT_DATE + 3 WHERE po_id = 2 AND grn_seq = 2;
ALTER TABLE goods_receipt ENABLE TRIGGER trg_receipt_before_update;

-- BR2  only a coordinator raises an indent
SELECT pg_temp.must_fail('BR2  purchaser cannot raise an indent',
  $$INSERT INTO indent (item_id, requested_by, qty) VALUES (1, 1, 10)$$);

-- BR3  ineligible suppliers cannot quote
SELECT pg_temp.must_fail('BR3  supplier not FBR registered / not inducted cannot quote',
  $$INSERT INTO quotation (indent_id, supplier_id, rfq_no, quoted_rate) VALUES (5, 5, 'RFQ-T1', 100)$$);
SELECT pg_temp.must_fail('BR3  blocked supplier cannot quote',
  $$INSERT INTO quotation (indent_id, supplier_id, rfq_no, quoted_rate) VALUES (5, 7, 'RFQ-T2', 100)$$);

-- BR4  one quote per supplier per indent, unique RFQ number
SELECT pg_temp.must_fail('BR4  same supplier cannot quote twice for one indent',
  $$INSERT INTO quotation (indent_id, supplier_id, rfq_no, quoted_rate) VALUES (6, 2, 'RFQ-T3', 100)$$);
SELECT pg_temp.must_fail('BR4  RFQ number must be unique',
  $$INSERT INTO quotation (indent_id, supplier_id, rfq_no, quoted_rate) VALUES (5, 1, 'RFQ-1001', 100)$$);

-- BR5  negotiated rate cannot exceed the quoted rate
SELECT pg_temp.must_fail('BR5  negotiated rate above quoted rate',
  $$UPDATE quotation SET negotiated_rate = 99999 WHERE indent_id = 6 AND supplier_id = 3$$);

-- BR4  minimum quotations (indent 5 has none; add one and try to order)
INSERT INTO quotation (indent_id, supplier_id, rfq_no, quoted_rate, negotiated_rate) VALUES (5, 2, 'RFQ-T4', 12000, 11000);
SELECT pg_temp.must_fail('BR4  PO with too few quotations',
  $$SELECT sp_create_po(5, 2, 4, 1)$$);

-- BR6  a PO needs a quotation from the same supplier and a negotiated rate
SELECT pg_temp.must_fail('BR6  PO to a supplier who did not quote',
  $$SELECT sp_create_po(6, 8, 5, 1)$$);
SELECT pg_temp.must_fail('BR6  PO from a quotation without a negotiated rate',
  $$SELECT sp_create_po(6, 3, 5, 1)$$);
SELECT pg_temp.must_fail('BR6  PO quantity above the indent quantity',
  $$SELECT sp_create_po(6, 2, 11, 1)$$);
SELECT pg_temp.must_fail('BR12 only a purchaser creates a PO',
  $$SELECT sp_create_po(6, 2, 10, 6)$$);

-- BR7  approval order, roles and creator
SELECT pg_temp.must_fail('BR7  approving level 4 before level 3',
  $$SELECT sp_approve_po(4, 4, 5)$$);
SELECT pg_temp.must_fail('BR7  wrong role at level 3 (purchaser)',
  $$SELECT sp_approve_po(4, 3, 1)$$);
SELECT pg_temp.must_fail('BR1  level 3 must be the GM of the REQUESTING department',
  $$SELECT sp_approve_po(4, 3, 9)$$);
SELECT pg_temp.must_fail('BR7  a level cannot be approved twice',
  $$SELECT sp_approve_po(4, 1, 3)$$);
SELECT pg_temp.must_fail('BR7  PO cannot be sent before full approval',
  $$SELECT sp_send_po(4, CURRENT_DATE + 15)$$);

-- BR1  department budget
UPDATE department SET monthly_budget = 1000 WHERE dept_id = 2;
SELECT pg_temp.must_fail('BR1  PO above the department monthly budget',
  $$SELECT sp_approve_po(4, 3, 8)$$);
UPDATE department SET monthly_budget = 2000000 WHERE dept_id = 2;

-- BR7  a rejection stops the PO
SELECT sp_approve_po(4, 3, 8);
SELECT pg_temp.must_be_true('BR7  level 3 approved by the right GM', $$SELECT status = 'approved' FROM po_approval WHERE po_id = 4 AND level = 3$$);
SELECT sp_approve_po(4, 4, 5, FALSE);
SELECT pg_temp.must_be_true('BR7  a rejection at level 4 rejects the PO', $$SELECT status = 'rejected' FROM purchase_order WHERE po_id = 4$$);
SELECT pg_temp.must_be_true('BR7  rejected PO returns the indent to quoted', $$SELECT status = 'quoted' FROM indent WHERE indent_id = 4$$);

-- BR9  receipts
SELECT pg_temp.must_fail('BR9  goods against a PO that was not sent',
  $$SELECT sp_receive_goods(4, 5)$$);
SELECT pg_temp.must_fail('BR9  total received above the ordered quantity',
  $$SELECT sp_receive_goods(2, 150)$$);
SELECT pg_temp.must_fail('BR9  received must equal accepted plus rejected',
  $$SELECT sp_confirm_receipt(2, 2, 60, 10, 7)$$);
SELECT pg_temp.must_fail('BR9  a posted receipt cannot be changed',
  $$UPDATE goods_receipt SET accepted_qty = 100, rejected_qty = 0 WHERE po_id = 2 AND grn_seq = 1$$);

-- BR10 GRN posting
SELECT pg_temp.must_fail('BR10 GRN cannot be posted without user confirmation inside the window',
  $$UPDATE goods_receipt SET status = 'posted', accepted_qty = 100 WHERE po_id = 2 AND grn_seq = 2$$);
SELECT pg_temp.must_be_true('BR10 auto-post leaves receipts inside the window alone',
  $$SELECT sp_auto_post_receipts() = 0$$);
-- simulate the window passing (trigger off for this one update)
ALTER TABLE goods_receipt DISABLE TRIGGER trg_receipt_before_update;
UPDATE goods_receipt SET inspection_due_on = CURRENT_DATE - 1 WHERE po_id = 2 AND grn_seq = 2;
ALTER TABLE goods_receipt ENABLE TRIGGER trg_receipt_before_update;
SELECT pg_temp.must_be_true('BR10 auto-post posts a receipt after its window', $$SELECT sp_auto_post_receipts() = 1$$);
SELECT pg_temp.must_be_true('BR10 auto-post added the quantity to stock (215 + 100)', $$SELECT stock_qty = 315 FROM item WHERE item_id = 2$$);
SELECT pg_temp.must_be_true('BR9  PO stays partial until the full quantity is accepted (195 of 200)', $$SELECT status = 'partial' FROM purchase_order WHERE po_id = 2$$);

-- BR10 stock and reorder
SELECT pg_temp.must_fail('Stock cannot go negative', $$SELECT sp_issue_item(8, 100)$$);
SELECT sp_issue_item(7, 28);
SELECT pg_temp.must_be_true('BR10 stock at reorder level raises a reorder indent',
  $$SELECT COUNT(*) = 1 FROM indent WHERE item_id = 7 AND type = 'reorder' AND status = 'open'$$);
SELECT sp_issue_item(7, 2);
SELECT pg_temp.must_be_true('BR10 no second reorder indent while one is open',
  $$SELECT COUNT(*) = 1 FROM indent WHERE item_id = 7 AND type = 'reorder'$$);

-- BR11 / BR12 invoices
SELECT pg_temp.must_fail('BR12 only Finance books invoices',
  $$SELECT sp_book_invoice(2, 'INV-T1', 1, 1000)$$);
SELECT pg_temp.must_fail('BR11 no invoice for a PO without accepted goods',
  $$SELECT sp_book_invoice(4, 'INV-T2', 11, 1000)$$);
SELECT pg_temp.must_fail_with_state('BR11 invoice number unique within the PO',
  $$SELECT sp_book_invoice(2, 'INV-2001', 11, 1000)$$, '23505');
SELECT pg_temp.must_fail('BR11 invoice cannot be paid before it is verified',
  $$SELECT sp_set_invoice_status(2, 'INV-2001', 'paid')$$);
SELECT sp_set_invoice_status(2, 'INV-2001', 'verified');
SELECT sp_set_invoice_status(2, 'INV-2001', 'paid');
SELECT pg_temp.must_be_true('BR11 verified then paid sets the paid date', $$SELECT paid_on = CURRENT_DATE FROM invoice WHERE po_id = 2 AND invoice_no = 'INV-2001'$$);
SELECT pg_temp.must_fail('BR11 a paid invoice cannot go back',
  $$SELECT sp_set_invoice_status(2, 'INV-2001', 'verified')$$);

SELECT pg_temp.must_fail('BR11 invoice above the value of accepted goods',
  $$SELECT sp_book_invoice(2, 'INV-T3', 11, 99999999)$$);

-- Cancel
SELECT pg_temp.must_fail('Only the CSCO cancels a PO',
  $$SELECT sp_cancel_po(3, 1)$$);

ROLLBACK;
