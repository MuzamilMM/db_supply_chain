-- CS 341 Database Systems, Fall 2026 | Procure-to-Stock Management System
-- Team: Muzamil Sajjad (29350), Muhammad Umair (29341), Ajeet Kumar (30559)
-- PostgreSQL. Safe to re-run: drops and recreates everything.

-- 0. CLEAN UP
CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- bcrypt password hashing

DROP TABLE IF EXISTS invoice, goods_receipt, po_approval, purchase_order,
                     quotation, indent, supplier, item, employee, department CASCADE;

-- 1. TABLES

-- Strong entities
CREATE TABLE department (
    dept_id         SERIAL PRIMARY KEY,
    name            VARCHAR(60)  NOT NULL UNIQUE,
    monthly_budget  NUMERIC(14,2) NOT NULL CHECK (monthly_budget >= 0)
);

CREATE TABLE employee (
    employee_id  SERIAL PRIMARY KEY,
    dept_id      INT          NOT NULL REFERENCES department(dept_id),
    name         VARCHAR(80)  NOT NULL,
    role         VARCHAR(20)  NOT NULL
                 CHECK (role IN ('coordinator','purchaser','line_manager','gm',
                                 'dept_gm','csco','store','finance','admin')),
    email        VARCHAR(100) NOT NULL,
    password_hash TEXT        -- bcrypt hash; NULL means the person cannot sign in
);

CREATE TABLE item (
    item_id          SERIAL PRIMARY KEY,
    name             VARCHAR(100)  NOT NULL,
    specs            TEXT,
    unit             VARCHAR(20)   NOT NULL,
    stock_qty        NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
    reorder_level    NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (reorder_level >= 0),
    inspection_days  INT           NOT NULL DEFAULT 1 CHECK (inspection_days >= 0)
);

CREATE TABLE supplier (
    supplier_id       SERIAL PRIMARY KEY,
    name              VARCHAR(100) NOT NULL,
    phone             VARCHAR(20),
    address           VARCHAR(200),
    fbr_registered    BOOLEAN NOT NULL DEFAULT FALSE,
    visit_done        BOOLEAN NOT NULL DEFAULT FALSE,
    induction_status  VARCHAR(10) NOT NULL DEFAULT 'pending'
                      CHECK (induction_status IN ('pending','approved','blocked'))
);

CREATE TABLE indent (
    indent_id     SERIAL PRIMARY KEY,
    item_id       INT           NOT NULL REFERENCES item(item_id),
    requested_by  INT           NOT NULL REFERENCES employee(employee_id),
    qty           NUMERIC(12,2) NOT NULL CHECK (qty > 0),
    type          VARCHAR(10)   NOT NULL DEFAULT 'new' CHECK (type IN ('new','reorder')),
    status        VARCHAR(12)   NOT NULL DEFAULT 'open'
                  CHECK (status IN ('open','quoted','po_created','rejected')),
    created_on    DATE          NOT NULL DEFAULT CURRENT_DATE
);

CREATE TABLE purchase_order (
    po_id         SERIAL PRIMARY KEY,
    indent_id     INT           NOT NULL,
    supplier_id   INT           NOT NULL,
    created_by    INT           NOT NULL REFERENCES employee(employee_id),
    qty           NUMERIC(12,2) NOT NULL CHECK (qty > 0),
    rate          NUMERIC(12,2) NOT NULL CHECK (rate > 0),
    po_date       DATE          NOT NULL DEFAULT CURRENT_DATE,
    delivery_due  DATE,
    status        VARCHAR(12)   NOT NULL DEFAULT 'in_approval'
                  CHECK (status IN ('in_approval','approved','sent','partial',
                                    'closed','cancelled','rejected')),
    CHECK (delivery_due IS NULL OR delivery_due >= po_date)
);

-- Weak entities
CREATE TABLE quotation (
    indent_id        INT           NOT NULL REFERENCES indent(indent_id) ON DELETE CASCADE,
    supplier_id      INT           NOT NULL REFERENCES supplier(supplier_id),
    rfq_no           VARCHAR(30)   NOT NULL UNIQUE,
    quoted_rate      NUMERIC(12,2) NOT NULL CHECK (quoted_rate > 0),
    discount         NUMERIC(5,2)  NOT NULL DEFAULT 0 CHECK (discount BETWEEN 0 AND 100),  -- percent
    negotiated_rate  NUMERIC(12,2),
    is_selected      BOOLEAN       NOT NULL DEFAULT FALSE,
    quoted_on        DATE          NOT NULL DEFAULT CURRENT_DATE,
    PRIMARY KEY (indent_id, supplier_id),
    CHECK (negotiated_rate IS NULL OR (negotiated_rate > 0 AND negotiated_rate <= quoted_rate))
);

-- BR6: PO must use a quotation of the same indent and supplier
ALTER TABLE purchase_order
    ADD CONSTRAINT fk_po_quotation
    FOREIGN KEY (indent_id, supplier_id) REFERENCES quotation(indent_id, supplier_id);

CREATE TABLE po_approval (
    po_id        INT         NOT NULL REFERENCES purchase_order(po_id) ON DELETE CASCADE,
    level        SMALLINT    NOT NULL CHECK (level BETWEEN 1 AND 4),   -- 1 LM, 2 GM, 3 dept GM, 4 CSCO
    approver_id  INT         REFERENCES employee(employee_id),
    status       VARCHAR(10) NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending','approved','rejected')),
    acted_on     TIMESTAMP,
    PRIMARY KEY (po_id, level),
    CHECK ( (status = 'pending'  AND approver_id IS NULL     AND acted_on IS NULL)
         OR (status <> 'pending' AND approver_id IS NOT NULL AND acted_on IS NOT NULL) )
);

CREATE TABLE goods_receipt (
    po_id              INT           NOT NULL REFERENCES purchase_order(po_id),
    grn_seq            INT           NOT NULL,                     -- receipt number within the PO
    confirmed_by       INT           REFERENCES employee(employee_id),
    received_qty       NUMERIC(12,2) NOT NULL CHECK (received_qty > 0),
    accepted_qty       NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (accepted_qty >= 0),
    rejected_qty       NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (rejected_qty >= 0),
    received_on        DATE          NOT NULL DEFAULT CURRENT_DATE,
    inspection_due_on  DATE,
    status             VARCHAR(20)   NOT NULL DEFAULT 'pending_inspection'
                       CHECK (status IN ('pending_inspection','posted','rejected')),
    PRIMARY KEY (po_id, grn_seq),
    CHECK (status = 'pending_inspection' OR received_qty = accepted_qty + rejected_qty),
    CHECK (status <> 'pending_inspection' OR (accepted_qty = 0 AND rejected_qty = 0)),
    CHECK (status <> 'rejected' OR accepted_qty = 0)
);

CREATE TABLE invoice (
    po_id         INT           NOT NULL REFERENCES purchase_order(po_id),
    invoice_no    VARCHAR(40)   NOT NULL,
    booked_by     INT           NOT NULL REFERENCES employee(employee_id),
    amount        NUMERIC(14,2) NOT NULL CHECK (amount > 0),
    invoice_date  DATE          NOT NULL DEFAULT CURRENT_DATE,
    status        VARCHAR(10)   NOT NULL DEFAULT 'submitted'
                  CHECK (status IN ('submitted','verified','paid')),
    paid_on       DATE,
    PRIMARY KEY (po_id, invoice_no),
    CHECK ((status = 'paid') = (paid_on IS NOT NULL))
);

-- 2. INDEXES
CREATE INDEX idx_employee_dept     ON employee(dept_id);
CREATE UNIQUE INDEX uq_employee_email_ci ON employee(LOWER(email));
CREATE INDEX idx_indent_item       ON indent(item_id);
CREATE INDEX idx_indent_requester  ON indent(requested_by);
CREATE INDEX idx_indent_status     ON indent(status);
CREATE INDEX idx_quotation_supplier ON quotation(supplier_id);
CREATE INDEX idx_po_indent         ON purchase_order(indent_id);
CREATE INDEX idx_po_supplier       ON purchase_order(supplier_id);
CREATE INDEX idx_po_status         ON purchase_order(status);
CREATE INDEX idx_receipt_status    ON goods_receipt(status, inspection_due_on);

-- 3. HELPER FUNCTIONS

-- minimum quotes by order value (BR4)
CREATE OR REPLACE FUNCTION fn_min_quotes(p_value NUMERIC) RETURNS INT
LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE WHEN p_value >= 100000 THEN 3 ELSE 2 END
$$;

-- department spend in a month (BR1)
CREATE OR REPLACE FUNCTION fn_dept_spend(p_dept INT, p_month DATE, p_exclude_po INT DEFAULT 0)
RETURNS NUMERIC LANGUAGE sql STABLE AS $$
    SELECT COALESCE(SUM(po.qty * po.rate), 0)
    FROM purchase_order po
    JOIN indent   i ON i.indent_id   = po.indent_id
    JOIN employee e ON e.employee_id = i.requested_by
    WHERE e.dept_id = p_dept
      AND po.status NOT IN ('rejected','cancelled')
      AND po.po_id <> p_exclude_po
      AND date_trunc('month', po.po_date::timestamp) = date_trunc('month', p_month::timestamp)
$$;

-- 4. TRIGGERS

-- T1 INDENT: only a coordinator raises an indent (BR2)
CREATE OR REPLACE FUNCTION trg_indent_check() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE v_role TEXT;
BEGIN
    SELECT role INTO v_role FROM employee WHERE employee_id = NEW.requested_by;
    IF NOT (v_role = 'coordinator' OR (NEW.type = 'reorder' AND v_role = 'store')) THEN
        RAISE EXCEPTION 'Only a department coordinator can raise an indent (BR2); employee % is %',
                        NEW.requested_by, v_role;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_indent_check BEFORE INSERT ON indent
    FOR EACH ROW EXECUTE FUNCTION trg_indent_check();

-- T2 QUOTATION: only eligible suppliers can quote (BR3)
CREATE OR REPLACE FUNCTION trg_quotation_check() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE v_ok BOOLEAN; v_status TEXT;
BEGIN
    SELECT (induction_status = 'approved' AND fbr_registered AND visit_done)
      INTO v_ok FROM supplier WHERE supplier_id = NEW.supplier_id;
    IF NOT COALESCE(v_ok, FALSE) THEN
        RAISE EXCEPTION 'Supplier % is not eligible: it must be induction-approved, FBR registered and visited (BR3)',
                        NEW.supplier_id;
    END IF;
    SELECT status INTO v_status FROM indent WHERE indent_id = NEW.indent_id;
    IF v_status = 'rejected' THEN
        RAISE EXCEPTION 'Indent % was rejected; no quotation can be added', NEW.indent_id;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_quotation_check BEFORE INSERT OR UPDATE OF supplier_id ON quotation
    FOR EACH ROW EXECUTE FUNCTION trg_quotation_check();

-- T3 QUOTATION: indent becomes 'quoted'
CREATE OR REPLACE FUNCTION trg_quotation_after() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    UPDATE indent SET status = 'quoted' WHERE indent_id = NEW.indent_id AND status = 'open';
    RETURN NEW;
END $$;
CREATE TRIGGER trg_quotation_after AFTER INSERT ON quotation
    FOR EACH ROW EXECUTE FUNCTION trg_quotation_after();

-- T4 PO insert: selected quotation, minimum quotes, quantity limit (BR3, BR4, BR6)
CREATE OR REPLACE FUNCTION trg_po_before_insert() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    q quotation%ROWTYPE; v_ind indent%ROWTYPE;
    v_role TEXT; v_ok BOOLEAN; v_cnt INT; v_used NUMERIC;
BEGIN
    PERFORM 1 FROM indent WHERE indent_id = NEW.indent_id FOR NO KEY UPDATE;  -- stops two orders over-using one indent
    SELECT role INTO v_role FROM employee WHERE employee_id = NEW.created_by;
    IF v_role IS DISTINCT FROM 'purchaser' THEN
        RAISE EXCEPTION 'Only a purchaser can create a purchase order (BR12)';
    END IF;

    SELECT * INTO q FROM quotation WHERE indent_id = NEW.indent_id AND supplier_id = NEW.supplier_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Supplier % has no quotation for indent % (BR6)', NEW.supplier_id, NEW.indent_id;
    END IF;
    IF NOT q.is_selected THEN
        RAISE EXCEPTION 'The quotation of supplier % for indent % is not selected (BR6)', NEW.supplier_id, NEW.indent_id;
    END IF;
    IF q.negotiated_rate IS NULL THEN
        RAISE EXCEPTION 'The quotation has no negotiated rate yet (BR5)';
    END IF;

    SELECT (induction_status = 'approved' AND fbr_registered AND visit_done)
      INTO v_ok FROM supplier WHERE supplier_id = NEW.supplier_id;
    IF NOT COALESCE(v_ok, FALSE) THEN
        RAISE EXCEPTION 'Supplier % is not eligible for orders (BR3)', NEW.supplier_id;
    END IF;

    NEW.rate   := q.negotiated_rate;
    NEW.status := 'in_approval';

    SELECT COUNT(*) INTO v_cnt FROM quotation WHERE indent_id = NEW.indent_id;
    IF v_cnt < fn_min_quotes(NEW.qty * NEW.rate) THEN
        RAISE EXCEPTION 'An order of this size needs at least % quotations; indent % has %  (BR4)',
                        fn_min_quotes(NEW.qty * NEW.rate), NEW.indent_id, v_cnt;
    END IF;

    SELECT * INTO v_ind FROM indent WHERE indent_id = NEW.indent_id;
    SELECT COALESCE(SUM(qty), 0) INTO v_used FROM purchase_order
     WHERE indent_id = NEW.indent_id AND status NOT IN ('rejected','cancelled');
    IF v_used + NEW.qty > v_ind.qty THEN
        RAISE EXCEPTION 'Ordered quantity (% already + % new) would exceed the indent quantity %',
                        v_used, NEW.qty, v_ind.qty;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_po_before_insert BEFORE INSERT ON purchase_order
    FOR EACH ROW EXECUTE FUNCTION trg_po_before_insert();

-- T5 PO insert: creates the 4 approval rows
CREATE OR REPLACE FUNCTION trg_po_after_insert() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO po_approval (po_id, level) SELECT NEW.po_id, g FROM generate_series(1, 4) g;
    UPDATE indent SET status = 'po_created' WHERE indent_id = NEW.indent_id;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_po_after_insert AFTER INSERT ON purchase_order
    FOR EACH ROW EXECUTE FUNCTION trg_po_after_insert();

-- T6 PO update: status rules (BR7, BR8)
CREATE OR REPLACE FUNCTION trg_po_status_guard() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.status <> 'in_approval' AND
       (NEW.qty <> OLD.qty OR NEW.rate <> OLD.rate OR NEW.supplier_id <> OLD.supplier_id
        OR NEW.indent_id <> OLD.indent_id) THEN
        RAISE EXCEPTION 'The terms of PO % cannot be changed after approval has started', OLD.po_id;
    END IF;

    IF OLD.status IS DISTINCT FROM NEW.status THEN
        IF OLD.status IN ('rejected','cancelled','closed') THEN
            RAISE EXCEPTION 'PO % is already % and cannot change status', OLD.po_id, OLD.status;
        END IF;
        IF NEW.status = 'approved' AND
           (SELECT COUNT(*) FROM po_approval WHERE po_id = NEW.po_id AND status = 'approved') < 4 THEN
            RAISE EXCEPTION 'PO % needs all four approval levels (BR7)', NEW.po_id;
        END IF;
        IF NEW.status = 'sent' THEN
            IF OLD.status <> 'approved' THEN
                RAISE EXCEPTION 'PO % must be fully approved before it is sent (BR7)', NEW.po_id;
            END IF;
            IF NEW.delivery_due IS NULL THEN
                RAISE EXCEPTION 'A delivery due date is needed to send PO % (BR8)', NEW.po_id;
            END IF;
        END IF;
        IF NEW.status IN ('partial','closed') AND OLD.status NOT IN ('sent','partial') THEN
            RAISE EXCEPTION 'PO % cannot be % from status %', NEW.po_id, NEW.status, OLD.status;
        END IF;
        IF NEW.status = 'cancelled' AND EXISTS (SELECT 1 FROM goods_receipt WHERE po_id = NEW.po_id) THEN
            RAISE EXCEPTION 'PO % already has goods receipts and cannot be cancelled', NEW.po_id;
        END IF;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_po_status_guard BEFORE UPDATE ON purchase_order
    FOR EACH ROW EXECUTE FUNCTION trg_po_status_guard();

-- T7 APPROVAL: order, role, budget check (BR1, BR7)
CREATE OR REPLACE FUNCTION trg_approval_check() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    v_po purchase_order%ROWTYPE; v_role TEXT; v_expected TEXT;
    v_adept INT; v_rdept INT; v_budget NUMERIC; v_spent NUMERIC;
BEGIN
    IF OLD.status <> 'pending' THEN
        RAISE EXCEPTION 'Level % of PO % was already %', OLD.level, OLD.po_id, OLD.status;
    END IF;
    IF NEW.status = 'pending' THEN RETURN NEW; END IF;

    SELECT * INTO v_po FROM purchase_order WHERE po_id = NEW.po_id FOR NO KEY UPDATE;
    -- one approval at a time per requesting department, so two cannot both use the same budget
    PERFORM 1 FROM department WHERE dept_id = (SELECT e.dept_id FROM indent i
        JOIN employee e ON e.employee_id = i.requested_by WHERE i.indent_id = v_po.indent_id) FOR NO KEY UPDATE;
    IF v_po.status <> 'in_approval' THEN
        RAISE EXCEPTION 'PO % is not awaiting approval (status %)', v_po.po_id, v_po.status;
    END IF;

    SELECT role, dept_id INTO v_role, v_adept FROM employee WHERE employee_id = NEW.approver_id;
    v_expected := CASE NEW.level WHEN 1 THEN 'line_manager' WHEN 2 THEN 'gm'
                                 WHEN 3 THEN 'dept_gm'      ELSE 'csco' END;
    IF v_role IS DISTINCT FROM v_expected THEN
        RAISE EXCEPTION 'Level % must be acted on by a % (BR7); employee % is %',
                        NEW.level, v_expected, NEW.approver_id, v_role;
    END IF;
    IF NEW.approver_id = v_po.created_by THEN
        RAISE EXCEPTION 'The creator of a PO cannot approve it (BR7)';
    END IF;
    IF EXISTS (SELECT 1 FROM po_approval
                WHERE po_id = NEW.po_id AND level < NEW.level AND status <> 'approved') THEN
        RAISE EXCEPTION 'Earlier approval levels must be approved first (BR7)';
    END IF;

    IF NEW.level = 3 THEN
        SELECT e.dept_id INTO v_rdept FROM indent i
          JOIN employee e ON e.employee_id = i.requested_by WHERE i.indent_id = v_po.indent_id;
        IF v_adept <> v_rdept THEN
            RAISE EXCEPTION 'Level 3 must be the GM of the requesting department (BR1)';
        END IF;
        IF NEW.status = 'approved' THEN
            SELECT monthly_budget INTO v_budget FROM department WHERE dept_id = v_rdept;
            v_spent := fn_dept_spend(v_rdept, v_po.po_date, v_po.po_id);
            IF v_spent + v_po.qty * v_po.rate > v_budget THEN
                RAISE EXCEPTION 'Department budget exceeded: committed % + this PO % is above the monthly budget % (BR1)',
                                v_spent, v_po.qty * v_po.rate, v_budget;
            END IF;
        END IF;
    END IF;

    NEW.acted_on := COALESCE(NEW.acted_on, NOW());
    RETURN NEW;
END $$;
CREATE TRIGGER trg_approval_check BEFORE UPDATE ON po_approval
    FOR EACH ROW EXECUTE FUNCTION trg_approval_check();

-- T8 APPROVAL: last level approves the PO, a rejection rejects it
CREATE OR REPLACE FUNCTION trg_approval_after() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE v_indent INT;
BEGIN
    IF NEW.status = 'rejected' THEN
        UPDATE purchase_order SET status = 'rejected' WHERE po_id = NEW.po_id
        RETURNING indent_id INTO v_indent;
        UPDATE indent SET status = 'quoted'
         WHERE indent_id = v_indent AND status = 'po_created'
           AND NOT EXISTS (SELECT 1 FROM purchase_order
                            WHERE indent_id = v_indent AND status NOT IN ('rejected','cancelled'));
    ELSIF NEW.status = 'approved' AND NEW.level = 4 THEN
        UPDATE purchase_order SET status = 'approved' WHERE po_id = NEW.po_id;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_approval_after AFTER UPDATE ON po_approval
    FOR EACH ROW EXECUTE FUNCTION trg_approval_after();

-- T9 RECEIPT insert: numbering, due date, no over-receipt (BR9, BR10)
CREATE OR REPLACE FUNCTION trg_receipt_before_insert() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE v_po purchase_order%ROWTYPE; v_days INT; v_counted NUMERIC;
BEGIN
    SELECT * INTO v_po FROM purchase_order WHERE po_id = NEW.po_id FOR NO KEY UPDATE;  -- one delivery at a time per order
    IF v_po.status NOT IN ('sent','partial') THEN
        RAISE EXCEPTION 'Goods can be received only against a sent PO; PO % is %', NEW.po_id, v_po.status;
    END IF;

    SELECT it.inspection_days INTO v_days
      FROM indent i JOIN item it ON it.item_id = i.item_id WHERE i.indent_id = v_po.indent_id;

    SELECT COALESCE(MAX(grn_seq), 0) + 1 INTO NEW.grn_seq FROM goods_receipt WHERE po_id = NEW.po_id;
    NEW.status            := 'pending_inspection';
    NEW.accepted_qty      := 0;
    NEW.rejected_qty      := 0;
    NEW.confirmed_by      := NULL;
    NEW.inspection_due_on := NEW.received_on + v_days;

    SELECT COALESCE(SUM(CASE status WHEN 'posted' THEN accepted_qty
                                    WHEN 'pending_inspection' THEN received_qty ELSE 0 END), 0)
      INTO v_counted FROM goods_receipt WHERE po_id = NEW.po_id;
    IF v_counted + NEW.received_qty > v_po.qty THEN
        RAISE EXCEPTION 'Total received would exceed the ordered quantity: % counted + % new > % ordered (BR9)',
                        v_counted, NEW.received_qty, v_po.qty;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_receipt_before_insert BEFORE INSERT ON goods_receipt
    FOR EACH ROW EXECUTE FUNCTION trg_receipt_before_insert();

-- T10 RECEIPT update: post only on confirmation or after the window (BR10)
CREATE OR REPLACE FUNCTION trg_receipt_before_update() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    PERFORM 1 FROM purchase_order WHERE po_id = OLD.po_id FOR NO KEY UPDATE;  -- confirmations of one order run one by one
    IF OLD.status <> 'pending_inspection' THEN
        RAISE EXCEPTION 'Receipt % of PO % is already % and cannot be changed', OLD.grn_seq, OLD.po_id, OLD.status;
    END IF;
    IF NEW.po_id <> OLD.po_id OR NEW.grn_seq <> OLD.grn_seq OR NEW.received_qty <> OLD.received_qty
       OR NEW.received_on <> OLD.received_on OR NEW.inspection_due_on IS DISTINCT FROM OLD.inspection_due_on THEN
        RAISE EXCEPTION 'Receipt identity, quantity and dates cannot be changed';
    END IF;
    IF NEW.status = 'pending_inspection' THEN RETURN NEW; END IF;

    IF NEW.status = 'rejected' THEN
        NEW.accepted_qty := 0;
        NEW.rejected_qty := NEW.received_qty;
    END IF;
    IF NEW.confirmed_by IS NULL AND CURRENT_DATE <= OLD.inspection_due_on THEN
        RAISE EXCEPTION 'The GRN can be posted only after the user confirms, or automatically after the inspection window ends on % (BR10)',
                        OLD.inspection_due_on;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_receipt_before_update BEFORE UPDATE ON goods_receipt
    FOR EACH ROW EXECUTE FUNCTION trg_receipt_before_update();

-- T11 RECEIPT posted: updates stock and PO status (BR9, BR10)
CREATE OR REPLACE FUNCTION trg_receipt_after_update() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE v_item INT; v_qty NUMERIC; v_total NUMERIC;
BEGIN
    IF OLD.status = 'pending_inspection' AND NEW.status = 'posted' THEN
        SELECT i.item_id, p.qty INTO v_item, v_qty
          FROM purchase_order p JOIN indent i ON i.indent_id = p.indent_id WHERE p.po_id = NEW.po_id;
        UPDATE item SET stock_qty = stock_qty + NEW.accepted_qty WHERE item_id = v_item;

        SELECT COALESCE(SUM(accepted_qty), 0) INTO v_total
          FROM goods_receipt WHERE po_id = NEW.po_id AND status = 'posted';
        UPDATE purchase_order
           SET status = CASE WHEN v_total >= v_qty THEN 'closed' ELSE 'partial' END
         WHERE po_id = NEW.po_id;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_receipt_after_update AFTER UPDATE ON goods_receipt
    FOR EACH ROW EXECUTE FUNCTION trg_receipt_after_update();

-- T12 ITEM: automatic reorder indent at reorder level (BR10)
CREATE OR REPLACE FUNCTION trg_item_reorder() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE v_store INT;
BEGIN
    IF NEW.reorder_level > 0 AND NEW.stock_qty <= NEW.reorder_level AND NEW.stock_qty < OLD.stock_qty THEN
        IF NOT EXISTS (
            SELECT 1 FROM indent i
             WHERE i.item_id = NEW.item_id
               AND ( i.status IN ('open','quoted')
                     OR EXISTS (SELECT 1 FROM purchase_order p
                                 WHERE p.indent_id = i.indent_id
                                   AND p.status IN ('in_approval','approved','sent','partial')) )
        ) THEN
            SELECT employee_id INTO v_store FROM employee WHERE role = 'store' ORDER BY employee_id LIMIT 1;
            IF v_store IS NULL THEN
                RAISE NOTICE 'Item % is at its reorder level but no store employee exists to raise the indent', NEW.item_id;
            ELSE
                INSERT INTO indent (item_id, requested_by, qty, type)
                VALUES (NEW.item_id, v_store, GREATEST(NEW.reorder_level * 2 - NEW.stock_qty, 1), 'reorder');
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_item_reorder AFTER UPDATE OF stock_qty ON item
    FOR EACH ROW EXECUTE FUNCTION trg_item_reorder();

-- T13 INVOICE insert: Finance only, accepted goods only (BR11, BR12)
CREATE OR REPLACE FUNCTION trg_invoice_before_insert() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE v_role TEXT; v_accepted NUMERIC; v_rate NUMERIC; v_billed NUMERIC;
BEGIN
    SELECT role INTO v_role FROM employee WHERE employee_id = NEW.booked_by;
    IF v_role IS DISTINCT FROM 'finance' THEN
        RAISE EXCEPTION 'Only Finance can book an invoice (BR12)';
    END IF;
    SELECT COALESCE(SUM(accepted_qty), 0) INTO v_accepted
      FROM goods_receipt WHERE po_id = NEW.po_id AND status = 'posted';
    IF v_accepted <= 0 THEN
        RAISE EXCEPTION 'PO % has no accepted goods yet; an invoice cannot be booked (BR11)', NEW.po_id;
    END IF;
    -- all invoices of an order together cannot exceed the value of the accepted goods
    SELECT rate INTO v_rate FROM purchase_order WHERE po_id = NEW.po_id FOR NO KEY UPDATE;
    SELECT COALESCE(SUM(amount), 0) INTO v_billed FROM invoice WHERE po_id = NEW.po_id;
    IF v_billed + NEW.amount > ROUND(v_accepted * v_rate, 2) THEN
        RAISE EXCEPTION 'Invoice is above the value of accepted goods: % already billed + % new > % (BR11)',
            v_billed, NEW.amount, ROUND(v_accepted * v_rate, 2);
    END IF;
    NEW.status := 'submitted';
    NEW.paid_on := NULL;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_invoice_before_insert BEFORE INSERT ON invoice
    FOR EACH ROW EXECUTE FUNCTION trg_invoice_before_insert();

-- T14 INVOICE update: submitted -> verified -> paid (BR11)
CREATE OR REPLACE FUNCTION trg_invoice_before_update() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.po_id <> OLD.po_id OR NEW.invoice_no <> OLD.invoice_no OR NEW.amount <> OLD.amount
       OR NEW.booked_by <> OLD.booked_by THEN
        RAISE EXCEPTION 'Invoice identity, amount and booking user cannot be changed';
    END IF;
    IF OLD.status IS DISTINCT FROM NEW.status THEN
        IF NOT ((OLD.status = 'submitted' AND NEW.status = 'verified')
             OR (OLD.status = 'verified'  AND NEW.status = 'paid')) THEN
            RAISE EXCEPTION 'Invoice cannot move from % to %; it must be verified before it is paid (BR11)',
                            OLD.status, NEW.status;
        END IF;
        IF NEW.status = 'paid' AND NEW.paid_on IS NULL THEN NEW.paid_on := CURRENT_DATE; END IF;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_invoice_before_update BEFORE UPDATE ON invoice
    FOR EACH ROW EXECUTE FUNCTION trg_invoice_before_update();

-- 5. STORED PROCEDURES (call with SELECT sp_...)

-- P1 create PO from the selected quotation
CREATE OR REPLACE FUNCTION sp_create_po(p_indent INT, p_supplier INT, p_qty NUMERIC,
                                        p_created_by INT, p_po_date DATE DEFAULT CURRENT_DATE)
RETURNS INT LANGUAGE plpgsql AS $$
DECLARE v_po INT;
BEGIN
    UPDATE quotation SET is_selected = TRUE
     WHERE indent_id = p_indent AND supplier_id = p_supplier;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Supplier % has no quotation for indent %', p_supplier, p_indent;
    END IF;
    INSERT INTO purchase_order (indent_id, supplier_id, created_by, qty, rate, po_date)
    VALUES (p_indent, p_supplier, p_created_by, p_qty, 1, p_po_date)
    RETURNING po_id INTO v_po;
    RETURN v_po;
END $$;

-- P2 approve or reject an approval level
CREATE OR REPLACE FUNCTION sp_approve_po(p_po INT, p_level INT, p_approver INT, p_approve BOOLEAN DEFAULT TRUE)
RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    UPDATE po_approval
       SET approver_id = p_approver,
           status      = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END
     WHERE po_id = p_po AND level = p_level;
    IF NOT FOUND THEN RAISE EXCEPTION 'PO % has no approval level %', p_po, p_level; END IF;
END $$;

-- P3 send an approved PO
CREATE OR REPLACE FUNCTION sp_send_po(p_po INT, p_delivery_due DATE)
RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    UPDATE purchase_order SET delivery_due = p_delivery_due, status = 'sent' WHERE po_id = p_po;
    IF NOT FOUND THEN RAISE EXCEPTION 'PO % does not exist', p_po; END IF;
END $$;

-- P4 cancel a PO (CSCO only)
CREATE OR REPLACE FUNCTION sp_cancel_po(p_po INT, p_by INT)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE v_role TEXT; v_indent INT;
BEGIN
    SELECT role INTO v_role FROM employee WHERE employee_id = p_by;
    IF v_role IS DISTINCT FROM 'csco' THEN
        RAISE EXCEPTION 'Only the Chief Supply Chain Officer can cancel a PO';
    END IF;
    UPDATE purchase_order SET status = 'cancelled' WHERE po_id = p_po RETURNING indent_id INTO v_indent;
    UPDATE indent SET status = 'quoted'
     WHERE indent_id = v_indent AND status = 'po_created'
       AND NOT EXISTS (SELECT 1 FROM purchase_order
                        WHERE indent_id = v_indent AND status NOT IN ('rejected','cancelled'));
END $$;

-- P5 record goods received
CREATE OR REPLACE FUNCTION sp_receive_goods(p_po INT, p_qty NUMERIC, p_received_on DATE DEFAULT CURRENT_DATE)
RETURNS INT LANGUAGE plpgsql AS $$
DECLARE v_seq INT;
BEGIN
    INSERT INTO goods_receipt (po_id, received_qty, received_on)
    VALUES (p_po, p_qty, p_received_on)
    RETURNING grn_seq INTO v_seq;
    RETURN v_seq;
END $$;

-- P6 confirm inspection and post the receipt
CREATE OR REPLACE FUNCTION sp_confirm_receipt(p_po INT, p_seq INT, p_accepted NUMERIC,
                                              p_rejected NUMERIC, p_confirmed_by INT)
RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    PERFORM 1 FROM purchase_order WHERE po_id = p_po FOR NO KEY UPDATE;

    UPDATE goods_receipt
       SET accepted_qty = p_accepted,
           rejected_qty = p_rejected,
           confirmed_by = p_confirmed_by,
           status       = CASE WHEN p_accepted = 0 THEN 'rejected' ELSE 'posted' END
     WHERE po_id = p_po AND grn_seq = p_seq;
    IF NOT FOUND THEN RAISE EXCEPTION 'Receipt % of PO % does not exist', p_seq, p_po; END IF;
END $$;

-- P7 auto-post receipts after the inspection window (BR10)
CREATE OR REPLACE FUNCTION sp_auto_post_receipts() RETURNS INT LANGUAGE plpgsql AS $$
DECLARE r RECORD; v_count INT := 0;
BEGIN
    FOR r IN SELECT po_id, grn_seq, received_qty FROM goods_receipt
              WHERE status = 'pending_inspection' AND inspection_due_on < CURRENT_DATE
              ORDER BY po_id, grn_seq
    LOOP
        UPDATE goods_receipt SET accepted_qty = r.received_qty, rejected_qty = 0, status = 'posted'
         WHERE po_id = r.po_id AND grn_seq = r.grn_seq
           AND status = 'pending_inspection';
        IF FOUND THEN
            v_count := v_count + 1;
        END IF;
    END LOOP;
    RETURN v_count;
END $$;

-- P8 issue stock from the store
CREATE OR REPLACE FUNCTION sp_issue_item(p_item INT, p_qty NUMERIC)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE v_stock NUMERIC;
BEGIN
    SELECT stock_qty INTO v_stock FROM item WHERE item_id = p_item FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Item % does not exist', p_item; END IF;
    IF p_qty <= 0 THEN RAISE EXCEPTION 'Issue quantity must be positive'; END IF;
    IF v_stock < p_qty THEN
        RAISE EXCEPTION 'Insufficient stock: % available, % requested', v_stock, p_qty;
    END IF;
    UPDATE item SET stock_qty = stock_qty - p_qty WHERE item_id = p_item;
END $$;

-- P9 book an invoice
CREATE OR REPLACE FUNCTION sp_book_invoice(p_po INT, p_invoice_no VARCHAR, p_booked_by INT,
                                           p_amount NUMERIC, p_invoice_date DATE DEFAULT CURRENT_DATE)
RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO invoice (po_id, invoice_no, booked_by, amount, invoice_date)
    VALUES (p_po, p_invoice_no, p_booked_by, p_amount, p_invoice_date);
END $$;

-- P10 verify or pay an invoice
CREATE OR REPLACE FUNCTION sp_set_invoice_status(p_po INT, p_invoice_no VARCHAR, p_status VARCHAR)
RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    UPDATE invoice SET status = p_status WHERE po_id = p_po AND invoice_no = p_invoice_no;
    IF NOT FOUND THEN RAISE EXCEPTION 'Invoice % of PO % does not exist', p_invoice_no, p_po; END IF;
END $$;

-- 6. VIEWS

-- V1 PO progress
CREATE OR REPLACE VIEW v_po_summary AS
SELECT p.po_id, p.indent_id, it.name AS item, s.name AS supplier, d.name AS department,
       p.qty, p.rate, p.qty * p.rate AS po_value, p.po_date, p.delivery_due, p.status,
       (SELECT COUNT(*) FROM po_approval a WHERE a.po_id = p.po_id AND a.status = 'approved') AS levels_approved,
       COALESCE((SELECT SUM(g.accepted_qty) FROM goods_receipt g
                  WHERE g.po_id = p.po_id AND g.status = 'posted'), 0) AS accepted_qty,
       COALESCE((SELECT SUM(g.received_qty) FROM goods_receipt g
                  WHERE g.po_id = p.po_id AND g.status = 'pending_inspection'), 0) AS awaiting_inspection,
       COALESCE((SELECT SUM(v.amount) FROM invoice v WHERE v.po_id = p.po_id), 0) AS invoiced_amount
FROM purchase_order p
JOIN indent   i  ON i.indent_id   = p.indent_id
JOIN item     it ON it.item_id    = i.item_id
JOIN supplier s  ON s.supplier_id = p.supplier_id
JOIN employee e  ON e.employee_id = i.requested_by
JOIN department d ON d.dept_id    = e.dept_id;

-- V2 supplier delivery performance (BR8)
CREATE OR REPLACE VIEW v_supplier_performance AS
WITH po_delivery AS (
    SELECT p.po_id, p.supplier_id, p.delivery_due, p.status,
           (SELECT MAX(g.received_on) FROM goods_receipt g
             WHERE g.po_id = p.po_id AND g.status = 'posted') AS last_received
    FROM purchase_order p
    WHERE p.status IN ('sent','partial','closed') AND p.delivery_due IS NOT NULL
)
SELECT s.supplier_id, s.name AS supplier,
       COUNT(d.po_id)                                                         AS orders,
       COUNT(*) FILTER (WHERE d.status = 'closed' AND d.last_received <= d.delivery_due) AS delivered_on_time,
       COUNT(*) FILTER (WHERE (d.status = 'closed' AND d.last_received > d.delivery_due)
                           OR (d.status <> 'closed' AND d.delivery_due < CURRENT_DATE))  AS late,
       ROUND(100.0 * COUNT(*) FILTER (WHERE d.status = 'closed' AND d.last_received <= d.delivery_due)
             / NULLIF(COUNT(*) FILTER (WHERE d.status = 'closed' OR d.delivery_due < CURRENT_DATE), 0), 1) AS on_time_pct
FROM supplier s LEFT JOIN po_delivery d ON d.supplier_id = s.supplier_id
GROUP BY s.supplier_id, s.name;

-- V3 department spend vs budget (BR1)
CREATE OR REPLACE VIEW v_department_spend AS
SELECT d.dept_id, d.name AS department, d.monthly_budget,
       fn_dept_spend(d.dept_id, CURRENT_DATE)                      AS spent_this_month,
       d.monthly_budget - fn_dept_spend(d.dept_id, CURRENT_DATE)   AS remaining
FROM department d;

-- V4 negotiation savings vs 8 percent KPI (BR5)
CREATE OR REPLACE VIEW v_negotiation_savings AS
SELECT q.indent_id, q.rfq_no, s.name AS supplier, q.quoted_rate, q.negotiated_rate, q.is_selected,
       ROUND(100.0 * (q.quoted_rate - q.negotiated_rate) / q.quoted_rate, 2)        AS savings_pct,
       (100.0 * (q.quoted_rate - q.negotiated_rate) / q.quoted_rate) >= 8           AS meets_kpi
FROM quotation q JOIN supplier s ON s.supplier_id = q.supplier_id
WHERE q.negotiated_rate IS NOT NULL;

-- V5 low stock items
CREATE OR REPLACE VIEW v_low_stock AS
SELECT item_id, name, unit, stock_qty, reorder_level
FROM item WHERE reorder_level > 0 AND stock_qty <= reorder_level;

-- V6 receipts waiting for inspection (BR10)
CREATE OR REPLACE VIEW v_pending_inspection AS
SELECT g.po_id, g.grn_seq, it.name AS item, g.received_qty, g.received_on, g.inspection_due_on,
       g.inspection_due_on - CURRENT_DATE AS days_left,
       (g.inspection_due_on < CURRENT_DATE) AS will_auto_post
FROM goods_receipt g
JOIN purchase_order p ON p.po_id = g.po_id
JOIN indent i ON i.indent_id = p.indent_id
JOIN item  it ON it.item_id = i.item_id
WHERE g.status = 'pending_inspection';

-- V7 overdue indents (reorder 3 days, new 15 days)
CREATE OR REPLACE VIEW v_overdue_indents AS
SELECT i.indent_id, it.name AS item, i.qty, i.type, i.status, i.created_on,
       CURRENT_DATE - i.created_on AS days_waiting
FROM indent i JOIN item it ON it.item_id = i.item_id
WHERE i.status IN ('open','quoted')
  AND CURRENT_DATE - i.created_on > CASE i.type WHEN 'reorder' THEN 3 ELSE 15 END;

-- 7. SAMPLE DATA

INSERT INTO department (dept_id, name, monthly_budget) VALUES
 (1,'Supply Chain', 1000000),
 (2,'Mechanical',   2000000),
 (3,'Electrical',   1500000),
 (4,'Production',   3000000),
 (5,'Finance',       500000),
 (6,'Stores',        400000);

INSERT INTO employee (employee_id, dept_id, name, role, email) VALUES
 ( 1,1,'Ayesha Khan',    'purchaser',    'ayesha.khan@example.com'),
 ( 2,1,'Bilal Ahmed',    'purchaser',    'bilal.ahmed@example.com'),
 ( 3,1,'Tariq Mehmood',  'line_manager', 'tariq.mehmood@example.com'),
 ( 4,1,'Sana Iqbal',     'gm',           'sana.iqbal@example.com'),
 ( 5,1,'Imran Sheikh',   'csco',         'imran.sheikh@example.com'),
 ( 6,2,'Farhan Ali',     'coordinator',  'farhan.ali@example.com'),
 ( 7,3,'Hina Raza',      'coordinator',  'hina.raza@example.com'),
 ( 8,2,'Kamran Yousuf',  'dept_gm',      'kamran.yousuf@example.com'),
 ( 9,3,'Nadia Hussain',  'dept_gm',      'nadia.hussain@example.com'),
 (10,6,'Rashid Mirza',   'store',        'rashid.mirza@example.com'),
 (11,5,'Zoya Malik',     'finance',      'zoya.malik@example.com'),
 (12,1,'System Admin',   'admin',        'admin@example.com'),
 (13,4,'Usman Tahir',    'coordinator',  'usman.tahir@example.com'),
 (14,4,'Saad Qureshi',   'dept_gm',      'saad.qureshi@example.com');

-- demo passwords: <First name>@2026 (listed in PASSWORDS.md); only the hash is stored
UPDATE employee SET password_hash = crypt(split_part(name, ' ', 1) || '@2026', gen_salt('bf'));

INSERT INTO item (item_id, name, specs, unit, stock_qty, reorder_level, inspection_days) VALUES
 (1,'Hex Screw',       'M6 x 25 mm, stainless steel',       'pcs',  500, 200, 1),
 (2,'IC Controller',   'ATmega328P-AU, SMD',                'pcs',  120,  50, 5),
 (3,'Zipper',          'Nylon #5, 20 cm, black',            'pcs', 3000,1000, 1),
 (4,'Bearing',         '6204-2RS, 20 x 47 x 14 mm',         'pcs',   24,  10, 2),
 (5,'Hydraulic Oil',   'ISO VG 46, 20 L drum',              'drum',   8,   4, 1),
 (6,'V-Belt',          'B-68 industrial',                   'pcs',    5,   6, 1),
 (7,'Sewing Needle',   'Organ DBx1 size 14',                'box',   40,  15, 1),
 (8,'Contactor',       '3-pole 32 A, 220 V coil',           'pcs',    6,   4, 3);

INSERT INTO supplier (supplier_id, name, phone, address, fbr_registered, visit_done, induction_status) VALUES
 (1,'Karachi Fasteners Co',        '+92 21 3500 0001','SITE Area, Karachi',        TRUE, TRUE, 'approved'),
 (2,'Metro Industrial Supplies',   '+92 21 3500 0002','Korangi, Karachi',          TRUE, TRUE, 'approved'),
 (3,'Sigma Electronics',           '+92 21 3500 0003','Saddar, Karachi',           TRUE, TRUE, 'approved'),
 (4,'Zip Master Trading',          '+92 21 3500 0004','Landhi, Karachi',           TRUE, TRUE, 'approved'),
 (5,'Al-Noor Traders',             '+92 21 3500 0005','Orangi Town, Karachi',      FALSE,FALSE,'pending'),
 (6,'Prime Bearings and Spares',   '+92 21 3500 0006','Nazimabad, Karachi',        TRUE, TRUE, 'approved'),
 (7,'Quick Spares',                '+92 21 3500 0007','Gulshan, Karachi',          TRUE, TRUE, 'blocked'),
 (8,'Digital Components Ltd',      '+92 21 3500 0008','Clifton, Karachi',          TRUE, TRUE, 'approved'),
 (9,'Textile Accessories Co',      '+92 21 3500 0009','North Karachi',             TRUE, TRUE, 'approved');

INSERT INTO indent (indent_id, item_id, requested_by, qty, type, status, created_on) VALUES
 (1,1, 6,1000,'new','open',    CURRENT_DATE-35),   -- hex screws, Mechanical
 (2,2, 7, 200,'new','open',    CURRENT_DATE-20),   -- IC controllers, Electrical
 (3,3,13,5000,'new','open',    CURRENT_DATE-50),   -- zippers, Production
 (4,4, 6,  20,'new','open',    CURRENT_DATE-6),    -- bearings, Mechanical
 (5,5, 6,   4,'new','open',    CURRENT_DATE-20),   -- hydraulic oil, no quotations yet
 (6,8, 7,  10,'new','open',    CURRENT_DATE-5),    -- contactors, quoted but no PO yet
 (7,6,13,  10,'new','rejected',CURRENT_DATE-10);   -- V-belts, rejected

INSERT INTO quotation (indent_id, supplier_id, rfq_no, quoted_rate, discount, negotiated_rate, quoted_on) VALUES
 (1,1,'RFQ-1001',  12.50,0.00,  11.50, CURRENT_DATE-33),
 (1,2,'RFQ-1002',  13.00,0.00,  NULL,  CURRENT_DATE-33),
 (2,3,'RFQ-2001', 700.00,0.00, 640.00, CURRENT_DATE-18),
 (2,8,'RFQ-2002', 720.00,0.00,  NULL,  CURRENT_DATE-18),
 (2,2,'RFQ-2003', 690.00,0.00, 660.00, CURRENT_DATE-18),
 (3,4,'RFQ-3001',  45.00,0.00,  42.00, CURRENT_DATE-48),
 (3,9,'RFQ-3002',  46.00,2.00,  44.00, CURRENT_DATE-48),
 (3,2,'RFQ-3003',  47.00,0.00,  NULL,  CURRENT_DATE-48),
 (4,6,'RFQ-4001', 860.00,0.00, 820.00, CURRENT_DATE-5),
 (4,2,'RFQ-4002', 880.00,0.00,  NULL,  CURRENT_DATE-5),
 (6,2,'RFQ-6001',3200.00,0.00,3000.00, CURRENT_DATE-4),
 (6,3,'RFQ-6002',3100.00,0.00,  NULL,  CURRENT_DATE-4);

-- reset serial counters
SELECT setval(pg_get_serial_sequence('department','dept_id'),  (SELECT MAX(dept_id)     FROM department));
SELECT setval(pg_get_serial_sequence('employee','employee_id'),(SELECT MAX(employee_id) FROM employee));
SELECT setval(pg_get_serial_sequence('item','item_id'),        (SELECT MAX(item_id)     FROM item));
SELECT setval(pg_get_serial_sequence('supplier','supplier_id'),(SELECT MAX(supplier_id) FROM supplier));
SELECT setval(pg_get_serial_sequence('indent','indent_id'),    (SELECT MAX(indent_id)   FROM indent));

-- sample POs, created through the procedures
DO $$
DECLARE v_po INT; v_seq INT;
BEGIN
    -- PO 1: complete cycle, paid
    v_po := sp_create_po(1, 1, 1000, 1, CURRENT_DATE-30);
    PERFORM sp_approve_po(v_po, 1, 3);  PERFORM sp_approve_po(v_po, 2, 4);
    PERFORM sp_approve_po(v_po, 3, 8);  PERFORM sp_approve_po(v_po, 4, 5);
    PERFORM sp_send_po(v_po, CURRENT_DATE-15);
    v_seq := sp_receive_goods(v_po, 1000, CURRENT_DATE-20);
    PERFORM sp_confirm_receipt(v_po, v_seq, 1000, 0, 6);
    PERFORM sp_book_invoice(v_po, 'INV-1001', 11, 11500, CURRENT_DATE-18);
    PERFORM sp_set_invoice_status(v_po, 'INV-1001', 'verified');
    PERFORM sp_set_invoice_status(v_po, 'INV-1001', 'paid');

    -- PO 2: partial delivery, 5 rejected
    v_po := sp_create_po(2, 3, 200, 1, CURRENT_DATE-12);
    PERFORM sp_approve_po(v_po, 1, 3);  PERFORM sp_approve_po(v_po, 2, 4);
    PERFORM sp_approve_po(v_po, 3, 9);  PERFORM sp_approve_po(v_po, 4, 5);
    PERFORM sp_send_po(v_po, CURRENT_DATE+3);
    v_seq := sp_receive_goods(v_po, 100, CURRENT_DATE-8);
    PERFORM sp_confirm_receipt(v_po, v_seq, 95, 5, 7);
    PERFORM sp_receive_goods(v_po, 100, CURRENT_DATE-2);
    PERFORM sp_book_invoice(v_po, 'INV-2001', 11, 60800, CURRENT_DATE-5);

    -- PO 3: late half delivery, auto-posted
    v_po := sp_create_po(3, 4, 5000, 2, CURRENT_DATE-40);
    PERFORM sp_approve_po(v_po, 1, 3);  PERFORM sp_approve_po(v_po, 2, 4);
    PERFORM sp_approve_po(v_po, 3, 14); PERFORM sp_approve_po(v_po, 4, 5);
    PERFORM sp_send_po(v_po, CURRENT_DATE-15);
    PERFORM sp_receive_goods(v_po, 2500, CURRENT_DATE-20);
    PERFORM sp_auto_post_receipts();

    -- PO 4: waiting at level 3
    v_po := sp_create_po(4, 6, 20, 2, CURRENT_DATE-3);
    PERFORM sp_approve_po(v_po, 1, 3);  PERFORM sp_approve_po(v_po, 2, 4);
END $$;
