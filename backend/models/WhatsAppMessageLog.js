import mongoose from 'mongoose';

export const WHATSAPP_MESSAGE_RETENTION_SECONDS = 30 * 24 * 60 * 60; // 30 days

const whatsappMessageLogSchema = new mongoose.Schema({
  organizationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Organization',
    required: true,
    index: true,
  },
  patientName: {
    type: String,
    trim: true,
    default: 'Patient',
  },
  patientPhone: {
    type: String,
    trim: true,
    required: true,
  },
  messageCategory: {
    type: String,
    trim: true,
    default: 'other',
    index: true,
  },
  categoryLabel: {
    type: String,
    trim: true,
    default: 'WhatsApp Message',
  },
  messageType: {
    type: String,
    trim: true,
    required: true,
    index: true,
  },
  templateName: {
    type: String,
    trim: true,
    default: '',
  },
  languageCode: {
    type: String,
    trim: true,
    default: 'en',
  },
  templateFormat: {
    type: String,
    default: '',
  },
  templatePreview: {
    type: String,
    required: true,
  },
  templateParams: {
    type: [String],
    default: [],
  },
  hasMedia: {
    type: Boolean,
    default: false,
  },
  mediaType: {
    type: String,
    trim: true,
    default: '',
  },
  mediaFilename: {
    type: String,
    trim: true,
    default: '',
  },
  relatedEntityType: {
    type: String,
    trim: true,
    default: '',
  },
  relatedEntityId: {
    type: mongoose.Schema.Types.ObjectId,
  },
  whatsappMessageId: {
    type: String,
    trim: true,
    default: '',
  },
  sentBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
  sentByName: {
    type: String,
    trim: true,
    default: 'System',
  },
  sentByRole: {
    type: String,
    trim: true,
    default: 'system',
  },
  source: {
    type: String,
    trim: true,
    default: '',
  },
  sentAt: {
    type: Date,
    default: Date.now,
    required: true,
  },
});

whatsappMessageLogSchema.index({ organizationId: 1, sentAt: -1 });
whatsappMessageLogSchema.index({ organizationId: 1, messageCategory: 1, sentAt: -1 });
// MongoDB TTL index: permanently removes logs directly from DB 30 days after sentAt (no Trash)
whatsappMessageLogSchema.index(
  { sentAt: 1 },
  { expireAfterSeconds: WHATSAPP_MESSAGE_RETENTION_SECONDS }
);

const WhatsAppMessageLog = mongoose.model('WhatsAppMessageLog', whatsappMessageLogSchema);

export default WhatsAppMessageLog;
