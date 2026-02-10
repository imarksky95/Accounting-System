# Workflow Diagrams - Workscale P2P System

## 1. Complete Purchase-to-Payment Workflow

```
┌─────────────────────────────────────────────────────────────────┐
│                    STEP 1: SUBMISSION LAYER                      │
│                     (Requesting Unit)                            │
└─────────────────────┬───────────────────────────────────────────┘
                      │
                      ├─→ Submit RFP (POST /api/rfp)
                      │   - Purpose, Amount, Project
                      │
                      ├─→ Upload Documents (POST /api/rfp/:id/upload-document)
                      │   - Invoice, Receipt, etc.
                      │
                      └─→ OCR Processing (if enabled)
                          - Text extraction
                          - Compliance check (A4/Long Bond)
                          - Duplicate invoice detection
                          │
┌─────────────────────▼───────────────────────────────────────────┐
│                  STEP 2: VALIDATION ENGINE                       │
│                     (System Automated)                           │
└─────────────────────┬───────────────────────────────────────────┘
                      │
                      ├─→ Budget Check
                      │   ┌──────────────────────────────┐
                      │   │ IF balance < request amount  │
                      │   │   → Return to Sender         │
                      │   │   → Notify Requesting Unit   │
                      │   │   → RFP Status: Returned     │
                      │   │ ELSE                         │
                      │   │   → Proceed                  │
                      │   └──────────────────────────────┘
                      │
                      ├─→ Document Validation
                      │   - Paper size check
                      │   - Legibility verification
                      │   - No overlapping receipts
                      │
┌─────────────────────▼───────────────────────────────────────────┐
│              STEP 3: VOUCHER PREPARATION                         │
│                   (AP Accountant)                                │
└─────────────────────┬───────────────────────────────────────────┘
                      │
                      ├─→ Generate Voucher Number (PaV-YYYY-XXXX)
                      │
                      ├─→ Map Expenses to Chart of Accounts
                      │
                      ├─→ Calculate EWT
                      │   ┌──────────────────────────────┐
                      │   │ Gross Amount: ₱25,000        │
                      │   │ EWT Rate: 2%                 │
                      │   │ EWT Amount: ₱500             │
                      │   │ Net Amount: ₱24,500          │
                      │   └──────────────────────────────┘
                      │
                      ├─→ Create Line Items (Project/Account mapping)
                      │
                      └─→ Notify Finance Manager
                          │
┌─────────────────────▼───────────────────────────────────────────┐
│          STEP 4: FINANCE MANAGER REVIEW                          │
│                   (Finance Manager)                              │
└─────────────────────┬───────────────────────────────────────────┘
                      │
                      ├─→ Bank Balance Check (CRITICAL)
                      │   ┌──────────────────────────────┐
                      │   │ IF bank_balance < net_amount │
                      │   │   → ERROR: Insufficient      │
                      │   │   → Cannot approve           │
                      │   │ ELSE                         │
                      │   │   → Approval allowed         │
                      │   │   → Log bank balance         │
                      │   └──────────────────────────────┘
                      │
                      ├─→ Review Documents & Line Items
                      │
                      ├─→ Decision:
                      │   ├─→ APPROVE → Status: Pending CFO
                      │   │              Notify CFO
                      │   │
                      │   └─→ REJECT → Status: Rejected
                      │                 Notify AP Accountant
                      │
┌─────────────────────▼───────────────────────────────────────────┐
│              STEP 5: CFO FINAL APPROVAL                          │
│                        (CFO)                                     │
└─────────────────────┬───────────────────────────────────────────┘
                      │
                      ├─→ Review Voucher
                      │
                      ├─→ Digital Authorization
                      │
                      ├─→ Decision:
                      │   ├─→ APPROVE → Status: Approved
                      │   │              Add Check Number
                      │   │              Add Payment Date
                      │   │              Notify AP Accountant
                      │   │
                      │   └─→ REJECT → Status: Rejected
                      │                 Notify Finance Manager & AP
                      │
┌─────────────────────▼───────────────────────────────────────────┐
│                STEP 6: POSTING                                   │
│                   (AP Accountant)                                │
└─────────────────────┬───────────────────────────────────────────┘
                      │
                      ├─→ Update Budget Utilization
                      │   (project_budgets.utilized_amount += amount)
                      │
                      ├─→ Deduct from Bank Balance
                      │   (bank_accounts.current_balance -= net_amount)
                      │
                      ├─→ Mark as Posted
                      │   (is_posted = true, status = Posted)
                      │
                      └─→ Create Audit Trail
                          (approval_history complete)
                          │
┌─────────────────────▼───────────────────────────────────────────┐
│                    PAYMENT COMPLETE                              │
└──────────────────────────────────────────────────────────────────┘
```

---

## 2. Cash Advance Lifecycle

```
┌─────────────────────────────────────────────────────────────────┐
│              CASH ADVANCE REQUEST                                │
└─────────────────────┬───────────────────────────────────────────┘
                      │
                      ├─→ Employee submits CA request
                      │   - Amount, Purpose
                      │
                      ├─→ System generates CA number (CA-YYYY-XXXX)
                      │
                      ├─→ Calculate liquidation deadline
                      │   (Today + 5 working days)
                      │   Example: Mon Feb 10 → Mon Feb 17
                      │
                      └─→ Status: Pending
                          │
┌─────────────────────▼───────────────────────────────────────────┐
│              VOUCHER APPROVAL & RELEASE                          │
└─────────────────────┬───────────────────────────────────────────┘
                      │
                      ├─→ Goes through normal voucher workflow
                      │   (Finance Manager → CFO → Posting)
                      │
                      └─→ Status: Released
                          Notification: "CA must be liquidated by [DATE]"
                          │
                          │
                    [5 DAYS]
                          │
┌─────────────────────▼───────────────────────────────────────────┐
│              LIQUIDATION SCENARIOS                               │
└─────────────────────┬───────────────────────────────────────────┘
                      │
                      ├─→ SCENARIO A: On-Time Liquidation
                      │   ├─→ Employee submits liquidation
                      │   │   - Receipts, Expenses
                      │   │
                      │   ├─→ Full liquidation (amount = advance)
                      │   │   Status: Fully Liquidated ✅
                      │   │
                      │   └─→ Partial liquidation (amount < advance)
                      │       - Refund processed
                      │       - Status: Fully Liquidated ✅
                      │
                      └─→ SCENARIO B: Overdue (>5 days)
                          │
┌─────────────────────▼───────────────────────────────────────────┐
│          AUTOMATED OVERDUE PROCESSING                            │
│               (Cron Job: Daily 9:00 AM)                          │
└─────────────────────┬───────────────────────────────────────────┘
                      │
                      ├─→ System checks: liquidation_deadline < TODAY
                      │
                      ├─→ Flag CA for deduction
                      │   - is_flagged_for_deduction = true
                      │   - deduction_queued_at = NOW
                      │   - Status: Overdue 🚨
                      │
                      ├─→ Notifications sent:
                      │   ├─→ To Employee: "CA overdue, payroll deduction"
                      │   └─→ To Finance: "Employee [NAME] has overdue CA"
                      │
┌─────────────────────▼───────────────────────────────────────────┐
│              PAYROLL DEDUCTION                                   │
└─────────────────────┬───────────────────────────────────────────┘
                      │
                      ├─→ Finance/Payroll retrieves flagged CAs
                      │   GET /api/cash-advances/flagged
                      │
                      ├─→ Integrate with Payroll System
                      │   - Deduct balance from next payroll
                      │
                      └─→ Mark as deducted
                          POST /api/cash-advances/:id/mark-deducted
                          Status: Deducted from Payroll ✅
```

---

## 3. Petty Cash Replenishment Workflow

```
┌─────────────────────────────────────────────────────────────────┐
│              PETTY CASH FUND SETUP                               │
└─────────────────────┬───────────────────────────────────────────┘
                      │
                      ├─→ Revolving Amount: ₱10,000
                      ├─→ Current Balance: ₱10,000
                      ├─→ Threshold (20%): ₱2,000
                      └─→ Custodian: John Doe
                          │
┌─────────────────────▼───────────────────────────────────────────┐
│              REGULAR DISBURSEMENTS                               │
└─────────────────────┬───────────────────────────────────────────┘
                      │
                      ├─→ Disbursement 1: -₱500 (Balance: ₱9,500)
                      ├─→ Disbursement 2: -₱1,200 (Balance: ₱8,300)
                      ├─→ Disbursement 3: -₱800 (Balance: ₱7,500)
                      │   ... continues ...
                      ├─→ Disbursement N: -₱500 (Balance: ₱1,800) 🚨
                      │
                      │   ┌──────────────────────────────────────┐
                      │   │  THRESHOLD REACHED!                  │
                      │   │  Balance (₱1,800) ≤ Threshold (₱2,000)│
                      │   └──────────────────────────────────────┘
                      │
┌─────────────────────▼───────────────────────────────────────────┐
│          AUTOMATIC REPLENISHMENT ALERT                           │
│               (Triggered immediately)                            │
└─────────────────────┬───────────────────────────────────────────┘
                      │
                      ├─→ System detects: current_balance ≤ threshold
                      │   (via PostgreSQL generated column)
                      │
                      ├─→ Notifications sent:
                      │   ├─→ To Custodian:
                      │   │   "Petty Cash has reached 20% threshold"
                      │   │   "Current: ₱1,800 | Revolving: ₱10,000"
                      │   │
                      │   └─→ To Finance Manager:
                      │       "Petty Cash replenishment needed"
                      │       "Fund: Main Office | Balance: ₱1,800"
                      │
┌─────────────────────▼───────────────────────────────────────────┐
│              REPLENISHMENT PROCESS                               │
└─────────────────────┬───────────────────────────────────────────┘
                      │
                      ├─→ Custodian prepares liquidation report
                      │   - Summary of all disbursements
                      │   - Total: ₱8,200 (₱10,000 - ₱1,800)
                      │
                      ├─→ Submit as RFP (Petty Cash Replenishment)
                      │
                      ├─→ Goes through voucher workflow
                      │   (Finance Manager → CFO → Posting)
                      │
                      ├─→ Replenishment voucher approved
                      │
                      └─→ POST /api/petty-cash/replenish/:fundId
                          │
                          ├─→ Mark disbursements as replenished
                          ├─→ Reset balance to ₱10,000
                          ├─→ Update last_replenishment_date
                          │
                          └─→ Fund ready for new disbursements ✅
```

---

## 4. Approval Workflow Decision Tree

```
                    [VOUCHER CREATED]
                           │
                           │
                 ┌─────────▼─────────┐
                 │ Finance Manager    │
                 │    Reviews         │
                 └─────────┬──────────┘
                           │
              ┌────────────┴────────────┐
              │                         │
        [APPROVED]                 [REJECTED]
              │                         │
              │                         └─→ Notify AP Accountant
              │                             Status: Rejected
              │                             End ❌
              │
    ┌─────────▼─────────┐
    │ Bank Balance Check │
    └─────────┬──────────┘
              │
    ┌─────────▼─────────┐
    │ Balance >= Amount? │
    └─────────┬──────────┘
              │
        ┌─────┴─────┐
        │           │
       NO          YES
        │           │
        │           └─→ Status: Pending CFO
        │               Notify CFO
        │               │
        │               │
        └───→ ERROR    │
            "Insufficient  │
             balance"      │
            End ❌         │
                          │
                ┌─────────▼─────────┐
                │       CFO         │
                │     Reviews       │
                └─────────┬─────────┘
                          │
             ┌────────────┴────────────┐
             │                         │
       [APPROVED]                 [REJECTED]
             │                         │
             │                         └─→ Notify Finance & AP
             │                             Status: Rejected
             │                             End ❌
             │
    ┌────────▼────────┐
    │ Status: Approved │
    │ Add Check Number │
    │ Add Payment Date │
    └────────┬─────────┘
             │
             └─→ Notify AP Accountant
                 Ready for Posting
                 │
       ┌─────────▼─────────┐
       │   POST VOUCHER     │
       └─────────┬──────────┘
                 │
        ┌────────┴────────┐
        │                 │
     Update          Deduct from
     Budget           Bank Balance
        │                 │
        └────────┬────────┘
                 │
          Status: Posted
               ✅
```

---

## 5. System Integration Points

```
┌──────────────────────────────────────────────────────────────┐
│                    EXTERNAL SYSTEMS                           │
└──────────────────────────────────────────────────────────────┘
        │              │              │              │
        │              │              │              │
   Bank API      Payroll       Email        OCR Engine
   (Future)      System      SMTP Server   (Tesseract)
        │              │              │              │
        └──────────────┴──────────────┴──────────────┘
                              │
                              │
┌─────────────────────────────▼─────────────────────────────────┐
│                      P2P SYSTEM API                            │
│                                                                │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐    │
│  │   RFP    │  │ Vouchers │  │ Approvals│  │   C.A.   │    │
│  └──────────┘  └──────────┘  └──────────┘  └──────────┘    │
│                                                                │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐    │
│  │  Budget  │  │ Petty $  │  │  Notify  │  │ Employee │    │
│  └──────────┘  └──────────┘  └──────────┘  └──────────┘    │
└────────────────────────────┬───────────────────────────────┘
                             │
                             │
┌────────────────────────────▼───────────────────────────────┐
│                   POSTGRESQL DATABASE                       │
│                                                             │
│  ┌─────────────────────────────────────────────────────┐  │
│  │  Tables: 14 total                                    │  │
│  │  - request_for_payment                               │  │
│  │  - payment_vouchers                                  │  │
│  │  - cash_advances                                     │  │
│  │  - petty_cash_fund                                   │  │
│  │  - approval_history                                  │  │
│  │  - ...                                               │  │
│  └─────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────┐
│                    BACKGROUND JOBS                            │
│                                                               │
│  ┌────────────────────────────────────────────────────────┐ │
│  │  CA Liquidation Monitor (Cron: Daily 9 AM)            │ │
│  │  - Check overdue CAs                                   │ │
│  │  - Flag for payroll deduction                         │ │
│  │  - Send notifications                                  │ │
│  └────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────┘
```

---

## Legend

- ✅ : Success/Complete
- ❌ : Error/Rejected
- 🚨 : Alert/Warning
- → : Process flow
- ├─→ : Branch in flow
- └─→ : End of branch

---

**These workflows implement all requirements from the General Disbursement & Fund Release Policy**
