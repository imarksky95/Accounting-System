/**
 * Validation Middleware
 * Input validation using Joi schema
 */

const Joi = require('joi');
const logger = require('../utils/logger');

/**
 * Generic validation middleware factory
 */
const validate = (schema) => {
  return (req, res, next) => {
    const { error } = schema.validate(req.body, {
      abortEarly: false,
      stripUnknown: true,
    });

    if (error) {
      const errors = error.details.map(detail => ({
        field: detail.path.join('.'),
        message: detail.message,
      }));

      logger.warn('Validation error', { errors, body: req.body });

      return res.status(400).json({
        error: 'Validation failed',
        details: errors,
      });
    }

    next();
  };
};

// ============================================================================
// VALIDATION SCHEMAS
// ============================================================================

// RFP Validation
const rfpSchema = Joi.object({
  requestingUnitId: Joi.number().integer().required(),
  projectId: Joi.number().integer().allow(null),
  paymentType: Joi.string().valid(
    'Invoice Payment',
    'Payroll',
    'Cash Advance',
    'Petty Cash Replenishment',
    'Reimbursement'
  ).required(),
  payeeType: Joi.string().valid(
    'Supplier',
    'Employee',
    'Government Agency',
    'Other'
  ).required(),
  payeeId: Joi.number().integer().allow(null),
  amount: Joi.number().positive().required(),
  purpose: Joi.string().min(10).required(),
});

// Voucher Creation Validation
const voucherSchema = Joi.object({
  rfpId: Joi.number().integer().required(),
  preparedBy: Joi.number().integer().required(),
  supplierId: Joi.number().integer().allow(null),
  paymentMethod: Joi.string().valid('Check', 'Online Transfer', 'Cash').required(),
  bankAccountId: Joi.number().integer().allow(null),
  lineItems: Joi.array().items(
    Joi.object({
      accountId: Joi.number().integer().required(),
      projectId: Joi.number().integer().allow(null),
      description: Joi.string().required(),
      amount: Joi.number().positive().required(),
    })
  ).min(1).required(),
});

// Approval Validation
const approvalSchema = Joi.object({
  voucherId: Joi.number().integer().required(),
  approverId: Joi.number().integer().required(),
  action: Joi.string().valid('Approved', 'Rejected').required(),
  comments: Joi.string().allow(null, ''),
  paymentDetails: Joi.object({
    checkNumber: Joi.string().allow(null, ''),
    paymentDate: Joi.date().allow(null),
  }).allow(null),
});

// Cash Advance Validation
const cashAdvanceSchema = Joi.object({
  employeeId: Joi.number().integer().required(),
  amount: Joi.number().positive().required(),
  purpose: Joi.string().min(10).required(),
  voucherId: Joi.number().integer().allow(null),
});

// CA Liquidation Validation
const liquidationSchema = Joi.object({
  caId: Joi.number().integer().required(),
  liquidatedAmount: Joi.number().positive().required(),
  voucherId: Joi.number().integer().allow(null),
});

// Petty Cash Disbursement Validation
const pettyCashDisbursementSchema = Joi.object({
  fundId: Joi.number().integer().required(),
  payee: Joi.string().required(),
  amount: Joi.number().positive().required(),
  purpose: Joi.string().min(5).required(),
  accountId: Joi.number().integer().required(),
  approvedBy: Joi.number().integer().required(),
});

// Document Upload Validation
const documentSchema = Joi.object({
  rfpId: Joi.number().integer().required(),
  documentType: Joi.string().valid(
    'Invoice',
    'Receipt',
    'Payroll Voucher',
    'Cash Advance Form',
    'Liquidation Report',
    'Other'
  ).required(),
  documentNumber: Joi.string().allow(null, ''),
});

module.exports = {
  validate,
  schemas: {
    rfp: rfpSchema,
    voucher: voucherSchema,
    approval: approvalSchema,
    cashAdvance: cashAdvanceSchema,
    liquidation: liquidationSchema,
    pettyCashDisbursement: pettyCashDisbursementSchema,
    document: documentSchema,
  },
};
