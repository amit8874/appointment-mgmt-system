import ContactMessage from '../models/ContactMessage.js';
import Organization from '../models/Organization.js';
import User from '../models/User.js';
import { sendSupportRequestNotification, sendSupportReplyEmail } from '../services/emailService.js';

const ALLOWED_STATUSES = ['new', 'read', 'scheduled', 'replied', 'resolved'];
const ALLOWED_TYPES = ['setup_call', 'team_chat', 'contact'];
const ALLOWED_SOURCES = ['get_started', 'public_contact', 'app'];

export const submitContactForm = async (req, res) => {
  try {
    const {
      fullName,
      email,
      phone,
      subject,
      organization,
      organizationId,
      submittedById,
      submittedByRole,
      requestType,
      source,
      preferredDate,
      preferredSlot,
      message,
    } = req.body;

    if (!fullName || !email || !message) {
      return res.status(400).json({ message: 'Full name, email and message are required' });
    }

    const callerRole = String(req.user?.role || '').toLowerCase();
    const resolvedOrgId =
      callerRole === 'superadmin'
        ? (organizationId || req.tenantId || null)
        : (req.tenantId || req.user?.organizationId || null);
    const resolvedUserId = req.user?._id || req.user?.id || null;
    const resolvedRole = req.user?.role || '';

    let resolvedOrgName = organization || '';
    let resolvedClinicPlan = '';
    let resolvedPhone = (phone || '').trim();

    if (resolvedOrgId) {
      const orgDoc = await Organization.findById(resolvedOrgId).select(
        'name branding.clinicName planType status phone email'
      );
      if (orgDoc) {
        resolvedOrgName =
          resolvedOrgName || orgDoc.branding?.clinicName || orgDoc.name || '';
        resolvedClinicPlan = orgDoc.planType || orgDoc.status || '';
        if (!resolvedPhone && orgDoc.phone) {
          resolvedPhone = String(orgDoc.phone);
        }
      }
    }

    if (!resolvedPhone && resolvedUserId) {
      const userDoc = await User.findById(resolvedUserId).select('phone');
      if (userDoc?.phone) {
        resolvedPhone = String(userDoc.phone);
      }
    }

    const normalizedType = ALLOWED_TYPES.includes(requestType) ? requestType : 'contact';
    const normalizedSource = ALLOWED_SOURCES.includes(source)
      ? source
      : resolvedOrgId
      ? 'app'
      : 'public_contact';

    const newMessage = new ContactMessage({
      fullName: String(fullName).trim(),
      email: String(email).trim(),
      phone: resolvedPhone,
      subject:
        (subject && String(subject).trim()) ||
        (normalizedType === 'setup_call'
          ? 'Setup Call Request'
          : normalizedType === 'team_chat'
          ? 'Get Started Team Chat'
          : 'General Support'),
      organization: resolvedOrgName,
      organizationId: resolvedOrgId,
      clinicPlan: resolvedClinicPlan,
      submittedById: resolvedUserId,
      submittedByRole: resolvedRole,
      requestType: normalizedType,
      source: normalizedSource,
      preferredDate: preferredDate ? String(preferredDate).trim() : '',
      preferredSlot: preferredSlot ? String(preferredSlot).trim() : '',
      message: String(message).trim(),
    });

    await newMessage.save();

    // Non-blocking email alert & socket emit to SuperAdmin
    sendSupportRequestNotification(newMessage).catch(() => {});
    const io = req.app?.get('io');
    if (io) {
      io.emit('superadmin:new-support-request', {
        _id: newMessage._id,
        requestType: newMessage.requestType,
        organization: newMessage.organization,
        fullName: newMessage.fullName,
      });
    }

    res.status(201).json({
      message: 'Message sent successfully',
      request: newMessage,
    });
  } catch (error) {
    console.error('Contact form submission error:', error);
    res.status(500).json({ message: 'Error sending message', error: error.message });
  }
};

export const getContactMessages = async (req, res) => {
  try {
    const { requestType, status } = req.query;
    const query = {};
    if (requestType && requestType !== 'all' && ALLOWED_TYPES.includes(requestType)) {
      query.requestType = requestType;
    }
    if (status && status !== 'all' && ALLOWED_STATUSES.includes(status)) {
      query.status = status;
    }

    const messages = await ContactMessage.find(query)
      .populate('organizationId', 'name branding.clinicName planType status phone email subdomain')
      .populate('submittedById', 'name email phone role')
      .sort({ createdAt: -1 });
    res.status(200).json(messages);
  } catch (error) {
    console.error('Error fetching contact messages:', error);
    res.status(500).json({ message: 'Error fetching messages', error: error.message });
  }
};

export const getContactSummary = async (req, res) => {
  try {
    const [totalNew, setupCallsNew, teamChatsNew, contactNew, totalAll] = await Promise.all([
      ContactMessage.countDocuments({ status: 'new' }),
      ContactMessage.countDocuments({ status: 'new', requestType: 'setup_call' }),
      ContactMessage.countDocuments({ status: 'new', requestType: 'team_chat' }),
      ContactMessage.countDocuments({ status: 'new', requestType: 'contact' }),
      ContactMessage.countDocuments(),
    ]);

    res.status(200).json({
      totalNew,
      setupCallsNew,
      teamChatsNew,
      contactNew,
      totalAll,
    });
  } catch (error) {
    console.error('Error fetching contact summary:', error);
    res.status(500).json({ message: 'Error fetching contact summary', error: error.message });
  }
};

export const getMyOrganizationMessages = async (req, res) => {
  try {
    const orgId = req.user?.organizationId || req.tenantId;
    const userEmail = req.user?.email;

    const orFilters = [];
    if (orgId) orFilters.push({ organizationId: orgId });
    if (req.user?.id || req.user?._id) orFilters.push({ submittedById: req.user.id || req.user._id });
    if (userEmail) orFilters.push({ email: userEmail });

    if (orFilters.length === 0) {
      return res.status(200).json([]);
    }

    const requests = await ContactMessage.find({
      $or: orFilters,
      source: { $in: ['get_started', 'app'] },
    })
      .sort({ createdAt: -1 })
      .limit(10)
      .select('requestType subject preferredDate preferredSlot message status superAdminNotes repliedMessage repliedAt createdAt');

    res.status(200).json(requests);
  } catch (error) {
    console.error('Error fetching my organization support requests:', error);
    res.status(500).json({ message: 'Error fetching support requests', error: error.message });
  }
};

export const updateMessageStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, superAdminNotes, repliedMessage, sendReplyEmail } = req.body;

    if (status && !ALLOWED_STATUSES.includes(status)) {
      return res.status(400).json({ message: 'Invalid status' });
    }

    const msg = await ContactMessage.findById(id);
    if (!msg) {
      return res.status(404).json({ message: 'Message not found' });
    }

    if (status) msg.status = status;
    if (typeof superAdminNotes === 'string') {
      msg.superAdminNotes = superAdminNotes.trim();
    }
    if (typeof repliedMessage === 'string' && repliedMessage.trim()) {
      msg.repliedMessage = repliedMessage.trim();
      msg.repliedAt = new Date();
      if (!status) msg.status = 'replied';
    }

    await msg.save();

    let emailResult = null;
    if (sendReplyEmail && msg.repliedMessage && msg.email) {
      emailResult = await sendSupportReplyEmail({
        toEmail: msg.email,
        fullName: msg.fullName,
        subject: msg.subject,
        replyText: msg.repliedMessage,
      });
    }

    res.status(200).json({
      message: 'Updated successfully',
      request: msg,
      emailSent: Boolean(emailResult?.sent),
    });
  } catch (error) {
    console.error('Error updating message status:', error);
    res.status(500).json({ message: 'Error updating status' });
  }
};

export const deleteMessage = async (req, res) => {
  try {
    const { id } = req.params;
    await ContactMessage.findByIdAndDelete(id);
    res.status(200).json({ message: 'Message deleted' });
  } catch (error) {
    console.error('Error deleting message:', error);
    res.status(500).json({ message: 'Error deleting message' });
  }
};
