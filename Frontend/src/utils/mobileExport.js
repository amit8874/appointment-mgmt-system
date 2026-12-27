import { Capacitor } from '@capacitor/core';
import { toast } from 'react-toastify';

export const isNativePlatform = () => {
  try {
    return typeof Capacitor?.isNativePlatform === 'function' && Capacitor.isNativePlatform();
  } catch {
    return false;
  }
};

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/**
 * Saves or shares a generated binary file across desktop browsers, mobile browsers,
 * and Android/iOS Capacitor WebViews.
 */
export const exportFileSafely = async ({ bytes, mimeType, filename }) => {
  const blob =
    bytes instanceof Blob ? bytes : new Blob([bytes], { type: mimeType || 'application/octet-stream' });

  if (isNativePlatform() && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([blob], filename, { type: blob.type });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: filename,
        });
        return true;
      }
    } catch (err) {
      if (err?.name === 'AbortError') return false;
    }
  }

  try {
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    }, 1500);
    return true;
  } catch {
    toast.error(`Unable to export ${filename} on this device.`);
    return false;
  }
};

/**
 * Generates and prints/shares a patient summary report without crashing when
 * window.open() is blocked by mobile WebViews or popup blockers.
 */
export const openPrintablePatientReport = async (patient) => {
  if (!patient) return;

  const phone =
    patient.mobile || patient.phone || patient.contactNumber || patient.contact || 'N/A';
  const patientName = patient.name || patient.fullName || 'Patient';
  const patientId = patient.patientId || patient.id || '-';
  const paidAmount = Number(patient.paidAmount || 0);
  const pendingAmount = Number(patient.pendingAmount || 0);
  const paymentStatus = patient.paymentStatus || 'N/A';
  const generatedAt = new Date().toLocaleString();

  const html = `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Patient Report - ${escapeHtml(patientName)}</title>
    <style>
      body { font-family: Arial, sans-serif; padding: 24px; color: #111827; }
      h1 { color: #1e1b4b; margin: 0 0 6px; }
      table { width: 100%; border-collapse: collapse; margin-top: 20px; }
      td { padding: 10px 12px; border-bottom: 1px solid #e5e7eb; font-size: 14px; }
      td:first-child { font-weight: bold; width: 40%; color: #374151; }
      .header { background: #f5f3ff; border-radius: 12px; padding: 18px 20px; margin-bottom: 18px; }
      .meta { margin: 0; font-size: 12px; color: #6b7280; }
    </style>
  </head>
  <body>
    <div class="header">
      <h1>Patient Report</h1>
      <p class="meta">Generated: ${escapeHtml(generatedAt)}</p>
    </div>
    <table>
      <tr><td>Patient Name:</td><td>${escapeHtml(patientName)}</td></tr>
      <tr><td>Patient ID:</td><td>${escapeHtml(patientId)}</td></tr>
      <tr><td>Phone:</td><td>${escapeHtml(phone)}</td></tr>
      <tr><td>Email:</td><td>${escapeHtml(patient.email || 'N/A')}</td></tr>
      <tr><td>Payment Status:</td><td>${escapeHtml(paymentStatus)}</td></tr>
      <tr><td>Paid Amount:</td><td>&#8377;${paidAmount}</td></tr>
      <tr><td>Pending Amount:</td><td>&#8377;${pendingAmount}</td></tr>
    </table>
    <script>window.print && window.print();</script>
  </body>
</html>`;

  if (!isNativePlatform()) {
    const reportWindow = window.open('', '_blank');
    if (reportWindow) {
      reportWindow.document.open();
      reportWindow.document.write(html);
      reportWindow.document.close();
      return;
    }
  }

  // Fallback for Android WebView or blocked popups: native Share sheet -> hidden print frame -> download
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: `Patient Report - ${patientName}`,
        text: [
          `Patient Report (${generatedAt})`,
          `Name: ${patientName}`,
          `ID: ${patientId}`,
          `Phone: ${phone}`,
          `Email: ${patient.email || 'N/A'}`,
          `Payment: ${paymentStatus} | Paid: Rs.${paidAmount} | Pending: Rs.${pendingAmount}`,
        ].join('\n'),
      });
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }

  try {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(html.replace('<script>window.print && window.print();</script>', ''));
      doc.close();
      setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } catch {
          exportFileSafely({
            bytes: html,
            mimeType: 'text/html;charset=utf-8',
            filename: `Patient_Report_${String(patientId).replace(/[^a-zA-Z0-9_-]/g, '') || 'summary'}.html`,
          });
        } finally {
          setTimeout(() => iframe.remove(), 2000);
        }
      }, 250);
    }
  } catch {
    toast.info('Report summary prepared.');
  }
};
