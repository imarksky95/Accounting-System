/**
 * Petty Cash Service
 * Handles petty cash fund management and replenishment alerts
 */

const { query, transaction } = require('../config/database');
const logger = require('../utils/logger');
const NotificationService = require('./notification.service');

class PettyCashService {
  /**
   * Create a petty cash disbursement
   */
  static async createDisbursement(data) {
    const { fundId, payee, amount, purpose, accountId, approvedBy } = data;

    return transaction(async (client) => {
      try {
        // Get fund details
        const fundResult = await client.query(
          `SELECT * FROM petty_cash_fund WHERE id = $1 AND is_active = true`,
          [fundId]
        );

        if (fundResult.rows.length === 0) {
          throw new Error('Petty cash fund not found or inactive');
        }

        const fund = fundResult.rows[0];

        // Check if sufficient balance
        if (parseFloat(fund.current_balance) < parseFloat(amount)) {
          throw new Error('Insufficient petty cash balance');
        }

        // Generate PCV number
        const year = new Date().getFullYear();
        const prefix = `PCV-${year}-`;
        
        const lastPCV = await client.query(
          `SELECT pcv_number FROM petty_cash_disbursements 
           WHERE pcv_number LIKE $1 
           ORDER BY pcv_number DESC LIMIT 1`,
          [`${prefix}%`]
        );

        let sequence = 1;
        if (lastPCV.rows.length > 0) {
          const lastNumber = lastPCV.rows[0].pcv_number;
          const lastSequence = parseInt(lastNumber.split('-')[2]);
          sequence = lastSequence + 1;
        }

        const pcvNumber = `${prefix}${sequence.toString().padStart(4, '0')}`;

        // Create disbursement
        const disbursementResult = await client.query(
          `INSERT INTO petty_cash_disbursements (
            fund_id, pcv_number, payee, amount, purpose, account_id, approved_by
          ) VALUES ($1, $2, $3, $4, $5, $6, $7)
          RETURNING *`,
          [fundId, pcvNumber, payee, amount, purpose, accountId, approvedBy]
        );

        const disbursement = disbursementResult.rows[0];

        // Update fund balance
        const newBalance = parseFloat(fund.current_balance) - parseFloat(amount);
        await client.query(
          `UPDATE petty_cash_fund 
           SET current_balance = $1
           WHERE id = $2`,
          [newBalance, fundId]
        );

        // Check if replenishment needed (20% threshold)
        const threshold = parseFloat(fund.revolving_amount) * 0.20;
        if (newBalance <= threshold) {
          await this.triggerReplenishmentAlert(fundId, fund, newBalance);
        }

        logger.info(`Petty cash disbursement created: ${pcvNumber}`, {
          fundId,
          amount,
          newBalance
        });

        return disbursement;

      } catch (error) {
        logger.error('Petty cash disbursement error:', error);
        throw error;
      }
    });
  }

  /**
   * Trigger replenishment alert when fund hits 20% threshold
   * Section III - Special Logic
   */
  static async triggerReplenishmentAlert(fundId, fund, currentBalance) {
    try {
      // Notify custodian
      await NotificationService.create({
        type: 'Petty Cash Replenishment',
        recipientId: fund.custodian_id,
        referenceType: 'Petty Cash',
        referenceId: fundId,
        message: `Petty Cash Fund "${fund.fund_name}" has reached 20% threshold. Current balance: ${currentBalance}. Replenishment needed.`
      });

      // Notify Finance Manager
      const financeManagers = await query(
        `SELECT id FROM employees WHERE role = 'Finance Manager' AND is_active = true`
      );

      for (const manager of financeManagers.rows) {
        await NotificationService.create({
          type: 'Petty Cash Replenishment',
          recipientId: manager.id,
          referenceType: 'Petty Cash',
          referenceId: fundId,
          message: `Petty Cash replenishment needed for "${fund.fund_name}". Current balance: ${currentBalance} (Threshold: ${fund.replenishment_threshold})`
        });
      }

      logger.info(`Petty cash replenishment alert triggered`, {
        fundId,
        fundName: fund.fund_name,
        currentBalance,
        threshold: fund.replenishment_threshold
      });

    } catch (error) {
      logger.error('Replenishment alert error:', error);
      throw error;
    }
  }

  /**
   * Replenish petty cash fund
   */
  static async replenishFund(fundId, voucherId) {
    return transaction(async (client) => {
      try {
        // Get fund details
        const fundResult = await client.query(
          `SELECT * FROM petty_cash_fund WHERE id = $1`,
          [fundId]
        );

        if (fundResult.rows.length === 0) {
          throw new Error('Petty cash fund not found');
        }

        const fund = fundResult.rows[0];

        // Mark all disbursements as replenished
        await client.query(
          `UPDATE petty_cash_disbursements 
           SET is_replenished = true
           WHERE fund_id = $1 AND is_replenished = false`,
          [fundId]
        );

        // Reset fund to revolving amount
        await client.query(
          `UPDATE petty_cash_fund 
           SET current_balance = revolving_amount,
               last_replenishment_date = CURRENT_DATE
           WHERE id = $1`,
          [fundId]
        );

        logger.info(`Petty cash fund replenished`, {
          fundId,
          voucherId,
          revolvingAmount: fund.revolving_amount
        });

        return {
          success: true,
          fundName: fund.fund_name,
          newBalance: fund.revolving_amount
        };

      } catch (error) {
        logger.error('Fund replenishment error:', error);
        throw error;
      }
    });
  }

  /**
   * Get fund status
   */
  static async getFundStatus(fundId) {
    const result = await query(
      `SELECT 
        pcf.*,
        e.first_name || ' ' || e.last_name as custodian_name,
        COUNT(pcd.id) as total_disbursements,
        COALESCE(SUM(CASE WHEN pcd.is_replenished = false THEN pcd.amount ELSE 0 END), 0) as unreplenshed_amount
       FROM petty_cash_fund pcf
       LEFT JOIN employees e ON e.id = pcf.custodian_id
       LEFT JOIN petty_cash_disbursements pcd ON pcd.fund_id = pcf.id
       WHERE pcf.id = $1
       GROUP BY pcf.id, e.first_name, e.last_name`,
      [fundId]
    );

    if (result.rows.length === 0) {
      return null;
    }

    return result.rows[0];
  }

  /**
   * Get all funds needing replenishment
   */
  static async getFundsNeedingReplenishment() {
    const result = await query(
      `SELECT 
        pcf.*,
        e.first_name || ' ' || e.last_name as custodian_name
       FROM petty_cash_fund pcf
       LEFT JOIN employees e ON e.id = pcf.custodian_id
       WHERE pcf.current_balance <= (pcf.revolving_amount * 0.20)
       AND pcf.is_active = true
       ORDER BY pcf.current_balance ASC`
    );

    return result.rows;
  }

  /**
   * Get disbursement history for a fund
   */
  static async getDisbursementHistory(fundId, limit = 50) {
    const result = await query(
      `SELECT 
        pcd.*,
        coa.account_name,
        e.first_name || ' ' || e.last_name as approver_name
       FROM petty_cash_disbursements pcd
       LEFT JOIN chart_of_accounts coa ON coa.id = pcd.account_id
       LEFT JOIN employees e ON e.id = pcd.approved_by
       WHERE pcd.fund_id = $1
       ORDER BY pcd.disbursement_date DESC
       LIMIT $2`,
      [fundId, limit]
    );

    return result.rows;
  }
}

module.exports = PettyCashService;
