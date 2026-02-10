/**
 * Petty Cash Routes
 * API endpoints for petty cash management
 */

const express = require('express');
const router = express.Router();
const PettyCashService = require('../services/pettyCash.service');
const { validate, schemas } = require('../middleware/validation');
const logger = require('../utils/logger');

/**
 * POST /api/petty-cash/disbursement
 * Create a petty cash disbursement
 */
router.post('/disbursement', validate(schemas.pettyCashDisbursement), async (req, res) => {
  try {
    const disbursement = await PettyCashService.createDisbursement(req.body);

    res.status(201).json({
      success: true,
      message: 'Petty cash disbursement created',
      data: disbursement,
    });
  } catch (error) {
    logger.error('Disbursement creation failed:', error);
    res.status(400).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * POST /api/petty-cash/replenish/:fundId
 * Replenish petty cash fund
 */
router.post('/replenish/:fundId', async (req, res) => {
  try {
    const { voucherId } = req.body;
    
    const result = await PettyCashService.replenishFund(
      req.params.fundId,
      voucherId
    );

    res.json({
      success: true,
      message: 'Petty cash fund replenished',
      data: result,
    });
  } catch (error) {
    logger.error('Replenishment failed:', error);
    res.status(400).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * GET /api/petty-cash/fund/:fundId
 * Get petty cash fund status
 */
router.get('/fund/:fundId', async (req, res) => {
  try {
    const fund = await PettyCashService.getFundStatus(req.params.fundId);

    if (!fund) {
      return res.status(404).json({
        success: false,
        error: 'Petty cash fund not found',
      });
    }

    res.json({
      success: true,
      data: fund,
    });
  } catch (error) {
    logger.error('Get fund status failed:', error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * GET /api/petty-cash/needs-replenishment
 * Get all funds needing replenishment
 */
router.get('/needs-replenishment', async (req, res) => {
  try {
    const funds = await PettyCashService.getFundsNeedingReplenishment();

    res.json({
      success: true,
      data: funds,
    });
  } catch (error) {
    logger.error('Get replenishment needs failed:', error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * GET /api/petty-cash/disbursements/:fundId
 * Get disbursement history for a fund
 */
router.get('/disbursements/:fundId', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 50;
    
    const disbursements = await PettyCashService.getDisbursementHistory(
      req.params.fundId,
      limit
    );

    res.json({
      success: true,
      data: disbursements,
    });
  } catch (error) {
    logger.error('Get disbursements failed:', error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

module.exports = router;
