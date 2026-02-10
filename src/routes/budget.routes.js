/**
 * Budget Routes
 * API endpoints for budget management
 */

const express = require('express');
const router = express.Router();
const { query } = require('../config/database');
const logger = require('../utils/logger');

/**
 * GET /api/budget/project/:projectId
 * Get project budget details
 */
router.get('/project/:projectId', async (req, res) => {
  try {
    const result = await query(
      `SELECT 
        pb.*,
        p.project_name,
        p.project_code,
        coa.account_name,
        coa.account_code
       FROM project_budgets pb
       JOIN projects p ON p.id = pb.project_id
       JOIN chart_of_accounts coa ON coa.id = pb.account_id
       WHERE pb.project_id = $1
       ORDER BY coa.account_code`,
      [req.params.projectId]
    );

    res.json({
      success: true,
      data: result.rows,
    });
  } catch (error) {
    logger.error('Get project budget failed:', error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * GET /api/budget/balance/:projectId/:accountId
 * Get specific budget balance
 */
router.get('/balance/:projectId/:accountId', async (req, res) => {
  try {
    const result = await query(
      `SELECT balance FROM project_budgets 
       WHERE project_id = $1 AND account_id = $2 
       AND budget_year = EXTRACT(YEAR FROM CURRENT_DATE)`,
      [req.params.projectId, req.params.accountId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'Budget not found',
      });
    }

    res.json({
      success: true,
      data: {
        balance: result.rows[0].balance,
      },
    });
  } catch (error) {
    logger.error('Get budget balance failed:', error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

module.exports = router;
