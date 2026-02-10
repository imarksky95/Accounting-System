/**
 * Notification Routes
 */

const express = require('express');
const router = express.Router();
const NotificationService = require('../services/notification.service');

router.get('/unread/:employeeId', async (req, res) => {
  try {
    const notifications = await NotificationService.getUnread(req.params.employeeId);
    res.json({ success: true, data: notifications });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/mark-read/:id', async (req, res) => {
  try {
    await NotificationService.markAsRead(req.params.id);
    res.json({ success: true, message: 'Notification marked as read' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;
