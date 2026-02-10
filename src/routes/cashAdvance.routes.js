/**
 * Cash Advance Routes
 * API endpoints for cash advance management
 */

const express = require('express');
const router = express.Router();
const CashAdvanceService = require('../services/cashAdvance.service');
const { validate, schemas } = require('../middleware/validation');
const logger = require('../utils/logger');

/**
 * POST /api/cash-advances
 * Create a new cash advance
 */
router.post('/', validate(schemas.cashAdvance), async (req, res) => {
  try {
    const cashAdvance = await CashAdvanceService.createCashAdvance(req.body);

    res.status(201).json({
      success: true,
      message: 'Cash advance created successfully',
      data: cashAdvance,
    });
  } catch (error) {
    logger.error('Cash advance creation failed:', error);
    res.status(400).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * POST /api/cash-advances/liquidate
 * Liquidate a cash advance
 */
router.post('/liquidate', validate(schemas.liquidation), async (req, res) => {
  try {
    const { caId, liquidatedAmount, voucherId } = req.body;
    
    const result = await CashAdvanceService.liquidateCashAdvance(
      caId,
      liquidatedAmount,
      voucherId
    );

    res.json({
      success: true,
      message: 'Cash advance liquidated successfully',
      data: result,
    });
  } catch (error) {
    logger.error('Liquidation failed:', error);
    res.status(400).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * GET /api/cash-advances/employee/:employeeId
 * Get all cash advances for an employee
 */
router.get('/employee/:employeeId', async (req, res) => {
  try {
    const cashAdvances = await CashAdvanceService.getEmployeeCashAdvances(
      req.params.employeeId
    );

    res.json({
      success: true,
      data: cashAdvances,
    });
  } catch (error) {
    logger.error('Get employee CAs failed:', error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * GET /api/cash-advances/flagged
 * Get cash advances flagged for payroll deduction
 */
router.get('/flagged', async (req, res) => {
  try {
    const flaggedCAs = await CashAdvanceService.getFlaggedForDeduction();

    res.json({
      success: true,
      data: flaggedCAs,
    });
  } catch (error) {
    logger.error('Get flagged CAs failed:', error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * POST /api/cash-advances/:id/mark-deducted
 * Mark cash advance as deducted from payroll
 */
router.post('/:id/mark-deducted', async (req, res) => {
  try {
    const { deductionReference } = req.body;
    
    const result = await CashAdvanceService.markAsDeducted(
      req.params.id,
      deductionReference
    );

    res.json({
      success: true,
      message: 'Cash advance marked as deducted',
      data: result,
    });
  } catch (error) {
    logger.error('Mark deducted failed:', error);
    res.status(400).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * POST /api/cash-advances/check-overdue
 * Manually trigger overdue check (typically run by cron)
 */
router.post('/check-overdue', async (req, res) => {
  try {
    const result = await CashAdvanceService.checkOverdueCashAdvances();

    res.json({
      success: true,
      message: 'Overdue check completed',
      data: result,
    });
  } catch (error) {
    logger.error('Overdue check failed:', error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

module.exports = router;
