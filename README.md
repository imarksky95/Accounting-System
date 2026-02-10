# Workscale Resources Inc. - P2P System

## 🎯 Overview

Automated Purchase-to-Payment (P2P) System built for **Workscale Resources Inc.** based on the "General Disbursement & Fund Release Policy." This system automates the complete workflow from Request for Payment (RFP) submission to final ledger posting.

## 📋 Features

### Core Workflow (Policy Section II)
1. **Submission Layer** - Upload trigger documents (RFP, Invoices, Payroll Vouchers)
2. **Validation Engine**
   - Budget check against Project Budget Tracker
   - OCR/Document verification (Section V compliance)
   - Duplicate invoice prevention
3. **Voucher Generation** - Auto-generate `PaV-YYYY-XXXX` vouchers with EWT calculation
4. **Approval Workflow**
   - Finance Manager: Bank balance verification
   - CFO: Final digital authorization
5. **Special Controls**
   - **Petty Cash**: 20% threshold replenishment alerts
   - **Cash Advance**: 5-day liquidation monitoring with auto payroll deduction flagging

### Risk & Controls Matrix (Section IV)
- ✅ Duplicate payment prevention (digital "PAID" stamp)
- ✅ Budget gatekeeping
- ✅ Bank balance verification
- ✅ Automated CA overdue tracking
- ✅ Document compliance verification

## 🏗️ Technology Stack

- **Backend**: Node.js + Express
- **Database**: PostgreSQL 14+
- **OCR**: Tesseract.js
- **Image Processing**: Sharp
- **Validation**: Joi
- **Cron Jobs**: node-cron
- **Logging**: Winston

## 📁 Project Structure

```
Accounting-System/
├── database/
│   └── schema.sql              # Complete PostgreSQL schema
├── src/
│   ├── config/
│   │   └── database.js         # DB connection pool
│   ├── middleware/
│   │   └── validation.js       # Joi validation schemas
│   ├── services/
│   │   ├── voucher.service.js  # Voucher generation & tax logic
│   │   ├── approval.service.js # Approval workflow
│   │   ├── cashAdvance.service.js # CA management
│   │   ├── pettyCash.service.js   # Petty cash management
│   │   ├── notification.service.js # System notifications
│   │   └── ocr.service.js      # OCR & document verification
│   ├── routes/
│   │   ├── rfp.routes.js       # RFP endpoints
│   │   ├── voucher.routes.js   # Voucher endpoints
│   │   ├── approval.routes.js  # Approval endpoints
│   │   ├── cashAdvance.routes.js
│   │   ├── pettyCash.routes.js
│   │   ├── budget.routes.js
│   │   ├── employee.routes.js
│   │   ├── supplier.routes.js
│   │   └── notification.routes.js
│   ├── jobs/
│   │   └── caLiquidationMonitor.js # Cron job for CA monitoring
│   ├── utils/
│   │   └── logger.js           # Winston logger
│   └── server.js               # Express app entry point
├── .env.example
├── .gitignore
├── package.json
└── README.md
```

## 🚀 Installation & Setup

### Prerequisites
- Node.js 18+
- PostgreSQL 14+
- npm or yarn

### Step 1: Install Dependencies

```bash
npm install
```

### Step 2: Database Setup

```bash
# Create database
createdb workscale_p2p

# Run schema
psql -d workscale_p2p -f database/schema.sql
```

### Step 3: Environment Configuration

```bash
# Copy example environment file
cp .env.example .env

# Edit .env with your configuration
nano .env
```

**Required Environment Variables:**
```env
DB_HOST=localhost
DB_PORT=5432
DB_NAME=workscale_p2p
DB_USER=postgres
DB_PASSWORD=your_password
JWT_SECRET=your_secret_key
```

### Step 4: Create Upload Directory

```bash
mkdir -p uploads logs
```

### Step 5: Start the Server

```bash
# Development mode with auto-reload
npm run dev

# Production mode
npm start
```

Server will run on `http://localhost:3000`

### Step 6: Start Cron Jobs (Production)

```bash
# In a separate terminal
npm run cron:ca-monitor
```

## 📊 Database Schema Highlights

### Key Tables
- `request_for_payment` - RFP submissions
- `payment_vouchers` - Voucher records with approval tracking
- `voucher_line_items` - Expense distribution (COA mapping)
- `cash_advances` - CA tracking with liquidation deadlines
- `petty_cash_fund` - Revolving fund management
- `trigger_documents` - Supporting documents with OCR data
- `payment_claims` - Digital "PAID" stamp (duplicate prevention)
- `approval_history` - Complete audit trail
- `notifications` - System alerts

### Automatic Features
- ✅ Generated columns for balances
- ✅ Update timestamps via triggers
- ✅ Unique constraints for duplicate prevention
- ✅ Foreign key relationships for data integrity

## 🔐 API Endpoints

### RFP Management
```http
POST   /api/rfp                          # Submit new RFP
POST   /api/rfp/:id/upload-document      # Upload trigger document
GET    /api/rfp/:id                      # Get RFP details
```

### Voucher Operations
```http
POST   /api/vouchers                     # Create voucher
GET    /api/vouchers/:id                 # Get voucher details
POST   /api/vouchers/:id/post            # Post to ledger
POST   /api/vouchers/:id/claim-document  # Digital "PAID" stamp
GET    /api/vouchers/:id/approval-history
POST   /api/vouchers/check-duplicate-invoice
```

### Approval Workflow
```http
POST   /api/approvals/finance-manager    # Finance Manager approval
POST   /api/approvals/cfo                # CFO final approval
```

### Cash Advance
```http
POST   /api/cash-advances                # Create CA
POST   /api/cash-advances/liquidate      # Liquidate CA
GET    /api/cash-advances/employee/:id   # Employee CAs
GET    /api/cash-advances/flagged        # Get overdue CAs
POST   /api/cash-advances/:id/mark-deducted
POST   /api/cash-advances/check-overdue  # Manual trigger
```

### Petty Cash
```http
POST   /api/petty-cash/disbursement      # Create disbursement
POST   /api/petty-cash/replenish/:fundId # Replenish fund
GET    /api/petty-cash/fund/:fundId      # Fund status
GET    /api/petty-cash/needs-replenishment
GET    /api/petty-cash/disbursements/:fundId
```

### Budget
```http
GET    /api/budget/project/:projectId    # Project budget
GET    /api/budget/balance/:projectId/:accountId
```

## 🔄 Workflow Examples

### 1. Create Voucher with Budget & Tax Validation

```javascript
POST /api/vouchers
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
      "description": "Office supplies for Q1",
      "amount": 15000.00
    }
  ]
}
```

**System Actions:**
1. ✅ Validates budget availability
2. ✅ Generates voucher number (PaV-2026-0001)
3. ✅ Calculates EWT (2% = ₱300)
4. ✅ Creates voucher (Net: ₱14,700)
5. ✅ Notifies Finance Manager

### 2. Finance Manager Approval with Bank Check

```javascript
POST /api/approvals/finance-manager
{
  "voucherId": 1,
  "approverId": 2,
  "action": "Approved",
  "comments": "Verified bank balance sufficient"
}
```

**System Actions:**
1. ✅ Verifies bank balance ≥ voucher amount
2. ✅ Updates status to "Pending CFO"
3. ✅ Logs bank balance at approval
4. ✅ Notifies CFO

### 3. CFO Final Approval

```javascript
POST /api/approvals/cfo
{
  "voucherId": 1,
  "approverId": 3,
  "action": "Approved",
  "paymentDetails": {
    "checkNumber": "CHK-123456",
    "paymentDate": "2026-02-15"
  }
}
```

**System Actions:**
1. ✅ Updates status to "Approved"
2. ✅ Records check number
3. ✅ Notifies AP Accountant for posting

### 4. Post Voucher to Ledger

```javascript
POST /api/vouchers/1/post
{
  "postedBy": 1
}
```

**System Actions:**
1. ✅ Updates budget utilization
2. ✅ Deducts from bank balance
3. ✅ Marks as posted
4. ✅ Creates audit trail

## 🤖 Automated Processes

### Cash Advance Liquidation Monitor (Cron Job)

**Schedule**: Daily at 9:00 AM

**Actions:**
1. Query all CAs with `liquidation_deadline < TODAY`
2. Flag overdue CAs: `is_flagged_for_deduction = true`
3. Update status to 'Overdue'
4. Send notifications to employee and finance
5. Queue for payroll deduction

**Manual Trigger:**
```bash
curl -X POST http://localhost:3000/api/cash-advances/check-overdue
```

### Petty Cash Replenishment Alerts

**Trigger**: When fund balance ≤ 20% of revolving amount

**Actions:**
1. Auto-calculated via generated column
2. Notification sent to custodian
3. Notification sent to Finance Manager
4. Fund marked for replenishment

## 🔒 Security & Controls

### Duplicate Payment Prevention
- Unique constraint on `trigger_documents(document_type, document_number)`
- `payment_claims` table ensures documents are claimed only once
- Invoice number validation on upload

### Budget Gatekeeping
- Real-time budget balance check before voucher creation
- Automatic "Return to Sender" if budget exceeded
- Budget utilization updated on posting

### Bank Balance Verification
- Finance Manager must verify bank balance ≥ check amount
- Bank balance logged in approval history
- Auto-update on voucher posting

### OCR Document Compliance
- Verifies A4/Long Bond paper size
- Checks text legibility (confidence > 60%)
- Detects overlapping receipts
- Extracts invoice data automatically

## 📝 Logging & Audit Trail

### Winston Logging
- **Console**: Development debugging
- **Files**: 
  - `logs/error.log` - Error events only
  - `logs/combined.log` - All events

### Audit Tables
- `approval_history` - Complete approval chain
- `payment_claims` - Document claim tracking
- All tables have `created_at` and `updated_at` timestamps

## 🐛 Troubleshooting

### CORS Errors
Update `CORS_ORIGIN` in `.env`:
```env
CORS_ORIGIN=http://localhost:3001
```

### Database Connection Issues
```bash
# Check PostgreSQL is running
pg_isready

# Test connection
psql -d workscale_p2p -c "SELECT 1"
```

### Upload Directory Permissions
```bash
chmod 755 uploads/
```

### OCR Not Working
Ensure Tesseract is installed:
```bash
# Ubuntu/Debian
sudo apt-get install tesseract-ocr
```

## 📈 Future Enhancements

- [ ] Bank API integration for real-time balance
- [ ] Email notifications via SMTP
- [ ] Digital signature for CFO approval
- [ ] Mobile app for RFP submission
- [ ] Advanced OCR with AI/ML
- [ ] Reporting dashboard
- [ ] Multi-currency support
- [ ] Integration with Payroll system

## 👥 Support

For questions, contact IT Department, Workscale Resources Inc.

## 📄 License

Proprietary - Workscale Resources Inc. © 2026

---

**Built with ❤️ for Workscale Resources Inc.**