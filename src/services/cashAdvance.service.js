/**
 * Cash Advance Service
 * Handles CA creation, liquidation tracking, and automatic payroll deduction flagging
 */

const { query, transaction } = require('../config/database');
const logger = require('../utils/logger');
const NotificationService = require('./notification.service');
const moment = require('moment');

class CashAdvanceService {
  /**
   * Calculate liquidation deadline (5 working days from advance date)
   */
  static calculateLiquidationDeadline(advanceDate) {
    let deadline = moment(advanceDate);
    let workingDaysAdded = 0;

    while (workingDaysAdded < 5) {
      deadline.add(1, 'days');
      // Skip weekends (Saturday = 6, Sunday = 0)
      if (deadline.day() !== 0 && deadline.day() !== 6) {
        workingDaysAdded++;
      }
    }

    return deadline.format('YYYY-MM-DD');
  }

  /**
   * Create a new cash advance
   */
  static async createCashAdvance(data) {
    const { employeeId, amount, purpose, voucherId } = data;

    return transaction(async (client) => {
      try {
        // Generate CA number
        const year = new Date().getFullYear();
        const prefix = `CA-${year}-`;
        
        const lastCA = await client.query(
          `SELECT ca_number FROM cash_advances 
           WHERE ca_number LIKE $1 
           ORDER BY ca_number DESC LIMIT 1`,
          [`${prefix}%`]
        );

        let sequence = 1;
        if (lastCA.rows.length > 0) {
          const lastNumber = lastCA.rows[0].ca_number;
          const lastSequence = parseInt(lastNumber.split('-')[2]);
          sequence = lastSequence + 1;
        }

        const caNumber = `${prefix}${sequence.toString().padStart(4, '0')}`;
        const advanceDate = new Date();
        const liquidationDeadline = this.calculateLiquidationDeadline(advanceDate);

        // Create cash advance
        const result = await client.query(
          `INSERT INTO cash_advances (
            ca_number, employee_id, voucher_id, advance_amount, 
            advance_date, purpose, liquidation_deadline, status
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'Pending')
          RETURNING *`,
          [caNumber, employeeId, voucherId, amount, advanceDate, purpose, liquidationDeadline]
        );

        const cashAdvance = result.rows[0];

        // Notify employee about liquidation deadline
        await NotificationService.create({
          type: 'CA Overdue',
          recipientId: employeeId,
          referenceType: 'CA',
          referenceId: cashAdvance.id,
          message: `Cash Advance ${caNumber} must be liquidated by ${liquidationDeadline}. Amount: ${amount}`
        });

        logger.info(`Cash Advance created: ${caNumber}`, {
          caId: cashAdvance.id,
          employeeId,
          amount
        });

        return cashAdvance;

      } catch (error) {
        logger.error('Cash Advance creation error:', error);
        throw error;
      }
    });
  }

  /**
   * Liquidate cash advance (full or partial)
   */
  static async liquidateCashAdvance(caId, liquidatedAmount, voucherId = null) {
    return transaction(async (client) => {
      try {
        // Get cash advance
        const caResult = await client.query(
          `SELECT * FROM cash_advances WHERE id = $1`,
          [caId]
        );

        if (caResult.rows.length === 0) {
          throw new Error('Cash Advance not found');
        }

        const ca = caResult.rows[0];

        // Validate liquidation amount
        const remainingBalance = parseFloat(ca.advance_amount) - parseFloat(ca.liquidated_amount);
        if (parseFloat(liquidatedAmount) > remainingBalance) {
          throw new Error('Liquidation amount exceeds remaining balance');
        }

        // Generate liquidation number
        const liqNumber = `LIQ-${ca.ca_number}-${Date.now()}`;

        // Create liquidation record
        await client.query(
          `INSERT INTO ca_liquidations (
            ca_id, liquidation_number, liquidated_amount, voucher_id
          ) VALUES ($1, $2, $3, $4)`,
          [caId, liqNumber, liquidatedAmount, voucherId]
        );

        // Update cash advance
        const newLiquidatedAmount = parseFloat(ca.liquidated_amount) + parseFloat(liquidatedAmount);
        const newBalance = parseFloat(ca.advance_amount) - newLiquidatedAmount;

        let newStatus = ca.status;
        if (newBalance === 0) {
          newStatus = 'Fully Liquidated';
        } else if (newLiquidatedAmount > 0) {
          newStatus = 'Partially Liquidated';
        }

        await client.query(
          `UPDATE cash_advances 
           SET liquidated_amount = $1,
               status = $2,
               is_flagged_for_deduction = false
           WHERE id = $3`,
          [newLiquidatedAmount, newStatus, caId]
        );

        logger.info(`Cash Advance liquidated: ${ca.ca_number}`, {
          caId,
          liquidatedAmount,
          remainingBalance: newBalance
        });

        return {
          success: true,
          liquidationNumber: liqNumber,
          remainingBalance: newBalance,
          status: newStatus
        };

      } catch (error) {
        logger.error('Cash Advance liquidation error:', error);
        throw error;
      }
    });
  }

  /**
   * Check for overdue cash advances and flag for payroll deduction
   * Called by cron job daily
   */
  static async checkOverdueCashAdvances() {
    try {
      const today = new Date();
      
      // Find overdue cash advances
      const overdueResult = await query(
        `SELECT ca.*, e.first_name, e.last_name, e.email
         FROM cash_advances ca
         JOIN employees e ON e.id = ca.employee_id
         WHERE ca.liquidation_deadline < $1
         AND ca.status NOT IN ('Fully Liquidated', 'Deducted from Payroll')
         AND ca.is_flagged_for_deduction = false`,
        [today]
      );

      const overdueCAs = overdueResult.rows;

      for (const ca of overdueCAs) {
        // Flag for deduction
        await query(
          `UPDATE cash_advances 
           SET is_flagged_for_deduction = true,
               deduction_queued_at = CURRENT_TIMESTAMP,
               status = 'Overdue'
           WHERE id = $1`,
          [ca.id]
        );

        // Notify employee
        await NotificationService.create({
          type: 'CA Overdue',
          recipientId: ca.employee_id,
          referenceType: 'CA',
          referenceId: ca.id,
          message: `Cash Advance ${ca.ca_number} is overdue. Amount ${ca.balance} will be deducted from your next payroll.`
        });

        // Notify Finance/Payroll
        const financeManagers = await query(
          `SELECT id FROM employees WHERE role IN ('Finance Manager', 'CFO') AND is_active = true`
        );

        for (const manager of financeManagers.rows) {
          await NotificationService.create({
            type: 'CA Overdue',
            recipientId: manager.id,
            referenceType: 'CA',
            referenceId: ca.id,
            message: `Employee ${ca.first_name} ${ca.last_name} has overdue CA ${ca.ca_number}. Amount ${ca.balance} flagged for payroll deduction.`
          });
        }

        logger.info(`Cash Advance flagged for deduction: ${ca.ca_number}`, {
          caId: ca.id,
          employeeId: ca.employee_id,
          amount: ca.balance
        });
      }

      return {
        overdueCount: overdueCAs.length,
        cashAdvances: overdueCAs
      };

    } catch (error) {
      logger.error('Overdue CA check error:', error);
      throw error;
    }
  }

  /**
   * Get all cash advances for an employee
   */
  static async getEmployeeCashAdvances(employeeId) {
    const result = await query(
      `SELECT ca.*, 
        COALESCE(SUM(cal.liquidated_amount), 0) as total_liquidated
       FROM cash_advances ca
       LEFT JOIN ca_liquidations cal ON cal.ca_id = ca.id
       WHERE ca.employee_id = $1
       GROUP BY ca.id
       ORDER BY ca.advance_date DESC`,
      [employeeId]
    );

    return result.rows;
  }

  /**
   * Get flagged cash advances for payroll deduction
   */
  static async getFlaggedForDeduction() {
    const result = await query(
      `SELECT ca.*, 
        e.employee_id, e.first_name, e.last_name, e.email
       FROM cash_advances ca
       JOIN employees e ON e.id = ca.employee_id
       WHERE ca.is_flagged_for_deduction = true
       AND ca.status != 'Deducted from Payroll'
       ORDER BY ca.deduction_queued_at ASC`
    );

    return result.rows;
  }

  /**
   * Mark cash advance as deducted from payroll
   */
  static async markAsDeducted(caId, deductionReference) {
    await query(
      `UPDATE cash_advances 
       SET status = 'Deducted from Payroll'
       WHERE id = $1`,
      [caId]
    );

    logger.info(`Cash Advance marked as deducted: ${caId}`, {
      deductionReference
    });

    return { success: true };
  }
}

module.exports = CashAdvanceService;
