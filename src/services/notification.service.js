/**
 * Notification Service
 * Handles system notifications for budget alerts, approvals, etc.
 */

const { query } = require('../config/database');
const logger = require('../utils/logger');

class NotificationService {
  /**
   * Create a new notification
   */
  static async create({ type, recipientId, referenceType, referenceId, message }) {
    try {
      const result = await query(
        `INSERT INTO notifications (
          notification_type, recipient_id, reference_type, reference_id, message
        ) VALUES ($1, $2, $3, $4, $5)
        RETURNING *`,
        [type, recipientId, referenceType, referenceId, message]
      );

      logger.info(`Notification created: ${type} for employee ${recipientId}`);
      
      // TODO: Send email notification if configured
      // await this.sendEmail(recipientId, message);

      return result.rows[0];
    } catch (error) {
      logger.error('Notification creation error:', error);
      throw error;
    }
  }

  /**
   * Get unread notifications for a user
   */
  static async getUnread(employeeId) {
    const result = await query(
      `SELECT * FROM notifications 
       WHERE recipient_id = $1 AND is_read = false
       ORDER BY created_at DESC`,
      [employeeId]
    );

    return result.rows;
  }

  /**
   * Mark notification as read
   */
  static async markAsRead(notificationId) {
    await query(
      `UPDATE notifications SET is_read = true WHERE id = $1`,
      [notificationId]
    );
  }

  /**
   * Mark all notifications as read for a user
   */
  static async markAllAsRead(employeeId) {
    await query(
      `UPDATE notifications SET is_read = true 
       WHERE recipient_id = $1 AND is_read = false`,
      [employeeId]
    );
  }
}

module.exports = NotificationService;
