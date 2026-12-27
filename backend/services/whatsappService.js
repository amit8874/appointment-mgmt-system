import axios from 'axios';
import dotenv from 'dotenv';
import fs from 'fs';
import FormData from 'form-data';
import mongoose from 'mongoose';
import { deductCredits, refundCredits } from './whatsappCreditService.js';

const formatInsufficientCreditsError = (err) => {
  const msg = err?.message || "Insufficient WhatsApp communication credits. Please recharge to continue sending patient messages.";
  const error = new Error(msg);
  error.code = "INSUFFICIENT_WHATSAPP_CREDITS";
  error.responseData = {
    success: false,
    code: "INSUFFICIENT_WHATSAPP_CREDITS",
    message: msg,
  };
  return error;
};

const reserveCreditAtomically = async ({
  organizationId,
  messageType,
  relatedEntityType,
  relatedEntityId,
  createdBy,
  metadata = {},
  description,
  io,
}) => {
  if (!organizationId) {
    throw new Error("organizationId is required when chargeCredit is true");
  }
  try {
    await deductCredits({
      orgId: organizationId,
      credits: 1,
      messageType,
      relatedEntityType,
      relatedEntityId,
      createdBy,
      description: description || `${messageType || 'Patient'} WhatsApp message`,
      metadata: { ...metadata, io },
    });
    return true;
  } catch (err) {
    if (err.code === "INSUFFICIENT_WHATSAPP_CREDITS") {
      throw formatInsufficientCreditsError(err);
    }
    throw err;
  }
};
import WhatsAppMessageLog from '../models/WhatsAppMessageLog.js';
import {
  shouldLogPatientWhatsAppMessage,
  renderPatientWhatsAppTemplate,
} from '../utils/whatsappTemplateRenderer.js';

/**
 * Persists a 30-day expiring template history record for any patient-facing WhatsApp send.
 * Non-blocking so logging errors never interrupt an already-delivered WhatsApp call.
 */
const recordPatientWhatsAppLog = async ({
  organizationId,
  chargeCredit,
  messageType,
  templateName = '',
  languageCode = 'en',
  phone,
  bodyParameters = [],
  messageText = '',
  hasMedia = false,
  mediaType = '',
  mediaFilename = '',
  relatedEntityType = '',
  relatedEntityId,
  whatsappMessageId = '',
  createdBy,
  metadata = {},
}) => {
  try {
    if (!shouldLogPatientWhatsAppMessage({ organizationId, chargeCredit, messageType, templateName })) {
      return null;
    }

    let sentByName = metadata?.sentByName || '';
    let sentByRole = metadata?.sentByRole || '';
    const validCreatedBy =
      createdBy && mongoose.Types.ObjectId.isValid(createdBy) ? createdBy : undefined;

    if (validCreatedBy && (!sentByName || !sentByRole)) {
      const User = mongoose.models.User || mongoose.model('User');
      const actor = await User.findById(validCreatedBy)
        .select('name firstName lastName role')
        .lean()
        .catch(() => null);
      if (actor) {
        sentByName =
          sentByName ||
          actor.name ||
          `${actor.firstName || ''} ${actor.lastName || ''}`.trim() ||
          actor.role ||
          'Staff';
        sentByRole = sentByRole || actor.role || 'staff';
      }
    }

    if (!sentByName) {
      if (metadata?.source === 'appointmentMorningReminderCron' || messageType === 'APPOINTMENT_MORNING_REMINDER') {
        sentByName = 'Auto 8:30 AM Reminder';
        sentByRole = 'cron';
      } else if (!validCreatedBy && String(metadata?.source || '').includes('appointment')) {
        sentByName = 'Clinic / Public Booking';
        sentByRole = 'system';
      } else {
        sentByName = 'Clinic Staff';
        sentByRole = sentByRole || 'system';
      }
    }

    const rendered = renderPatientWhatsAppTemplate({
      messageType,
      templateName,
      bodyParameters,
      messageText,
      hasMedia,
      mediaType,
      mediaFilename,
      metadata,
    });

    return await WhatsAppMessageLog.create({
      organizationId,
      patientName: rendered.patientName,
      patientPhone: String(phone || '').trim(),
      messageCategory: rendered.messageCategory,
      categoryLabel: rendered.categoryLabel,
      messageType: rendered.messageType,
      templateName: templateName || (messageType === 'MANUAL_MESSAGE' ? 'direct_text_message' : ''),
      languageCode: languageCode || 'en',
      templateFormat: rendered.templateFormat,
      templatePreview: rendered.templatePreview,
      templateParams: rendered.templateParams,
      hasMedia: Boolean(hasMedia),
      mediaType: mediaType || '',
      mediaFilename: mediaFilename || '',
      relatedEntityType: relatedEntityType || '',
      relatedEntityId:
        relatedEntityId && mongoose.Types.ObjectId.isValid(relatedEntityId)
          ? relatedEntityId
          : undefined,
      whatsappMessageId: whatsappMessageId || '',
      sentBy: validCreatedBy,
      sentByName,
      sentByRole,
      source: metadata?.source || '',
      sentAt: new Date(),
    });
  } catch (logErr) {
    console.warn('[WhatsApp Message Log] Failed to record message history:', logErr.message);
    return null;
  }
};

dotenv.config();

/**
 * Sanitizes template parameters to comply with Meta WhatsApp API restrictions.
 * - Replaces newlines/tabs with spaces
 * - Limits consecutive spaces to 4
 */
const sanitizeTemplateParam = (val, minLength = 0) => {
  if (val === undefined || val === null) return "N/A";
  let str = val.toString()
    .replace(/[\r\t\n]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (str === "") str = "N/A";

  // Clean duplicate titles like "MR. MR.", "MR MR.", "DR. DR."
  str = str.replace(/\b(MR|MRS|MS|MISS|DR|PROF)\.?(?:\s+|\.+)+(MR|MRS|MS|MISS|DR|PROF)\.?/gi, (match, t1) => {
    const canonical = t1.toUpperCase();
    return canonical.endsWith('.') ? canonical : canonical + '.';
  });
  
  if (minLength > 0 && str.length < minLength) {
    const lower = str.toLowerCase();
    const hasTitle = ['patient', 'dear', 'dr', 'admin', 'mr', 'mrs', 'ms', 'miss', 'prof'].some(t => lower.startsWith(t));
    if (!hasTitle) {
      str = `Patient ${str}`;
    }
    if (str.length < minLength) {
      str = str.padEnd(minLength, ' ');
    }
  }
  return str;
};

/**
 * Sends a WhatsApp message using the Meta WhatsApp Cloud API.
 * 
 * @param {string} phone - Sanitized phone number (e.g., 919876543210)
 * @param {string} message - The text message to send
 * @param {object} options - Credit related options
 * @returns {Promise<object>} - Axios response data
 */
export const sendWhatsAppMessage = async (phone, message, options = {}) => {
  const { 
    organizationId, 
    chargeCredit = false, 
    messageType, 
    relatedEntityType, 
    relatedEntityId, 
    createdBy, 
    metadata = {},
    io 
  } = options;



  const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
  const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID;

  if (!WHATSAPP_TOKEN || !PHONE_NUMBER_ID) {
    throw new Error("WHATSAPP_TOKEN or PHONE_NUMBER_ID is missing in environment variables.");
  }

  // Atomic pre-send credit reservation (prevents concurrent double-spend)
  let creditReserved = false;
  if (chargeCredit) {
    creditReserved = await reserveCreditAtomically({
      organizationId,
      messageType,
      relatedEntityType,
      relatedEntityId,
      createdBy,
      description: `${messageType || 'Patient'} WhatsApp message sent`,
      metadata: { ...metadata, phone },
      io,
    });
  }

  const url = `https://graph.facebook.com/v22.0/${PHONE_NUMBER_ID}/messages`;

  const data = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: phone,
    type: "text",
    text: {
      preview_url: false,
      body: message,
    },
  };

  const config = {
    headers: {
      Authorization: `Bearer ${WHATSAPP_TOKEN}`,
      "Content-Type": "application/json",
    },
  };

  try {
    console.log(`[WhatsApp Service] Sending message to ${phone}...`);
    const response = await axios.post(url, data, config);
    console.log(`[WhatsApp Service] Success:`, response.data);

    const whatsappMessageId = response.data?.messages?.[0]?.id;
    await recordPatientWhatsAppLog({
      organizationId,
      chargeCredit,
      messageType: messageType || 'MANUAL_MESSAGE',
      templateName: '',
      languageCode: 'en',
      phone,
      messageText: message,
      relatedEntityType,
      relatedEntityId,
      whatsappMessageId,
      createdBy,
      metadata,
    });

    return response.data;
  } catch (error) {
    if (creditReserved) {
      await refundCredits({
        orgId: organizationId,
        credits: 1,
        messageType,
        relatedEntityType,
        relatedEntityId,
        createdBy,
        description: `Refund: failed WhatsApp message to ${phone}`,
        metadata: { ...metadata, phone, error: error.message },
      }).catch((rErr) => console.error('[WhatsApp Credit] Refund failed:', rErr.message));
    }
    console.error(`[WhatsApp Service] Error sending message:`, error.response?.data || error.message);
    if (error.code === "INSUFFICIENT_WHATSAPP_CREDITS") {
      throw error;
    }
    throw error;
  }
};

/**
 * Sends a WhatsApp Template message (required for Business-Initiated conversations like OTPs).
 * 
 * @param {string} phone - Sanitized phone number (e.g., 919876543210)
 * @param {string} templateName - Name of the approved template (e.g., 'registration_otp')
 * @param {string} languageCode - Language code (e.g., 'hi' or 'en_US')
 * @param {Array} bodyParameters - Array of values for {{1}}, {{2}}, etc. in body
 * @param {Array} buttonParameters - Array of values for dynamic buttons (index 0)
 * @param {object} options - Credit related options
 * @returns {Promise<object>} - Axios response data
 */
export const sendWhatsAppTemplate = async (phone, templateName, languageCode = 'en', bodyParameters = [], buttonParameters = [], options = {}) => {
  const { 
    organizationId, 
    chargeCredit = false, 
    messageType, 
    relatedEntityType, 
    relatedEntityId, 
    createdBy, 
    metadata = {},
    io 
  } = options;

  const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
  const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID;

  if (!WHATSAPP_TOKEN || !PHONE_NUMBER_ID) {
    throw new Error("WHATSAPP_TOKEN or PHONE_NUMBER_ID is missing in environment variables.");
  }

  // Atomic pre-send credit reservation (unless already reserved by caller fallback)
  let creditReserved = false;
  if (chargeCredit && !options._creditPreReserved) {
    creditReserved = await reserveCreditAtomically({
      organizationId,
      messageType,
      relatedEntityType,
      relatedEntityId,
      createdBy,
      description: `${messageType || 'Template'} WhatsApp message sent`,
      metadata: { ...metadata, templateName, phone },
      io,
    });
  }

  const url = `https://graph.facebook.com/v22.0/${PHONE_NUMBER_ID}/messages`;

  const parameters = bodyParameters.map((val, idx) => ({
    type: "text",
    text: sanitizeTemplateParam(val, (idx === 0 && !templateName.includes('doctor')) ? 13 : 0)
  }));

  const components = [
    {
      type: "body",
      parameters: parameters
    }
  ];

  // Add button parameters if provided (common for URL or Copy-Code buttons)
  if (buttonParameters && buttonParameters.length > 0) {
    components.push({
      type: "button",
      sub_type: "url", // Most common for dynamic OTP links/buttons
      index: "0",
      parameters: buttonParameters.map(val => ({
        type: "text",
        text: sanitizeTemplateParam(val, 1)
      }))
    });
  }

  const data = {
    messaging_product: "whatsapp",
    to: phone,
    type: "template",
    template: {
      name: templateName,
      language: {
        code: languageCode
      },
      components: components
    }
  };

  const config = {
    headers: {
      Authorization: `Bearer ${WHATSAPP_TOKEN}`,
      "Content-Type": "application/json",
    },
  };

  try {
    console.log(`[WhatsApp Service] Using template: '${templateName}' | Language: '${languageCode}'`);
    console.log(`[WhatsApp Service] Sending template '${templateName}' to ${phone}...`);
    const response = await axios.post(url, data, config);
    console.log(`[WhatsApp Service] Template Success:`, response.data);

    const whatsappMessageId = response.data?.messages?.[0]?.id;
    await recordPatientWhatsAppLog({
      organizationId,
      chargeCredit: chargeCredit || Boolean(options._creditPreReserved),
      messageType,
      templateName,
      languageCode,
      phone,
      bodyParameters,
      relatedEntityType,
      relatedEntityId,
      whatsappMessageId,
      createdBy,
      metadata,
    });

    return response.data;
  } catch (error) {
    if (creditReserved) {
      await refundCredits({
        orgId: organizationId,
        credits: 1,
        messageType,
        relatedEntityType,
        relatedEntityId,
        createdBy,
        description: `Refund: failed template ${templateName} to ${phone}`,
        metadata: { ...metadata, templateName, phone, error: error.message },
      }).catch((rErr) => console.error('[WhatsApp Credit] Refund failed:', rErr.message));
    }
    console.error(`[WhatsApp Service] Template Error:`, error.response?.data || error.message);

    if (error.code === "INSUFFICIENT_WHATSAPP_CREDITS") {
      throw error;
    }

    throw error;
  }
};

/**
 * Sends a WhatsApp Media Template message (required for sending PDF/Images as business-initiated messages).
 * 
 * @param {string} phone - Sanitized phone number
 * @param {string} templateName - Name of the approved media template
 * @param {string} mediaUrl - Public URL of the PDF or Image
 * @param {string} mediaType - 'document' or 'image'
 * @param {string} languageCode - Language code (e.g., 'en')
 * @param {Array} bodyParameters - Array of values for body placeholders
 * @param {string} filename - Optional filename for documents
 * @param {object} options - Credit related options
 * @returns {Promise<object>} - Axios response data
 */
export const sendWhatsAppMediaTemplate = async (phone, templateName, mediaUrl, mediaType = 'document', languageCode = 'en', bodyParameters = [], filename = 'Invoice.pdf', options = {}) => {
  const { 
    organizationId, 
    chargeCredit = false, 
    messageType, 
    relatedEntityType, 
    relatedEntityId, 
    createdBy, 
    metadata = {},
    io 
  } = options;

  const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
  const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID;

  if (!WHATSAPP_TOKEN || !PHONE_NUMBER_ID) {
    throw new Error('WHATSAPP_TOKEN or PHONE_NUMBER_ID is missing.');
  }

  // Atomic pre-send credit reservation
  let creditReserved = false;
  if (chargeCredit) {
    creditReserved = await reserveCreditAtomically({
      organizationId,
      messageType,
      relatedEntityType,
      relatedEntityId,
      createdBy,
      description: `${messageType || 'Media'} WhatsApp message sent`,
      metadata: { ...metadata, templateName, phone },
      io,
    });
  }

  const url = `https://graph.facebook.com/v22.0/${PHONE_NUMBER_ID}/messages`;

  const bodyParams = bodyParameters.map((val, idx) => ({
    type: 'text',
    text: sanitizeTemplateParam(val, (idx === 0 && !templateName.includes('doctor')) ? 13 : 0)
  }));

  const data = {
    messaging_product: 'whatsapp',
    to: phone,
    type: 'template',
    template: {
      name: templateName,
      language: {
        code: languageCode
      },
      components: [
        {
          type: 'header',
          parameters: [
            {
              type: mediaType,
              [mediaType]: {
                ...(options.mediaId ? { id: options.mediaId } : { link: mediaUrl }),
                ...(mediaType === 'document' && options.includeFilename ? { filename } : {})
              }
            }
          ]
        },
        {
          type: 'body',
          parameters: bodyParams
        }
      ]
    }
  };

  const config = {
    headers: {
      Authorization: `Bearer ${WHATSAPP_TOKEN}`,
      'Content-Type': 'application/json',
    },
  };

  try {
    console.log(`[WhatsApp Service] Sending media template '${templateName}' (${mediaType}) to ${phone}...`);
    console.log(`[WhatsApp Service] Media URL: ${mediaUrl}`);
    console.log(`[WhatsApp Service] Media Request Body:`, JSON.stringify(data, null, 2));
    
    const response = await axios.post(url, data, config);
    console.log(`[WhatsApp Service] Media Success:`, response.data);

    const whatsappMessageId = response.data?.messages?.[0]?.id;
    await recordPatientWhatsAppLog({
      organizationId,
      chargeCredit,
      messageType,
      templateName,
      languageCode,
      phone,
      bodyParameters,
      hasMedia: true,
      mediaType,
      mediaFilename: filename,
      relatedEntityType,
      relatedEntityId,
      whatsappMessageId,
      createdBy,
      metadata,
    });

    return response.data;
  } catch (error) {
    console.error('[WhatsApp Service] Media Error:', error.response?.data || error.message);

    // Fallback: If template does not support media header component (Error 100), retry as standard template using reserved credit
    const errObj = error.response?.data?.error;
    if (errObj && errObj.code === 100 && (errObj.message?.includes("components'][0]") || errObj.message?.includes("header"))) {
      console.warn(`[WhatsApp Service] Template '${templateName}' does not accept media header component. Retrying as standard template...`);
      try {
        return await sendWhatsAppTemplate(phone, templateName, languageCode, bodyParameters, [], {
          ...options,
          _creditPreReserved: creditReserved,
        });
      } catch (fallbackErr) {
        if (creditReserved) {
          await refundCredits({
            orgId: organizationId,
            credits: 1,
            messageType,
            relatedEntityType,
            relatedEntityId,
            createdBy,
            description: `Refund: failed media fallback ${templateName} to ${phone}`,
            metadata: { ...metadata, templateName, phone, error: fallbackErr.message },
          }).catch((rErr) => console.error('[WhatsApp Credit] Refund failed:', rErr.message));
        }
        throw fallbackErr;
      }
    }

    if (creditReserved) {
      await refundCredits({
        orgId: organizationId,
        credits: 1,
        messageType,
        relatedEntityType,
        relatedEntityId,
        createdBy,
        description: `Refund: failed media template ${templateName} to ${phone}`,
        metadata: { ...metadata, templateName, phone, error: error.message },
      }).catch((rErr) => console.error('[WhatsApp Credit] Refund failed:', rErr.message));
    }

    if (error.code === "INSUFFICIENT_WHATSAPP_CREDITS") {
      throw error;
    }

    throw error;
  }
};

/**
 * Uploads a local file to the WhatsApp Cloud API media endpoint.
 * 
 * @param {string} filePath - Local absolute path to the file
 * @param {string} mimeType - The file's MIME type (e.g., 'application/pdf')
 * @returns {Promise<string>} - The returned mediaId from Meta
 */
export const uploadWhatsAppMediaFromFile = async (filePath, mimeType = "application/pdf") => {
  const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
  const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID;

  if (!WHATSAPP_TOKEN || !PHONE_NUMBER_ID) {
    throw new Error("WHATSAPP_TOKEN or PHONE_NUMBER_ID is missing.");
  }

  if (!fs.existsSync(filePath)) {
    throw new Error(`File not found at path: ${filePath}`);
  }

  const url = `https://graph.facebook.com/v22.0/${PHONE_NUMBER_ID}/media`;

  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('file', fs.createReadStream(filePath));
  form.append('type', mimeType);

  try {
    const response = await axios.post(url, form, {
      headers: {
        ...form.getHeaders(),
        Authorization: `Bearer ${WHATSAPP_TOKEN}`,
      },
    });

    const mediaId = response.data.id;
    console.log(`[WhatsApp Media Upload] Success mediaId: ${mediaId}`);
    return mediaId;
  } catch (error) {
    console.error(`[WhatsApp Media Upload] Error:`, error.response?.data || error.message);
    throw error;
  }
};

