/**
 * Approval Routes
 * API endpoints for approval workflow
 */

const express = require('express');
const router = express.Router();
const ApprovalService = require('../services/approval.service');
const logger = require('../utils/logger');

/**
 * POST /api/approvals/finance-manager
 * Finance Manager approval with bank balance check
 */
router.post('/finance-manager', async (req, res) => {
  try {
    const { voucherId, approverId, action, comments } = req.body;
    
    const result = await ApprovalService.financeManagerApproval(
      voucherId,
      approverId,
      action,
      comments
    );

    res.json({
      success: true,
      message: `Voucher ${action.toLowerCase()} by Finance Manager`,
      data: result,
    });
  } catch (error) {
    logger.error('Finance Manager approval failed:', error);
    res.status(400).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * POST /api/approvals/cfo
 * CFO final approval
 */
router.post('/cfo', async (req, res) => {
  try {
    const { voucherId, approverId, action, comments, paymentDetails } = req.body;
    
    const result = await ApprovalService.cfoApproval(
      voucherId,
      approverId,
      action,
      comments,
      paymentDetails
    );

    res.json({
      success: true,
      message: `Voucher ${action.toLowerCase()} by CFO`,
      data: result,
    });
  } catch (error) {
    logger.error('CFO approval failed:', error);
    res.status(400).json({
      success: false,
      error: error.message,
    });
  }
});

module.exports = router;
