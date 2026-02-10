/**
 * Cron Job: Cash Advance Liquidation Monitor
 * Runs daily to check for overdue cash advances and flag them for payroll deduction
 * Schedule: Every day at 9:00 AM
 */

const cron = require('node-cron');
const CashAdvanceService = require('../services/cashAdvance.service');
const logger = require('../utils/logger');

// Schedule: 0 9 * * * = Every day at 9:00 AM
const CRON_SCHEDULE = process.env.CRON_CA_MONITOR || '0 9 * * *';

function startCAMonitor() {
  logger.info('Starting Cash Advance Liquidation Monitor');
  
  cron.schedule(CRON_SCHEDULE, async () => {
    try {
      logger.info('Running CA liquidation check...');
      
      const result = await CashAdvanceService.checkOverdueCashAdvances();
      
      logger.info(`CA liquidation check completed`, {
        overdueCount: result.overdueCount,
        flaggedCAs: result.cashAdvances.map(ca => ca.ca_number)
      });
      
    } catch (error) {
      logger.error('CA liquidation monitor error:', error);
    }
  });
  
  logger.info(`CA Monitor scheduled: ${CRON_SCHEDULE}`);
}

// If run directly (not imported)
if (require.main === module) {
  require('dotenv').config();
  require('../config/database'); // Initialize DB connection
  startCAMonitor();
  logger.info('CA Monitor running in standalone mode');
}

module.exports = { startCAMonitor };
