# Testing Guide - Workscale P2P System

## Quick Test Scenarios

### Test Scenario 1: Complete Happy Path (Full Workflow)

This scenario tests the entire workflow from RFP submission to voucher posting.

#### 1.1 Submit RFP

```bash
curl -X POST http://localhost:3000/api/rfp \
  -H "Content-Type: application/json" \
  -d '{
    "requestingUnitId": 4,
    "projectId": 1,
    "paymentType": "Invoice Payment",
    "payeeType": "Supplier",
    "payeeId": 1,
    "amount": 15000.00,
    "purpose": "Office supplies for digital transformation project Q1"
  }'
```

**Expected Result**: Status 201, RFP created with ID and number

#### 1.2 Create Voucher

```bash
curl -X POST http://localhost:3000/api/vouchers \
  -H "Content-Type: application/json" \
  -d '{
    "rfpId": 1,
    "preparedBy": 1,
    "supplierId": 1,
    "paymentMethod": "Check",
    "bankAccountId": 1,
    "lineItems": [
      {
        "accountId": 7,
        "projectId": 1,
        "description": "Office supplies for Q1 2026",
        "amount": 15000.00
      }
    ]
  }'
```

**Expected Result**:
- Status 201
- Voucher number: `PaV-2026-0001`
- Gross: 15000, EWT: 300 (2%), Net: 14700
- Budget validated
- Status: Draft

#### 1.3 Finance Manager Approval

```bash
curl -X POST http://localhost:3000/api/approvals/finance-manager \
  -H "Content-Type: application/json" \
  -d '{
    "voucherId": 1,
    "approverId": 2,
    "action": "Approved",
    "comments": "Bank balance verified as sufficient"
  }'
```

**Expected Result**:
- Status 200
- Bank balance check passed
- Status changed to: Pending CFO
- CFO notified

#### 1.4 CFO Approval

```bash
curl -X POST http://localhost:3000/api/approvals/cfo \
  -H "Content-Type: application/json" \
  -d '{
    "voucherId": 1,
    "approverId": 3,
    "action": "Approved",
    "comments": "Approved for payment",
    "paymentDetails": {
      "checkNumber": "CHK-2026-001",
      "paymentDate": "2026-02-15"
    }
  }'
```

**Expected Result**:
- Status 200
- Status changed to: Approved
- Check number recorded
- AP Accountant notified

#### 1.5 Post Voucher

```bash
curl -X POST http://localhost:3000/api/vouchers/1/post \
  -H "Content-Type: application/json" \
  -d '{
    "postedBy": 1
  }'
```

**Expected Result**:
- Status 200
- Budget utilization updated
- Bank balance deducted
- Status: Posted
- is_posted: true

---

### Test Scenario 2: Budget Exceeded (Return to Sender)

This tests the budget validation logic.

#### 2.1 Create RFP with Amount Exceeding Budget

```bash
curl -X POST http://localhost:3000/api/rfp \
  -H "Content-Type: application/json" \
  -d '{
    "requestingUnitId": 4,
    "projectId": 1,
    "paymentType": "Invoice Payment",
    "payeeType": "Supplier",
    "payeeId": 1,
    "amount": 150000.00,
    "purpose": "Large purchase exceeding project budget"
  }'
```

#### 2.2 Try to Create Voucher

```bash
curl -X POST http://localhost:3000/api/vouchers \
  -H "Content-Type: application/json" \
  -d '{
    "rfpId": 2,
    "preparedBy": 1,
    "supplierId": 1,
    "paymentMethod": "Check",
    "bankAccountId": 1,
    "lineItems": [
      {
        "accountId": 7,
        "projectId": 1,
        "description": "Large purchase",
        "amount": 150000.00
      }
    ]
  }'
```

**Expected Result**:
- Status 400
- Error: "Budget exceeded"
- RFP status updated to: Returned
- Notification sent to requesting unit

---

### Test Scenario 3: Insufficient Bank Balance

This tests the Finance Manager approval bank balance check.

#### 3.1 Update Bank Balance to Low Amount

```bash
# Direct database update (for testing)
psql -d workscale_p2p -c "UPDATE bank_accounts SET current_balance = 5000.00 WHERE id = 1"
```

#### 3.2 Try Finance Manager Approval

```bash
curl -X POST http://localhost:3000/api/approvals/finance-manager \
  -H "Content-Type: application/json" \
  -d '{
    "voucherId": 1,
    "approverId": 2,
    "action": "Approved",
    "comments": "Attempting approval with insufficient balance"
  }'
```

**Expected Result**:
- Status 400
- Error: "Insufficient bank balance. Available: 5000, Required: 14700"
- Voucher status unchanged

#### 3.3 Reset Bank Balance

```bash
psql -d workscale_p2p -c "UPDATE bank_accounts SET current_balance = 500000.00 WHERE id = 1"
```

---

### Test Scenario 4: Cash Advance Lifecycle

#### 4.1 Create Cash Advance

```bash
curl -X POST http://localhost:3000/api/cash-advances \
  -H "Content-Type: application/json" \
  -d '{
    "employeeId": 4,
    "amount": 5000.00,
    "purpose": "Travel expenses for client meeting in Cebu City"
  }'
```

**Expected Result**:
- Status 201
- CA number: `CA-2026-0001`
- Liquidation deadline: 5 working days from today
- Status: Pending
- Notification sent to employee

#### 4.2 Check Employee Cash Advances

```bash
curl http://localhost:3000/api/cash-advances/employee/4
```

**Expected Result**:
- List of all CAs for employee
- Shows balance and deadline

#### 4.3 Liquidate Cash Advance (Full)

```bash
curl -X POST http://localhost:3000/api/cash-advances/liquidate \
  -H "Content-Type: application/json" \
  -d '{
    "caId": 1,
    "liquidatedAmount": 5000.00,
    "voucherId": null
  }'
```

**Expected Result**:
- Status 200
- Remaining balance: 0
- Status: Fully Liquidated

#### 4.4 Create Another CA and Test Overdue

```bash
# Create CA
curl -X POST http://localhost:3000/api/cash-advances \
  -H "Content-Type: application/json" \
  -d '{
    "employeeId": 4,
    "amount": 3000.00,
    "purpose": "Another advance for testing"
  }'

# Update deadline to past date (for testing)
psql -d workscale_p2p -c "UPDATE cash_advances SET liquidation_deadline = '2026-01-01' WHERE id = 2"

# Manually trigger overdue check
curl -X POST http://localhost:3000/api/cash-advances/check-overdue
```

**Expected Result**:
- CA flagged for deduction
- Status: Overdue
- is_flagged_for_deduction: true
- Notifications sent

#### 4.5 Check Flagged CAs

```bash
curl http://localhost:3000/api/cash-advances/flagged
```

**Expected Result**:
- List of overdue CAs
- Employee details included

---

### Test Scenario 5: Petty Cash with Replenishment Alert

#### 5.1 Check Initial Fund Status

```bash
curl http://localhost:3000/api/petty-cash/fund/1
```

**Expected Result**:
- Shows current balance
- Revolving amount
- Threshold (20%)

#### 5.2 Create Multiple Disbursements

```bash
# Disbursement 1
curl -X POST http://localhost:3000/api/petty-cash/disbursement \
  -H "Content-Type: application/json" \
  -d '{
    "fundId": 1,
    "payee": "Office Depot",
    "amount": 2000.00,
    "purpose": "Office supplies",
    "accountId": 7,
    "approvedBy": 2
  }'

# Disbursement 2
curl -X POST http://localhost:3000/api/petty-cash/disbursement \
  -H "Content-Type: application/json" \
  -d '{
    "fundId": 1,
    "payee": "Utility Company",
    "amount": 3000.00,
    "purpose": "Electricity bill",
    "accountId": 8,
    "approvedBy": 2
  }'

# Disbursement 3 - This should trigger alert if balance drops below 20%
curl -X POST http://localhost:3000/api/petty-cash/disbursement \
  -H "Content-Type: application/json" \
  -d '{
    "fundId": 1,
    "payee": "Courier Service",
    "amount": 4000.00,
    "purpose": "Delivery services",
    "accountId": 7,
    "approvedBy": 2
  }'
```

**Expected Result** (after 3rd disbursement):
- Balance: ₱1,000 (assuming starting balance was ₱10,000)
- Threshold: ₱2,000
- Alert triggered
- Notifications sent to custodian and Finance Manager

#### 5.3 Check Funds Needing Replenishment

```bash
curl http://localhost:3000/api/petty-cash/needs-replenishment
```

**Expected Result**:
- Fund appears in list
- Shows current balance below threshold

#### 5.4 Replenish Fund

```bash
curl -X POST http://localhost:3000/api/petty-cash/replenish/1 \
  -H "Content-Type: application/json" \
  -d '{
    "voucherId": 5
  }'
```

**Expected Result**:
- Balance reset to revolving amount (₱10,000)
- All disbursements marked as replenished
- Last replenishment date updated

---

### Test Scenario 6: Duplicate Invoice Prevention

#### 6.1 Upload Document with Invoice Number

```bash
curl -X POST http://localhost:3000/api/rfp/1/upload-document \
  -F "document=@/path/to/invoice.jpg" \
  -F "documentType=Invoice" \
  -F "documentNumber=INV-2026-001"
```

**Expected Result**:
- Status 201
- Document uploaded successfully

#### 6.2 Try to Upload Same Invoice Number Again

```bash
curl -X POST http://localhost:3000/api/rfp/2/upload-document \
  -F "document=@/path/to/another_invoice.jpg" \
  -F "documentType=Invoice" \
  -F "documentNumber=INV-2026-001"
```

**Expected Result**:
- Status 400
- Error: "Duplicate invoice number detected"

#### 6.3 Check Duplicate Before Upload

```bash
curl -X POST http://localhost:3000/api/vouchers/check-duplicate-invoice \
  -H "Content-Type: application/json" \
  -d '{
    "documentNumber": "INV-2026-001",
    "documentType": "Invoice"
  }'
```

**Expected Result**:
- isDuplicate: true
- Message: "Invoice number already exists"

---

### Test Scenario 7: Approval Rejection Flow

#### 7.1 Finance Manager Rejects Voucher

```bash
curl -X POST http://localhost:3000/api/approvals/finance-manager \
  -H "Content-Type: application/json" \
  -d '{
    "voucherId": 1,
    "approverId": 2,
    "action": "Rejected",
    "comments": "Missing required documentation"
  }'
```

**Expected Result**:
- Status 200
- Status changed to: Rejected
- Rejection reason recorded
- AP Accountant notified

#### 7.2 CFO Rejects After Finance Manager Approval

```bash
# First, create and get FM approval on a new voucher
# Then:

curl -X POST http://localhost:3000/api/approvals/cfo \
  -H "Content-Type: application/json" \
  -d '{
    "voucherId": 2,
    "approverId": 3,
    "action": "Rejected",
    "comments": "Payment not authorized for this project"
  }'
```

**Expected Result**:
- Status 200
- Status changed to: Rejected
- Both Finance Manager and AP Accountant notified

---

## Automated Testing Checklist

### Database Integrity Tests

```bash
# Check for orphaned records
psql -d workscale_p2p -c "
  SELECT 'Orphaned vouchers' as check, COUNT(*) 
  FROM payment_vouchers v 
  LEFT JOIN request_for_payment rfp ON rfp.id = v.rfp_id 
  WHERE rfp.id IS NULL;
"

# Check budget consistency
psql -d workscale_p2p -c "
  SELECT project_id, account_id, 
    allocated_amount, utilized_amount, balance,
    (allocated_amount - utilized_amount) as calculated_balance
  FROM project_budgets
  WHERE balance != (allocated_amount - utilized_amount);
"

# Check CA balances
psql -d workscale_p2p -c "
  SELECT ca_number, advance_amount, liquidated_amount, balance,
    (advance_amount - liquidated_amount) as calculated_balance
  FROM cash_advances
  WHERE balance != (advance_amount - liquidated_amount);
"
```

### Business Logic Tests

- ✅ Budget validation works
- ✅ EWT calculation is accurate (2%)
- ✅ Voucher number generation is unique
- ✅ Bank balance check prevents over-drafting
- ✅ CA liquidation deadline calculated correctly (5 working days)
- ✅ Petty cash threshold triggers at 20%
- ✅ Duplicate invoice detection works
- ✅ Approval workflow enforces sequence
- ✅ Notifications are sent at appropriate times
- ✅ Budget utilization updates on posting

---

## Performance Testing

### Load Test - Multiple RFP Submissions

```bash
# Using ApacheBench (ab)
ab -n 100 -c 10 -p rfp.json -T application/json http://localhost:3000/api/rfp
```

### Load Test - Voucher Creation

```bash
ab -n 50 -c 5 -p voucher.json -T application/json http://localhost:3000/api/vouchers
```

---

## Health Check

```bash
curl http://localhost:3000/health
```

**Expected Result**:
```json
{
  "status": "healthy",
  "timestamp": "2026-02-10T12:00:00.000Z",
  "database": "connected"
}
```

---

## Monitoring Logs

### Watch Application Logs

```bash
tail -f logs/combined.log
```

### Watch Error Logs Only

```bash
tail -f logs/error.log
```

### Filter Specific Operations

```bash
grep "Voucher created" logs/combined.log
grep "Budget exceeded" logs/combined.log
grep "CA overdue" logs/combined.log
```

---

## Database Queries for Testing

### View Recent Vouchers

```sql
SELECT v.voucher_number, v.gross_amount, v.net_amount, v.status, 
       e.first_name || ' ' || e.last_name as prepared_by,
       v.created_at
FROM payment_vouchers v
JOIN employees e ON e.id = v.prepared_by
ORDER BY v.created_at DESC
LIMIT 10;
```

### View Approval Chain

```sql
SELECT v.voucher_number, 
       ah.approval_level, 
       ah.action, 
       e.first_name || ' ' || e.last_name as approver,
       ah.created_at
FROM approval_history ah
JOIN payment_vouchers v ON v.id = ah.voucher_id
JOIN employees e ON e.id = ah.approver_id
WHERE v.id = 1
ORDER BY ah.created_at;
```

### View Overdue Cash Advances

```sql
SELECT ca.ca_number, 
       e.first_name || ' ' || e.last_name as employee,
       ca.advance_amount,
       ca.balance,
       ca.liquidation_deadline,
       ca.status,
       ca.is_flagged_for_deduction
FROM cash_advances ca
JOIN employees e ON e.id = ca.employee_id
WHERE ca.status = 'Overdue'
ORDER BY ca.liquidation_deadline;
```

---

## Reset Test Data

```bash
# Clear all transaction data (keep master data)
psql -d workscale_p2p -c "
  TRUNCATE 
    payment_claims,
    approval_history,
    ca_liquidations,
    cash_advances,
    petty_cash_disbursements,
    voucher_line_items,
    payment_vouchers,
    trigger_documents,
    request_for_payment,
    notifications
  RESTART IDENTITY CASCADE;
"
```

---

## Common Issues & Solutions

### Issue: Port 3000 already in use

```bash
# Find process using port
lsof -i :3000

# Kill process
kill -9 <PID>
```

### Issue: Database connection failed

```bash
# Check PostgreSQL is running
pg_isready

# Restart PostgreSQL
sudo service postgresql restart
```

### Issue: Uploads directory permission denied

```bash
chmod 755 uploads/
```

---

**Happy Testing!** 🧪
