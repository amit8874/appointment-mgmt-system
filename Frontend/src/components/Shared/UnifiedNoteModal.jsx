import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  Minus,
  Maximize2,
  Minimize2,
  Calendar as CalendarIcon,
  ChevronDown,
  ChevronUp,
  History,
  MoreVertical,
  Share2,
  Printer,
  Copy,
  Trash2,
  Plus,
  Undo2,
  Redo2,
  AlignLeft,
  AlignCenter,
  AlignRight,
  List,
  ListOrdered,
  Table as TableIcon,
  Image as ImageIcon,
  Link2,
  FileText,
  Paperclip,
  Tag as TagIcon,
  Mic,
  MicOff,
  Sparkles,
  Search,
  Mail,
  MessageSquare,
  Loader2,
  GripVertical,
  Send,
  Stethoscope,
  Clock,
  RotateCcw,
  PenTool,
  Eye,
  Edit2,
  Upload,
  Check,
  Highlighter,
} from 'lucide-react';
import { toast } from 'react-toastify';
import api, { clinicalNoteApi, patientNoteApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import DateInput from '../common/DateInput';
import { formatDateToYMD, getLocalTodayYMD } from '../../utils/dateUtils';
import {
  escapeHtml,
  sanitizeRichHtml,
  sanitizeSafeUrl,
  extractPlainTextFromHtml,
} from '../../utils/htmlSanitizer';

export const QUICK_NOTE_SUGGESTIONS = [
  { label: "Patient didn't pick call", title: 'Call Not Answered', noteType: 'follow_up', priority: 'medium' },
  { label: 'Next appointment scheduled', title: 'Next Appointment', noteType: 'appointment', priority: 'medium' },
  { label: 'Callback requested by patient', title: 'Callback Requested', noteType: 'follow_up', priority: 'high' },
  { label: 'Follow-up required', title: 'Follow-up Note', noteType: 'follow_up', priority: 'medium' },
  { label: 'Reports pending / awaited', title: 'Reports Pending', noteType: 'observation', priority: 'medium' },
  { label: 'Patient requested reschedule', title: 'Reschedule Request', noteType: 'appointment', priority: 'medium' },
  { label: 'Phone switched off / unreachable', title: 'Phone Unreachable', noteType: 'follow_up', priority: 'medium' },
  { label: 'Treatment & instructions explained', title: 'Treatment Advice', noteType: 'treatment', priority: 'low' },
];

const CLINICAL_TEMPLATES = [
  {
    name: 'SOAP Note',
    html: `<p><strong>Subjective:</strong> </p><p><strong>Objective:</strong> </p><p><strong>Assessment:</strong> </p><p><strong>Plan:</strong> </p>`,
  },
  {
    name: 'Clinical Vitals & Findings Table',
    html: `<table class="unm-table"><thead><tr><th>Parameter</th><th>Observation / Value</th><th>Remarks</th></tr></thead><tbody><tr><td>Chief Complaint</td><td></td><td></td></tr><tr><td>Examination</td><td></td><td></td></tr><tr><td>Plan / Advice</td><td></td><td></td></tr></tbody></table><p></p>`,
  },
  {
    name: 'Follow-Up Summary',
    html: `<p><strong>Follow-up Summary:</strong></p><ul><li>Progress since last visit: </li><li>Current medications / adherence: </li><li>Next steps: </li></ul>`,
  },
];

const TEXT_COLORS = ['#1e293b', '#5b21b6', '#2563eb', '#059669', '#d97706', '#dc2626'];
const HIGHLIGHT_COLORS = ['transparent', '#fef08a', '#ddd6fe', '#bbf7d0', '#fed7aa', '#fecdd3'];

const stripHtml = (html = '') => extractPlainTextFromHtml(html);

const plainTextToHtml = (text = '') => {
  if (!text) return '';
  if (/<[a-z][\s\S]*>/i.test(text)) return sanitizeRichHtml(text);
  return text
    .split('\n')
    .map((line) => `<p>${escapeHtml(line) || '<br/>'}</p>`)
    .join('');
};

const getInitials = (name = '') => {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'PT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

const formatDateTimePill = (isoOrDate) => {
  const d = isoOrDate ? new Date(isoOrDate) : new Date();
  if (Number.isNaN(d.getTime())) return 'Today';
  const day = d.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' });
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${day} • ${time}`;
};

const formatFullNoteDate = (isoOrDate) => {
  const d = isoOrDate ? new Date(isoOrDate) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  const day = d.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const time = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  return `${day} • ${time}`;
};

const formatShortSigDate = (isoOrDate) => {
  const d = isoOrDate ? new Date(isoOrDate) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  const datePart = d.toLocaleDateString('en-GB');
  const timePart = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  return `${datePart} ${timePart}`;
};

const toDateInput = (d) => {
  if (!d) return getLocalTodayYMD();
  return formatDateToYMD(d) || getLocalTodayYMD();
};

const toTimeInput = (d) => {
  const dateObj = d ? new Date(d) : new Date();
  if (Number.isNaN(dateObj.getTime())) return '09:00';
  return `${String(dateObj.getHours()).padStart(2, '0')}:${String(dateObj.getMinutes()).padStart(2, '0')}`;
};

const renderTextSignatureToDataUrl = (text, font = "'Brush Script MT', 'Segoe Script', cursive") => {
  if (!text || !text.trim()) return '';
  const canvas = document.createElement('canvas');
  canvas.width = 460;
  canvas.height = 130;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#0f172a';
  ctx.font = `44px ${font}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(text.trim(), 18, 68);
  return canvas.toDataURL('image/png');
};

/**
 * Displays the doctor's signature block inside notes (matching Carepatron signed card)
 */
export const NoteSignatureBox = ({ signature, fallbackName = '', onRemove = null }) => {
  if (!signature || (!signature.dataUrl && !signature.text)) return null;
  const signedBy = signature.signedByName || fallbackName || 'Clinician';
  const signedTime = formatShortSigDate(signature.signedAt);

  return (
    <div className="mt-4 bg-slate-100/80 rounded-xl p-3">
      <div className="bg-white border border-slate-200/90 rounded-xl px-5 py-4 flex items-start justify-between gap-4 min-w-[230px] max-w-full shadow-xs">
        <div>
          {signature.dataUrl ? (
            <img
              src={signature.dataUrl}
              alt={`Signature of ${signedBy}`}
              className="max-h-16 max-w-[220px] object-contain mb-3"
            />
          ) : (
            <div
              className="text-3xl text-slate-900 mb-3 leading-none"
              style={{ fontFamily: "'Brush Script MT', 'Segoe Script', cursive" }}
            >
              {signature.text}
            </div>
          )}
          <div className="text-xs font-semibold text-slate-800">Signed by {signedBy}</div>
          {signedTime && <div className="text-[11px] text-slate-500 mt-0.5">{signedTime}</div>}
        </div>
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 bg-rose-50/80 hover:bg-rose-100 border border-rose-200/80 transition-colors shrink-0 cursor-pointer"
            title="Remove signature from this note"
          >
            <Trash2 size={13} />
            <span>Remove</span>
          </button>
        )}
      </div>
    </div>
  );
};

/**
 * Shared WhatsApp (Bulk Broadcast Template) + Email Share Modal
 */
export const NoteShareDialog = ({
  isOpen,
  onClose,
  note,
  patient = null,
  clinicName = 'Oviaan Clinic',
}) => {
  const [shareChannel, setShareChannel] = useState('whatsapp');
  const [sharePhone, setSharePhone] = useState('');
  const [shareEmail, setShareEmail] = useState('');
  const [shareMessage, setShareMessage] = useState('');
  const [isSharing, setIsSharing] = useState(false);

  const patientName =
    patient?.fullName ||
    `${patient?.firstName || ''} ${patient?.lastName || ''}`.trim() ||
    patient?.name ||
    note?.patientName ||
    'Patient';

  useEffect(() => {
    if (!isOpen || !note) return;
    const plain = note.note || stripHtml(note.contentHtml || '');
    const msg = `${note.title || 'Consultation Note'}: ${plain || 'Please contact clinic for details.'}`;
    setSharePhone(patient?.mobile || patient?.phone || note?.patientPhone || '');
    setShareEmail(patient?.email || note?.patientId?.email || '');
    setShareMessage(msg);
    setShareChannel('whatsapp');
  }, [isOpen, note, patient]);

  if (!isOpen || !note) return null;

  const handleSend = async () => {
    if (shareChannel === 'whatsapp') {
      if (!sharePhone.trim()) {
        toast.warning('Please enter patient WhatsApp / phone number');
        return;
      }
      if (!shareMessage.trim()) {
        toast.warning('Please enter message text');
        return;
      }
      setIsSharing(true);
      try {
        await clinicalNoteApi.shareWhatsApp({
          phone: sharePhone.trim(),
          patientName,
          messageText: shareMessage.replace(/[\r\n\t]+/g, ' ').trim(),
          clinicName,
        });
        toast.success('Note sent on WhatsApp using Bulk Broadcast Template!');
        onClose();
      } catch (err) {
        toast.error(err?.response?.data?.message || 'Failed to send WhatsApp message');
      } finally {
        setIsSharing(false);
      }
    } else {
      if (!shareEmail.trim()) {
        toast.warning('Please enter patient email address');
        return;
      }
      setIsSharing(true);
      try {
        await clinicalNoteApi.shareEmail({
          email: shareEmail.trim(),
          patientName,
          title: note.title || 'Clinical Note',
          contentHtml: note.contentHtml || '',
          note: shareMessage || note.note || '',
          noteDate: formatFullNoteDate(note.noteDateTime || note.createdAt),
          status: note.status || 'draft',
          medicalCodes: note.medicalCodes || [],
          signatureSnapshot: note.signatureSnapshot || null,
        });
        toast.success('Clinical note shared via Email!');
        onClose();
      } catch (err) {
        toast.error(err?.response?.data?.message || 'Failed to send email');
      } finally {
        setIsSharing(false);
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-[10070] flex items-center justify-center p-4 bg-black/50 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
      >
        <div className="bg-[#110a3b] text-white px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Share2 size={16} className="text-purple-300" />
            <span className="text-sm font-bold">Share Note with {patientName}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-300 hover:text-white rounded cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setShareChannel('whatsapp')}
              className={`py-2.5 px-3 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                shareChannel === 'whatsapp'
                  ? 'bg-emerald-50 border-emerald-500 text-emerald-800 shadow-sm'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <MessageSquare size={15} />
              <span>WhatsApp</span>
            </button>
            <button
              type="button"
              onClick={() => setShareChannel('email')}
              className={`py-2.5 px-3 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                shareChannel === 'email'
                  ? 'bg-purple-50 border-[#5B21B6] text-[#5B21B6] shadow-sm'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Mail size={15} />
              <span>Email</span>
            </button>
          </div>

          {shareChannel === 'whatsapp' ? (
            <div className="space-y-3">
              <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl text-xs text-emerald-900">
                <div className="font-bold mb-1">Bulk Sending Template: clinic_broadcast_notification</div>
                <div className="italic opacity-90">
                  "Hello <strong>{patientName}</strong>, here is an update from the doctor:{' '}
                  <strong>{shareMessage || '...'}</strong> Thank you, <strong>{clinicName}</strong> team."
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">WhatsApp Phone Number</label>
                <input
                  type="text"
                  value={sharePhone}
                  onChange={(e) => setSharePhone(e.target.value)}
                  placeholder="e.g. 9876543210"
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Message Content (Variable 2)</label>
                <textarea
                  rows={4}
                  value={shareMessage}
                  onChange={(e) => setShareMessage(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl outline-none focus:border-emerald-500 resize-none"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Patient Email Address</label>
                <input
                  type="email"
                  value={shareEmail}
                  onChange={(e) => setShareEmail(e.target.value)}
                  placeholder="patient@example.com"
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl outline-none focus:border-purple-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Email Summary / Note Preview</label>
                <textarea
                  rows={4}
                  value={shareMessage}
                  onChange={(e) => setShareMessage(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl outline-none focus:border-purple-500 resize-none"
                />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isSharing}
              onClick={handleSend}
              className={`px-4 py-2 text-xs sm:text-sm font-bold text-white rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                shareChannel === 'whatsapp' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-[#5B21B6] hover:bg-[#4C1D95]'
              }`}
            >
              {isSharing ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              <span>{shareChannel === 'whatsapp' ? 'Send WhatsApp' : 'Send Email'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * Full Large Read-Only Note Viewer Modal
 */
export const NoteViewerModal = ({
  isOpen,
  onClose,
  note,
  patient = null,
  onEdit = null,
  onSend = null,
}) => {
  if (!isOpen || !note) return null;

  const authorName =
    note.doctorName ||
    note.doctorId?.name ||
    note.createdBy?.name ||
    `${note.createdBy?.firstName || ''} ${note.createdBy?.lastName || ''}`.trim() ||
    note.signedByName ||
    'Staff';

  const patientName =
    patient?.fullName ||
    `${patient?.firstName || ''} ${patient?.lastName || ''}`.trim() ||
    note.patientName ||
    'Patient';

  return (
    <div
      className="fixed inset-0 z-[10065] flex items-center justify-center p-3 sm:p-6 bg-slate-900/50 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full sm:w-[54vw] min-w-[320px] max-w-[960px] max-h-[90vh] rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
      >
        <div className="bg-[#110a3b] text-white px-5 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-7 h-7 rounded-full bg-[#FDE2C8] text-[#6B3F1D] text-xs font-bold flex items-center justify-center shrink-0">
              {getInitials(patientName)}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">
                {patientName} — {note.title || (note.noteScope === 'patient' || note.noteCategory === 'patient' ? 'Patient Note' : 'Clinical Note')}
              </div>
              <div className="text-[11px] text-slate-300">
                {formatFullNoteDate(note.noteDateTime || note.createdAt)}
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded text-[11px] font-semibold shrink-0 ${
                note.status === 'signed'
                  ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                  : 'bg-[#F5E6D3] text-[#7C4A21]'
              }`}
            >
              {note.status === 'signed' ? 'Signed' : 'Draft'}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-5 text-base text-slate-800 leading-relaxed">
          <h2 className="text-2xl font-bold text-slate-900">{note.title || 'Untitled note'}</h2>

          {note.contentHtml ? (
            <div
              className="prose prose-slate max-w-none text-base [&_table]:w-full [&_table]:border-collapse [&_th]:bg-slate-200 [&_th]:border [&_th]:border-slate-300 [&_th]:p-2.5 [&_td]:border [&_td]:border-slate-300 [&_td]:p-2.5"
              dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(note.contentHtml) }}
            />
          ) : (
            <p className="whitespace-pre-wrap text-base text-slate-800">{note.note}</p>
          )}

          {Array.isArray(note.medicalCodes) && note.medicalCodes.length > 0 && (
            <div className="pt-3 border-t border-slate-100">
              <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Medical Coding</div>
              <div className="flex flex-wrap gap-2">
                {note.medicalCodes.map((c, idx) => (
                  <span
                    key={idx}
                    className="px-2.5 py-1 rounded-lg bg-purple-50 text-purple-900 border border-purple-200 text-xs font-semibold"
                  >
                    {c.code} — {c.description}
                  </span>
                ))}
              </div>
            </div>
          )}

          <NoteSignatureBox signature={note.signatureSnapshot} fallbackName={note.signedByName || authorName} />

          <div className="pt-3 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between">
            <span>By {authorName}</span>
            {note.followUpRequired && note.followUpDate && (
              <span className="text-amber-700 font-semibold">
                Follow-up: {new Date(note.followUpDate).toLocaleDateString('en-GB')}
              </span>
            )}
          </div>
        </div>

        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
          {onSend && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onSend(note);
              }}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Send size={13} /> Send
            </button>
          )}
          {onEdit && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit(note);
              }}
              className="px-4 py-2 bg-[#5B21B6] hover:bg-[#4C1D95] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Edit2 size={13} /> Edit Note
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 rounded-xl text-xs font-bold cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

/**
 * Large, Readable Note Display Card used in Appointments & Clinical Notes (matching Image 2)
 */
export const ClinicalNoteRichCard = ({
  note,
  onView,
  onEdit,
  onSend,
  onDelete,
  canSeeInternal = true,
}) => {
  const [expanded, setExpanded] = useState(false);

  const authorName =
    note.doctorName ||
    note.doctorId?.name ||
    note.createdBy?.name ||
    `${note.createdBy?.firstName || ''} ${note.createdBy?.lastName || ''}`.trim() ||
    note.signedByName ||
    (note.createdByRole ? note.createdByRole.charAt(0).toUpperCase() + note.createdByRole.slice(1) : 'Staff');

  const plainText = note.note || stripHtml(note.contentHtml || '');
  const isLong = plainText.length > 260;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm hover:shadow-md transition-all space-y-4">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-purple-50 border border-purple-100 text-[#5B21B6] flex items-center justify-center shrink-0 mt-0.5">
            <FileText size={18} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="text-base sm:text-lg font-bold text-slate-900">
                {note.title || 'Untitled note'}
              </h4>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wide border ${
                  note.status === 'signed'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {note.status === 'signed' ? 'Signed' : 'Draft'}
              </span>
              {note.noteType && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 capitalize">
                  {note.noteType.replace('_', ' ')}
                </span>
              )}
              {(note.noteScope === 'patient' || note.noteCategory === 'patient') && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
                  Patient Note
                </span>
              )}
              {note.priority === 'high' || note.priority === 'urgent' ? (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase bg-rose-50 text-rose-700 border border-rose-200">
                  {note.priority}
                </span>
              ) : null}
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              {formatFullNoteDate(note.noteDateTime || note.createdAt)}
            </p>
          </div>
        </div>

        {/* Action Buttons: View, Edit, Send, Delete */}
        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
          {onView && (
            <button
              type="button"
              onClick={() => onView(note)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
              title="View full note"
            >
              <Eye size={13} />
              <span>View</span>
            </button>
          )}
          {onEdit && (
            <button
              type="button"
              onClick={() => onEdit(note)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-purple-200 bg-purple-50 hover:bg-purple-100 text-[#5B21B6] text-xs font-semibold transition-colors cursor-pointer"
              title="Edit note"
            >
              <Edit2 size={13} />
              <span>Edit</span>
            </button>
          )}
          {onSend && (
            <button
              type="button"
              onClick={() => onSend(note)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold transition-colors cursor-pointer"
              title="Send via WhatsApp or Email"
            >
              <Send size={13} />
              <span>Send</span>
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={() => onDelete(note._id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition-colors cursor-pointer"
              title="Delete note"
            >
              <Trash2 size={13} />
              <span>Delete</span>
            </button>
          )}
        </div>
      </div>

      {/* Note Body (Bigger, Readable) */}
      <div className="space-y-3">
        {note.contentHtml ? (
          <div
            className={`text-sm sm:text-base text-slate-800 leading-relaxed [&_table]:w-full [&_table]:border-collapse [&_th]:bg-slate-100 [&_th]:border [&_th]:border-slate-300 [&_th]:p-2 [&_td]:border [&_td]:border-slate-300 [&_td]:p-2 ${
              !expanded && isLong ? 'line-clamp-5 overflow-hidden' : ''
            }`}
            dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(note.contentHtml) }}
          />
        ) : (
          <p
            className={`text-sm sm:text-base text-slate-800 whitespace-pre-wrap leading-relaxed ${
              !expanded && isLong ? 'line-clamp-5' : ''
            }`}
          >
            {plainText}
          </p>
        )}

        {canSeeInternal && note.privateNote && (
          <div className="bg-amber-50/50 border border-amber-200/70 rounded-xl p-3 text-sm text-slate-700 italic">
            <span className="font-bold text-amber-800 not-italic text-xs uppercase tracking-wider block mb-1">
              Internal Observation
            </span>
            {note.privateNote}
          </div>
        )}

        {Array.isArray(note.medicalCodes) && note.medicalCodes.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {note.medicalCodes.map((c, idx) => (
              <span
                key={idx}
                className="px-2.5 py-0.5 rounded-md bg-purple-50 text-purple-800 border border-purple-200 text-xs font-semibold"
              >
                {c.code} — {c.description}
              </span>
            ))}
          </div>
        )}

        {/* Signature Card matching Image 2 */}
        <NoteSignatureBox
          signature={note.signatureSnapshot}
          fallbackName={note.signedByName || authorName}
        />

        {isLong && (
          <div className="flex justify-center pt-1">
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-[#5B21B6] hover:underline cursor-pointer"
            >
              <span>{expanded ? 'Show less' : 'See more'}</span>
              {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          </div>
        )}
      </div>

      {/* Footer matching Image 2 ("By Amit maurya") */}
      <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-slate-500">
        <span>By {authorName}</span>
        <div className="flex items-center gap-3 flex-wrap">
          {note.followUpRequired && note.followUpDate && (
            <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 text-xs font-semibold">
              Follow-up: {new Date(note.followUpDate).toLocaleDateString('en-GB')}
            </span>
          )}
          {Array.isArray(note.tags) && note.tags.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {note.tags.map((tag, i) => (
                <span key={i} className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-[11px]">
                  #{tag}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/**
 * Edit Signature Modal (Type / Draw / Upload) matching Image 1
 */
const EditSignatureModal = ({
  isOpen,
  onClose,
  signerName = 'Clinician',
  initialSignature = null,
  onSaveSignature,
  onRemoveSignature,
}) => {
  const [sigTab, setSigTab] = useState('draw'); // 'type' | 'draw' | 'upload'
  const [typedText, setTypedText] = useState('');
  const [drawnDataUrl, setDrawnDataUrl] = useState('');
  const [uploadedDataUrl, setUploadedDataUrl] = useState('');
  const [savingSig, setSavingSig] = useState(false);

  const canvasRef = useRef(null);
  const uploadInputRef = useRef(null);
  const isDrawingRef = useRef(false);
  const hasStrokeRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    const mode = initialSignature?.mode || 'draw';
    setSigTab(mode);
    setTypedText(initialSignature?.text || '');
    setUploadedDataUrl(mode === 'upload' ? initialSignature?.dataUrl || '' : '');
    setDrawnDataUrl(mode === 'draw' ? initialSignature?.dataUrl || '' : '');
    hasStrokeRef.current = Boolean(mode === 'draw' && initialSignature?.dataUrl);

    requestAnimationFrame(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (mode === 'draw' && initialSignature?.dataUrl) {
        const img = new Image();
        img.onload = () => ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        img.src = initialSignature.dataUrl;
      }
    });
  }, [isOpen, initialSignature]);

  const getPointerPos = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handleStartDraw = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const { x, y } = getPointerPos(e);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    isDrawingRef.current = true;
    hasStrokeRef.current = true;
  };

  const handleMoveDraw = (e) => {
    if (!isDrawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const { x, y } = getPointerPos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handleEndDraw = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas && hasStrokeRef.current) {
      setDrawnDataUrl(canvas.toDataURL('image/png'));
    }
  };

  const handleClear = () => {
    if (sigTab === 'draw') {
      const canvas = canvasRef.current;
      if (canvas) {
        canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
      }
      hasStrokeRef.current = false;
      setDrawnDataUrl('');
    } else if (sigTab === 'type') {
      setTypedText('');
    } else {
      setUploadedDataUrl('');
    }
  };

  const handleUploadFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setUploadedDataUrl(String(reader.result || ''));
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const hasValidSig =
    (sigTab === 'draw' && Boolean(drawnDataUrl)) ||
    (sigTab === 'type' && Boolean(typedText.trim())) ||
    (sigTab === 'upload' && Boolean(uploadedDataUrl));
  const hasSavedInitialSig = Boolean(initialSignature && (initialSignature.dataUrl || initialSignature.text));
  const canSaveOrClear = hasValidSig || hasSavedInitialSig;

  const handleSave = async () => {
    if (!canSaveOrClear) return;
    setSavingSig(true);
    try {
      if (!hasValidSig && hasSavedInitialSig) {
        if (typeof onRemoveSignature === 'function') {
          await onRemoveSignature();
        } else {
          await onSaveSignature(null);
        }
        onClose();
        return;
      }

      let dataUrl = '';
      if (sigTab === 'draw') {
        dataUrl = drawnDataUrl;
      } else if (sigTab === 'type') {
        dataUrl = renderTextSignatureToDataUrl(typedText.trim());
      } else {
        dataUrl = uploadedDataUrl;
      }

      const payload = {
        mode: sigTab,
        text: sigTab === 'type' ? typedText.trim() : '',
        font: sigTab === 'type' ? 'cursive' : '',
        dataUrl,
        signedByName: signerName,
      };
      await onSaveSignature(payload);
      onClose();
    } finally {
      setSavingSig(false);
    }
  };

  const handleRemoveSavedSignature = async () => {
    setSavingSig(true);
    try {
      if (typeof onRemoveSignature === 'function') {
        await onRemoveSignature();
      } else {
        await onSaveSignature(null);
      }
      onClose();
    } finally {
      setSavingSig(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[10075] flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full max-w-xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden p-6 space-y-5"
      >
        {/* Header */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 text-slate-900">
              <PenTool size={20} className="text-slate-700" />
              <h3 className="text-xl font-bold">Edit signature</h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
          <p className="text-sm text-slate-500 leading-relaxed">
            Update the signature saved to your profile. It will be used next time you sign a note — signatures already added to notes stay unchanged.
          </p>
        </div>

        {/* 3 Tabs: Type | Draw | Upload */}
        <div className="grid grid-cols-3 border-b border-slate-200 text-sm font-semibold">
          {[
            { id: 'type', label: 'Type' },
            { id: 'draw', label: 'Draw' },
            { id: 'upload', label: 'Upload' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSigTab(t.id)}
              className={`py-2.5 text-center border-b-2 transition-colors cursor-pointer ${
                sigTab === t.id
                  ? 'border-[#5B21B6] text-[#5B21B6]'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Signature Box */}
        <div className="bg-[#FAF8F5] border border-slate-200/80 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400">
              {sigTab === 'draw'
                ? 'Draw your signature above the line'
                : sigTab === 'type'
                  ? 'Type your signature name below'
                  : 'Upload a PNG or JPG signature image'}
            </span>
            <button
              type="button"
              onClick={handleClear}
              className="text-xs sm:text-sm font-semibold text-[#5B21B6] hover:underline cursor-pointer"
            >
              Clear
            </button>
          </div>

          <div className="relative">
            {sigTab === 'draw' && (
              <canvas
                ref={canvasRef}
                width={520}
                height={150}
                onMouseDown={handleStartDraw}
                onMouseMove={handleMoveDraw}
                onMouseUp={handleEndDraw}
                onMouseLeave={handleEndDraw}
                onTouchStart={handleStartDraw}
                onTouchMove={handleMoveDraw}
                onTouchEnd={handleEndDraw}
                className="w-full h-36 cursor-crosshair touch-none"
              />
            )}

            {sigTab === 'type' && (
              <div className="space-y-3 py-2">
                <input
                  type="text"
                  value={typedText}
                  onChange={(e) => setTypedText(e.target.value)}
                  placeholder="Type your signature (e.g. Amit Maurya)"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-xl outline-none focus:border-[#5B21B6]"
                />
                <div
                  className="min-h-[76px] flex items-center pl-10 text-4xl text-slate-900 select-none"
                  style={{ fontFamily: "'Brush Script MT', 'Segoe Script', cursive" }}
                >
                  {typedText || <span className="text-slate-300 text-2xl">Signature preview</span>}
                </div>
              </div>
            )}

            {sigTab === 'upload' && (
              <div className="min-h-[144px] flex flex-col items-center justify-center gap-3 py-2">
                {uploadedDataUrl ? (
                  <img
                    src={uploadedDataUrl}
                    alt="Uploaded signature"
                    className="max-h-28 max-w-full object-contain"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => uploadInputRef.current?.click()}
                    className="px-4 py-3 border-2 border-dashed border-purple-300 bg-white hover:bg-purple-50 rounded-xl text-xs sm:text-sm font-semibold text-[#5B21B6] flex items-center gap-2 cursor-pointer"
                  >
                    <Upload size={16} /> Choose Signature Image
                  </button>
                )}
                <input
                  ref={uploadInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleUploadFile}
                  className="hidden"
                />
              </div>
            )}

            {/* Yellow ribbon indicator + purple signature baseline */}
            <div className="relative flex items-center pt-1">
              <div className="w-6 h-8 bg-amber-400 text-white rounded-t-sm flex items-center justify-center shadow-xs shrink-0 -mb-1">
                <span className="text-[9px] font-bold">Sign</span>
              </div>
              <div className="flex-1 border-b-2 border-[#6D28D9]" />
            </div>
          </div>

          <div className="pt-1 text-xs sm:text-sm text-slate-700">
            <div className="font-semibold">Signed by {signerName}</div>
            <div className="text-slate-500 text-xs">{formatShortSigDate(new Date())}</div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 pt-1 flex-wrap">
          <div>
            {(hasSavedInitialSig || hasValidSig) && (
              <button
                type="button"
                disabled={savingSig}
                onClick={handleRemoveSavedSignature}
                className="px-3.5 py-2.5 text-sm font-semibold rounded-xl text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Trash2 size={14} />
                <span>Remove signature</span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 text-sm font-semibold border border-slate-200 rounded-xl text-[#5B21B6] hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!canSaveOrClear || savingSig}
              onClick={handleSave}
              className={`px-5 py-2.5 text-sm font-semibold rounded-xl transition-all flex items-center gap-2 ${
                canSaveOrClear && !savingSig
                  ? 'bg-[#5B21B6] hover:bg-[#4C1D95] text-white cursor-pointer shadow-sm'
                  : 'bg-slate-200 text-slate-400 cursor-not-allowed'
              }`}
            >
              {savingSig && <Loader2 size={14} className="animate-spin" />}
              <span>{!hasValidSig && hasSavedInitialSig ? 'Remove & save' : 'Save changes'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const UnifiedNoteModal = ({
  isOpen,
  onClose,
  patient = null,
  patientId: propPatientId = null,
  appointment = null,
  note: editingNote = null,
  initialValues = null,
  onSaved = null,
  onSave = null,
  onSaveDraft = null,
  onDeleted = null,
  initialShareOpen = false,
  noteScope = 'clinical',
  modalTitle = null,
}) => {
  const { user } = useAuth();
  const effectiveScope =
    editingNote?.noteScope ||
    editingNote?.noteCategory ||
    (noteScope === 'patient' ? 'patient' : 'clinical');
  const isPatientNoteScope = effectiveScope === 'patient';
  const activeNoteApi = isPatientNoteScope ? patientNoteApi : clinicalNoteApi;
  const editorRef = useRef(null);
  const imageInputRef = useRef(null);
  const attachInputRef = useRef(null);
  const scribeRecognitionRef = useRef(null);

  const [persistedNoteId, setPersistedNoteId] = useState(null);
  const [title, setTitle] = useState('Untitled note');
  const [contentHtml, setContentHtml] = useState('');
  const [status, setStatus] = useState('draft');
  const [noteDateTime, setNoteDateTime] = useState(() => new Date().toISOString());
  const [editorRole, setEditorRole] = useState('Editor');
  const [visibility, setVisibility] = useState('clinical');
  const [noteType, setNoteType] = useState('general');
  const [priority, setPriority] = useState('medium');
  const [followUpRequired, setFollowUpRequired] = useState(false);
  const [followUpDate, setFollowUpDate] = useState('');
  const [tags, setTags] = useState([]);
  const [medicalCodes, setMedicalCodes] = useState([]);
  const [attachments, setAttachments] = useState([]);
  const [versionHistory, setVersionHistory] = useState([]);
  const [noteSignatureSnapshot, setNoteSignatureSnapshot] = useState(null);

  // Clinician saved profile signature
  const [profileSignature, setProfileSignature] = useState(null);
  const [signatureRemovedForNote, setSignatureRemovedForNote] = useState(false);
  const [showEditSignatureModal, setShowEditSignatureModal] = useState(false);

  // Window UI state
  const [isMinimized, setIsMinimized] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState('note');
  const [showFormatBar, setShowFormatBar] = useState(true);
  const [showInsertBar, setShowInsertBar] = useState(true);
  const [saveState, setSaveState] = useState('pending'); // 'pending' | 'signed' | 'saving'
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Popovers & menus
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showEditorMenu, setShowEditorMenu] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [showAddBlockMenu, setShowAddBlockMenu] = useState(false);
  const [showTemplateMenu, setShowTemplateMenu] = useState(false);
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [showHighlightPicker, setShowHighlightPicker] = useState(false);
  const [showDxPopover, setShowDxPopover] = useState(false);
  const [showTagPopover, setShowTagPopover] = useState(false);
  const [showLinkPrompt, setShowLinkPrompt] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [inTable, setInTable] = useState(false);

  // Format toolbar active states
  const [blockFormat, setBlockFormat] = useState('P');
  const [fontFamily, setFontFamily] = useState('Arial');

  // Medical Coding / dX search
  const [dxQuery, setDxQuery] = useState('');
  const [dxResults, setDxResults] = useState([]);
  const [dxLoading, setDxLoading] = useState(false);
  const [customCode, setCustomCode] = useState('');
  const [customDesc, setCustomDesc] = useState('');

  // Share dialog
  const [showShareModal, setShowShareModal] = useState(false);
  const [clinicName, setClinicName] = useState('Oviaan Clinic');

  // Bottom Ask + AI Scribe
  const [showAskBar, setShowAskBar] = useState(false);
  const [askPrompt, setAskPrompt] = useState('');
  const [askLoading, setAskLoading] = useState(false);
  const [askResult, setAskResult] = useState(null);
  const [isScribing, setIsScribing] = useState(false);

  const clinicianName =
    user?.name ||
    `${user?.firstName || ''} ${user?.lastName || ''}`.trim() ||
    appointment?.doctorName ||
    'Clinician';

  const resolvedPatientId =
    propPatientId ||
    patient?._id ||
    patient?.id ||
    editingNote?.patientId?._id ||
    editingNote?.patientId ||
    null;

  const resolvedPatientName =
    patient?.fullName ||
    `${patient?.firstName || ''} ${patient?.lastName || ''}`.trim() ||
    patient?.name ||
    editingNote?.patientName ||
    initialValues?.patientName ||
    'Patient';

  const resolvedPatientPhone =
    patient?.mobile ||
    patient?.phone ||
    editingNote?.patientPhone ||
    initialValues?.patientPhone ||
    '';

  const sigCacheKey = `oviaan_clinical_sig_${user?._id || 'default'}`;

  // Fetch clinic name & saved clinician signature on open
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    try {
      const cached = localStorage.getItem(sigCacheKey);
      if (cached) setProfileSignature(JSON.parse(cached));
    } catch {}

    api
      .get('/organizations/current')
      .then((res) => {
        if (!cancelled && res?.data?.name) setClinicName(res.data.name);
      })
      .catch(() => {});

    clinicalNoteApi
      .getSignature()
      .then((res) => {
        if (cancelled) return;
        if (res?.signature && (res.signature.dataUrl || res.signature.text)) {
          setProfileSignature(res.signature);
          try {
            localStorage.setItem(sigCacheKey, JSON.stringify(res.signature));
          } catch {}
        } else {
          setProfileSignature(null);
          try {
            localStorage.removeItem(sigCacheKey);
          } catch {}
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [isOpen, sigCacheKey]);

  // Initialize state when opened (NO auto-save!)
  useEffect(() => {
    if (!isOpen) return;
    const src = editingNote || initialValues || {};
    const initialTitle =
      src.title ||
      (onSaveDraft ? 'Appointment Note' : isPatientNoteScope ? 'Patient Note' : 'Untitled note');
    const initialHtml = sanitizeRichHtml(src.contentHtml || plainTextToHtml(src.note || ''));

    setPersistedNoteId(editingNote?._id || null);
    setTitle(initialTitle);
    setContentHtml(initialHtml);
    setStatus(src.status || 'draft');
    setNoteDateTime(src.noteDateTime || src.createdAt || new Date().toISOString());
    setEditorRole(src.editorRole || 'Editor');
    setVisibility(src.visibility || (isPatientNoteScope ? 'both' : 'clinical'));
    setNoteType(src.noteType || (appointment || onSaveDraft ? 'appointment' : 'general'));
    setPriority(src.priority || 'medium');
    setFollowUpRequired(Boolean(src.followUpRequired));
    setFollowUpDate(src.followUpDate ? toDateInput(src.followUpDate) : '');
    setTags(Array.isArray(src.tags) ? src.tags : []);
    setMedicalCodes(Array.isArray(src.medicalCodes) ? src.medicalCodes : []);
    setAttachments(Array.isArray(src.attachments) ? src.attachments : []);
    setVersionHistory(Array.isArray(src.versionHistory) ? src.versionHistory : []);
    setNoteSignatureSnapshot(src.signatureSnapshot || null);
    setSignatureRemovedForNote(false);

    setIsMinimized(false);
    setActiveSubTab('note');
    setShowMoreMenu(false);
    setShowHistoryDrawer(false);
    setShowEditorMenu(false);
    setShowDatePicker(false);
    setShowShareModal(Boolean(initialShareOpen));
    setShowAskBar(false);
    setAskResult(null);
    setSaveState(src.status === 'signed' ? 'signed' : 'pending');

    requestAnimationFrame(() => {
      if (editorRef.current) {
        editorRef.current.innerHTML = initialHtml;
      }
    });
  }, [isOpen, editingNote, initialValues, appointment, onSaveDraft, initialShareOpen, isPatientNoteScope]);

  // Cleanup speech recognition on unmount/close
  useEffect(() => {
    if (!isOpen && scribeRecognitionRef.current) {
      try {
        scribeRecognitionRef.current.stop();
      } catch {}
      setIsScribing(false);
    }
    return () => {
      if (scribeRecognitionRef.current) {
        try {
          scribeRecognitionRef.current.abort();
        } catch {}
      }
    };
  }, [isOpen]);

  // Diagnosis search for Medical Coding tab & dX popover
  useEffect(() => {
    if (!isOpen || (!showDxPopover && activeSubTab !== 'coding')) return;
    const timer = setTimeout(async () => {
      setDxLoading(true);
      try {
        const endpoint = dxQuery.trim()
          ? `/diagnosis/search?q=${encodeURIComponent(dxQuery.trim())}`
          : '/diagnosis/master';
        const res = await api.get(endpoint);
        setDxResults(Array.isArray(res.data) ? res.data.slice(0, 20) : []);
      } catch {
        setDxResults([]);
      } finally {
        setDxLoading(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [dxQuery, isOpen, showDxPopover, activeSubTab]);

  const notifyParentSaved = useCallback(
    (savedNote) => {
      if (onSaved) onSaved(savedNote);
      if (onSave) onSave(savedNote);
    },
    [onSaved, onSave]
  );

  const handleRemoveProfileSignature = async () => {
    try {
      await clinicalNoteApi.clearSignature();
    } catch (err) {
      // Fall through to clear local state/cache if backend call failed cleanly or offline
      console.warn('Signature clear warning:', err?.message);
    }
    setProfileSignature(null);
    setNoteSignatureSnapshot(null);
    setSignatureRemovedForNote(true);
    setSaveState('pending');
    try {
      localStorage.removeItem(sigCacheKey);
    } catch {}
    toast.success('Signature removed!');
  };

  const handleSaveProfileSignature = async (sigPayload) => {
    if (!sigPayload) {
      await handleRemoveProfileSignature();
      return;
    }
    try {
      const res = await clinicalNoteApi.saveSignature(sigPayload);
      const savedSig = res?.signature || { ...sigPayload, updatedAt: new Date().toISOString() };
      setProfileSignature(savedSig);
      setSignatureRemovedForNote(false);
      if (noteSignatureSnapshot) {
        setNoteSignatureSnapshot({ ...savedSig, signedAt: new Date().toISOString() });
      }
      setSaveState('pending');
      try {
        localStorage.setItem(sigCacheKey, JSON.stringify(savedSig));
      } catch {}
      toast.success('Signature saved to your profile!');
    } catch (err) {
      // Fallback cache so clinician doesn't lose drawn signature if offline
      const localSig = { ...sigPayload, updatedAt: new Date().toISOString() };
      setProfileSignature(localSig);
      setSignatureRemovedForNote(false);
      try {
        localStorage.setItem(sigCacheKey, JSON.stringify(localSig));
      } catch {}
      toast.warn(err?.response?.data?.message || 'Signature saved locally');
    }
  };

  const buildPayload = useCallback(
    (overrideStatus = null, activeSigSnapshot = null) => {
      const currentHtml = sanitizeRichHtml(editorRef.current?.innerHTML ?? contentHtml);
      const plainText = stripHtml(currentHtml);
      const finalTitle = title.trim() || 'Untitled note';
      const finalStatus = overrideStatus || status || 'draft';

      const doctorDisplayName =
        appointment?.doctorName ||
        (user?.role === 'doctor' ? clinicianName : clinicianName);

      const resolvedSignature = signatureRemovedForNote
        ? null
        : (activeSigSnapshot || noteSignatureSnapshot || undefined);

      return {
        title: finalTitle,
        note: plainText || finalTitle,
        contentHtml: currentHtml,
        status: finalStatus,
        noteDateTime,
        editorRole,
        visibility,
        noteCategory: effectiveScope,
        noteType,
        priority,
        followUpRequired,
        followUpDate: followUpRequired && followUpDate ? followUpDate : undefined,
        tags,
        medicalCodes,
        attachments,
        signatureSnapshot: resolvedSignature,
        ...(signatureRemovedForNote ? { removeSignature: true } : {}),
        patientId: resolvedPatientId || undefined,
        patientName: resolvedPatientName,
        patientPhone: resolvedPatientPhone,
        doctorId: appointment?.doctorId || (user?.role === 'doctor' ? user?._id : undefined),
        doctorName: doctorDisplayName,
        appointmentId: appointment?._id || undefined,
        appointmentDate: appointment?.date ? toDateInput(appointment.date) : toDateInput(noteDateTime),
        appointmentTime: appointment?.time || '',
      };
    },
    [
      contentHtml,
      title,
      status,
      noteDateTime,
      editorRole,
      visibility,
      effectiveScope,
      noteType,
      priority,
      followUpRequired,
      followUpDate,
      tags,
      medicalCodes,
      attachments,
      noteSignatureSnapshot,
      signatureRemovedForNote,
      resolvedPatientId,
      resolvedPatientName,
      resolvedPatientPhone,
      appointment,
      user,
      clinicianName,
    ]
  );

  /**
   * Only runs explicitly when "Sign and complete" / "Save note" is clicked (NO auto-save!)
   */
  const handleSignAndComplete = async () => {
    const currentHtml = editorRef.current?.innerHTML ?? contentHtml;
    const plainText = stripHtml(currentHtml);
    const hasContent =
      Boolean(plainText) ||
      (title.trim() && title.trim() !== 'Untitled note') ||
      medicalCodes.length > 0;

    if (!hasContent) {
      toast.warning('Please enter note content or title before saving');
      return;
    }

    let sigSnapshot = null;
    if (!signatureRemovedForNote) {
      const activeBase =
        noteSignatureSnapshot && (noteSignatureSnapshot.dataUrl || noteSignatureSnapshot.text)
          ? noteSignatureSnapshot
          : profileSignature && (profileSignature.dataUrl || profileSignature.text)
            ? profileSignature
            : null;
      if (activeBase) {
        sigSnapshot = {
          mode: activeBase.mode || 'draw',
          text: activeBase.text || '',
          font: activeBase.font || 'cursive',
          dataUrl: activeBase.dataUrl || (activeBase.text ? renderTextSignatureToDataUrl(activeBase.text) : ''),
          signedByName: activeBase.signedByName || clinicianName,
          signedAt: activeBase.signedAt || new Date().toISOString(),
        };
      }
    }

    const nextStatus = sigSnapshot ? 'signed' : 'draft';
    const payload = buildPayload(nextStatus, sigSnapshot);

    if (onSaveDraft) {
      setNoteSignatureSnapshot(sigSnapshot);
      setStatus(nextStatus);
      setSaveState(sigSnapshot ? 'signed' : 'saved');
      onSaveDraft(payload);
      toast.success(sigSnapshot ? 'Note signed & attached to appointment!' : 'Appointment note saved!');
      onClose();
      return;
    }

    setIsSubmitting(true);
    setSaveState('saving');
    try {
      let res;
      if (persistedNoteId) {
        if (resolvedPatientId) {
          res = await activeNoteApi.update(resolvedPatientId, persistedNoteId, payload);
        } else {
          res = await activeNoteApi.updateGeneralNote(persistedNoteId, payload);
        }
      } else if (resolvedPatientId) {
        res = await activeNoteApi.create(resolvedPatientId, payload);
      } else {
        res = await activeNoteApi.createStandalone(payload);
      }

      if (res?.success && res.note) {
        setPersistedNoteId(res.note._id);
        setStatus(res.note.status || nextStatus);
        setNoteSignatureSnapshot(signatureRemovedForNote ? null : (res.note.signatureSnapshot ?? sigSnapshot));
        setSaveState(sigSnapshot ? 'signed' : 'saved');
        if (Array.isArray(res.note.versionHistory)) {
          setVersionHistory(res.note.versionHistory);
        }
        notifyParentSaved(res.note);
        toast.success(sigSnapshot ? 'Note signed and saved!' : 'Note saved without signature!');
        onClose();
        return;
      }
      throw new Error(res?.message || 'Failed to save note');
    } catch (err) {
      setSaveState('pending');
      toast.error(err?.response?.data?.message || err?.message || 'Failed to save note');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEditorInput = (nextHtml) => {
    setContentHtml(nextHtml);
    setSaveState('pending');
  };

  const checkSelectionInTable = () => {
    const sel = window.getSelection();
    if (!sel || !sel.anchorNode) {
      setInTable(false);
      return;
    }
    let node = sel.anchorNode;
    while (node && node !== editorRef.current) {
      if (node.nodeName === 'TD' || node.nodeName === 'TH' || node.nodeName === 'TABLE') {
        setInTable(true);
        return;
      }
      node = node.parentNode;
    }
    setInTable(false);
  };

  const execCmd = (cmd, value = null) => {
    if (!editorRef.current) return;
    editorRef.current.focus();
    document.execCommand(cmd, false, value);
    handleEditorInput(editorRef.current.innerHTML);
    checkSelectionInTable();
  };

  const insertHtmlAtCursor = (html) => {
    if (!editorRef.current) return;
    editorRef.current.focus();
    const ok = document.execCommand('insertHTML', false, html);
    if (!ok) {
      editorRef.current.innerHTML += html;
    }
    handleEditorInput(editorRef.current.innerHTML);
    checkSelectionInTable();
  };

  const handleInsertTable = () => {
    const tableHtml = `
      <table class="unm-table">
        <thead>
          <tr><th>Column 1</th><th>Column 2</th><th>Column 3</th></tr>
        </thead>
        <tbody>
          <tr><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td></tr>
        </tbody>
      </table><p><br/></p>
    `;
    insertHtmlAtCursor(tableHtml);
  };

  const modifyActiveTable = (action) => {
    const sel = window.getSelection();
    if (!sel?.anchorNode) return;
    let cell = sel.anchorNode;
    while (cell && cell !== editorRef.current && cell.nodeName !== 'TD' && cell.nodeName !== 'TH') {
      cell = cell.parentNode;
    }
    if (!cell || !cell.closest) return;
    const table = cell.closest('table');
    const row = cell.closest('tr');
    if (!table || !row) return;

    const colIdx = cell.cellIndex;
    if (action === 'addRow') {
      const tbody = table.tBodies[0] || table;
      const newRow = tbody.insertRow(row.sectionRowIndex + 1);
      for (let i = 0; i < row.cells.length; i++) {
        const td = newRow.insertCell(i);
        td.innerHTML = '&nbsp;';
      }
    } else if (action === 'delRow') {
      if (table.rows.length > 1) row.remove();
      else table.remove();
    } else if (action === 'addCol') {
      Array.from(table.rows).forEach((r, idx) => {
        const c = idx === 0 && r.parentNode.nodeName === 'THEAD'
          ? document.createElement('th')
          : document.createElement('td');
        c.innerHTML = idx === 0 && r.parentNode.nodeName === 'THEAD' ? `Column ${r.cells.length + 1}` : '&nbsp;';
        r.appendChild(c);
      });
    } else if (action === 'delCol') {
      if (row.cells.length <= 1) {
        table.remove();
      } else {
        Array.from(table.rows).forEach((r) => {
          if (r.cells[colIdx]) r.deleteCell(colIdx);
        });
      }
    }
    handleEditorInput(editorRef.current.innerHTML);
    checkSelectionInTable();
  };

  const handleImageUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      insertHtmlAtCursor(`<p><img src="${reader.result}" alt="${file.name}" style="max-width:100%;border-radius:8px;margin:8px 0;" /></p>`);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleAttachmentUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const nextAtt = {
        name: file.name,
        mimeType: file.type,
        size: file.size,
        url: typeof reader.result === 'string' && file.size < 350000 ? reader.result : '',
        uploadedAt: new Date().toISOString(),
      };
      setAttachments((prev) => [...prev, nextAtt]);
      toast.success(`Attached "${file.name}"`);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleAddMedicalCode = (item, insertIntoBody = true) => {
    const codeObj = {
      code: item.icdCode || item.code || 'DX',
      description: item.name || item.description,
      system: item.system || 'ICD-10',
    };
    setMedicalCodes((prev) => {
      if (prev.some((c) => c.code === codeObj.code && c.description === codeObj.description)) return prev;
      return [...prev, codeObj];
    });
    if (insertIntoBody && activeSubTab === 'note') {
      insertHtmlAtCursor(
        `<span style="display:inline-block;background:#ede9fe;color:#5b21b6;padding:2px 8px;border-radius:6px;font-size:13px;font-weight:600;margin:0 4px;">${escapeHtml(codeObj.code)}: ${escapeHtml(codeObj.description)}</span>&nbsp;`
      );
    }
    setShowDxPopover(false);
    toast.success(`Added ${codeObj.code} - ${codeObj.description}`);
  };

  const handlePrint = () => {
    setShowMoreMenu(false);
    const htmlBody = sanitizeRichHtml(editorRef.current?.innerHTML || contentHtml || '');
    const sigToPrint = signatureRemovedForNote
      ? null
      : (noteSignatureSnapshot || (status === 'signed' ? profileSignature : null));
    const safeSigUrl = sigToPrint?.dataUrl
      ? sanitizeSafeUrl(sigToPrint.dataUrl, { allowDataImage: true })
      : '';
    const sigMarkup =
      sigToPrint && (safeSigUrl || sigToPrint.text)
        ? `<div style="margin-top:20px;padding:12px;background:#f3f4f6;border-radius:10px;">
            <div style="display:inline-block;background:#fff;padding:14px 18px;border-radius:10px;border:1px solid #e2e8f0;">
              ${
                safeSigUrl
                  ? `<img src="${escapeHtml(safeSigUrl)}" style="max-height:64px;max-width:220px;display:block;margin-bottom:8px;" />`
                  : `<div style="font-family:cursive;font-size:26px;margin-bottom:8px;">${escapeHtml(sigToPrint.text)}</div>`
              }
              <div style="font-size:12px;font-weight:700;">Signed by ${escapeHtml(sigToPrint.signedByName || clinicianName)}</div>
              <div style="font-size:11px;color:#64748b;">${escapeHtml(formatShortSigDate(sigToPrint.signedAt))}</div>
            </div>
          </div>`
        : '';

    const codesMarkup =
      medicalCodes.length > 0
        ? `<div style="margin-top:18px;padding-top:12px;border-top:1px solid #e2e8f0;">
            <strong style="font-size:11px;text-transform:uppercase;color:#5b21b6;">Medical Coding</strong>
            <div style="margin-top:6px;">${medicalCodes
              .map(
                (c) =>
                  `<span style="display:inline-block;background:#f3f4f6;padding:3px 9px;border-radius:6px;font-size:12px;margin:2px 6px 2px 0;">${escapeHtml(c.code)} — ${escapeHtml(c.description)}</span>`
              )
              .join('')}</div>
          </div>`
        : '';

    const win = window.open('', '_blank', 'width=880,height=920');
    if (!win) {
      window.print();
      return;
    }
    win.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>${escapeHtml(title || 'Clinical Note')} - ${escapeHtml(resolvedPatientName)}</title>
          <style>
            body { font-family: Arial, sans-serif; color: #1e293b; padding: 32px; line-height: 1.65; font-size: 15px; }
            .hdr { background: #110a3b; color: #fff; padding: 18px 22px; border-radius: 10px; margin-bottom: 20px; }
            .meta { font-size: 12px; color: #cbd5e1; margin-top: 4px; }
            table { width: 100%; border-collapse: collapse; margin: 12px 0; }
            th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
            th { background: #f1f5f9; }
          </style>
        </head>
        <body>
          <div class="hdr">
            <div style="font-size:11px;text-transform:uppercase;letter-spacing:1px;color:#c4b5fd;">${escapeHtml(clinicName)}</div>
            <div style="font-size:19px;font-weight:700;">${escapeHtml(resolvedPatientName)} — ${escapeHtml(title || 'Untitled note')}</div>
            <div class="meta">${escapeHtml(formatDateTimePill(noteDateTime))} • Status: ${escapeHtml(String(status || 'draft').toUpperCase())}</div>
          </div>
          <div>${htmlBody || '<p>(No note content)</p>'}</div>
          ${codesMarkup}
          ${sigMarkup}
        </body>
      </html>
    `);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 250);
  };

  const handleDuplicate = async () => {
    setShowMoreMenu(false);
    setPersistedNoteId(null);
    setStatus('draft');
    setNoteSignatureSnapshot(null);
    setSaveState('pending');
    setTitle((prev) => (prev.endsWith('(Copy)') ? prev : `${prev || 'Untitled note'} (Copy)`));
    toast.info('Duplicated into editor — click Sign and complete to save');
  };

  const handleDelete = async () => {
    setShowMoreMenu(false);
    if (onSaveDraft) {
      onSaveDraft({
        title: '',
        note: '',
        contentHtml: '',
        status: 'draft',
        medicalCodes: [],
        attachments: [],
        tags: [],
        priority: 'medium',
        noteType: 'appointment',
      });
      toast.info('Appointment note cleared');
      onClose();
      return;
    }

    if (!persistedNoteId) {
      onClose();
      return;
    }
    if (!window.confirm(isPatientNoteScope ? 'Delete this patient note?' : 'Delete this clinical note?')) return;
    try {
      if (resolvedPatientId) {
        await activeNoteApi.delete(resolvedPatientId, persistedNoteId);
      } else {
        await activeNoteApi.deleteGeneralNote(persistedNoteId);
      }
      toast.success('Note deleted');
      if (onDeleted) onDeleted(persistedNoteId);
      notifyParentSaved(null);
      onClose();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to delete note');
    }
  };

  const handleAskAi = async (customPrompt = null) => {
    const query = (customPrompt ?? askPrompt).trim();
    if (!query) {
      toast.warning('Enter a request for the AI assistant');
      return;
    }
    setAskLoading(true);
    try {
      const currentText = stripHtml(editorRef.current?.innerHTML || contentHtml);
      const res = await clinicalNoteApi.aiAsk({
        prompt: query,
        currentTitle: title,
        currentNote: currentText,
        patientName: resolvedPatientName,
        medicalCodes,
      });
      if (res?.success) {
        setAskResult(res);
      } else {
        toast.error(res?.message || 'AI request failed');
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || 'AI assistant failed');
    } finally {
      setAskLoading(false);
    }
  };

  const toggleAiScribe = () => {
    if (isScribing) {
      try {
        scribeRecognitionRef.current?.stop();
      } catch {}
      setIsScribing(false);
      return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast.error('Speech recognition is not supported in this browser. Try Chrome or Edge.');
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = 'en-IN';

    recognition.onresult = (event) => {
      let transcript = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          transcript += event.results[i][0].transcript + ' ';
        }
      }
      if (transcript.trim() && editorRef.current) {
        insertHtmlAtCursor(`<p>${transcript.trim()}</p>`);
      }
    };

    recognition.onerror = (event) => {
      setIsScribing(false);
      if (event.error === 'not-allowed') {
        toast.error('Microphone permission denied');
      }
    };

    recognition.onend = () => {
      setIsScribing(false);
    };

    scribeRecognitionRef.current = recognition;
    recognition.start();
    setIsScribing(true);
    toast.info('AI Scribe listening... speak clearly');
  };

  const handleCloseWindow = () => {
    // Explicitly NEVER auto-save on close; only Sign and complete saves
    onClose();
  };

  if (!isOpen) return null;

  const initials = getInitials(resolvedPatientName);
  const currentDraftForShare = {
    _id: persistedNoteId,
    title,
    note: stripHtml(editorRef.current?.innerHTML ?? contentHtml),
    contentHtml: sanitizeRichHtml(editorRef.current?.innerHTML ?? contentHtml),
    noteDateTime,
    status,
    medicalCodes,
    signatureSnapshot: noteSignatureSnapshot,
    patientName: resolvedPatientName,
    patientPhone: resolvedPatientPhone,
  };

  if (isMinimized) {
    return (
      <div className="fixed bottom-4 right-4 z-[10050] bg-[#110a3b] text-white rounded-xl shadow-2xl border border-indigo-900/60 px-4 py-3 flex items-center gap-3 max-w-md">
        <div className="w-7 h-7 rounded-full bg-[#FDE2C8] text-[#6B3F1D] text-xs font-bold flex items-center justify-center shrink-0">
          {initials}
        </div>
        <span className="text-sm font-semibold truncate">
          {resolvedPatientName} - {title || 'Untitled note'}
        </span>
        <span
          className={`px-2 py-0.5 rounded text-[11px] font-semibold shrink-0 ${
            status === 'signed' ? 'bg-emerald-500/20 text-emerald-200' : 'bg-[#F5E6D3] text-[#7C4A21]'
          }`}
        >
          {status === 'signed' ? 'Signed' : 'Draft'}
        </span>
        <button
          type="button"
          onClick={() => setIsMinimized(false)}
          className="p-1 hover:bg-white/10 rounded transition-colors cursor-pointer"
          title="Restore"
        >
          <Maximize2 size={14} />
        </button>
        <button
          type="button"
          onClick={handleCloseWindow}
          className="p-1 hover:bg-white/10 rounded transition-colors cursor-pointer"
          title="Close"
        >
          <X size={15} />
        </button>
      </div>
    );
  }

  return (
    <div
      className={`fixed inset-0 z-[10050] flex ${
        isExpanded ? 'items-center justify-center p-2 sm:p-4' : 'items-end justify-center sm:justify-end p-0 sm:p-4'
      } bg-slate-900/40 backdrop-blur-[1px]`}
      onClick={handleCloseWindow}
    >
      <style>{`
        .unm-editor { min-height: 320px; outline: none; font-size: 16px; color: #1e293b; line-height: 1.75; }
        .unm-editor:empty:before { content: attr(data-placeholder); color: #94a3b8; pointer-events: none; font-size: 16px; }
        .unm-editor h1 { font-size: 26px; font-weight: 700; margin: 12px 0 6px; }
        .unm-editor h2 { font-size: 22px; font-weight: 700; margin: 10px 0 5px; }
        .unm-editor h3 { font-size: 18px; font-weight: 700; margin: 8px 0 4px; }
        .unm-editor ul { list-style-type: disc; padding-left: 24px; margin: 8px 0; }
        .unm-editor ol { list-style-type: decimal; padding-left: 24px; margin: 8px 0; }
        .unm-editor blockquote { border-left: 3px solid #7c3aed; padding-left: 14px; color: #475569; margin: 8px 0; }
        .unm-editor table, .unm-editor .unm-table { width: 100%; border-collapse: collapse; margin: 14px 0; border-radius: 6px; overflow: hidden; }
        .unm-editor th, .unm-editor td { border: 1px solid #d1d5db; padding: 10px 12px; min-width: 80px; font-size: 15px; vertical-align: top; }
        .unm-editor th { background: #e5e7eb; font-weight: 600; color: #1f2937; text-align: left; }
        .unm-editor td:focus, .unm-editor th:focus { outline: 2px solid #7c3aed; outline-offset: -2px; background: #faf5ff; }
      `}</style>

      <div
        onClick={(e) => e.stopPropagation()}
        className={`bg-white flex flex-col overflow-hidden shadow-2xl border border-slate-200 transition-all duration-200 ${
          isExpanded
            ? 'w-full max-w-[1360px] h-[94vh] rounded-xl'
            : 'w-full sm:w-[50vw] sm:min-w-[660px] max-w-[960px] h-[94dvh] sm:h-[90vh] sm:max-h-[900px] rounded-t-2xl sm:rounded-xl'
        }`}
      >
        {/* 1. Top Dark Navy Bar */}
        <div className="bg-[#110a3b] text-white px-5 py-3 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-7 h-7 rounded-full bg-[#FDE2C8] text-[#6B3F1D] text-xs font-bold flex items-center justify-center shrink-0">
              {initials}
            </div>
            <span className="text-sm font-semibold truncate">
              {modalTitle || `${resolvedPatientName} - ${title || 'Untitled note'}`}
            </span>
            <span
              className={`px-2 py-0.5 rounded text-[11px] font-semibold shrink-0 ${
                isPatientNoteScope
                  ? 'bg-sky-500/20 text-sky-200 border border-sky-400/30'
                  : 'bg-indigo-500/20 text-indigo-200 border border-indigo-400/30'
              }`}
            >
              {isPatientNoteScope ? 'Simple Patient Note' : 'Clinical Note'}
            </span>
            <span
              className={`px-2.5 py-0.5 rounded text-xs font-semibold shrink-0 ${
                status === 'signed'
                  ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                  : 'bg-[#F5E6D3] text-[#7C4A21]'
              }`}
            >
              {status === 'signed' ? 'Signed' : 'Draft'}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setIsMinimized(true)}
              className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded-md transition-colors cursor-pointer"
              title="Minimize"
            >
              <Minus size={15} />
            </button>
            <button
              type="button"
              onClick={() => setIsExpanded((prev) => !prev)}
              className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded-md transition-colors cursor-pointer"
              title={isExpanded ? 'Half screen' : 'Full width'}
            >
              {isExpanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>
            <button
              type="button"
              onClick={handleCloseWindow}
              className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded-md transition-colors cursor-pointer"
              title="Close without saving"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* 2. Date/Time, Editor, Sign and complete, History, More Menu */}
        <div className="px-5 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2.5 bg-white shrink-0 relative">
          {/* Date & Time Picker */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowDatePicker((p) => !p)}
              className="flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-100 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
            >
              <CalendarIcon size={15} className="text-slate-500" />
              <span>{formatDateTimePill(noteDateTime)}</span>
              <ChevronDown size={14} className="text-slate-400" />
            </button>

            {showDatePicker && (
              <div className="absolute left-0 top-full mt-1.5 z-40 bg-white border border-slate-200 rounded-xl shadow-xl p-3.5 w-64 space-y-2.5">
                <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">Note Date & Time</div>
                <DateInput
                  value={toDateInput(noteDateTime)}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    const t = toTimeInput(noteDateTime);
                    setNoteDateTime(new Date(`${e.target.value}T${t}:00`).toISOString());
                  }}
                  className="w-full px-2.5 py-1.5 text-xs sm:text-sm border border-slate-200 rounded-lg outline-none focus:border-purple-500"
                />
                <input
                  type="time"
                  value={toTimeInput(noteDateTime)}
                  onChange={(e) => {
                    const d = toDateInput(noteDateTime);
                    setNoteDateTime(new Date(`${d}T${e.target.value}:00`).toISOString());
                  }}
                  className="w-full px-2.5 py-1.5 text-xs sm:text-sm border border-slate-200 rounded-lg outline-none focus:border-purple-500"
                />
                <div className="flex justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setNoteDateTime(new Date().toISOString());
                      setShowDatePicker(false);
                    }}
                    className="text-xs font-semibold text-purple-700 hover:underline cursor-pointer"
                  >
                    Set to Now
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowDatePicker(false)}
                    className="px-3 py-1 text-xs font-semibold bg-purple-700 text-white rounded-md cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right Action Controls */}
          <div className="flex items-center gap-2">
            {/* Editor Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowEditorMenu((p) => !p);
                  setShowMoreMenu(false);
                }}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-[#EDE9FE] hover:bg-[#DDD6FE] text-[#5B21B6] rounded-lg text-xs sm:text-[13px] font-semibold transition-colors cursor-pointer"
              >
                <Sparkles size={13} />
                <span>{editorRole}</span>
                <ChevronDown size={14} />
              </button>

              {showEditorMenu && (
                <div className="absolute right-0 top-full mt-1.5 z-40 w-64 bg-white border border-slate-200 rounded-xl shadow-xl p-3.5 space-y-3 text-xs">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Access Mode</label>
                    <select
                      value={editorRole}
                      onChange={(e) => setEditorRole(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-medium outline-none"
                    >
                      <option value="Editor">Editor (Full Edit)</option>
                      <option value="Author">Primary Author</option>
                      <option value="Co-signer">Co-signer</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Category</label>
                    <select
                      value={noteType}
                      onChange={(e) => setNoteType(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-medium outline-none"
                    >
                      <option value="general">General Note</option>
                      <option value="appointment">Appointment</option>
                      <option value="diagnosis">Diagnosis</option>
                      <option value="treatment">Treatment</option>
                      <option value="follow_up">Follow-up</option>
                      <option value="observation">Observation</option>
                      <option value="complaint">Complaint</option>
                      <option value="internal">Internal</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Priority</label>
                      <select
                        value={priority}
                        onChange={(e) => setPriority(e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs font-medium outline-none"
                      >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                        <option value="urgent">Urgent</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Visibility</label>
                      <select
                        value={visibility}
                        onChange={(e) => setVisibility(e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs font-medium outline-none"
                      >
                        <option value="clinical">Clinical</option>
                        <option value="internal">Internal</option>
                        <option value="both">Both</option>
                      </select>
                    </div>
                  </div>
                  <div className="flex justify-end pt-1 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setShowEditorMenu(false)}
                      className="px-3 py-1 bg-slate-900 text-white rounded-md font-semibold cursor-pointer"
                    >
                      Apply
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Sign and complete / Save note button */}
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleSignAndComplete}
              className="px-4 py-2 bg-[#5B21B6] hover:bg-[#4C1D95] text-white rounded-lg text-xs sm:text-[13px] font-semibold transition-all shadow-sm disabled:opacity-60 flex items-center gap-1.5 cursor-pointer"
            >
              {isSubmitting ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
              <span>
                {!signatureRemovedForNote && (noteSignatureSnapshot || profileSignature?.dataUrl || profileSignature?.text)
                  ? 'Sign and complete'
                  : 'Save note'}
              </span>
            </button>

            {/* History button */}
            <button
              type="button"
              onClick={() => {
                setShowHistoryDrawer((p) => !p);
                setShowMoreMenu(false);
              }}
              className={`p-2 rounded-lg border transition-colors cursor-pointer ${
                showHistoryDrawer
                  ? 'bg-purple-50 border-purple-200 text-purple-700'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
              title="Version History"
            >
              <History size={16} />
            </button>

            {/* More (3 dots) Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowMoreMenu((p) => !p);
                  setShowEditorMenu(false);
                }}
                className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                title="More actions"
              >
                <MoreVertical size={16} />
              </button>

              {showMoreMenu && (
                <div className="absolute right-0 top-full mt-1.5 z-50 w-48 bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 text-xs sm:text-sm font-medium">
                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      setShowShareModal(true);
                    }}
                    className="w-full px-4 py-2 text-left text-slate-700 hover:bg-slate-100 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Share2 size={14} className="text-slate-500" />
                    <span>Share</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePrint}
                    className="w-full px-4 py-2 text-left text-slate-700 hover:bg-slate-100 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Printer size={14} className="text-slate-500" />
                    <span>Print</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDuplicate}
                    className="w-full px-4 py-2 text-left text-slate-700 hover:bg-slate-100 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Copy size={14} className="text-slate-500" />
                    <span>Duplicate</span>
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    onClick={handleDelete}
                    className="w-full px-4 py-2 text-left text-rose-600 hover:bg-rose-50 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Trash2 size={14} />
                    <span>Delete</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Version History Inline Drawer */}
        {showHistoryDrawer && (
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 max-h-48 overflow-y-auto shrink-0">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                <Clock size={13} /> Version History ({versionHistory.length})
              </span>
              <button
                type="button"
                onClick={() => setShowHistoryDrawer(false)}
                className="text-xs text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                Close
              </button>
            </div>
            {versionHistory.length === 0 ? (
              <p className="text-xs text-slate-400">No saved revisions yet. Versions appear after signing & saving.</p>
            ) : (
              <div className="space-y-1.5">
                {[...versionHistory].reverse().map((v, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between bg-white px-3 py-2 rounded-lg border border-slate-200 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-slate-800">{v.action || 'Saved'}</span>
                      <span className="text-slate-400 ml-2">by {v.savedByName || 'Staff'}</span>
                      <span className="text-slate-400 ml-2">
                        • {v.savedAt ? new Date(v.savedAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : ''}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const restored = sanitizeRichHtml(v.contentHtml || plainTextToHtml(v.note || ''));
                        if (v.title) setTitle(v.title);
                        if (editorRef.current) editorRef.current.innerHTML = restored;
                        setContentHtml(restored);
                        setShowHistoryDrawer(false);
                        toast.info('Restored selected version into editor');
                      }}
                      className="inline-flex items-center gap-1 text-purple-700 hover:underline font-semibold cursor-pointer"
                    >
                      <RotateCcw size={12} /> Restore
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 3. Note & Medical coding Tabs */}
        <div className="px-5 border-b border-slate-100 flex items-center gap-6 bg-white shrink-0">
          <button
            type="button"
            onClick={() => setActiveSubTab('note')}
            className={`py-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              activeSubTab === 'note'
                ? 'border-[#5B21B6] text-[#110a3b]'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            Note
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('coding')}
            className={`py-3 text-sm font-semibold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
              activeSubTab === 'coding'
                ? 'border-[#5B21B6] text-[#110a3b]'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <span>Medical coding</span>
            {medicalCodes.length > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 text-xs font-bold">
                {medicalCodes.length}
              </span>
            )}
          </button>
        </div>

        {/* 4. Body */}
        {activeSubTab === 'coding' ? (
          <div className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-5 bg-white">
            <div>
              <h3 className="text-base font-bold text-slate-800 mb-1">Medical Coding (ICD-10 / Diagnosis)</h3>
              <p className="text-sm text-slate-400">
                Search diagnosis codes from your clinic master or add a custom clinical code to attach to this note.
              </p>
            </div>

            <div className="relative">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={dxQuery}
                onChange={(e) => setDxQuery(e.target.value)}
                placeholder="Search ICD-10 code or condition name (e.g., Caries, Hypertension, E11)..."
                className="w-full pl-10 pr-4 py-2.5 text-sm border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
              />
            </div>

            {medicalCodes.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">Attached Codes</div>
                <div className="flex flex-wrap gap-2">
                  {medicalCodes.map((c, idx) => (
                    <span
                      key={`${c.code}-${idx}`}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-purple-50 border border-purple-200 text-purple-900 text-sm font-medium"
                    >
                      <span className="font-bold text-purple-700">{c.code}</span>
                      <span>{c.description}</span>
                      <button
                        type="button"
                        onClick={() => setMedicalCodes((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-purple-400 hover:text-rose-600 cursor-pointer"
                      >
                        <X size={13} />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-4 bg-slate-50 rounded-xl border border-slate-200">
              <input
                type="text"
                placeholder="Code (e.g. K02.9)"
                value={customCode}
                onChange={(e) => setCustomCode(e.target.value)}
                className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg outline-none focus:border-purple-500"
              />
              <input
                type="text"
                placeholder="Description"
                value={customDesc}
                onChange={(e) => setCustomDesc(e.target.value)}
                className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg outline-none focus:border-purple-500"
              />
              <button
                type="button"
                onClick={() => {
                  if (!customDesc.trim() && !customCode.trim()) return;
                  handleAddMedicalCode({ code: customCode.trim() || 'CUSTOM', name: customDesc.trim() || customCode.trim() }, false);
                  setCustomCode('');
                  setCustomDesc('');
                }}
                className="px-3 py-2 bg-[#5B21B6] text-white text-sm font-semibold rounded-lg hover:bg-[#4C1D95] cursor-pointer"
              >
                + Add Code
              </button>
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto">
              {dxLoading ? (
                <div className="py-6 flex items-center justify-center text-sm text-slate-400 gap-2">
                  <Loader2 size={15} className="animate-spin" /> Loading diagnoses...
                </div>
              ) : (
                dxResults.map((item) => (
                  <button
                    key={item._id || item.name}
                    type="button"
                    onClick={() => handleAddMedicalCode(item, false)}
                    className="w-full text-left px-4 py-2.5 rounded-xl border border-slate-100 hover:border-purple-200 hover:bg-purple-50/40 flex items-center justify-between text-sm transition-colors cursor-pointer"
                  >
                    <div>
                      <span className="font-bold text-purple-700 mr-2">{item.icdCode || 'DX'}</span>
                      <span className="font-medium text-slate-800">{item.name}</span>
                    </div>
                    <span className="text-xs font-semibold text-purple-600">+ Add</span>
                  </button>
                ))
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Format & Insert Bar */}
            <div className="px-5 py-2.5 border-b border-slate-100 bg-white space-y-2 shrink-0">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setShowFormatBar((p) => !p)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs sm:text-[13px] font-semibold transition-colors cursor-pointer ${
                      showFormatBar ? 'text-[#5B21B6] bg-purple-50' : 'text-slate-500 hover:bg-slate-100'
                    }`}
                  >
                    <X size={13} className={showFormatBar ? '' : 'rotate-45'} />
                    <span>Format</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowInsertBar((p) => !p)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs sm:text-[13px] font-semibold transition-colors cursor-pointer ${
                      showInsertBar ? 'text-[#5B21B6] bg-purple-50' : 'text-slate-500 hover:bg-slate-100'
                    }`}
                  >
                    <X size={13} className={showInsertBar ? '' : 'rotate-45'} />
                    <span>Insert</span>
                  </button>

                  {/* Edit Signature button (replaces old Quick Highlight icon!) */}
                  <button
                    type="button"
                    onClick={() => setShowEditSignatureModal(true)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs sm:text-[13px] font-semibold border transition-colors cursor-pointer ${
                      profileSignature?.dataUrl || profileSignature?.text
                        ? 'bg-purple-50 border-purple-200 text-[#5B21B6] hover:bg-purple-100'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                    title="Edit signature saved to your profile"
                  >
                    <PenTool size={14} />
                    <span>Edit signature</span>
                  </button>

                  {/* + Add Block Menu */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowAddBlockMenu((p) => !p)}
                      className="w-7 h-7 rounded-full border border-slate-300 text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                      title="Insert block"
                    >
                      <Plus size={14} />
                    </button>
                    {showAddBlockMenu && (
                      <div className="absolute left-0 top-full mt-1.5 z-40 w-56 bg-white border border-slate-200 rounded-xl shadow-xl py-1 text-xs sm:text-sm">
                        {CLINICAL_TEMPLATES.map((tpl) => (
                          <button
                            key={tpl.name}
                            type="button"
                            onClick={() => {
                              insertHtmlAtCursor(tpl.html);
                              setShowAddBlockMenu(false);
                            }}
                            className="w-full px-3.5 py-2 text-left hover:bg-purple-50 text-slate-700 cursor-pointer"
                          >
                            + {tpl.name}
                          </button>
                        ))}
                        <div className="border-t border-slate-100 my-1" />
                        {QUICK_NOTE_SUGGESTIONS.slice(0, 4).map((s) => (
                          <button
                            key={s.label}
                            type="button"
                            onClick={() => {
                              insertHtmlAtCursor(`<p>${s.label}</p>`);
                              setShowAddBlockMenu(false);
                            }}
                            className="w-full px-3.5 py-2 text-left hover:bg-slate-50 text-slate-600 truncate cursor-pointer"
                          >
                            {s.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => execCmd('undo')}
                    className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-md cursor-pointer"
                    title="Undo"
                  >
                    <Undo2 size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => execCmd('redo')}
                    className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-md cursor-pointer"
                    title="Redo"
                  >
                    <Redo2 size={15} />
                  </button>
                </div>

                {/* Explicit save state indicator */}
                <span className="text-xs italic text-slate-400">
                  {saveState === 'saving'
                    ? 'Saving...'
                    : saveState === 'signed'
                      ? 'Signed & Saved'
                      : 'Not saved — click Sign and complete'}
                </span>
              </div>

              {/* Toolbar Row 1 */}
              {(showFormatBar || showInsertBar) && (
                <div className="flex items-center gap-1.5 flex-wrap pt-1 text-slate-700">
                  {showFormatBar && (
                    <>
                      <select
                        value={blockFormat}
                        onChange={(e) => {
                          setBlockFormat(e.target.value);
                          execCmd('formatBlock', e.target.value);
                        }}
                        className="px-2 py-1 text-xs sm:text-sm font-medium bg-transparent hover:bg-slate-100 rounded cursor-pointer outline-none"
                        title="Paragraph / Heading"
                      >
                        <option value="P">P</option>
                        <option value="H1">H1</option>
                        <option value="H2">H2</option>
                        <option value="H3">H3</option>
                        <option value="BLOCKQUOTE">Quote</option>
                      </select>

                      <select
                        value={fontFamily}
                        onChange={(e) => {
                          setFontFamily(e.target.value);
                          execCmd('fontName', e.target.value);
                        }}
                        className="px-2 py-1 text-xs sm:text-sm font-medium bg-transparent hover:bg-slate-100 rounded cursor-pointer outline-none"
                        title="Font family"
                      >
                        <option value="Arial">Arial</option>
                        <option value="Inter">Inter</option>
                        <option value="Georgia">Georgia</option>
                        <option value="Courier New">Mono</option>
                      </select>

                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => {
                            setShowColorPicker((p) => !p);
                            setShowHighlightPicker(false);
                          }}
                          className="px-2 py-1 text-sm font-bold underline decoration-2 hover:bg-slate-100 rounded cursor-pointer"
                          title="Text color"
                        >
                          A
                        </button>
                        {showColorPicker && (
                          <div className="absolute left-0 top-full mt-1 z-40 bg-white border border-slate-200 rounded-lg shadow-lg p-1.5 flex gap-1.5">
                            {TEXT_COLORS.map((col) => (
                              <button
                                key={col}
                                type="button"
                                onClick={() => {
                                  execCmd('foreColor', col);
                                  setShowColorPicker(false);
                                }}
                                style={{ backgroundColor: col }}
                                className="w-5 h-5 rounded-full border border-slate-200 cursor-pointer"
                              />
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => {
                            setShowHighlightPicker((p) => !p);
                            setShowColorPicker(false);
                          }}
                          className="p-1.5 hover:bg-slate-100 rounded cursor-pointer"
                          title="Text highlight color"
                        >
                          <Highlighter size={15} />
                        </button>
                        {showHighlightPicker && (
                          <div className="absolute left-0 top-full mt-1 z-40 bg-white border border-slate-200 rounded-lg shadow-lg p-1.5 flex gap-1.5">
                            {HIGHLIGHT_COLORS.map((col) => (
                              <button
                                key={col}
                                type="button"
                                onClick={() => {
                                  execCmd('hiliteColor', col);
                                  setShowHighlightPicker(false);
                                }}
                                style={{ backgroundColor: col === 'transparent' ? '#ffffff' : col }}
                                className="w-5 h-5 rounded-full border border-slate-300 cursor-pointer"
                              />
                            ))}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => execCmd('insertUnorderedList')}
                        className="p-1.5 hover:bg-slate-100 rounded cursor-pointer"
                        title="Bulleted list"
                      >
                        <List size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => execCmd('insertOrderedList')}
                        className="p-1.5 hover:bg-slate-100 rounded cursor-pointer"
                        title="Numbered list"
                      >
                        <ListOrdered size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => execCmd('justifyLeft')}
                        className="p-1.5 hover:bg-slate-100 rounded cursor-pointer"
                        title="Align left"
                      >
                        <AlignLeft size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => execCmd('justifyCenter')}
                        className="p-1.5 hover:bg-slate-100 rounded cursor-pointer"
                        title="Align center"
                      >
                        <AlignCenter size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => execCmd('justifyRight')}
                        className="p-1.5 hover:bg-slate-100 rounded cursor-pointer"
                        title="Align right"
                      >
                        <AlignRight size={15} />
                      </button>
                    </>
                  )}

                  {showInsertBar && (
                    <>
                      <button
                        type="button"
                        onClick={handleInsertTable}
                        className="p-1.5 hover:bg-slate-100 rounded cursor-pointer"
                        title="Insert table"
                      >
                        <TableIcon size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => imageInputRef.current?.click()}
                        className="p-1.5 hover:bg-slate-100 rounded cursor-pointer"
                        title="Insert image"
                      >
                        <ImageIcon size={15} />
                      </button>
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setShowLinkPrompt((p) => !p)}
                          className="p-1.5 hover:bg-slate-100 rounded cursor-pointer"
                          title="Insert link"
                        >
                          <Link2 size={15} />
                        </button>
                        {showLinkPrompt && (
                          <div className="absolute left-0 top-full mt-1 z-40 bg-white border border-slate-200 rounded-xl shadow-xl p-2 flex gap-1.5 w-64">
                            <input
                              type="url"
                              placeholder="https://..."
                              value={linkUrl}
                              onChange={(e) => setLinkUrl(e.target.value)}
                              className="flex-1 px-2.5 py-1 text-xs border border-slate-200 rounded-md outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (linkUrl.trim()) execCmd('createLink', linkUrl.trim());
                                setLinkUrl('');
                                setShowLinkPrompt(false);
                              }}
                              className="px-2.5 py-1 bg-[#5B21B6] text-white text-xs rounded-md font-semibold cursor-pointer"
                            >
                              Add
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setShowTemplateMenu((p) => !p)}
                          className="p-1.5 hover:bg-slate-100 rounded cursor-pointer"
                          title="Insert clinical template"
                        >
                          <FileText size={15} />
                        </button>
                        {showTemplateMenu && (
                          <div className="absolute left-0 top-full mt-1 z-40 w-56 bg-white border border-slate-200 rounded-xl shadow-xl py-1 text-xs sm:text-sm">
                            {CLINICAL_TEMPLATES.map((tpl) => (
                              <button
                                key={tpl.name}
                                type="button"
                                onClick={() => {
                                  insertHtmlAtCursor(tpl.html);
                                  setShowTemplateMenu(false);
                                }}
                                className="w-full px-3.5 py-2 text-left hover:bg-purple-50 text-slate-700 cursor-pointer"
                              >
                                {tpl.name}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => attachInputRef.current?.click()}
                        className="p-1.5 hover:bg-slate-100 rounded cursor-pointer"
                        title="Attach file"
                      >
                        <Paperclip size={15} />
                      </button>
                    </>
                  )}
                </div>
              )}

              {/* Clinical Shortcut Row 2 (dX, Tag, Scribe) */}
              <div className="flex items-center gap-2.5 pt-0.5 text-slate-600 relative">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setShowDxPopover((p) => !p);
                      setShowTagPopover(false);
                    }}
                    className="px-2 py-0.5 text-xs sm:text-sm font-extrabold italic tracking-tight text-slate-700 hover:bg-purple-50 hover:text-purple-700 rounded cursor-pointer"
                    title="Quick-insert Diagnosis / ICD code"
                  >
                    dX
                  </button>
                  {showDxPopover && (
                    <div className="absolute left-0 top-full mt-1.5 z-40 w-72 bg-white border border-slate-200 rounded-xl shadow-xl p-3 space-y-2">
                      <input
                        type="text"
                        value={dxQuery}
                        onChange={(e) => setDxQuery(e.target.value)}
                        placeholder="Search diagnosis..."
                        className="w-full px-2.5 py-1.5 text-xs sm:text-sm border border-slate-200 rounded-lg outline-none focus:border-purple-500"
                      />
                      <div className="max-h-44 overflow-y-auto space-y-1">
                        {dxLoading ? (
                          <p className="text-xs text-slate-400 p-2">Searching...</p>
                        ) : dxResults.length === 0 ? (
                          <p className="text-xs text-slate-400 p-2">No matches</p>
                        ) : (
                          dxResults.slice(0, 8).map((item) => (
                            <button
                              key={item._id || item.name}
                              type="button"
                              onClick={() => handleAddMedicalCode(item, true)}
                              className="w-full text-left px-2.5 py-1.5 rounded hover:bg-purple-50 text-xs sm:text-sm flex justify-between cursor-pointer"
                            >
                              <span className="truncate">{item.name}</span>
                              <span className="text-purple-700 font-bold ml-2">{item.icdCode}</span>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setShowTagPopover((p) => !p);
                      setShowDxPopover(false);
                    }}
                    className={`p-1 rounded cursor-pointer ${
                      tags.length > 0 ? 'text-purple-700 bg-purple-50' : 'hover:bg-slate-100'
                    }`}
                    title="Tags & follow-up"
                  >
                    <TagIcon size={14} />
                  </button>
                  {showTagPopover && (
                    <div className="absolute left-0 top-full mt-1.5 z-40 w-64 bg-white border border-slate-200 rounded-xl shadow-xl p-3 space-y-2.5 text-xs">
                      <div className="font-bold text-slate-700">Note Tags & Follow-up</div>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={tagInput}
                          onChange={(e) => setTagInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && tagInput.trim()) {
                              e.preventDefault();
                              setTags((prev) => (prev.includes(tagInput.trim()) ? prev : [...prev, tagInput.trim()]));
                              setTagInput('');
                            }
                          }}
                          placeholder="Add tag + Enter"
                          className="flex-1 px-2.5 py-1.5 border border-slate-200 rounded-md outline-none"
                        />
                      </div>
                      {tags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {tags.map((t) => (
                            <span key={t} className="px-2 py-0.5 bg-slate-100 rounded-full text-[11px] flex items-center gap-1">
                              #{t}
                              <button
                                type="button"
                                onClick={() => setTags((prev) => prev.filter((x) => x !== t))}
                                className="hover:text-rose-600 cursor-pointer"
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                      <label className="flex items-center gap-2 pt-1 border-t border-slate-100 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={followUpRequired}
                          onChange={(e) => setFollowUpRequired(e.target.checked)}
                        />
                        <span>Follow-up required</span>
                      </label>
                      {followUpRequired && (
                        <DateInput
                          value={followUpDate}
                          onChange={(e) => setFollowUpDate(e.target.value)}
                          className="w-full px-2 py-1 border border-slate-200 rounded-md"
                        />
                      )}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={toggleAiScribe}
                  className={`p-1 rounded cursor-pointer ${
                    isScribing ? 'text-rose-600 bg-rose-50 animate-pulse' : 'hover:bg-slate-100'
                  }`}
                  title="Dictate / Scribe"
                >
                  <Stethoscope size={15} />
                </button>

                {inTable && (
                  <div className="ml-auto flex items-center gap-1.5 bg-purple-50 border border-purple-200 rounded-lg px-2.5 py-0.5 text-xs font-semibold text-purple-800">
                    <button type="button" onClick={() => modifyActiveTable('addRow')} className="hover:underline px-1 cursor-pointer">
                      +Row
                    </button>
                    <button type="button" onClick={() => modifyActiveTable('addCol')} className="hover:underline px-1 cursor-pointer">
                      +Col
                    </button>
                    <button type="button" onClick={() => modifyActiveTable('delRow')} className="hover:underline px-1 text-rose-600 cursor-pointer">
                      -Row
                    </button>
                    <button type="button" onClick={() => modifyActiveTable('delCol')} className="hover:underline px-1 text-rose-600 cursor-pointer">
                      -Col
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Editable Title + Rich Canvas */}
            <div className="flex-1 overflow-y-auto px-6 sm:px-10 py-6 bg-white relative">
              <input
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setSaveState('pending');
                }}
                placeholder="Untitled note"
                className="w-full text-2xl sm:text-3xl font-bold text-slate-900 placeholder:text-slate-400 outline-none mb-5 bg-transparent"
              />

              <div className="relative pl-6 group">
                <GripVertical
                  size={16}
                  className="text-purple-500/70 absolute left-0 top-2 opacity-60 group-hover:opacity-100"
                />
                <div
                  ref={editorRef}
                  contentEditable
                  suppressContentEditableWarning
                  data-placeholder={
                    isPatientNoteScope
                      ? 'Start typing patient / appointment note, instructions, or click Insert → Table / Template...'
                      : 'Start typing clinical notes, findings, or click Insert → Table / Template...'
                  }
                  onInput={(e) => handleEditorInput(e.currentTarget.innerHTML)}
                  onKeyUp={checkSelectionInTable}
                  onMouseUp={checkSelectionInTable}
                  className="unm-editor"
                />
              </div>

              {/* Saved/Attached Signature Card preview */}
              {!signatureRemovedForNote && noteSignatureSnapshot ? (
                <NoteSignatureBox
                  signature={noteSignatureSnapshot}
                  fallbackName={clinicianName}
                  onRemove={() => {
                    setNoteSignatureSnapshot(null);
                    setSignatureRemovedForNote(true);
                    setSaveState('pending');
                    toast.info('Signature removed from this note');
                  }}
                />
              ) : !signatureRemovedForNote && profileSignature && (profileSignature.dataUrl || profileSignature.text) ? (
                <div className="mt-5">
                  <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
                    Profile Signature (will attach when you click Sign and complete)
                  </div>
                  <NoteSignatureBox
                    signature={{ ...profileSignature, signedAt: new Date().toISOString() }}
                    fallbackName={clinicianName}
                    onRemove={() => {
                      setSignatureRemovedForNote(true);
                      setSaveState('pending');
                      toast.info('Signature removed from this note');
                    }}
                  />
                </div>
              ) : (
                <div className="mt-5 px-4 py-2.5 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span>No signature attached to this note.</span>
                  <div className="flex items-center gap-3">
                    {profileSignature && (profileSignature.dataUrl || profileSignature.text) && (
                      <button
                        type="button"
                        onClick={() => {
                          setSignatureRemovedForNote(false);
                          setSaveState('pending');
                        }}
                        className="font-semibold text-[#5B21B6] hover:underline cursor-pointer"
                      >
                        Re-attach signature
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowEditSignatureModal(true)}
                      className="inline-flex items-center gap-1 font-semibold text-[#5B21B6] hover:underline cursor-pointer"
                    >
                      <PenTool size={12} />
                      <span>{profileSignature?.dataUrl || profileSignature?.text ? 'Edit signature' : '+ Add signature'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Attached files & tags summary */}
              {(attachments.length > 0 || medicalCodes.length > 0) && (
                <div className="mt-6 pt-3 border-t border-slate-100 space-y-2">
                  {medicalCodes.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {medicalCodes.map((c, i) => (
                        <span
                          key={`${c.code}-${i}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-purple-50 text-purple-800 border border-purple-200 text-xs font-medium"
                        >
                          <strong>{c.code}</strong> {c.description}
                        </span>
                      ))}
                    </div>
                  )}
                  {attachments.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {attachments.map((att, idx) => (
                        <span
                          key={`${att.name}-${idx}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium"
                        >
                          <Paperclip size={12} />
                          <span>{att.name}</span>
                          <button
                            type="button"
                            onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                            className="text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Bottom Floating AI Bar ("Ask | Start AI Scribe") */}
              <div className="sticky bottom-2 mt-8 flex flex-col items-center gap-2 z-20 pointer-events-none">
                {showAskBar && (
                  <div className="pointer-events-auto w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-2xl p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs sm:text-sm font-bold text-[#110a3b] flex items-center gap-1.5">
                        <Sparkles size={14} className="text-[#5B21B6]" /> Oviaan Clinical AI
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowAskBar(false)}
                        className="text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        <X size={14} />
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {['Format as SOAP note', 'Summarize findings', 'Draft patient instructions'].map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => {
                            setAskPrompt(chip);
                            handleAskAi(chip);
                          }}
                          className="px-2.5 py-1 rounded-full bg-purple-50 hover:bg-purple-100 text-purple-700 text-xs font-medium cursor-pointer"
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={askPrompt}
                        onChange={(e) => setAskPrompt(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAskAi();
                          }
                        }}
                        placeholder="Ask AI to draft, format, or summarize..."
                        className="flex-1 px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg outline-none focus:border-purple-500"
                      />
                      <button
                        type="button"
                        disabled={askLoading}
                        onClick={() => handleAskAi()}
                        className="px-3.5 py-2 bg-[#5B21B6] text-white rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                      >
                        {askLoading ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                      </button>
                    </div>
                    {askResult && (
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2 text-xs sm:text-sm">
                        <p className="text-slate-700 whitespace-pre-wrap max-h-36 overflow-y-auto">
                          {askResult.answer}
                        </p>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              insertHtmlAtCursor(askResult.suggestedHtml || `<p>${askResult.answer}</p>`);
                              setShowAskBar(false);
                            }}
                            className="px-3 py-1.5 bg-[#5B21B6] text-white rounded-md text-xs font-semibold cursor-pointer"
                          >
                            Insert into Note
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="pointer-events-auto bg-white border border-slate-200/90 shadow-lg rounded-xl flex items-center divide-x divide-slate-200 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowAskBar((p) => !p)}
                    className={`px-4 py-2 text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                      showAskBar ? 'bg-purple-50 text-[#5B21B6]' : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Sparkles size={14} className="text-slate-600" />
                    <span>Ask</span>
                  </button>
                  <button
                    type="button"
                    onClick={toggleAiScribe}
                    className={`px-4 py-2 text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                      isScribing
                        ? 'bg-rose-50 text-rose-700'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {isScribing ? (
                      <>
                        <MicOff size={14} className="animate-pulse" />
                        <span>Stop AI Scribe</span>
                      </>
                    ) : (
                      <>
                        <Mic size={14} className="text-slate-600" />
                        <span>Start AI Scribe</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </>
        )}

        {/* Hidden file inputs */}
        <input ref={imageInputRef} type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
        <input ref={attachInputRef} type="file" onChange={handleAttachmentUpload} className="hidden" />

        {/* Edit Signature Modal */}
        <EditSignatureModal
          isOpen={showEditSignatureModal}
          onClose={() => setShowEditSignatureModal(false)}
          signerName={clinicianName}
          initialSignature={profileSignature}
          onSaveSignature={handleSaveProfileSignature}
          onRemoveSignature={handleRemoveProfileSignature}
        />

        {/* Share Dialog */}
        <NoteShareDialog
          isOpen={showShareModal}
          onClose={() => setShowShareModal(false)}
          note={currentDraftForShare}
          patient={patient}
          clinicName={clinicName}
        />
      </div>
    </div>
  );
};

export default UnifiedNoteModal;
