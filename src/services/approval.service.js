/**
 * Approval Service
 * Handles Finance Manager and CFO approval workflow
 */

const { query, transaction } = require('../config/database');
const logger = require('../utils/logger');
const NotificationService = require('./notification.service');
const VoucherService = require('./voucher.service');

class ApprovalService {
  /**
   * Finance Manager Approval - Step 4 (Review)
   * Must verify Bank Balance > Check Amount
   */
  static async financeManagerApproval(voucherId, approverId, action, comments = null) {
    return transaction(async (client) => {
      try {
        // 1. Get voucher details
        const voucherResult = await client.query(
          `SELECT v.*, ba.current_balance, ba.bank_name
           FROM payment_vouchers v
           LEFT JOIN bank_accounts ba ON ba.id = v.bank_account_id
           WHERE v.id = $1`,
          [voucherId]
        );

        if (voucherResult.rows.length === 0) {
          throw new Error('Voucher not found');
        }

        const voucher = voucherResult.rows[0];

        // Validate approver role
        const approverResult = await client.query(
          `SELECT role FROM employees WHERE id = $1`,
          [approverId]
        );

        if (approverResult.rows.length === 0 || approverResult.rows[0].role !== 'Finance Manager') {
          throw new Error('Only Finance Manager can perform this action');
        }

        // 2. Bank Balance Check (Critical Control - Section IV)
        if (action === 'Approved') {
          const bankBalance = parseFloat(voucher.current_balance) || 0;
          const checkAmount = parseFloat(voucher.net_amount);

          if (bankBalance < checkAmount) {
            throw new Error(
              `Insufficient bank balance. Available: ${bankBalance}, Required: ${checkAmount}`
            );
          }

          // Update voucher status
          await client.query(
            `UPDATE payment_vouchers 
             SET status = 'Pending CFO',
                 finance_manager_approved_by = $1,
                 finance_manager_approved_at = CURRENT_TIMESTAMP
             WHERE id = $2`,
            [approverId, voucherId]
          );

          // Log approval history with bank balance
          await client.query(
            `INSERT INTO approval_history (
              voucher_id, approver_id, action, approval_level, 
              comments, bank_balance_at_approval
            ) VALUES ($1, $2, $3, 'Finance Manager', $4, $5)`,
            [voucherId, approverId, action, comments, bankBalance]
          );

          // Notify CFO
          const cfoResult = await client.query(
            `SELECT id FROM employees WHERE role = 'CFO' AND is_active = true LIMIT 1`
          );

          if (cfoResult.rows.length > 0) {
            await NotificationService.create({
              type: 'Approval Needed',
              recipientId: cfoResult.rows[0].id,
              referenceType: 'Voucher',
              referenceId: voucherId,
              message: `Voucher ${voucher.voucher_number} approved by Finance Manager. Awaiting your final authorization. Amount: ${voucher.net_amount}`
            });
          }

          logger.info(`Finance Manager approved voucher ${voucher.voucher_number}`, {
            voucherId,
            approverId,
            bankBalance
          });

        } else if (action === 'Rejected') {
          // Reject voucher
          await client.query(
            `UPDATE payment_vouchers 
             SET status = 'Rejected',
                 rejection_reason = $1
             WHERE id = $2`,
            [comments, voucherId]
          );

          // Log rejection
          await client.query(
            `INSERT INTO approval_history (
              voucher_id, approver_id, action, approval_level, comments
            ) VALUES ($1, $2, 'Rejected', 'Finance Manager', $3)`,
            [voucherId, approverId, comments]
          );

          // Notify AP Accountant
          await NotificationService.create({
            type: 'Payment Returned',
            recipientId: voucher.prepared_by,
            referenceType: 'Voucher',
            referenceId: voucherId,
            message: `Voucher ${voucher.voucher_number} rejected by Finance Manager. Reason: ${comments}`
          });

          logger.info(`Finance Manager rejected voucher ${voucher.voucher_number}`, {
            voucherId,
            approverId,
            reason: comments
          });
        }

        return {
          success: true,
          action,
          voucher: voucher.voucher_number
        };

      } catch (error) {
        logger.error('Finance Manager approval error:', error);
        throw error;
      }
    });
  }

  /**
   * CFO Final Approval - Step 5 (Approval)
   * Digital signature/authorization for online transfer
   */
  static async cfoApproval(voucherId, approverId, action, comments = null, paymentDetails = {}) {
    return transaction(async (client) => {
      try {
        // 1. Get voucher details
        const voucherResult = await client.query(
          `SELECT v.*, rfp.project_id
           FROM payment_vouchers v
           LEFT JOIN request_for_payment rfp ON rfp.id = v.rfp_id
           WHERE v.id = $1`,
          [voucherId]
        );

        if (voucherResult.rows.length === 0) {
          throw new Error('Voucher not found');
        }

        const voucher = voucherResult.rows[0];

        // Validate voucher is pending CFO approval
        if (voucher.status !== 'Pending CFO') {
          throw new Error('Voucher is not pending CFO approval');
        }

        // Validate approver role
        const approverResult = await client.query(
          `SELECT role FROM employees WHERE id = $1`,
          [approverId]
        );

        if (approverResult.rows.length === 0 || approverResult.rows[0].role !== 'CFO') {
          throw new Error('Only CFO can perform this action');
        }

        if (action === 'Approved') {
          // Update voucher with CFO approval
          await client.query(
            `UPDATE payment_vouchers 
             SET status = 'Approved',
                 cfo_approved_by = $1,
                 cfo_approved_at = CURRENT_TIMESTAMP,
                 check_number = $2,
                 payment_date = $3
             WHERE id = $4`,
            [
              approverId,
              paymentDetails.checkNumber || null,
              paymentDetails.paymentDate || null,
              voucherId
            ]
          );

          // Log approval
          await client.query(
            `INSERT INTO approval_history (
              voucher_id, approver_id, action, approval_level, comments
            ) VALUES ($1, $2, 'Approved', 'CFO', $3)`,
            [voucherId, approverId, comments]
          );

          // Notify AP Accountant for posting
          await NotificationService.create({
            type: 'Approval Needed',
            recipientId: voucher.prepared_by,
            referenceType: 'Voucher',
            referenceId: voucherId,
            message: `Voucher ${voucher.voucher_number} approved by CFO. Ready for posting.`
          });

          logger.info(`CFO approved voucher ${voucher.voucher_number}`, {
            voucherId,
            approverId
          });

        } else if (action === 'Rejected') {
          // Reject voucher
          await client.query(
            `UPDATE payment_vouchers 
             SET status = 'Rejected',
                 rejection_reason = $1
             WHERE id = $2`,
            [comments, voucherId]
          );

          // Log rejection
          await client.query(
            `INSERT INTO approval_history (
              voucher_id, approver_id, action, approval_level, comments
            ) VALUES ($1, $2, 'Rejected', 'CFO', $3)`,
            [voucherId, approverId, comments]
          );

          // Notify Finance Manager and AP Accountant
          if (voucher.finance_manager_approved_by) {
            await NotificationService.create({
              type: 'Payment Returned',
              recipientId: voucher.finance_manager_approved_by,
              referenceType: 'Voucher',
              referenceId: voucherId,
              message: `Voucher ${voucher.voucher_number} rejected by CFO. Reason: ${comments}`
            });
          }

          await NotificationService.create({
            type: 'Payment Returned',
            recipientId: voucher.prepared_by,
            referenceType: 'Voucher',
            referenceId: voucherId,
            message: `Voucher ${voucher.voucher_number} rejected by CFO. Reason: ${comments}`
          });

          logger.info(`CFO rejected voucher ${voucher.voucher_number}`, {
            voucherId,
            approverId,
            reason: comments
          });
        }

        return {
          success: true,
          action,
          voucher: voucher.voucher_number
        };

      } catch (error) {
        logger.error('CFO approval error:', error);
        throw error;
      }
    });
  }

  /**
   * Post voucher to ledger (final step after CFO approval)
   */
  static async postVoucher(voucherId, postedBy) {
    return transaction(async (client) => {
      try {
        // Get voucher
        const voucherResult = await client.query(
          `SELECT * FROM payment_vouchers WHERE id = $1`,
          [voucherId]
        );

        if (voucherResult.rows.length === 0) {
          throw new Error('Voucher not found');
        }

        const voucher = voucherResult.rows[0];

        if (voucher.status !== 'Approved') {
          throw new Error('Only approved vouchers can be posted');
        }

        if (voucher.is_posted) {
          throw new Error('Voucher has already been posted');
        }

        // Update voucher status
        await client.query(
          `UPDATE payment_vouchers 
           SET is_posted = true,
               posted_at = CURRENT_TIMESTAMP,
               status = 'Posted'
           WHERE id = $1`,
          [voucherId]
        );

        // Update budget utilization
        await VoucherService.updateBudgetUtilization(voucherId);

        // Update bank balance
        if (voucher.bank_account_id) {
          await client.query(
            `UPDATE bank_accounts 
             SET current_balance = current_balance - $1,
                 last_balance_update = CURRENT_TIMESTAMP
             WHERE id = $2`,
            [voucher.net_amount, voucher.bank_account_id]
          );
        }

        logger.info(`Voucher posted: ${voucher.voucher_number}`, {
          voucherId,
          postedBy
        });

        return {
          success: true,
          message: 'Voucher posted successfully',
          voucherNumber: voucher.voucher_number
        };

      } catch (error) {
        logger.error('Voucher posting error:', error);
        throw error;
      }
    });
  }

  /**
   * Get approval history for a voucher
   */
  static async getApprovalHistory(voucherId) {
    const result = await query(
      `SELECT 
        ah.*,
        e.first_name || ' ' || e.last_name as approver_name,
        e.position
       FROM approval_history ah
       LEFT JOIN employees e ON e.id = ah.approver_id
       WHERE ah.voucher_id = $1
       ORDER BY ah.created_at ASC`,
      [voucherId]
    );

    return result.rows;
  }
}

module.exports = ApprovalService;
