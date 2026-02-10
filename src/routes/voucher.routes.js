/**
 * Voucher Routes
 * API endpoints for voucher management
 */

const express = require('express');
const router = express.Router();
const VoucherService = require('../services/voucher.service');
const ApprovalService = require('../services/approval.service');
const { validate, schemas } = require('../middleware/validation');
const logger = require('../utils/logger');

/**
 * POST /api/vouchers
 * Create a new payment voucher
 */
router.post('/', validate(schemas.voucher), async (req, res) => {
  try {
    const result = await VoucherService.createVoucher(req.body);
    res.status(201).json({
      success: true,
      message: 'Voucher created successfully',
      data: result,
    });
  } catch (error) {
    logger.error('Voucher creation failed:', error);
    res.status(400).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * GET /api/vouchers/:id
 * Get voucher details by ID
 */
router.get('/:id', async (req, res) => {
  try {
    const voucher = await VoucherService.getVoucherById(req.params.id);
    
    if (!voucher) {
      return res.status(404).json({
        success: false,
        error: 'Voucher not found',
      });
    }

    res.json({
      success: true,
      data: voucher,
    });
  } catch (error) {
    logger.error('Get voucher failed:', error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * POST /api/vouchers/:id/claim-document
 * Mark a document as claimed (Digital "PAID" stamp)
 */
router.post('/:id/claim-document', async (req, res) => {
  try {
    const { documentId, claimedBy } = req.body;
    
    const result = await VoucherService.markDocumentAsPaid(
      documentId,
      req.params.id,
      claimedBy
    );

    res.json({
      success: true,
      message: 'Document marked as paid',
      data: result,
    });
  } catch (error) {
    logger.error('Document claim failed:', error);
    res.status(400).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * POST /api/vouchers/:id/post
 * Post voucher to ledger (after CFO approval)
 */
router.post('/:id/post', async (req, res) => {
  try {
    const { postedBy } = req.body;
    
    const result = await ApprovalService.postVoucher(req.params.id, postedBy);

    res.json({
      success: true,
      message: 'Voucher posted successfully',
      data: result,
    });
  } catch (error) {
    logger.error('Voucher posting failed:', error);
    res.status(400).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * GET /api/vouchers/:id/approval-history
 * Get approval history for a voucher
 */
router.get('/:id/approval-history', async (req, res) => {
  try {
    const history = await ApprovalService.getApprovalHistory(req.params.id);

    res.json({
      success: true,
      data: history,
    });
  } catch (error) {
    logger.error('Get approval history failed:', error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * POST /api/vouchers/check-duplicate-invoice
 * Check if invoice number already exists
 */
router.post('/check-duplicate-invoice', async (req, res) => {
  try {
    const { documentNumber, documentType } = req.body;
    
    const isDuplicate = await VoucherService.checkDuplicateInvoice(
      documentNumber,
      documentType
    );

    res.json({
      success: true,
      isDuplicate,
      message: isDuplicate ? 'Invoice number already exists' : 'Invoice number is unique',
    });
  } catch (error) {
    logger.error('Duplicate check failed:', error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

module.exports = router;
