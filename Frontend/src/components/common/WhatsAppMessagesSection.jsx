import React, { useCallback, useEffect, useState } from 'react';
import {
  CalendarClock,
  FileText,
  Filter,
  MessageSquare,
  Paperclip,
  Phone,
  RefreshCcw,
  Search,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { whatsappCreditsApi } from '../../services/api';

const CATEGORY_OPTIONS = [
  { value: 'all', label: 'All Message Types' },
  { value: 'appointment', label: 'Appointment / Registration / Rebook' },
  { value: 'reschedule', label: 'Reschedule' },
  { value: 'morning_reminder', label: '8:30 AM Same-Day Reminder' },
  { value: 'cancellation', label: 'Cancellation' },
  { value: 'billing', label: 'Billing Invoice / Statement' },
  { value: 'prescription', label: 'Prescription' },
  { value: 'quotation', label: 'Treatment Quotation' },
  { value: 'broadcast', label: 'Clinic Broadcast' },
  { value: 'manual', label: 'Direct Message' },
];

const CATEGORY_BADGE_STYLES = {
  appointment: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  reschedule: 'bg-amber-50 text-amber-800 border-amber-200',
  morning_reminder: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  cancellation: 'bg-rose-50 text-rose-700 border-rose-200',
  billing: 'bg-sky-50 text-sky-700 border-sky-200',
  prescription: 'bg-violet-50 text-violet-700 border-violet-200',
  quotation: 'bg-teal-50 text-teal-700 border-teal-200',
  broadcast: 'bg-purple-50 text-purple-700 border-purple-200',
  manual: 'bg-slate-100 text-slate-700 border-slate-200',
};

const formatSentDateDMY = (dateValue) => {
  if (!dateValue) return '—';
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
};

const formatSentTime = (dateValue) => {
  if (!dateValue) return '';
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
};

/**
 * Admin-only section rendered inside the WhatsApp Credits tab displaying the
 * last 30 days of sent patient WhatsApp templates (auto-purged from DB after 30 days).
 */
const WhatsAppMessagesSection = () => {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [category, setCategory] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 10, totalPages: 1 });

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchMessages = useCallback(
    async (pageNum = 1) => {
      try {
        setLoading(true);
        setError('');
        const res = await whatsappCreditsApi.getMessages({
          page: pageNum,
          limit: 10,
          category,
          search: debouncedSearch || undefined,
        });
        if (res?.success) {
          setMessages(Array.isArray(res.data) ? res.data : []);
          if (res.pagination) setPagination(res.pagination);
          setPage(pageNum);
        } else {
          setMessages([]);
        }
      } catch (err) {
        console.error('[WhatsAppMessagesSection] Failed to load messages:', err);
        setError(err?.response?.data?.message || 'Failed to load WhatsApp message history');
      } finally {
        setLoading(false);
      }
    },
    [category, debouncedSearch]
  );

  useEffect(() => {
    fetchMessages(1);
  }, [fetchMessages]);

  return (
    <section id="whatsapp-messages-section" className="pt-4 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-[0.15em] flex items-center gap-2">
              <MessageSquare size={16} className="text-emerald-600" />
              WhatsApp Messages
            </h3>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-indigo-50 text-indigo-700 border border-indigo-200">
              <ShieldCheck size={11} /> Admin Only
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
              <CalendarClock size={11} /> Last 30 Days ({pagination.total})
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Template format history of WhatsApp messages sent to patients (Registration, Appointments, Reschedule, 8:30 AM Reminders, Billing, Prescriptions). Messages older than 30 days are automatically deleted permanently and do not move to Trash.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchMessages(page)}
          disabled={loading}
          className="self-start sm:self-auto flex items-center gap-1.5 text-xs font-bold text-indigo-600 hover:text-indigo-700 disabled:opacity-50 transition-colors cursor-pointer"
        >
          <RefreshCcw size={14} className={loading ? 'animate-spin' : ''} />
          Refresh Messages
        </button>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm">
        <div className="relative md:col-span-7">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by patient name, mobile number, or template..."
            className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm rounded-lg border border-slate-200 bg-slate-50/70 focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => setSearchInput('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              title="Clear search"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="relative md:col-span-5 flex items-center">
          <Filter size={14} className="absolute left-3 text-slate-400 pointer-events-none" />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-200 bg-slate-50/70 focus:bg-white font-semibold text-slate-700 focus:outline-none focus:border-indigo-500 cursor-pointer"
          >
            {CATEGORY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Content */}
      {error ? (
        <div className="p-4 rounded-xl border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700">
          {error}
        </div>
      ) : loading && messages.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 flex items-center justify-center text-slate-400 text-xs font-semibold gap-2">
          <RefreshCcw size={15} className="animate-spin text-indigo-600" />
          Loading sent WhatsApp templates...
        </div>
      ) : messages.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-200 rounded-xl p-10 text-center space-y-2">
          <MessageSquare size={32} className="mx-auto text-slate-300" />
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
            No WhatsApp template messages found in the last 30 days
          </p>
          <p className="text-xs text-slate-400">
            Whenever a message is sent to a patient, its template format, patient details, date, and time will appear here for 30 days.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {messages.map((msg) => {
            const badgeStyle =
              CATEGORY_BADGE_STYLES[msg.messageCategory] || CATEGORY_BADGE_STYLES.manual;
            return (
              <div
                key={msg._id}
                className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm hover:border-indigo-200 transition-colors space-y-3"
              >
                {/* Top metadata row */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${badgeStyle}`}
                    >
                      {msg.categoryLabel || msg.messageType}
                    </span>

                    <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-900">
                      <User size={12} className="text-slate-400" />
                      {msg.patientName || 'Patient'}
                    </span>

                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
                      <Phone size={11} className="text-slate-400" />
                      {msg.patientPhone}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-500 shrink-0">
                    <span>
                      {formatSentDateDMY(msg.sentAt)} • {formatSentTime(msg.sentAt)}
                    </span>
                    <span className="text-slate-300">|</span>
                    <span className="text-slate-600">
                      By: <strong className="font-bold">{msg.sentByName || 'System'}</strong>
                    </span>
                  </div>
                </div>

                {/* Template name & format preview */}
                <div className="bg-emerald-50/50 border border-emerald-200/70 rounded-xl p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-800">
                      <FileText size={12} className="text-emerald-600" />
                      Template: <code className="bg-white px-1.5 py-0.5 rounded border border-emerald-200 font-mono lowercase">{msg.templateName || msg.messageType}</code>
                    </span>
                    {msg.hasMedia && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-emerald-200 text-[10px] font-bold text-emerald-700">
                        <Paperclip size={11} />
                        {msg.mediaFilename || 'PDF Document Attached'}
                      </span>
                    )}
                  </div>

                  <p className="text-xs sm:text-sm text-slate-800 font-medium leading-relaxed whitespace-pre-wrap">
                    {msg.templatePreview}
                  </p>

                  {msg.templateFormat && (
                    <p className="text-[11px] text-slate-500 pt-1 border-t border-emerald-200/60">
                      <span className="font-bold text-slate-600">Template Format:</span>{' '}
                      {msg.templateFormat}
                    </p>
                  )}
                </div>
              </div>
            );
          })}

          {pagination.totalPages > 1 && (
            <div className="px-4 py-3 bg-white border border-slate-200 rounded-xl flex items-center justify-between">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                Page {pagination.page} of {pagination.totalPages} ({pagination.total} messages)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1 || loading}
                  onClick={() => fetchMessages(page - 1)}
                  className="px-3.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= pagination.totalPages || loading}
                  onClick={() => fetchMessages(page + 1)}
                  className="px-3.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

export default WhatsAppMessagesSection;
