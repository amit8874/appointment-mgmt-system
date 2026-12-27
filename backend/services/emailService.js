import nodemailer from 'nodemailer';
import { escapeHtml } from '../utils/securityHelpers.js';

const getEmailTransportConfig = () => {
    const user = process.env.EMAIL_USER?.trim();
    const pass = process.env.EMAIL_PASS?.trim();
    if (!user || !pass) {
        return null;
    }
    return {
        user,
        transporter: nodemailer.createTransport({
            service: 'gmail',
            auth: { user, pass }
        })
    };
};

const getPlatformNotifyEmail = () =>
    process.env.PLATFORM_NOTIFY_EMAIL?.trim() ||
    process.env.SUPERADMIN_EMAIL?.trim() ||
    process.env.EMAIL_USER?.trim() ||
    '';

const stripHeaderBreaks = (val = '') => String(val ?? '').replace(/[\r\n]+/g, ' ').trim();

const sanitizeHttpUrl = (rawUrl = '') => {
    const trimmed = String(rawUrl ?? '').trim();
    if (/^https?:\/\/[^\s"'<>]+$/i.test(trimmed)) return trimmed;
    return '#';
};

const sanitizeSignatureDataUrl = (rawUrl = '') => {
    const trimmed = String(rawUrl ?? '').trim();
    if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) return trimmed;
    return '';
};

const sanitizeBasicEmailHtml = (html = '') => {
    return String(html ?? '')
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<style[\s\S]*?<\/style>/gi, '')
        .replace(/<(iframe|object|embed|svg|math|form|input|button|meta|link|base)[^>]*>[\s\S]*?<\/\1>/gi, '')
        .replace(/<(iframe|object|embed|svg|math|form|input|button|meta|link|base)[^>]*\/?>/gi, '')
        .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
        .replace(/(href|src)\s*=\s*(?:"\s*(?:javascript|vbscript|data:text\/html)[^"]*"|'\s*(?:javascript|vbscript|data:text\/html)[^']*')/gi, '$1="#"');
};

/**
 * Send an email notification when a new organization (clinic) registers.
 * @param {Object} orgData - The organization data.
 * @param {Object} ownerData - The owner (user) data.
 */
export const sendClinicRegistrationNotification = async (orgData, ownerData) => {
    try {
        const config = getEmailTransportConfig();
        const notifyTo = getPlatformNotifyEmail();
        if (!config || !notifyTo) {
            console.warn('[Email Notification] Skipped clinic registration alert (EMAIL_USER/EMAIL_PASS not configured).');
            return false;
        }

        const safeOrgName = escapeHtml(orgData?.name || 'New Clinic');
        const mailOptions = {
            from: `"Oviaan Platform" <${config.user}>`,
            to: notifyTo,
            subject: `🚀 New Clinic Registration: ${stripHeaderBreaks(orgData?.name || 'New Clinic')}`,
            html: `
                <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; border: 1px solid #eee; border-radius: 10px; overflow: hidden;">
                    <div style="background: #1e293b; padding: 20px; text-align: center; color: white;">
                        <h1 style="margin: 0; font-size: 24px;">New Registration Alert</h1>
                    </div>
                    <div style="padding: 20px;">
                        <p>A new clinic has just registered on <strong>Oviaan Professional</strong>.</p>
                        
                        <div style="background: #f8fafc; padding: 15px; border-radius: 8px; margin-bottom: 20px;">
                            <h3 style="margin-top: 0; color: #1e293b; border-bottom: 2px solid #e2e8f0; padding-bottom: 5px;">Clinic Details</h3>
                            <p style="margin: 5px 0;"><strong>Name:</strong> ${safeOrgName}</p>
                            <p style="margin: 5px 0;"><strong>Email:</strong> ${escapeHtml(orgData?.email || 'N/A')}</p>
                            <p style="margin: 5px 0;"><strong>Phone:</strong> ${escapeHtml(orgData?.phone || 'N/A')}</p>
                            <p style="margin: 5px 0;"><strong>Subdomain:</strong> ${escapeHtml(orgData?.subdomain || 'N/A')}.oviaan.pro</p>
                            <p style="margin: 5px 0;"><strong>Address:</strong> ${escapeHtml(orgData?.address?.street || 'N/A')}, ${escapeHtml(orgData?.address?.city || '')}, ${escapeHtml(orgData?.address?.state || '')}</p>
                        </div>

                        <div style="background: #f8fafc; padding: 15px; border-radius: 8px;">
                            <h3 style="margin-top: 0; color: #1e293b; border-bottom: 2px solid #e2e8f0; padding-bottom: 5px;">Owner Details</h3>
                            <p style="margin: 5px 0;"><strong>Name:</strong> ${escapeHtml(ownerData?.name || 'N/A')}</p>
                            <p style="margin: 5px 0;"><strong>Email:</strong> ${escapeHtml(ownerData?.email || 'N/A')}</p>
                            <p style="margin: 5px 0;"><strong>Account Status:</strong> Pending Verification</p>
                        </div>
                        
                        <p style="margin-top: 20px;">You can now contact them to help with onboarding or follow up on their trial.</p>
                    </div>
                    <div style="background: #f1f5f9; padding: 15px; text-align: center; font-size: 12px; color: #64748b;">
                        Sent automatically by Oviaan System Notification Service.
                    </div>
                </div>
            `
        };

        const info = await config.transporter.sendMail(mailOptions);
        console.log('[Email Notification] Clinic registration email sent:', info.messageId);
        return true;
    } catch (error) {
        console.error('[Email Notification] Error sending registration email:', error);
        return false;
    }
};

/**
 * Send an email notification when a new pharmacy registers.
 * @param {Object} pharmacyData - The pharmacy data.
 */
export const sendPharmacyRegistrationNotification = async (pharmacyData) => {
    try {
        const config = getEmailTransportConfig();
        const notifyTo = getPlatformNotifyEmail();
        if (!config || !notifyTo) {
            console.warn('[Email Notification] Skipped pharmacy registration alert (EMAIL_USER/EMAIL_PASS not configured).');
            return false;
        }

        const mailOptions = {
            from: `"Oviaan Platform" <${config.user}>`,
            to: notifyTo,
            subject: `💊 New Pharmacy Registration: ${stripHeaderBreaks(pharmacyData?.name || 'Pharmacy')}`,
            html: `
                <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; border: 1px solid #eee; border-radius: 10px; overflow: hidden;">
                    <div style="background: #10b981; padding: 20px; text-align: center; color: white;">
                        <h1 style="margin: 0; font-size: 24px;">Pharmacy Registration Alert</h1>
                    </div>
                    <div style="padding: 20px;">
                        <p>A new pharmacy has just requested registration on <strong>Oviaan Professional</strong>.</p>
                        
                        <div style="background: #f8fafc; padding: 15px; border-radius: 8px; margin-bottom: 20px;">
                            <h3 style="margin-top: 0; color: #1e293b; border-bottom: 2px solid #e2e8f0; padding-bottom: 5px;">Pharmacy Details</h3>
                            <p style="margin: 5px 0;"><strong>Name:</strong> ${escapeHtml(pharmacyData?.name || 'N/A')}</p>
                            <p style="margin: 5px 0;"><strong>Email:</strong> ${escapeHtml(pharmacyData?.email || 'N/A')}</p>
                            <p style="margin: 5px 0;"><strong>Phone:</strong> ${escapeHtml(pharmacyData?.phone || 'N/A')}</p>
                            <p style="margin: 5px 0;"><strong>Owner/Contact:</strong> ${escapeHtml(pharmacyData?.ownerName || 'N/A')}</p>
                            <p style="margin: 5px 0;"><strong>Address:</strong> ${escapeHtml(pharmacyData?.address?.street || 'N/A')}, ${escapeHtml(pharmacyData?.address?.city || '')}, ${escapeHtml(pharmacyData?.address?.state || '')}</p>
                        </div>
                        
                        <p style="margin-top: 20px;">Review this request in the Super Admin panel to approve and create their account.</p>
                    </div>
                    <div style="background: #f1f5f9; padding: 15px; text-align: center; font-size: 12px; color: #64748b;">
                        Sent automatically by Oviaan System Notification Service.
                    </div>
                </div>
            `
        };

        const info = await config.transporter.sendMail(mailOptions);
        console.log('[Email Notification] Pharmacy registration email sent:', info.messageId);
        return true;
    } catch (error) {
        console.error('[Email Notification] Error sending pharmacy registration email:', error);
        return false;
    }
};

/**
 * Send a prescription to a patient via email.
 */
export const sendPrescriptionEmail = async (patientEmail, patientName, notes, clinicName, pdfBuffer = null) => {
    try {
        const config = getEmailTransportConfig();
        if (!config) {
            throw new Error('Email service is not configured (EMAIL_USER / EMAIL_PASS missing).');
        }

        const safeClinicHeader = stripHeaderBreaks(clinicName || 'Oviaan Clinic');
        const safeClinicHtml = escapeHtml(clinicName || 'Oviaan Clinic');
        const safePatientHtml = escapeHtml(patientName || 'Patient');
        const safeNotesHtml = escapeHtml(notes || '');

        const mailOptions = {
            from: `"${safeClinicHeader.replace(/"/g, '')}" <${config.user}>`,
            to: patientEmail,
            subject: `📄 Prescription from ${safeClinicHeader}`,
            attachments: pdfBuffer ? [
                {
                    filename: 'Prescription.pdf',
                    content: pdfBuffer
                }
            ] : [],
            html: `
                <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; line-height: 1.6; color: #1e293b; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1);">
                    <div style="background: #4f46e5; padding: 30px; text-align: center; color: white;">
                        <h1 style="margin: 0; font-size: 24px; font-weight: 800; letter-spacing: -0.025em;">Prescription Ready</h1>
                        <p style="margin: 5px 0 0 0; opacity: 0.9; font-size: 14px;">Electronic Medical Record</p>
                    </div>
                    <div style="padding: 30px; background: white;">
                        <p style="font-size: 16px; margin-bottom: 20px;">Dear <strong>${safePatientHtml}</strong>,</p>
                        <p style="font-size: 14px; color: #64748b; margin-bottom: 25px;">Your healthcare provider at <strong>${safeClinicHtml}</strong> has issued a digital prescription for you. Please find the details below:</p>
                        
                        <div style="background: #f8fafc; padding: 25px; border-radius: 12px; border: 1px solid #f1f5f9; margin-bottom: 25px;">
                            <h3 style="margin-top: 0; color: #4f46e5; font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.1em; border-bottom: 1px solid #e2e8f0; padding-bottom: 10px; margin-bottom: 15px;">Prescription Notes</h3>
                            <div style="font-size: 14px; white-space: pre-wrap; color: #334155;">${safeNotesHtml}</div>
                        </div>

                        <p style="font-size: 13px; color: #94a3b8; margin-top: 30px; text-align: center;">This is an automatically generated email. Please do not reply directly to this message.</p>
                    </div>
                    <div style="background: #f1f5f9; padding: 20px; text-align: center; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0;">
                        &copy; ${new Date().getFullYear()} ${safeClinicHtml}. All rights reserved.
                    </div>
                </div>
            `
        };

        const info = await config.transporter.sendMail(mailOptions);
        console.log('[Email Service] Prescription email sent:', info.messageId);
        return true;
    } catch (error) {
        console.error('[Email Service] Error sending prescription email:', error);
        throw error;
    }
};

/**
 * Send a billing invoice to a patient via email.
 */
export const sendInvoiceEmail = async (patientEmail, patientName, billId, amount, clinicName, pdfBuffer = null) => {
    try {
        const config = getEmailTransportConfig();
        if (!config) {
            throw new Error('Email service is not configured (EMAIL_USER / EMAIL_PASS missing).');
        }

        const safeClinicHeader = stripHeaderBreaks(clinicName || 'Oviaan Clinic');
        const safeClinicHtml = escapeHtml(clinicName || 'Oviaan Clinic');
        const safePatientHtml = escapeHtml(patientName || 'Patient');
        const safeBillId = escapeHtml(String(billId || ''));
        const safeAmount = escapeHtml(String(amount ?? '0'));

        const mailOptions = {
            from: `"${safeClinicHeader.replace(/"/g, '')}" <${config.user}>`,
            to: patientEmail,
            subject: `🧾 Invoice #${stripHeaderBreaks(billId)} from ${safeClinicHeader}`,
            attachments: pdfBuffer ? [
                {
                    filename: `Invoice-${stripHeaderBreaks(billId).replace(/[^a-zA-Z0-9_-]/g, '')}.pdf`,
                    content: pdfBuffer
                }
            ] : [],
            html: `
                <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; line-height: 1.6; color: #1e293b; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1);">
                    <div style="background: #10b981; padding: 30px; text-align: center; color: white;">
                        <h1 style="margin: 0; font-size: 24px; font-weight: 800; letter-spacing: -0.025em;">Invoice Generated</h1>
                        <p style="margin: 5px 0 0 0; opacity: 0.9; font-size: 14px;">Billing &amp; Payments</p>
                    </div>
                    <div style="padding: 30px; background: white;">
                        <p style="font-size: 16px; margin-bottom: 20px;">Dear <strong>${safePatientHtml}</strong>,</p>
                        <p style="font-size: 14px; color: #64748b; margin-bottom: 25px;">Your invoice from <strong>${safeClinicHtml}</strong> has been generated. Please find the summary below:</p>
                        
                        <div style="background: #f8fafc; padding: 25px; border-radius: 12px; border: 1px solid #f1f5f9; margin-bottom: 25px;">
                            <h3 style="margin-top: 0; color: #10b981; font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.1em; border-bottom: 1px solid #e2e8f0; padding-bottom: 10px; margin-bottom: 15px;">Invoice Summary</h3>
                            <p style="margin: 5px 0; font-size: 14px;"><strong>Invoice ID:</strong> #${safeBillId}</p>
                            <p style="margin: 5px 0; font-size: 14px;"><strong>Total Amount:</strong> ₹${safeAmount}</p>
                            <p style="margin: 5px 0; font-size: 14px;"><strong>Date:</strong> ${new Date().toLocaleDateString('en-GB')}</p>
                        </div>

                        <p style="font-size: 14px; color: #64748b; margin-bottom: 25px;">The detailed invoice PDF is attached to this email for your records.</p>

                        <p style="font-size: 13px; color: #94a3b8; margin-top: 30px; text-align: center;">This is an automatically generated email. Please do not reply directly to this message.</p>
                    </div>
                    <div style="background: #f1f5f9; padding: 20px; text-align: center; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0;">
                        &copy; ${new Date().getFullYear()} ${safeClinicHtml}. All rights reserved.
                    </div>
                </div>
            `
        };

        const info = await config.transporter.sendMail(mailOptions);
        console.log('[Email Service] Invoice email sent:', info.messageId);
        return true;
    } catch (error) {
        console.error('[Email Service] Error sending invoice email:', error);
        throw error;
    }
};

/**
 * Send daily appointment summary to organization admin via email.
 */
export const sendDailyAppointmentSummaryEmail = async (adminEmail, adminName, clinicName, dateStr, appointmentsCount, appointmentsList = []) => {
    try {
        const config = getEmailTransportConfig();
        if (!config) {
            console.warn('[Email Service] Skipped daily summary email (EMAIL_USER/EMAIL_PASS not configured).');
            return false;
        }

        const safeClinicHtml = escapeHtml(clinicName || 'Oviaan Clinic');
        const safeAdminHtml = escapeHtml(adminName || 'Admin');
        const safeDateHtml = escapeHtml(dateStr || '');

        let tableRows = '';
        if (appointmentsList.length > 0) {
            tableRows = appointmentsList.map((app, index) => `
                <tr style="border-bottom: 1px solid #f1f5f9;">
                    <td style="padding: 12px 10px; font-size: 14px; color: #334155; font-weight: 600;">${index + 1}</td>
                    <td style="padding: 12px 10px; font-size: 14px; color: #334155; font-weight: 600;">${escapeHtml(app.patientName || `${app.firstName || ''} ${app.lastName || ''}`.trim() || 'N/A')}</td>
                    <td style="padding: 12px 10px; font-size: 14px; color: #4f46e5; font-weight: 700;">${escapeHtml(app.time || '')}</td>
                    <td style="padding: 12px 10px; font-size: 14px; color: #64748b;">Dr. ${escapeHtml(app.doctorName || 'N/A')}</td>
                    <td style="padding: 12px 10px; font-size: 14px; color: #64748b;">${escapeHtml(app.patientPhone || 'N/A')}</td>
                </tr>
            `).join('');
        } else {
            tableRows = `
                <tr>
                    <td colspan="5" style="padding: 30px; text-align: center; font-size: 14px; color: #94a3b8; font-style: italic;">
                        No appointments scheduled for today.
                    </td>
                </tr>
            `;
        }

        const mailOptions = {
            from: `"Oviaan Platform" <${config.user}>`,
            to: adminEmail,
            subject: `🗓️ Daily Appointment Summary: ${Number(appointmentsCount) || 0} Appointments Scheduled`,
            html: `
                <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; line-height: 1.6; color: #1e293b; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1);">
                    <div style="background: linear-gradient(135deg, #4f46e5 0%, #3b82f6 100%); padding: 35px 20px; text-align: center; color: white;">
                        <span style="background: rgba(255,255,255,0.2); padding: 6px 16px; border-radius: 20px; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; display: inline-block; margin-bottom: 15px;">Daily Briefing</span>
                        <h1 style="margin: 0; font-size: 24px; font-weight: 800; letter-spacing: -0.025em;">${safeClinicHtml}</h1>
                        <p style="margin: 5px 0 0 0; opacity: 0.9; font-size: 14px; font-weight: 500;">Schedule for ${safeDateHtml}</p>
                    </div>
                    <div style="padding: 30px; background: white;">
                        <p style="font-size: 16px; margin-bottom: 20px; color: #1e293b;">Hello <strong>${safeAdminHtml}</strong>,</p>
                        <p style="font-size: 14px; color: #64748b; margin-bottom: 25px;">Here is the daily overview of your scheduled appointments for today, <strong>${safeDateHtml}</strong>:</p>
                        
                        <div style="background: #f8fafc; padding: 20px; border-radius: 12px; border: 1px solid #f1f5f9; margin-bottom: 25px; text-align: center;">
                            <span style="font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b;">Total Appointments</span>
                            <h2 style="font-size: 36px; font-weight: 900; margin: 5px 0 0 0; color: #4f46e5;">${Number(appointmentsCount) || 0}</h2>
                        </div>

                        <div style="border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; margin-bottom: 25px;">
                            <table style="width: 100%; border-collapse: collapse; text-align: left;">
                                <thead>
                                    <tr style="background: #f8fafc; border-bottom: 1px solid #e2e8f0;">
                                        <th style="padding: 12px 10px; font-size: 11px; font-weight: 800; text-transform: uppercase; color: #64748b; width: 30px;">#</th>
                                        <th style="padding: 12px 10px; font-size: 11px; font-weight: 800; text-transform: uppercase; color: #64748b;">Patient</th>
                                        <th style="padding: 12px 10px; font-size: 11px; font-weight: 800; text-transform: uppercase; color: #64748b; width: 80px;">Time</th>
                                        <th style="padding: 12px 10px; font-size: 11px; font-weight: 800; text-transform: uppercase; color: #64748b;">Doctor</th>
                                        <th style="padding: 12px 10px; font-size: 11px; font-weight: 800; text-transform: uppercase; color: #64748b;">Phone</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${tableRows}
                                </tbody>
                            </table>
                        </div>

                        <p style="font-size: 13px; color: #94a3b8; margin-top: 30px; text-align: center;">This is an automatically generated daily report. Please do not reply directly to this message.</p>
                    </div>
                    <div style="background: #f1f5f9; padding: 20px; text-align: center; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0;">
                        &copy; ${new Date().getFullYear()} ${safeClinicHtml}. Powered by Oviaan. All rights reserved.
                    </div>
                </div>
            `
        };

        const info = await config.transporter.sendMail(mailOptions);
        console.log('[Email Service] Daily Appointment Summary email sent:', info.messageId);
        return true;
    } catch (error) {
        console.error('[Email Service] Error sending daily summary email:', error);
        return false;
    }
};

/**
 * Send a patient clinical/appointment note via email.
 */
export const sendClinicalNoteEmail = async ({
    patientEmail,
    patientName = 'Patient',
    noteTitle = 'Clinical Note',
    noteHtml = '',
    noteText = '',
    doctorName = '',
    clinicName = 'Oviaan Clinic',
    noteDate = '',
    status = 'draft',
    medicalCodes = [],
    signatureSnapshot = null
}) => {
    try {
        const config = getEmailTransportConfig();
        if (!config) {
            throw new Error('Email service is not configured (EMAIL_USER / EMAIL_PASS missing).');
        }

        const safeClinicHeader = stripHeaderBreaks(clinicName || 'Oviaan Clinic');
        const safeClinicHtml = escapeHtml(clinicName || 'Oviaan Clinic');
        const safePatientHtml = escapeHtml(patientName || 'Patient');
        const safeNoteTitle = escapeHtml(noteTitle || 'Clinical Note');
        const safeNoteDate = escapeHtml(noteDate || '');
        const safeDoctorName = escapeHtml(doctorName || '');
        const safeStatus = escapeHtml(String(status || 'draft').toUpperCase());

        const safeCodes = Array.isArray(medicalCodes) && medicalCodes.length > 0
            ? `<div style="margin-top: 16px; padding-top: 14px; border-top: 1px solid #e2e8f0;">
                <p style="margin: 0 0 8px 0; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #5b21b6;">Medical Coding</p>
                <div>${medicalCodes.map(c => `<span style="display:inline-block; background:#ede9fe; color:#5b21b6; padding:4px 10px; border-radius:999px; font-size:12px; font-weight:600; margin:2px 6px 2px 0;">${c.code ? `${escapeHtml(c.code)} — ` : ''}${escapeHtml(c.description || '')}</span>`).join('')}</div>
              </div>`
            : '';

        const renderedBody = (noteHtml && noteHtml.trim())
            ? sanitizeBasicEmailHtml(noteHtml)
            : `<div style="white-space: pre-wrap;">${escapeHtml(noteText || '')}</div>`;

        const safeSigDataUrl = signatureSnapshot?.dataUrl ? sanitizeSignatureDataUrl(signatureSnapshot.dataUrl) : '';
        const sigHtml = signatureSnapshot && (safeSigDataUrl || signatureSnapshot.text)
            ? `<div style="margin-top: 20px; padding: 14px; background: #f3f4f6; border-radius: 10px;">
                <div style="display:inline-block; background:#ffffff; padding:14px 18px; border-radius:10px; border:1px solid #e2e8f0; min-width:200px;">
                    ${safeSigDataUrl
                        ? `<img src="${safeSigDataUrl}" alt="Doctor Signature" style="max-height:60px; max-width:200px; display:block; margin-bottom:8px;" />`
                        : `<div style="font-family: Georgia, serif; font-style: italic; font-size: 24px; color: #1e293b; margin-bottom: 8px;">${escapeHtml(signatureSnapshot.text)}</div>`
                    }
                    <div style="font-size:12px; font-weight:700; color:#1e293b;">Signed by ${escapeHtml(signatureSnapshot.signedByName || doctorName || 'Clinician')}</div>
                    ${signatureSnapshot.signedAt ? `<div style="font-size:11px; color:#64748b;">${escapeHtml(new Date(signatureSnapshot.signedAt).toLocaleString())}</div>` : ''}
                </div>
              </div>`
            : '';

        const mailOptions = {
            from: `"${safeClinicHeader.replace(/"/g, '')}" <${config.user}>`,
            to: patientEmail,
            subject: `Clinical Note: ${stripHeaderBreaks(noteTitle || 'Consultation Note')} - ${safeClinicHeader}`,
            html: `
                <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; line-height: 1.6; color: #1e293b; max-width: 640px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
                    <div style="background: #110a3b; padding: 24px 28px; color: white;">
                        <p style="margin: 0 0 6px 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.12em; color: #c4b5fd;">${safeClinicHtml}</p>
                        <h1 style="margin: 0; font-size: 20px; font-weight: 700;">${safeNoteTitle}</h1>
                        <p style="margin: 6px 0 0 0; font-size: 12px; color: #cbd5e1;">
                            ${safeNoteDate ? `Date: ${safeNoteDate}` : ''}${safeDoctorName ? ` • By ${safeDoctorName}` : ''} • Status: ${safeStatus}
                        </p>
                    </div>
                    <div style="padding: 28px; background: #ffffff;">
                        <p style="font-size: 15px; margin-top: 0;">Dear <strong>${safePatientHtml}</strong>,</p>
                        <p style="font-size: 13px; color: #64748b; margin-bottom: 18px;">Please find the shared consultation note from <strong>${safeClinicHtml}</strong> below:</p>
                        <div style="background: #f8fafc; padding: 20px; border-radius: 12px; border: 1px solid #e2e8f0; font-size: 14px; color: #1e293b;">
                            ${renderedBody}
                            ${safeCodes}
                            ${sigHtml}
                        </div>
                        <p style="font-size: 12px; color: #94a3b8; margin-top: 24px; text-align: center;">This is an automated clinical communication from ${safeClinicHtml}.</p>
                    </div>
                </div>
            `
        };

        const info = await config.transporter.sendMail(mailOptions);
        console.log('[Email Service] Clinical note email sent:', info.messageId);
        return true;
    } catch (error) {
        console.error('[Email Service] Error sending clinical note email:', error);
        throw error;
    }
};

/**
 * Send team invite email containing the clinic staff login URL.
 */
export const sendTeamInviteEmail = async ({ toEmail, clinicName, inviterName, loginUrl }) => {
    try {
        const config = getEmailTransportConfig();
        if (!config) {
            console.log(`[Team Invite Email] Skipped SMTP send (EMAIL_USER/EMAIL_PASS not configured). Target=${toEmail}`);
            return { sent: false, reason: 'EMAIL_NOT_CONFIGURED' };
        }

        const safeClinicHeader = stripHeaderBreaks(clinicName || 'Oviaan Clinic');
        const safeClinic = escapeHtml(clinicName || 'Oviaan Clinic');
        const safeInviter = escapeHtml(inviterName || 'Clinic Admin');
        const safeLoginUrl = sanitizeHttpUrl(loginUrl);
        const safeLoginUrlHtml = escapeHtml(safeLoginUrl);

        const info = await config.transporter.sendMail({
            from: `"${safeClinicHeader.replace(/"/g, '')}" <${config.user}>`,
            to: toEmail,
            subject: `You're invited to join ${safeClinicHeader} on Oviaan`,
            html: `
                <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; line-height: 1.6; color: #1e293b; max-width: 560px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
                    <div style="background: #5B21B6; padding: 24px 28px; color: white;">
                        <p style="margin: 0 0 6px 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.12em; color: #ddd6fe;">Team Invitation</p>
                        <h1 style="margin: 0; font-size: 20px; font-weight: 700;">Join ${safeClinic}</h1>
                    </div>
                    <div style="padding: 28px; background: #ffffff;">
                        <p style="margin-top: 0;">Hi,</p>
                        <p><strong>${safeInviter}</strong> has invited you to collaborate with <strong>${safeClinic}</strong> on Oviaan.</p>
                        <p style="margin: 22px 0;">
                            <a href="${safeLoginUrlHtml}" style="display:inline-block; background:#5B21B6; color:#ffffff; text-decoration:none; font-weight:700; padding:12px 24px; border-radius:10px;">
                                Open Staff Login
                            </a>
                        </p>
                        <p style="font-size: 12px; color: #64748b; word-break: break-all;">Or copy and open this login link: <br/><a href="${safeLoginUrlHtml}" style="color:#5B21B6;">${safeLoginUrlHtml}</a></p>
                    </div>
                </div>
            `,
        });
        console.log('[Email Service] Team invite sent:', info.messageId);
        return { sent: true, messageId: info.messageId };
    } catch (error) {
        console.error('[Email Service] Failed to send team invite email:', error.message);
        return { sent: false, reason: error.message };
    }
};

/**
 * Notify SuperAdmin when a clinic requests a Setup Call or Team Chat from Get Started.
 */
export const sendSupportRequestNotification = async (supportData) => {
    try {
        const config = getEmailTransportConfig();
        const notifyTo = getPlatformNotifyEmail();
        if (!config || !notifyTo) {
            return { sent: false, reason: 'EMAIL_NOT_CONFIGURED' };
        }

        const typeLabel =
            supportData.requestType === 'setup_call'
                ? 'Schedule Setup Call'
                : supportData.requestType === 'team_chat'
                ? 'Chat with Team'
                : 'Contact Inquiry';

        const scheduleInfo =
            supportData.requestType === 'setup_call'
                ? `<p style="margin: 5px 0;"><strong>Preferred Schedule:</strong> ${escapeHtml(supportData.preferredDate || 'Flexible')} ${supportData.preferredSlot ? `(${escapeHtml(supportData.preferredSlot)})` : ''}</p>`
                : '';

        const info = await config.transporter.sendMail({
            from: `"Oviaan Support" <${config.user}>`,
            to: notifyTo,
            subject: `[${typeLabel}] ${stripHeaderBreaks(supportData.organization || supportData.fullName)} — ${stripHeaderBreaks(supportData.subject)}`,
            html: `
                <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #1e293b; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
                    <div style="background: #5B21B6; padding: 18px 24px; color: #fff;">
                        <p style="margin: 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.1em; color: #ddd6fe;">${escapeHtml(typeLabel)}</p>
                        <h2 style="margin: 4px 0 0 0; font-size: 18px;">${escapeHtml(supportData.organization || 'Clinic Support Request')}</h2>
                    </div>
                    <div style="padding: 20px 24px;">
                        <p style="margin: 5px 0;"><strong>Name:</strong> ${escapeHtml(supportData.fullName)} ${supportData.submittedByRole ? `(${escapeHtml(supportData.submittedByRole)})` : ''}</p>
                        <p style="margin: 5px 0;"><strong>Email:</strong> ${escapeHtml(supportData.email)}</p>
                        <p style="margin: 5px 0;"><strong>Phone / WhatsApp:</strong> ${escapeHtml(supportData.phone || 'Not provided')}</p>
                        <p style="margin: 5px 0;"><strong>Plan:</strong> ${escapeHtml(supportData.clinicPlan || 'N/A')}</p>
                        ${scheduleInfo}
                        <div style="margin-top: 14px; padding: 14px; background: #f8fafc; border-radius: 8px; border: 1px solid #e2e8f0;">
                            <p style="margin: 0 0 6px 0; font-weight: 700;">${escapeHtml(supportData.subject)}</p>
                            <p style="margin: 0; white-space: pre-wrap;">${escapeHtml(supportData.message)}</p>
                        </div>
                    </div>
                </div>
            `
        });
        return { sent: true, messageId: info.messageId };
    } catch (error) {
        console.error('[Email Service] Support request notification failed:', error.message);
        return { sent: false, reason: error.message };
    }
};

/**
 * Send SuperAdmin reply to clinic contact/support requester.
 */
export const sendSupportReplyEmail = async ({ toEmail, fullName, subject, replyText }) => {
    try {
        const config = getEmailTransportConfig();
        if (!config || !toEmail || !replyText) {
            return { sent: false, reason: 'EMAIL_NOT_CONFIGURED' };
        }

        const info = await config.transporter.sendMail({
            from: `"Oviaan Support Team" <${config.user}>`,
            to: toEmail,
            subject: `Re: ${stripHeaderBreaks(subject || 'Your Oviaan Support Request')}`,
            html: `
                <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #1e293b; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
                    <div style="background: #5B21B6; padding: 18px 24px; color: #fff;">
                        <h2 style="margin: 0; font-size: 18px;">Oviaan Team Response</h2>
                    </div>
                    <div style="padding: 20px 24px;">
                        <p style="margin-top: 0;">Hi <strong>${escapeHtml(fullName || 'there')}</strong>,</p>
                        <div style="padding: 14px; background: #f8fafc; border-radius: 8px; border: 1px solid #e2e8f0; white-space: pre-wrap;">${escapeHtml(replyText)}</div>
                        <p style="margin-top: 16px; font-size: 12px; color: #64748b;">Thank you for choosing Oviaan.</p>
                    </div>
                </div>
            `
        });
        return { sent: true, messageId: info.messageId };
    } catch (error) {
        console.error('[Email Service] Support reply email failed:', error.message);
        return { sent: false, reason: error.message };
    }
};

/**
 * Send a 6-digit password reset OTP email.
 */
export const sendPasswordResetOtpEmail = async ({ toEmail, userName, otp }) => {
    try {
        const config = getEmailTransportConfig();
        if (!config || !toEmail || !otp) {
            return { sent: false, reason: 'EMAIL_NOT_CONFIGURED' };
        }

        const safeName = escapeHtml(userName || 'User');
        const safeOtp = escapeHtml(String(otp).trim());

        const info = await config.transporter.sendMail({
            from: `"Oviaan Security" <${config.user}>`,
            to: stripHeaderBreaks(toEmail),
            subject: 'Your Oviaan Password Reset OTP (Valid for 5 minutes)',
            html: `
                <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #1e293b; max-width: 560px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
                    <div style="background: #1e3a8a; padding: 18px 24px; color: #ffffff;">
                        <h2 style="margin: 0; font-size: 18px;">Oviaan Password Reset Request</h2>
                    </div>
                    <div style="padding: 24px;">
                        <p style="margin-top: 0;">Hi <strong>${safeName}</strong>,</p>
                        <p>Use the verification code below to reset your Oviaan account password. This OTP is valid for <strong>5 minutes</strong>:</p>
                        <div style="margin: 20px 0; text-align: center;">
                            <span style="display: inline-block; font-size: 28px; font-weight: 800; letter-spacing: 8px; padding: 12px 24px; background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; border-radius: 10px;">
                                ${safeOtp}
                            </span>
                        </div>
                        <p style="font-size: 13px; color: #475569;">If you did not request a password reset, please ignore this email or contact your clinic administrator.</p>
                    </div>
                    <div style="background: #f8fafc; padding: 12px 24px; text-align: center; font-size: 12px; color: #64748b;">
                        Sent automatically by Oviaan Security Service
                    </div>
                </div>
            `
        });
        return { sent: true, messageId: info.messageId };
    } catch (error) {
        console.error('[Email Service] Password reset OTP email failed:', error.message);
        return { sent: false, reason: error.message };
    }
};
