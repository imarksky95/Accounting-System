/**
 * RFP Routes
 * API endpoints for Request for Payment submission
 */

const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const { query } = require('../config/database');
const OCRService = require('../services/ocr.service');
const { validate, schemas } = require('../middleware/validation');
const logger = require('../utils/logger');

// Configure file upload
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, process.env.UPLOAD_DIR || './uploads');
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, 'doc-' + uniqueSuffix + path.extname(file.originalname));
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: parseInt(process.env.MAX_FILE_SIZE) || 10485760, // 10MB
  },
  fileFilter: (req, file, cb) => {
    const allowedTypes = (process.env.ALLOWED_FILE_TYPES || 'image/jpeg,image/png,application/pdf').split(',');
    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only JPEG, PNG, and PDF allowed.'));
    }
  },
});

/**
 * POST /api/rfp
 * Submit a new Request for Payment
 */
router.post('/', validate(schemas.rfp), async (req, res) => {
  try {
    const result = await query(
      `INSERT INTO request_for_payment (
        rfp_number, requesting_unit_id, project_id, payment_type,
        payee_type, payee_id, amount, purpose, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Submitted')
      RETURNING *`,
      [
        `RFP-${Date.now()}`,
        req.body.requestingUnitId,
        req.body.projectId,
        req.body.paymentType,
        req.body.payeeType,
        req.body.payeeId,
        req.body.amount,
        req.body.purpose,
      ]
    );

    res.status(201).json({
      success: true,
      message: 'RFP submitted successfully',
      data: result.rows[0],
    });
  } catch (error) {
    logger.error('RFP submission failed:', error);
    res.status(400).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * POST /api/rfp/:id/upload-document
 * Upload trigger document for an RFP
 */
router.post('/:id/upload-document', upload.single('document'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: 'No file uploaded',
      });
    }

    const { documentType, documentNumber } = req.body;
    const rfpId = req.params.id;

    // Check for duplicate invoice if applicable
    if (documentType === 'Invoice' && documentNumber) {
      const duplicateCheck = await query(
        `SELECT COUNT(*) as count FROM trigger_documents 
         WHERE document_type = 'Invoice' AND document_number = $1`,
        [documentNumber]
      );

      if (parseInt(duplicateCheck.rows[0].count) > 0) {
        return res.status(400).json({
          success: false,
          error: 'Duplicate invoice number detected',
        });
      }
    }

    let ocrData = null;
    let isCompliant = false;

    // Perform OCR if enabled and file is an image
    if (process.env.OCR_ENABLED === 'true' && req.file.mimetype.startsWith('image/')) {
      try {
        const complianceCheck = await OCRService.verifyDocumentCompliance(req.file.path);
        isCompliant = complianceCheck.isCompliant;
        ocrData = {
          ...complianceCheck.details,
          extractedData: OCRService.parseInvoiceData(complianceCheck.extractedText),
        };
      } catch (ocrError) {
        logger.warn('OCR processing failed:', ocrError);
      }
    }

    // Save document record
    const result = await query(
      `INSERT INTO trigger_documents (
        rfp_id, document_type, document_number, file_path,
        ocr_status, ocr_data, is_compliant
      ) VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING *`,
      [
        rfpId,
        documentType,
        documentNumber,
        req.file.path,
        ocrData ? 'Verified' : 'Pending',
        JSON.stringify(ocrData),
        isCompliant,
      ]
    );

    res.status(201).json({
      success: true,
      message: 'Document uploaded successfully',
      data: {
        document: result.rows[0],
        compliance: isCompliant ? 'Compliant' : 'Non-compliant or not checked',
      },
    });

  } catch (error) {
    logger.error('Document upload failed:', error);
    res.status(400).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * GET /api/rfp/:id
 * Get RFP details
 */
router.get('/:id', async (req, res) => {
  try {
    const result = await query(
      `SELECT 
        rfp.*,
        e.first_name || ' ' || e.last_name as requesting_unit_name,
        p.project_name
       FROM request_for_payment rfp
       LEFT JOIN employees e ON e.id = rfp.requesting_unit_id
       LEFT JOIN projects p ON p.id = rfp.project_id
       WHERE rfp.id = $1`,
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'RFP not found',
      });
    }

    res.json({
      success: true,
      data: result.rows[0],
    });
  } catch (error) {
    logger.error('Get RFP failed:', error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

module.exports = router;
