import Notification from '../models/Notification.js';
import Patient from '../models/PaitentEditProfile.js';
import Doctor from '../models/Doctor.js';
import mongoose from 'mongoose';
import { normalizeMobileLast10 } from '../utils/phoneUtils.js';
import { escapeRegex } from '../utils/securityHelpers.js';

const CLINIC_STAFF_ROLES = new Set(['superadmin', 'orgadmin', 'admin', 'doctor', 'receptionist']);

const isPatientAuthorizedForParam = async (patientIdParam, req) => {
  const role = String(req.user?.role || '').toLowerCase();
  if (role === 'superadmin') return true;
  if (CLINIC_STAFF_ROLES.has(role)) return true;
  if (role !== 'patient') return false;
  if (String(req.user?._id) === String(patientIdParam)) return true;

  const userMobile = normalizeMobileLast10(req.user?.mobile || '');
  if (!mongoose.Types.ObjectId.isValid(patientIdParam)) return false;
  const p = await Patient.findById(patientIdParam).select('userId mobile').lean().catch(() => null);
  if (!p) return false;
  const pMobile = normalizeMobileLast10(p.mobile || '');
  return Boolean(
    (p.userId && String(p.userId) === String(req.user._id)) ||
    (userMobile && pMobile && userMobile === pMobile)
  );
};

// Get all notifications (for admin only - returns everything for this tenant)
export const getNotifications = async (req, res) => {
  try {
    const { limit = 50, isRead } = req.query;
    let query = { 
      organizationId: req.tenantId,
      $or: [
        { userId: req.user._id },
        { userId: null },
        { userId: { $exists: false } }
      ]
    };

    if (isRead !== undefined) {
      query.isRead = isRead === 'true';
    }

    const notifications = await Notification.find(query)
      .sort({ createdAt: -1 })
      .limit(parseInt(limit));

    res.json(notifications);
  } catch (error) {
    console.error('Error fetching notifications:', error);
    res.status(500).json({ message: error.message });
  }
};

// Get notifications for a specific patient (only their own or clinic staff within tenant)
export const getPatientNotifications = async (req, res) => {
  try {
    const { limit = 50 } = req.query;
    const { patientId } = req.params;
    const role = String(req.user?.role || '').toLowerCase();
    const orgId = req.tenantId || req.user?.organizationId;

    const authorized = await isPatientAuthorizedForParam(patientId, req);
    if (!authorized) {
      return res.status(403).json({ message: 'Not authorized to view these notifications' });
    }

    const query = { userId: patientId };
    if (role !== 'superadmin' && role !== 'patient' && orgId) {
      query.organizationId = orgId;
    }

    const notifications = await Notification.find(query)
      .sort({ createdAt: -1 })
      .limit(Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200));

    res.json(notifications);
  } catch (error) {
    console.error('Error fetching patient notifications:', error);
    res.status(500).json({ message: error.message });
  }
};

// Get notifications for a specific doctor (only their own - appointment notifications)
export const getDoctorNotifications = async (req, res) => {
  try {
    const { limit = 50 } = req.query;
    const { doctorId } = req.params;
    const role = String(req.user?.role || '').toLowerCase();
    const orgId = req.tenantId || req.user?.organizationId;

    if (!orgId && role !== 'superadmin') {
      return res.status(400).json({ message: 'Organization context is required' });
    }

    let doctorDoc = null;
    if (mongoose.Types.ObjectId.isValid(doctorId)) {
      doctorDoc = await Doctor.findOne({ _id: doctorId, ...(orgId ? { organizationId: orgId } : {}) }).lean();
    } else {
      doctorDoc = await Doctor.findOne({ doctorId, ...(orgId ? { organizationId: orgId } : {}) }).lean();
    }

    if (role === 'doctor') {
      const userMobile = normalizeMobileLast10(req.user?.mobile || '');
      const docMobile = normalizeMobileLast10(doctorDoc?.phone || '');
      const isSelfDoctor =
        String(req.user._id) === String(doctorId) ||
        (doctorDoc &&
          ((req.user.email && doctorDoc.email && req.user.email.toLowerCase() === doctorDoc.email.toLowerCase()) ||
            (userMobile && docMobile && userMobile === docMobile)));
      if (!isSelfDoctor) {
        return res.status(403).json({ message: 'Not authorized to view notifications for another doctor' });
      }
    }

    const matchOr = [{ userId: doctorId }];
    if (doctorDoc?.name) {
      const escapedDocName = escapeRegex(doctorDoc.name.replace(/^Dr\.?\s*/i, '').trim());
      if (escapedDocName) {
        matchOr.push({ message: { $regex: `Dr\\.\\s+${escapedDocName}\\b`, $options: 'i' } });
      }
    }

    const query = {
      ...(orgId ? { organizationId: orgId } : {}),
      $or: matchOr,
      category: 'appointment_booking'
    };

    const notifications = await Notification.find(query)
      .sort({ createdAt: -1 })
      .limit(Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200));

    res.json(notifications);
  } catch (error) {
    console.error('Error fetching doctor notifications:', error);
    res.status(500).json({ message: error.message });
  }
};

// Get unread count for a specific patient
export const getPatientUnreadCount = async (req, res) => {
  try {
    const role = String(req.user?.role || '').toLowerCase();
    const orgId = req.tenantId || req.user?.organizationId;
    const authorized = await isPatientAuthorizedForParam(req.params.patientId, req);
    if (!authorized) {
      return res.status(403).json({ message: 'Not authorized to view this unread count' });
    }

    const query = {
      userId: req.params.patientId,
      isRead: false,
    };
    if (orgId && role !== 'patient' && role !== 'superadmin') {
      query.organizationId = orgId;
    }

    const count = await Notification.countDocuments(query);
    res.json({ count });
  } catch (error) {
    console.error('Error fetching patient unread count:', error);
    res.status(500).json({ message: error.message });
  }
};

// Get unread notifications count
export const getUnreadCount = async (req, res) => {
  try {
    const count = await Notification.countDocuments({ 
      organizationId: req.tenantId, 
      isRead: false,
      $or: [
        { userId: req.user._id },
        { userId: null },
        { userId: { $exists: false } }
      ]
    });
    res.json({ count });
  } catch (error) {
    console.error('Error fetching unread count:', error);
    res.status(500).json({ message: error.message });
  }
};

// Mark notification as read
export const markRead = async (req, res) => {
  try {
    const role = String(req.user?.role || '').toLowerCase();
    const filter = {
      _id: req.params.id,
      organizationId: req.tenantId,
      ...(role === 'patient'
        ? { userId: req.user._id }
        : role === 'doctor' || role === 'receptionist'
        ? { $or: [{ userId: req.user._id }, { userId: null }, { userId: { $exists: false } }] }
        : {}),
    };
    const notification = await Notification.findOneAndUpdate(
      filter,
      { isRead: true },
      { new: true }
    );

    if (!notification) {
      return res.status(404).json({ message: 'Notification not found' });
    }

    res.json(notification);
  } catch (error) {
    console.error('Error marking notification as read:', error);
    res.status(500).json({ message: error.message });
  }
};

// Mark all notifications as read
export const markAllRead = async (req, res) => {
  try {
    const result = await Notification.updateMany(
      { 
        organizationId: req.tenantId, 
        isRead: false,
        $or: [
          { userId: req.user._id },
          { userId: null },
          { userId: { $exists: false } }
        ]
      },
      { isRead: true }
    );

    res.json({ message: `${result.modifiedCount} notifications marked as read` });
  } catch (error) {
    console.error('Error marking all notifications as read:', error);
    res.status(500).json({ message: error.message });
  }
};

// Mark all notifications as read for a specific patient
export const markPatientAllRead = async (req, res) => {
  try {
    const role = String(req.user?.role || '').toLowerCase();
    const authorized = await isPatientAuthorizedForParam(req.params.patientId, req);
    if (!authorized) {
      return res.status(403).json({ message: 'Not authorized to modify these notifications' });
    }

    const orgId = req.tenantId || req.user?.organizationId;
    const query = orgId && role !== 'patient' && role !== 'superadmin'
      ? { organizationId: orgId, userId: req.params.patientId, isRead: false }
      : { userId: req.params.patientId, isRead: false };
    
    const result = await Notification.updateMany(query, { isRead: true });
    res.json({ message: `${result.modifiedCount} notifications marked as read` });
  } catch (error) {
    console.error('Error marking patient notifications as read:', error);
    res.status(500).json({ message: error.message });
  }
};

// Create a new notification (internal use)
export const createNotification = async (req, res) => {
  try {
    const { message, type = 'info', category, userId, appointmentId } = req.body;

    // Check current notification count (per tenant)
    const notificationCount = await Notification.countDocuments({ organizationId: req.tenantId });

    // If at limit (50), delete the oldest notification for this tenant
    if (notificationCount >= 50) {
      const oldestNotification = await Notification.findOne({ organizationId: req.tenantId }).sort({ createdAt: 1 });
      if (oldestNotification) {
        await Notification.findByIdAndDelete(oldestNotification._id);
        console.log('Deleted oldest notification to maintain limit');
      }
    }

    const notification = new Notification({
      organizationId: req.tenantId,
      message,
      type,
      category,
      userId,
      appointmentId,
    });

    await notification.save();
    res.status(201).json(notification);
  } catch (error) {
    console.error('Error creating notification:', error);
    res.status(500).json({ message: error.message });
  }
};

// Delete a notification
export const deleteNotification = async (req, res) => {
  try {
    const notification = await Notification.findOneAndDelete({ _id: req.params.id, organizationId: req.tenantId });

    if (!notification) {
      return res.status(404).json({ message: 'Notification not found' });
    }

    res.json({ message: 'Notification deleted successfully' });
  } catch (error) {
    console.error('Error deleting notification:', error);
    res.status(500).json({ message: error.message });
  }
};
