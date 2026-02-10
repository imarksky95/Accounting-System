/**
 * Voucher Service - Core Business Logic
 * Handles voucher generation, tax calculation, and budget validation
 */

const { query, transaction } = require('../config/database');
const logger = require('../utils/logger');
const NotificationService = require('./notification.service');

class VoucherService {
  /**
   * Generate unique voucher number in format: PaV-YYYY-XXXX
   */
  static async generateVoucherNumber() {
    const year = new Date().getFullYear();
    const prefix = `PaV-${year}-`;
    
    const result = await query(
      `SELECT voucher_number FROM payment_vouchers 
       WHERE voucher_number LIKE $1 
       ORDER BY voucher_number DESC 
       LIMIT 1`,
      [`${prefix}%`]
    );
    
    let sequence = 1;
    if (result.rows.length > 0) {
      const lastNumber = result.rows[0].voucher_number;
      const lastSequence = parseInt(lastNumber.split('-')[2]);
      sequence = lastSequence + 1;
    }
    
    return `${prefix}${sequence.toString().padStart(4, '0')}`;
  }

  /**
   * Validate budget availability before creating voucher
   * Section II - Budget Check Logic
   */
  static async validateBudget(rfpId) {
    try {
      // Get RFP details with project
      const rfpResult = await query(
        `SELECT rfp.*, rfp.amount as request_amount
         FROM request_for_payment rfp
         WHERE rfp.id = $1`,
        [rfpId]
      );
      
      if (rfpResult.rows.length === 0) {
        throw new Error('RFP not found');
      }
      
      const rfp = rfpResult.rows[0];
      
      // If no project assigned, skip budget check
      if (!rfp.project_id) {
        return { valid: true, message: 'No project budget validation required' };
      }
      
      // Check project budget
      const budgetResult = await query(
        `SELECT pb.*, pb.balance, p.project_name
         FROM project_budgets pb
         JOIN projects p ON p.id = pb.project_id
         WHERE pb.project_id = $1 
         AND pb.budget_year = EXTRACT(YEAR FROM CURRENT_DATE)`,
        [rfp.project_id]
      );
      
      if (budgetResult.rows.length === 0) {
        return {
          valid: false,
          message: 'No budget allocation found for this project',
          action: 'RETURN_TO_SENDER'
        };
      }
      
      const budget = budgetResult.rows[0];
      
      // Budget Check: Balance < Request Amount
      if (parseFloat(budget.balance) < parseFloat(rfp.request_amount)) {
        // Trigger "Return to Sender" notification
        await NotificationService.create({
          type: 'Budget Exceeded',
          recipientId: rfp.requesting_unit_id,
          referenceType: 'RFP',
          referenceId: rfpId,
          message: `RFP ${rfp.rfp_number} exceeds available budget. Available: ${budget.balance}, Requested: ${rfp.request_amount}`
        });
        
        // Update RFP status
        await query(
          `UPDATE request_for_payment 
           SET status = 'Returned', 
               rejection_reason = 'Insufficient budget allocation'
           WHERE id = $1`,
          [rfpId]
        );
        
        return {
          valid: false,
          message: `Budget exceeded. Available: ${budget.balance}, Requested: ${rfp.request_amount}`,
          action: 'RETURN_TO_SENDER'
        };
      }
      
      return {
        valid: true,
        availableBudget: budget.balance,
        requestAmount: rfp.request_amount
      };
      
    } catch (error) {
      logger.error('Budget validation error:', error);
      throw error;
    }
  }

  /**
   * Calculate Expanded Withholding Tax (EWT)
   * Section III - Tax Compliance
   */
  static calculateEWT(grossAmount, ewtRate) {
    const rate = parseFloat(ewtRate) || parseFloat(process.env.EWT_DEFAULT_RATE) || 2.00;
    const ewtAmount = (parseFloat(grossAmount) * rate) / 100;
    return {
      grossAmount: parseFloat(grossAmount),
      ewtRate: rate,
      ewtAmount: parseFloat(ewtAmount.toFixed(2)),
      netAmount: parseFloat((grossAmount - ewtAmount).toFixed(2))
    };
  }

  /**
   * Create a new payment voucher
   * Handles voucher generation with budget and tax validation
   */
  static async createVoucher(data) {
    const {
      rfpId,
      preparedBy,
      lineItems, // Array of { accountId, projectId, description, amount }
      supplierId,
      paymentMethod,
      bankAccountId
    } = data;

    return transaction(async (client) => {
      try {
        // 1. Validate budget
        const budgetCheck = await this.validateBudget(rfpId);
        if (!budgetCheck.valid) {
          throw new Error(budgetCheck.message);
        }

        // 2. Get RFP details
        const rfpResult = await client.query(
          'SELECT * FROM request_for_payment WHERE id = $1',
          [rfpId]
        );
        
        if (rfpResult.rows.length === 0) {
          throw new Error('RFP not found');
        }
        
        const rfp = rfpResult.rows[0];

        // 3. Calculate gross amount from line items
        const grossAmount = lineItems.reduce((sum, item) => sum + parseFloat(item.amount), 0);

        // 4. Get supplier EWT rate (if applicable)
        let ewtRate = 0;
        if (supplierId) {
          const supplierResult = await client.query(
            'SELECT ewt_rate FROM suppliers WHERE id = $1',
            [supplierId]
          );
          
          if (supplierResult.rows.length > 0) {
            ewtRate = supplierResult.rows[0].ewt_rate;
          }
        }

        // 5. Calculate tax
        const taxCalc = this.calculateEWT(grossAmount, ewtRate);

        // 6. Generate voucher number
        const voucherNumber = await this.generateVoucherNumber();

        // 7. Create voucher
        const voucherResult = await client.query(
          `INSERT INTO payment_vouchers (
            voucher_number, rfp_id, prepared_by, gross_amount, ewt_amount,
            payment_method, bank_account_id, status
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'Draft')
          RETURNING *`,
          [
            voucherNumber,
            rfpId,
            preparedBy,
            taxCalc.grossAmount,
            taxCalc.ewtAmount,
            paymentMethod,
            bankAccountId
          ]
        );

        const voucher = voucherResult.rows[0];

        // 8. Create line items
        for (const item of lineItems) {
          await client.query(
            `INSERT INTO voucher_line_items (
              voucher_id, account_id, project_id, description, amount
            ) VALUES ($1, $2, $3, $4, $5)`,
            [voucher.id, item.accountId, item.projectId, item.description, item.amount]
          );
        }

        // 9. Update RFP status
        await client.query(
          `UPDATE request_for_payment 
           SET status = 'Under Review' 
           WHERE id = $1`,
          [rfpId]
        );

        // 10. Notify Finance Manager
        const financeManagers = await client.query(
          `SELECT id FROM employees WHERE role = 'Finance Manager' AND is_active = true`
        );

        for (const manager of financeManagers.rows) {
          await NotificationService.create({
            type: 'Approval Needed',
            recipientId: manager.id,
            referenceType: 'Voucher',
            referenceId: voucher.id,
            message: `New voucher ${voucherNumber} ready for review. Amount: ${taxCalc.netAmount}`
          });
        }

        logger.info(`Voucher created: ${voucherNumber}`, { voucherId: voucher.id });

        return {
          voucher,
          taxCalculation: taxCalc,
          budgetValidation: budgetCheck
        };

      } catch (error) {
        logger.error('Voucher creation error:', error);
        throw error;
      }
    });
  }

  /**
   * Check for duplicate invoice numbers (Section IV - Risk & Controls)
   */
  static async checkDuplicateInvoice(documentNumber, documentType = 'Invoice') {
    const result = await query(
      `SELECT COUNT(*) as count 
       FROM trigger_documents 
       WHERE document_number = $1 AND document_type = $2`,
      [documentNumber, documentType]
    );
    
    return parseInt(result.rows[0].count) > 0;
  }

  /**
   * Mark document as claimed (Digital "PAID" stamp)
   */
  static async markDocumentAsPaid(documentId, voucherId, claimedBy) {
    try {
      await query(
        `INSERT INTO payment_claims (document_id, voucher_id, claimed_by)
         VALUES ($1, $2, $3)
         ON CONFLICT (document_id) DO NOTHING`,
        [documentId, voucherId, claimedBy]
      );
      
      return { success: true, message: 'Document marked as paid' };
    } catch (error) {
      if (error.code === '23505') { // Unique violation
        throw new Error('This document has already been claimed for payment');
      }
      throw error;
    }
  }

  /**
   * Get voucher details with all relations
   */
  static async getVoucherById(voucherId) {
    const result = await query(
      `SELECT 
        v.*,
        rfp.rfp_number,
        rfp.purpose,
        rfp.payee_type,
        e1.first_name || ' ' || e1.last_name as prepared_by_name,
        e2.first_name || ' ' || e2.last_name as finance_manager_name,
        e3.first_name || ' ' || e3.last_name as cfo_name,
        ba.bank_name,
        ba.account_number
      FROM payment_vouchers v
      LEFT JOIN request_for_payment rfp ON rfp.id = v.rfp_id
      LEFT JOIN employees e1 ON e1.id = v.prepared_by
      LEFT JOIN employees e2 ON e2.id = v.finance_manager_approved_by
      LEFT JOIN employees e3 ON e3.id = v.cfo_approved_by
      LEFT JOIN bank_accounts ba ON ba.id = v.bank_account_id
      WHERE v.id = $1`,
      [voucherId]
    );

    if (result.rows.length === 0) {
      return null;
    }

    const voucher = result.rows[0];

    // Get line items
    const lineItemsResult = await query(
      `SELECT 
        vli.*,
        coa.account_name,
        coa.account_code,
        p.project_name,
        p.project_code
      FROM voucher_line_items vli
      LEFT JOIN chart_of_accounts coa ON coa.id = vli.account_id
      LEFT JOIN projects p ON p.id = vli.project_id
      WHERE vli.voucher_id = $1`,
      [voucherId]
    );

    voucher.lineItems = lineItemsResult.rows;

    return voucher;
  }

  /**
   * Update budget utilization after voucher posting
   */
  static async updateBudgetUtilization(voucherId) {
    return transaction(async (client) => {
      // Get voucher line items with projects
      const lineItems = await client.query(
        `SELECT vli.*, v.rfp_id
         FROM voucher_line_items vli
         JOIN payment_vouchers v ON v.id = vli.voucher_id
         WHERE vli.voucher_id = $1 AND vli.project_id IS NOT NULL`,
        [voucherId]
      );

      // Update each project budget
      for (const item of lineItems.rows) {
        await client.query(
          `UPDATE project_budgets
           SET utilized_amount = utilized_amount + $1
           WHERE project_id = $2 
           AND account_id = $3
           AND budget_year = EXTRACT(YEAR FROM CURRENT_DATE)`,
          [item.amount, item.project_id, item.account_id]
        );
      }

      logger.info(`Budget utilization updated for voucher ${voucherId}`);
    });
  }
}

module.exports = VoucherService;
