# API Documentation - Workscale P2P System

## Authentication
*Note: Authentication middleware not yet implemented. Add JWT authentication before production deployment.*

## Base URL
```
http://localhost:3000/api
```

## Response Format

### Success Response
```json
{
  "success": true,
  "data": { ... },
  "message": "Operation completed successfully"
}
```

### Error Response
```json
{
  "success": false,
  "error": "Error message",
  "details": [ ... ] // For validation errors
}
```

---

## Request for Payment (RFP)

### Submit New RFP
**POST** `/rfp`

**Request Body:**
```json
{
  "requestingUnitId": 4,
  "projectId": 1,
  "paymentType": "Invoice Payment",
  "payeeType": "Supplier",
  "payeeId": 1,
  "amount": 25000.00,
  "purpose": "Office supplies for digital transformation project Q1 2026"
}
```

**Validation:**
- `requestingUnitId`: Required, integer
- `projectId`: Optional, integer or null
- `paymentType`: Required, one of: Invoice Payment, Payroll, Cash Advance, Petty Cash Replenishment, Reimbursement
- `payeeType`: Required, one of: Supplier, Employee, Government Agency, Other
- `payeeId`: Optional, integer or null
- `amount`: Required, positive number
- `purpose`: Required, minimum 10 characters

**Response:**
```json
{
  "success": true,
  "message": "RFP submitted successfully",
  "data": {
    "id": 1,
    "rfp_number": "RFP-1707572400000",
    "status": "Submitted",
    "amount": "25000.00",
    ...
  }
}
```

### Upload Trigger Document
**POST** `/rfp/:id/upload-document`

**Content-Type:** `multipart/form-data`

**Form Fields:**
- `document`: File (image/jpeg, image/png, application/pdf)
- `documentType`: Invoice | Receipt | Payroll Voucher | Cash Advance Form | Liquidation Report | Other
- `documentNumber`: Optional, string

**Response:**
```json
{
  "success": true,
  "message": "Document uploaded successfully",
  "data": {
    "document": {
      "id": 1,
      "document_type": "Invoice",
      "document_number": "INV-2026-001",
      "file_path": "./uploads/doc-123456.jpg",
      "ocr_status": "Verified",
      "is_compliant": true
    },
    "compliance": "Compliant"
  }
}
```

**OCR Data (if enabled):**
- Paper size validation (A4/Long Bond)
- Text legibility check
- Extracted invoice data (number, date, amount, TIN)

### Get RFP Details
**GET** `/rfp/:id`

**Response:**
```json
{
  "success": true,
  "data": {
    "id": 1,
    "rfp_number": "RFP-1707572400000",
    "requesting_unit_name": "Maria Garcia",
    "project_name": "Digital Transformation Initiative",
    "amount": "25000.00",
    "status": "Submitted",
    ...
  }
}
```

---

## Vouchers

### Create Payment Voucher
**POST** `/vouchers`

**Request Body:**
```json
{
  "rfpId": 1,
  "preparedBy": 1,
  "supplierId": 1,
  "paymentMethod": "Check",
  "bankAccountId": 1,
  "lineItems": [
    {
      "accountId": 7,
      "projectId": 1,
      "description": "Office supplies",
      "amount": 15000.00
    },
    {
      "accountId": 8,
      "projectId": 1,
      "description": "Utilities",
      "amount": 10000.00
    }
  ]
}
```

**Business Logic:**
1. **Budget Validation:** Checks if project has sufficient budget
2. **EWT Calculation:** Retrieves supplier's EWT rate and calculates withholding tax
3. **Voucher Number Generation:** Auto-generates PaV-YYYY-XXXX format
4. **Notification:** Sends alert to Finance Manager

**Response:**
```json
{
  "success": true,
  "message": "Voucher created successfully",
  "data": {
    "voucher": {
      "id": 1,
      "voucher_number": "PaV-2026-0001",
      "gross_amount": "25000.00",
      "ewt_amount": "500.00",
      "net_amount": "24500.00",
      "status": "Draft"
    },
    "taxCalculation": {
      "grossAmount": 25000.00,
      "ewtRate": 2.00,
      "ewtAmount": 500.00,
      "netAmount": 24500.00
    },
    "budgetValidation": {
      "valid": true,
      "availableBudget": "100000.00",
      "requestAmount": "25000.00"
    }
  }
}
```

**Errors:**
- `400`: Budget exceeded - triggers "Return to Sender"
- `400`: RFP not found
- `400`: Invalid line items

### Get Voucher Details
**GET** `/vouchers/:id`

**Response:**
```json
{
  "success": true,
  "data": {
    "id": 1,
    "voucher_number": "PaV-2026-0001",
    "gross_amount": "25000.00",
    "ewt_amount": "500.00",
    "net_amount": "24500.00",
    "status": "Pending CFO",
    "prepared_by_name": "John Doe",
    "finance_manager_name": "Jane Smith",
    "cfo_name": null,
    "bank_name": "BDO",
    "lineItems": [
      {
        "account_code": "5000",
        "account_name": "Office Supplies Expense",
        "project_code": "PRJ-2026-001",
        "description": "Office supplies",
        "amount": "15000.00"
      }
    ]
  }
}
```

### Mark Document as Paid (Digital Stamp)
**POST** `/vouchers/:id/claim-document`

**Request Body:**
```json
{
  "documentId": 1,
  "claimedBy": 1
}
```

**Purpose:** Prevents duplicate payments by marking a document as "PAID"

**Response:**
```json
{
  "success": true,
  "message": "Document marked as paid"
}
```

**Error:**
- `400`: "This document has already been claimed for payment"

### Post Voucher to Ledger
**POST** `/vouchers/:id/post`

**Request Body:**
```json
{
  "postedBy": 1
}
```

**Actions:**
1. Updates project budget utilization
2. Deducts net amount from bank balance
3. Marks voucher as posted
4. Creates audit trail

**Response:**
```json
{
  "success": true,
  "message": "Voucher posted successfully",
  "data": {
    "voucherNumber": "PaV-2026-0001"
  }
}
```

### Get Approval History
**GET** `/vouchers/:id/approval-history`

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "approver_name": "Jane Smith",
      "position": "Finance Manager",
      "action": "Approved",
      "approval_level": "Finance Manager",
      "comments": "Verified bank balance sufficient",
      "bank_balance_at_approval": "500000.00",
      "created_at": "2026-02-10T10:30:00Z"
    },
    {
      "approver_name": "Robert Johnson",
      "position": "CFO",
      "action": "Approved",
      "approval_level": "CFO",
      "created_at": "2026-02-10T14:15:00Z"
    }
  ]
}
```

### Check Duplicate Invoice
**POST** `/vouchers/check-duplicate-invoice`

**Request Body:**
```json
{
  "documentNumber": "INV-2026-001",
  "documentType": "Invoice"
}
```

**Response:**
```json
{
  "success": true,
  "isDuplicate": false,
  "message": "Invoice number is unique"
}
```

---

## Approvals

### Finance Manager Approval
**POST** `/approvals/finance-manager`

**Request Body:**
```json
{
  "voucherId": 1,
  "approverId": 2,
  "action": "Approved",
  "comments": "Verified bank balance is sufficient"
}
```

**Business Logic - Bank Balance Check:**
- System verifies `current_balance >= net_amount`
- If insufficient: Returns error
- If sufficient: Approves and notifies CFO
- Logs bank balance at time of approval

**Response (Approved):**
```json
{
  "success": true,
  "message": "Voucher approved by Finance Manager",
  "data": {
    "action": "Approved",
    "voucher": "PaV-2026-0001"
  }
}
```

**Response (Rejected):**
```json
{
  "success": true,
  "message": "Voucher rejected by Finance Manager",
  "data": {
    "action": "Rejected",
    "voucher": "PaV-2026-0001"
  }
}
```

**Errors:**
- `400`: Insufficient bank balance
- `400`: Only Finance Manager can perform this action

### CFO Final Approval
**POST** `/approvals/cfo`

**Request Body:**
```json
{
  "voucherId": 1,
  "approverId": 3,
  "action": "Approved",
  "comments": "Authorized for payment",
  "paymentDetails": {
    "checkNumber": "CHK-123456",
    "paymentDate": "2026-02-15"
  }
}
```

**Actions:**
- Updates voucher status to "Approved"
- Records check number and payment date
- Notifies AP Accountant to post

**Response:**
```json
{
  "success": true,
  "message": "Voucher approved by CFO",
  "data": {
    "action": "Approved",
    "voucher": "PaV-2026-0001"
  }
}
```

---

## Cash Advances

### Create Cash Advance
**POST** `/cash-advances`

**Request Body:**
```json
{
  "employeeId": 4,
  "amount": 5000.00,
  "purpose": "Travel expenses for client meeting in Cebu",
  "voucherId": 5
}
```

**Business Logic:**
- Auto-calculates liquidation deadline (5 working days)
- Generates CA number: CA-YYYY-XXXX
- Sends notification to employee with deadline

**Response:**
```json
{
  "success": true,
  "message": "Cash advance created successfully",
  "data": {
    "id": 1,
    "ca_number": "CA-2026-0001",
    "employee_id": 4,
    "advance_amount": "5000.00",
    "liquidation_deadline": "2026-02-17",
    "status": "Pending"
  }
}
```

### Liquidate Cash Advance
**POST** `/cash-advances/liquidate`

**Request Body:**
```json
{
  "caId": 1,
  "liquidatedAmount": 4500.00,
  "voucherId": 6
}
```

**Types:**
- Full liquidation: liquidatedAmount = advance_amount
- Partial liquidation: liquidatedAmount < advance_amount
- Over-liquidation: Not allowed (returns error)

**Response:**
```json
{
  "success": true,
  "message": "Cash advance liquidated successfully",
  "data": {
    "liquidationNumber": "LIQ-CA-2026-0001-1707572400000",
    "remainingBalance": "500.00",
    "status": "Partially Liquidated"
  }
}
```

### Get Employee Cash Advances
**GET** `/cash-advances/employee/:employeeId`

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "ca_number": "CA-2026-0001",
      "advance_amount": "5000.00",
      "liquidated_amount": "4500.00",
      "balance": "500.00",
      "liquidation_deadline": "2026-02-17",
      "status": "Partially Liquidated",
      "is_flagged_for_deduction": false
    }
  ]
}
```

### Get Flagged Cash Advances
**GET** `/cash-advances/flagged`

**Purpose:** Retrieve CAs flagged for payroll deduction (overdue > 5 days)

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": 2,
      "ca_number": "CA-2026-0002",
      "employee_id": "EMP004",
      "first_name": "Maria",
      "last_name": "Garcia",
      "advance_amount": "3000.00",
      "balance": "3000.00",
      "liquidation_deadline": "2026-02-05",
      "is_flagged_for_deduction": true,
      "deduction_queued_at": "2026-02-06T09:00:00Z"
    }
  ]
}
```

### Mark as Deducted from Payroll
**POST** `/cash-advances/:id/mark-deducted`

**Request Body:**
```json
{
  "deductionReference": "PAYROLL-2026-02-001"
}
```

**Response:**
```json
{
  "success": true,
  "message": "Cash advance marked as deducted"
}
```

### Check Overdue Cash Advances (Manual Trigger)
**POST** `/cash-advances/check-overdue`

**Purpose:** Manually trigger the overdue check (normally runs via cron at 9 AM daily)

**Response:**
```json
{
  "success": true,
  "message": "Overdue check completed",
  "data": {
    "overdueCount": 2,
    "cashAdvances": [...]
  }
}
```

---

## Petty Cash

### Create Disbursement
**POST** `/petty-cash/disbursement`

**Request Body:**
```json
{
  "fundId": 1,
  "payee": "John's Printing Services",
  "amount": 500.00,
  "purpose": "Printing of company brochures",
  "accountId": 7,
  "approvedBy": 2
}
```

**Business Logic:**
- Checks fund balance
- Generates PCV number: PCV-YYYY-XXXX
- Updates fund balance
- **Auto-triggers replenishment alert if balance ≤ 20%**

**Response:**
```json
{
  "success": true,
  "message": "Petty cash disbursement created",
  "data": {
    "id": 1,
    "pcv_number": "PCV-2026-0001",
    "amount": "500.00",
    "disbursement_date": "2026-02-10"
  }
}
```

### Replenish Fund
**POST** `/petty-cash/replenish/:fundId`

**Request Body:**
```json
{
  "voucherId": 10
}
```

**Actions:**
- Marks all unreplenshed disbursements as replenished
- Resets fund balance to revolving amount
- Updates last replenishment date

**Response:**
```json
{
  "success": true,
  "message": "Petty cash fund replenished",
  "data": {
    "fundName": "Main Office Petty Cash",
    "newBalance": "10000.00"
  }
}
```

### Get Fund Status
**GET** `/petty-cash/fund/:fundId`

**Response:**
```json
{
  "success": true,
  "data": {
    "id": 1,
    "fund_name": "Main Office Petty Cash",
    "custodian_name": "John Doe",
    "revolving_amount": "10000.00",
    "current_balance": "1800.00",
    "replenishment_threshold": "2000.00",
    "is_replenishment_needed": true,
    "total_disbursements": 25,
    "unreplenshed_amount": "8200.00"
  }
}
```

### Get Funds Needing Replenishment
**GET** `/petty-cash/needs-replenishment`

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "fund_name": "Main Office Petty Cash",
      "current_balance": "1800.00",
      "replenishment_threshold": "2000.00",
      "custodian_name": "John Doe"
    }
  ]
}
```

### Get Disbursement History
**GET** `/petty-cash/disbursements/:fundId?limit=50`

**Query Params:**
- `limit`: Optional, default 50

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "pcv_number": "PCV-2026-0001",
      "payee": "John's Printing Services",
      "amount": "500.00",
      "purpose": "Printing of company brochures",
      "account_name": "Office Supplies Expense",
      "approver_name": "Jane Smith",
      "disbursement_date": "2026-02-10",
      "is_replenished": false
    }
  ]
}
```

---

## Budget

### Get Project Budget
**GET** `/budget/project/:projectId`

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "project_name": "Digital Transformation Initiative",
      "project_code": "PRJ-2026-001",
      "account_code": "5000",
      "account_name": "Office Supplies Expense",
      "budget_year": 2026,
      "allocated_amount": "100000.00",
      "utilized_amount": "25000.00",
      "balance": "75000.00"
    }
  ]
}
```

### Get Budget Balance
**GET** `/budget/balance/:projectId/:accountId`

**Response:**
```json
{
  "success": true,
  "data": {
    "balance": "75000.00"
  }
}
```

---

## Notifications

### Get Unread Notifications
**GET** `/notifications/unread/:employeeId`

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "notification_type": "Approval Needed",
      "message": "New voucher PaV-2026-0001 ready for review. Amount: 24500.00",
      "reference_type": "Voucher",
      "reference_id": 1,
      "created_at": "2026-02-10T09:00:00Z"
    }
  ]
}
```

### Mark Notification as Read
**POST** `/notifications/mark-read/:id`

**Response:**
```json
{
  "success": true,
  "message": "Notification marked as read"
}
```

---

## Error Codes

| Status | Meaning |
|--------|---------|
| 200 | Success |
| 201 | Created |
| 400 | Bad Request / Validation Error |
| 404 | Not Found |
| 500 | Internal Server Error |
| 503 | Service Unavailable |

---

## Automated Jobs

### Cash Advance Monitor (Cron)
- **Schedule**: Daily at 9:00 AM
- **Command**: `npm run cron:ca-monitor`
- **Action**: Checks for overdue CAs and flags for payroll deduction
- **Manual Trigger**: `POST /api/cash-advances/check-overdue`

---

## Testing with cURL

### Submit RFP
```bash
curl -X POST http://localhost:3000/api/rfp \
  -H "Content-Type: application/json" \
  -d '{
    "requestingUnitId": 4,
    "projectId": 1,
    "paymentType": "Invoice Payment",
    "payeeType": "Supplier",
    "payeeId": 1,
    "amount": 25000.00,
    "purpose": "Office supplies for Q1 2026"
  }'
```

### Create Voucher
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
        "description": "Office supplies",
        "amount": 25000.00
      }
    ]
  }'
```

### Finance Manager Approval
```bash
curl -X POST http://localhost:3000/api/approvals/finance-manager \
  -H "Content-Type: application/json" \
  -d '{
    "voucherId": 1,
    "approverId": 2,
    "action": "Approved",
    "comments": "Bank balance verified"
  }'
```

---

**Last Updated**: February 10, 2026
