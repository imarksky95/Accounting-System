-- ============================================================================
-- Workscale Resources Inc. - Purchase-to-Payment (P2P) System Database Schema
-- ============================================================================
-- Database: PostgreSQL 14+
-- Created: February 10, 2026
-- ============================================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================================
-- MASTER DATA TABLES
-- ============================================================================

-- Chart of Accounts (COA)
CREATE TABLE chart_of_accounts (
    id SERIAL PRIMARY KEY,
    account_code VARCHAR(20) UNIQUE NOT NULL,
    account_name VARCHAR(255) NOT NULL,
    account_type VARCHAR(50) NOT NULL CHECK (account_type IN ('Asset', 'Liability', 'Equity', 'Revenue', 'Expense')),
    parent_account_id INTEGER REFERENCES chart_of_accounts(id),
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Employees
CREATE TABLE employees (
    id SERIAL PRIMARY KEY,
    employee_id VARCHAR(20) UNIQUE NOT NULL,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    department VARCHAR(100),
    position VARCHAR(100),
    role VARCHAR(50) CHECK (role IN ('Requesting Unit', 'AP Accountant', 'Finance Manager', 'CFO', 'Admin')),
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Projects
CREATE TABLE projects (
    id SERIAL PRIMARY KEY,
    project_code VARCHAR(50) UNIQUE NOT NULL,
    project_name VARCHAR(255) NOT NULL,
    start_date DATE,
    end_date DATE,
    status VARCHAR(50) DEFAULT 'Active' CHECK (status IN ('Active', 'On Hold', 'Completed', 'Cancelled')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Project Budget Tracker
CREATE TABLE project_budgets (
    id SERIAL PRIMARY KEY,
    project_id INTEGER NOT NULL REFERENCES projects(id),
    account_id INTEGER NOT NULL REFERENCES chart_of_accounts(id),
    budget_year INTEGER NOT NULL,
    allocated_amount DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    utilized_amount DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    balance DECIMAL(15,2) GENERATED ALWAYS AS (allocated_amount - utilized_amount) STORED,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(project_id, account_id, budget_year)
);

-- Suppliers/Vendors
CREATE TABLE suppliers (
    id SERIAL PRIMARY KEY,
    supplier_code VARCHAR(50) UNIQUE NOT NULL,
    supplier_name VARCHAR(255) NOT NULL,
    tin VARCHAR(50),
    address TEXT,
    contact_person VARCHAR(100),
    phone VARCHAR(50),
    email VARCHAR(255),
    ewt_rate DECIMAL(5,2) DEFAULT 2.00, -- Expanded Withholding Tax rate (%)
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Bank Accounts
CREATE TABLE bank_accounts (
    id SERIAL PRIMARY KEY,
    bank_name VARCHAR(100) NOT NULL,
    account_number VARCHAR(50) UNIQUE NOT NULL,
    account_type VARCHAR(50) CHECK (account_type IN ('Checking', 'Savings', 'Payroll')),
    current_balance DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    last_balance_update TIMESTAMP,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================================
-- TRANSACTION TABLES
-- ============================================================================

-- Request for Payment (RFP)
CREATE TABLE request_for_payment (
    id SERIAL PRIMARY KEY,
    rfp_number VARCHAR(50) UNIQUE NOT NULL,
    requesting_unit_id INTEGER NOT NULL REFERENCES employees(id),
    project_id INTEGER REFERENCES projects(id),
    request_date DATE NOT NULL DEFAULT CURRENT_DATE,
    payment_type VARCHAR(50) CHECK (payment_type IN ('Invoice Payment', 'Payroll', 'Cash Advance', 'Petty Cash Replenishment', 'Reimbursement')),
    payee_type VARCHAR(50) CHECK (payee_type IN ('Supplier', 'Employee', 'Government Agency', 'Other')),
    payee_id INTEGER, -- References either suppliers(id) or employees(id)
    amount DECIMAL(15,2) NOT NULL,
    purpose TEXT NOT NULL,
    status VARCHAR(50) DEFAULT 'Submitted' CHECK (status IN ('Submitted', 'Under Review', 'Approved', 'Rejected', 'Returned')),
    rejection_reason TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Trigger Documents (Supporting Documents)
CREATE TABLE trigger_documents (
    id SERIAL PRIMARY KEY,
    rfp_id INTEGER NOT NULL REFERENCES request_for_payment(id) ON DELETE CASCADE,
    document_type VARCHAR(50) CHECK (document_type IN ('Invoice', 'Receipt', 'Payroll Voucher', 'Cash Advance Form', 'Liquidation Report', 'Other')),
    document_number VARCHAR(100),
    file_path TEXT NOT NULL,
    ocr_status VARCHAR(50) DEFAULT 'Pending' CHECK (ocr_status IN ('Pending', 'Verified', 'Failed')),
    ocr_data JSONB,
    is_compliant BOOLEAN DEFAULT FALSE, -- Section V compliance (A4/Long Bond, no overlaps)
    uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    verified_at TIMESTAMP,
    UNIQUE(document_type, document_number) -- Prevent duplicate invoice numbers
);

-- Payment Vouchers
CREATE TABLE payment_vouchers (
    id SERIAL PRIMARY KEY,
    voucher_number VARCHAR(50) UNIQUE NOT NULL, -- Format: PaV-YYYY-XXXX
    rfp_id INTEGER NOT NULL REFERENCES request_for_payment(id),
    voucher_date DATE NOT NULL DEFAULT CURRENT_DATE,
    prepared_by INTEGER NOT NULL REFERENCES employees(id), -- AP Accountant
    gross_amount DECIMAL(15,2) NOT NULL,
    ewt_amount DECIMAL(15,2) DEFAULT 0.00,
    net_amount DECIMAL(15,2) GENERATED ALWAYS AS (gross_amount - ewt_amount) STORED,
    status VARCHAR(50) DEFAULT 'Draft' CHECK (status IN ('Draft', 'Pending Finance Manager', 'Pending CFO', 'Approved', 'Posted', 'Rejected')),
    finance_manager_approved_by INTEGER REFERENCES employees(id),
    finance_manager_approved_at TIMESTAMP,
    cfo_approved_by INTEGER REFERENCES employees(id),
    cfo_approved_at TIMESTAMP,
    rejection_reason TEXT,
    payment_method VARCHAR(50) CHECK (payment_method IN ('Check', 'Online Transfer', 'Cash')),
    bank_account_id INTEGER REFERENCES bank_accounts(id),
    check_number VARCHAR(50),
    payment_date DATE,
    is_posted BOOLEAN DEFAULT FALSE,
    posted_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Voucher Line Items (Expense Distribution)
CREATE TABLE voucher_line_items (
    id SERIAL PRIMARY KEY,
    voucher_id INTEGER NOT NULL REFERENCES payment_vouchers(id) ON DELETE CASCADE,
    account_id INTEGER NOT NULL REFERENCES chart_of_accounts(id),
    project_id INTEGER REFERENCES projects(id),
    description TEXT,
    amount DECIMAL(15,2) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================================
-- CASH ADVANCE & LIQUIDATION
-- ============================================================================

-- Cash Advances
CREATE TABLE cash_advances (
    id SERIAL PRIMARY KEY,
    ca_number VARCHAR(50) UNIQUE NOT NULL,
    employee_id INTEGER NOT NULL REFERENCES employees(id),
    voucher_id INTEGER REFERENCES payment_vouchers(id),
    advance_amount DECIMAL(15,2) NOT NULL,
    advance_date DATE NOT NULL DEFAULT CURRENT_DATE,
    purpose TEXT NOT NULL,
    liquidation_deadline DATE NOT NULL, -- advance_date + 5 working days
    status VARCHAR(50) DEFAULT 'Pending' CHECK (status IN ('Pending', 'Released', 'Partially Liquidated', 'Fully Liquidated', 'Overdue', 'Deducted from Payroll')),
    liquidated_amount DECIMAL(15,2) DEFAULT 0.00,
    balance DECIMAL(15,2) GENERATED ALWAYS AS (advance_amount - liquidated_amount) STORED,
    is_flagged_for_deduction BOOLEAN DEFAULT FALSE,
    deduction_queued_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- CA Liquidation Details
CREATE TABLE ca_liquidations (
    id SERIAL PRIMARY KEY,
    ca_id INTEGER NOT NULL REFERENCES cash_advances(id),
    liquidation_number VARCHAR(50) UNIQUE NOT NULL,
    liquidation_date DATE NOT NULL DEFAULT CURRENT_DATE,
    liquidated_amount DECIMAL(15,2) NOT NULL,
    voucher_id INTEGER REFERENCES payment_vouchers(id), -- For refund if liquidated < advanced
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================================
-- PETTY CASH MANAGEMENT
-- ============================================================================

-- Petty Cash Fund
CREATE TABLE petty_cash_fund (
    id SERIAL PRIMARY KEY,
    fund_name VARCHAR(100) NOT NULL,
    custodian_id INTEGER NOT NULL REFERENCES employees(id),
    revolving_amount DECIMAL(15,2) NOT NULL,
    current_balance DECIMAL(15,2) NOT NULL,
    replenishment_threshold DECIMAL(15,2) GENERATED ALWAYS AS (revolving_amount * 0.20) STORED, -- 20% threshold
    is_replenishment_needed BOOLEAN GENERATED ALWAYS AS (current_balance <= (revolving_amount * 0.20)) STORED,
    last_replenishment_date DATE,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Petty Cash Disbursements
CREATE TABLE petty_cash_disbursements (
    id SERIAL PRIMARY KEY,
    fund_id INTEGER NOT NULL REFERENCES petty_cash_fund(id),
    pcv_number VARCHAR(50) UNIQUE NOT NULL, -- Petty Cash Voucher Number
    disbursement_date DATE NOT NULL DEFAULT CURRENT_DATE,
    payee VARCHAR(255) NOT NULL,
    amount DECIMAL(15,2) NOT NULL,
    purpose TEXT NOT NULL,
    account_id INTEGER REFERENCES chart_of_accounts(id),
    approved_by INTEGER REFERENCES employees(id),
    is_replenished BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================================
-- AUDIT & CONTROL TABLES
-- ============================================================================

-- Approval History (Audit Trail)
CREATE TABLE approval_history (
    id SERIAL PRIMARY KEY,
    voucher_id INTEGER NOT NULL REFERENCES payment_vouchers(id),
    approver_id INTEGER NOT NULL REFERENCES employees(id),
    action VARCHAR(50) CHECK (action IN ('Approved', 'Rejected', 'Returned')),
    approval_level VARCHAR(50) CHECK (approval_level IN ('Finance Manager', 'CFO')),
    comments TEXT,
    bank_balance_at_approval DECIMAL(15,2), -- For Finance Manager level
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- System Notifications
CREATE TABLE notifications (
    id SERIAL PRIMARY KEY,
    notification_type VARCHAR(50) CHECK (notification_type IN ('Budget Exceeded', 'Petty Cash Replenishment', 'CA Overdue', 'Approval Needed', 'Payment Returned')),
    recipient_id INTEGER NOT NULL REFERENCES employees(id),
    reference_type VARCHAR(50), -- 'RFP', 'Voucher', 'CA', 'Petty Cash'
    reference_id INTEGER,
    message TEXT NOT NULL,
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Digital "PAID" Stamp (Duplicate Payment Control)
CREATE TABLE payment_claims (
    id SERIAL PRIMARY KEY,
    document_id INTEGER NOT NULL REFERENCES trigger_documents(id),
    voucher_id INTEGER NOT NULL REFERENCES payment_vouchers(id),
    claimed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    claimed_by INTEGER REFERENCES employees(id),
    UNIQUE(document_id) -- Ensures a document can only be claimed once
);

-- ============================================================================
-- INDEXES FOR PERFORMANCE
-- ============================================================================

CREATE INDEX idx_rfp_status ON request_for_payment(status);
CREATE INDEX idx_rfp_requesting_unit ON request_for_payment(requesting_unit_id);
CREATE INDEX idx_rfp_project ON request_for_payment(project_id);

CREATE INDEX idx_voucher_status ON payment_vouchers(status);
CREATE INDEX idx_voucher_date ON payment_vouchers(voucher_date);
CREATE INDEX idx_voucher_rfp ON payment_vouchers(rfp_id);

CREATE INDEX idx_ca_status ON cash_advances(status);
CREATE INDEX idx_ca_employee ON cash_advances(employee_id);
CREATE INDEX idx_ca_deadline ON cash_advances(liquidation_deadline);

CREATE INDEX idx_trigger_doc_rfp ON trigger_documents(rfp_id);
CREATE INDEX idx_trigger_doc_number ON trigger_documents(document_number);

CREATE INDEX idx_notifications_recipient ON notifications(recipient_id, is_read);

-- ============================================================================
-- FUNCTIONS & TRIGGERS
-- ============================================================================

-- Update timestamp function
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply update triggers
CREATE TRIGGER update_employees_updated_at BEFORE UPDATE ON employees
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_projects_updated_at BEFORE UPDATE ON projects
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_project_budgets_updated_at BEFORE UPDATE ON project_budgets
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_suppliers_updated_at BEFORE UPDATE ON suppliers
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_bank_accounts_updated_at BEFORE UPDATE ON bank_accounts
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_rfp_updated_at BEFORE UPDATE ON request_for_payment
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_vouchers_updated_at BEFORE UPDATE ON payment_vouchers
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_ca_updated_at BEFORE UPDATE ON cash_advances
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_petty_cash_updated_at BEFORE UPDATE ON petty_cash_fund
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================================================
-- SEED DATA (Optional - for testing)
-- ============================================================================

-- Sample COA entries
INSERT INTO chart_of_accounts (account_code, account_name, account_type) VALUES
('1000', 'Cash in Bank', 'Asset'),
('1100', 'Petty Cash Fund', 'Asset'),
('1200', 'Accounts Receivable', 'Asset'),
('2000', 'Accounts Payable', 'Liability'),
('2100', 'Withholding Tax Payable', 'Liability'),
('3000', 'Capital', 'Equity'),
('5000', 'Office Supplies Expense', 'Expense'),
('5100', 'Utilities Expense', 'Expense'),
('5200', 'Professional Fees', 'Expense'),
('5300', 'Salaries and Wages', 'Expense');

-- Sample Employees
INSERT INTO employees (employee_id, first_name, last_name, email, department, position, role) VALUES
('EMP001', 'John', 'Doe', 'john.doe@workscale.com', 'Finance', 'AP Accountant', 'AP Accountant'),
('EMP002', 'Jane', 'Smith', 'jane.smith@workscale.com', 'Finance', 'Finance Manager', 'Finance Manager'),
('EMP003', 'Robert', 'Johnson', 'robert.johnson@workscale.com', 'Executive', 'CFO', 'CFO'),
('EMP004', 'Maria', 'Garcia', 'maria.garcia@workscale.com', 'Operations', 'Project Manager', 'Requesting Unit');

-- Sample Bank Account
INSERT INTO bank_accounts (bank_name, account_number, account_type, current_balance, last_balance_update) VALUES
('BDO', '001234567890', 'Checking', 500000.00, CURRENT_TIMESTAMP);

-- Sample Project
INSERT INTO projects (project_code, project_name, start_date, status) VALUES
('PRJ-2026-001', 'Digital Transformation Initiative', '2026-01-01', 'Active');

-- Sample Project Budget
INSERT INTO project_budgets (project_id, account_id, budget_year, allocated_amount, utilized_amount) VALUES
(1, 7, 2026, 100000.00, 0.00); -- Office Supplies

-- Sample Supplier
INSERT INTO suppliers (supplier_code, supplier_name, tin, ewt_rate) VALUES
('SUP001', 'ABC Office Supplies Inc.', '123-456-789-000', 2.00);

-- Sample Petty Cash Fund
INSERT INTO petty_cash_fund (fund_name, custodian_id, revolving_amount, current_balance, last_replenishment_date) VALUES
('Main Office Petty Cash', 1, 10000.00, 8000.00, CURRENT_DATE);
