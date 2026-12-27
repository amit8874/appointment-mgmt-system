import mongoose from 'mongoose';
import Conversation from '../models/Conversation.js';
import Message from '../models/Message.js';
import { createGroqChatCompletion } from '../utils/groqHelper.js';
import { normalizeMobileLast10 } from '../utils/phoneUtils.js';

const CLINIC_STAFF_ROLES = new Set(['superadmin', 'orgadmin', 'admin', 'doctor', 'receptionist']);

const authorizeConversationAccess = async (conversationId, req) => {
  if (!conversationId || !mongoose.Types.ObjectId.isValid(conversationId)) {
    return { allowed: false, status: 400, message: 'Valid conversationId is required' };
  }
  const convo = await Conversation.findById(conversationId);
  if (!convo) {
    return { allowed: false, status: 404, message: 'Conversation not found' };
  }

  const role = String(req.user?.role || '').toLowerCase();
  if (role === 'superadmin') return { allowed: true, convo };

  if (CLINIC_STAFF_ROLES.has(role)) {
    const callerOrg = req.tenantId || req.user?.organizationId?._id || req.user?.organizationId;
    if (!callerOrg || String(convo.organizationId) !== String(callerOrg)) {
      return { allowed: false, status: 403, message: 'Cross-clinic conversation access denied' };
    }
    return { allowed: true, convo };
  }

  if (role === 'patient') {
    const Patient = mongoose.model('Patient');
    const convoPatientId = String(convo.patientId);
    if (convoPatientId === String(req.user._id)) {
      return { allowed: true, convo };
    }
    const userMobile = normalizeMobileLast10(req.user?.mobile || '');
    const patDoc = await Patient.findById(convo.patientId).select('mobile userId').lean().catch(() => null);
    const patMobile = normalizeMobileLast10(patDoc?.mobile || '');
    const ownsPatient = Boolean(
      patDoc &&
      ((patDoc.userId && String(patDoc.userId) === String(req.user._id)) ||
        (userMobile && patMobile && userMobile === patMobile))
    );
    if (ownsPatient) return { allowed: true, convo };
  }

  return { allowed: false, status: 403, message: 'Not authorized to access this conversation' };
};

// For Clinic Admins / Receptionists: Get all active chats
export const getConversations = async (req, res) => {
  try {
    const organizationId = req.tenantId;
    const Patient = mongoose.model('Patient');
    const User = mongoose.model('User');
    
    // 1. Find all conversations for this tenant
    const convos = await Conversation.find({ organizationId }).sort({ lastMessageAt: -1 });
      
    // 2. Perform Just-In-Time (JIT) repair and manually populate
    const repairedConvos = await Promise.all(convos.map(async (convoDoc) => {
      let convo = convoDoc.toObject();
      let potentialId = convo.patientId;
      
      // Attempt to populate normally
      let actualPatient = await Patient.findById(potentialId).select('firstName lastName mobile patientId age gender bloodGroup');
      
      // If direct population failed, start the repair logic
      if (!actualPatient && potentialId) {
        if (mongoose.Types.ObjectId.isValid(potentialId.toString())) {
          // Check if it's a User ID
          const userRecord = await User.findById(potentialId);
          if (userRecord && (userRecord.role === 'patient' || userRecord.role === 'user')) {
            actualPatient = await Patient.findOne({ mobile: userRecord.mobile, organizationId }) || 
                            await Patient.findOne({ mobile: userRecord.mobile });
          }
        } 
        
        // CASE: String ID (e.g. PAT001)
        if (!actualPatient && typeof potentialId === 'string' && potentialId.length > 0) {
          actualPatient = await Patient.findOne({ patientId: potentialId, organizationId }) || 
                          await Patient.findOne({ mobile: potentialId, organizationId }) ||
                          await Patient.findOne({ patientId: potentialId }) || 
                          await Patient.findOne({ mobile: potentialId });
        }
      }

      if (actualPatient) {
        // MERGER LOGIC: Check for existing duplicate convo with this patient
        const duplicateConvo = await Conversation.findOne({ 
          organizationId, 
          patientId: actualPatient._id,
          _id: { $ne: convo._id }
        });

        if (duplicateConvo) {
          console.log(`[Deep Merger] Merging ${convo._id} into ${duplicateConvo._id}`);
          await Message.updateMany({ conversationId: convo._id }, { conversationId: duplicateConvo._id });
          await Conversation.findByIdAndDelete(convo._id);
          return null;
        } else {
          // Fix simple ID mismatch
          if (convo.patientId?.toString() !== actualPatient._id.toString()) {
            await Conversation.findByIdAndUpdate(convo._id, { patientId: actualPatient._id });
          }
          convo.patientId = actualPatient;
          return convo;
        }
      }
      
      convo.patientId = actualPatient; 
      return convo;
    }));

    res.json(repairedConvos.filter(c => c !== null));
  } catch (err) {
    console.error('getConversations Error:', err);
    res.status(500).json({ message: 'Error fetching conversations', error: err.message });
  }
};

// For Patient: Get their specific conversation mapped to their org
export const getPatientConversation = async (req, res) => {
  try {
    let { patientId } = req.params;
    const role = String(req.user?.role || '').toLowerCase();
    const orgId = req.query.organizationId || req.tenantId || req.user?.organizationId;
    const Patient = mongoose.model('Patient');
    const User = mongoose.model('User');

    if (!orgId) return res.status(400).json({ message: 'Organization ID query param required' });

    if (role !== 'superadmin' && CLINIC_STAFF_ROLES.has(role)) {
      const callerOrg = req.tenantId || req.user?.organizationId?._id || req.user?.organizationId;
      if (String(callerOrg) !== String(orgId)) {
        return res.status(403).json({ message: 'Cross-clinic access denied' });
      }
    }

    if (role === 'patient') {
      const userMobile = normalizeMobileLast10(req.user?.mobile || '');
      let ownsRequested = String(patientId) === String(req.user._id);
      if (!ownsRequested && mongoose.Types.ObjectId.isValid(patientId)) {
        const pat = await Patient.findById(patientId).select('mobile userId').lean().catch(() => null);
        const patMobile = normalizeMobileLast10(pat?.mobile || '');
        ownsRequested = Boolean(
          pat && ((pat.userId && String(pat.userId) === String(req.user._id)) || (userMobile && patMobile === userMobile))
        );
      }
      if (!ownsRequested) {
        return res.status(403).json({ message: 'Not authorized to access another patient conversation' });
      }
    }

    // RESOLVE: If patientId is a User ID, resolve it to Patient ID
    if (mongoose.Types.ObjectId.isValid(patientId)) {
       const userRecord = await User.findById(patientId);
       if (userRecord && (userRecord.role === 'patient' || userRecord.role === 'user')) {
          const actualPatient = await Patient.findOne({ mobile: userRecord.mobile, organizationId: orgId }) || 
                            await Patient.findOne({ mobile: userRecord.mobile });
          if (actualPatient) patientId = actualPatient._id;
       }
    }

    const convo = await Conversation.findOne({ patientId, organizationId: orgId });
    res.json(convo || null);
  } catch (err) {
    res.status(500).json({ message: 'Error fetching conversation', error: err.message });
  }
};

// Fetch all messages inside a conversation
export const getMessages = async (req, res) => {
  try {
    const { conversationId } = req.params;
    const { role } = req.query;

    const auth = await authorizeConversationAccess(conversationId, req);
    if (!auth.allowed) {
      return res.status(auth.status).json({ message: auth.message });
    }
    
    const messages = await Message.find({ conversationId }).sort({ createdAt: 1 });
    
    if (role === 'clinic' && CLINIC_STAFF_ROLES.has(String(req.user?.role || '').toLowerCase())) {
       await Conversation.findByIdAndUpdate(conversationId, { unreadCountClinic: 0 });
    } else if (role === 'patient' && req.user?.role === 'patient') {
       await Conversation.findByIdAndUpdate(conversationId, { unreadCountPatient: 0 });
    }
    
    res.json(messages);
  } catch (err) {
    res.status(500).json({ message: 'Error fetching messages', error: err.message });
  }
};

// Send a chat message
export const sendMessage = async (req, res) => {
  try {
    let { conversationId, patientId, organizationId, text, sender, senderName, lastDoctorId, lastDoctorName, messageType, metadata } = req.body;

    if (!text || !String(text).trim()) {
      return res.status(400).json({ message: 'Message text is required' });
    }

    const auth = await authorizeConversationAccess(conversationId, req);
    if (!auth.allowed) {
      return res.status(auth.status).json({ message: auth.message });
    }

    const callerRole = String(req.user?.role || '').toLowerCase();
    const effectiveSender = CLINIC_STAFF_ROLES.has(callerRole) ? 'clinic' : 'patient';
    
    const msg = new Message({ 
      conversationId, 
      sender: effectiveSender, 
      senderName: senderName || req.user?.name || effectiveSender, 
      text: String(text).trim(),
      messageType: messageType || 'text',
      metadata: metadata || null
    });
    await msg.save();
    
    const incObj = effectiveSender === 'clinic' ? { unreadCountPatient: 1 } : { unreadCountClinic: 1 };
    const updatedConvo = await Conversation.findByIdAndUpdate(conversationId, {
      lastMessage: text,
      lastMessageAt: new Date(),
      $inc: incObj
    }, { new: true }).populate('patientId', 'firstName lastName mobile patientId age gender');
    
    // Realtime Broadcasting
    try {
      const io = req.app.get("io");
      if (io && updatedConvo) {
         const orgIdStr = (updatedConvo.organizationId?._id || updatedConvo.organizationId).toString();
         const patIdStr = (updatedConvo.patientId?._id || updatedConvo.patientId).toString();
         io.to(orgIdStr).emit("new-chat-message", { conversation: updatedConvo, message: msg });
         io.to(`patient_${patIdStr}`).emit("new-chat-message", { conversation: updatedConvo, message: msg });
      }
    } catch (sErr) { console.error('Socket error:', sErr); }

    res.json({ message: msg, conversation: updatedConvo });
  } catch (err) {
    res.status(500).json({ message: 'Error sending message', error: err.message });
  }
};

// AI Explainer logic
export const explainWithMaya = async (req, res) => {
  try {
    const { conversationId, messageText, patientName } = req.body;
    if (!conversationId || !messageText) return res.status(400).json({ message: 'Missing parameters' });

    const auth = await authorizeConversationAccess(conversationId, req);
    if (!auth.allowed) {
      return res.status(auth.status).json({ message: auth.message });
    }

    const systemPrompt = `You are Maya, an AI medical interpreter. Explain: "${messageText}" simply to ${patientName}. No medical advice. Reassuring tone. Max 4 sentences.`;
    const response = await createGroqChatCompletion({
      model: "openai/gpt-oss-120b",
      messages: [{ role: "system", content: systemPrompt }, { role: "user", content: "Explain simply." }],
      max_tokens: 250,
      temperature: 0.3,
    });

    const aiText = response.choices[0].message.content;
    const msg = new Message({ conversationId, sender: 'maya_ai', senderName: '✨ Maya AI', text: aiText, isAiExplanation: true });
    await msg.save();
    
    const updatedConvo = await Conversation.findByIdAndUpdate(conversationId, { $inc: { unreadCountPatient: 1 } }, { new: true });
    
    try {
      const io = req.app.get("io");
      if (io && updatedConvo) {
         const patIdStr = (updatedConvo.patientId?._id || updatedConvo.patientId).toString();
         io.to(`patient_${patIdStr}`).emit("new-chat-message", { conversation: updatedConvo, message: msg });
      }
    } catch (sErr) {}

    res.json({ message: msg });
  } catch (err) {
    res.status(500).json({ message: 'Error running Maya explainer', error: err.message });
  }
};
