import React, { useState, useEffect, useMemo } from 'react';
import { contactApi } from '../../services/api';
import { TableSkeleton } from '../../components/Shared/DashboardSkeletons';
import {
  Mail,
  Phone,
  Building2,
  MessageSquare,
  Trash2,
  CheckCircle,
  Clock,
  Search,
  Headphones,
  Calendar,
  Send,
  X,
  RefreshCw,
  CheckCircle2,
  FileText,
  Sparkles,
} from 'lucide-react';
import { toast } from 'react-toastify';

const REQUEST_TYPE_TABS = [
  { key: 'all', label: 'All Requests' },
  { key: 'setup_call', label: 'Setup Calls' },
  { key: 'team_chat', label: 'Team Chat' },
  { key: 'contact', label: 'Website Contact' },
];

const Messages = () => {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Reply / Note / Schedule modal state
  const [activeRequest, setActiveRequest] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [notesText, setNotesText] = useState('');
  const [modalStatus, setModalStatus] = useState('replied');
  const [sendEmailFlag, setSendEmailFlag] = useState(true);
  const [savingReply, setSavingReply] = useState(false);

  useEffect(() => {
    fetchMessages();
  }, []);

  const notifySidebarRefresh = () => {
    window.dispatchEvent(new Event('superadmin-support-updated'));
  };

  const fetchMessages = async () => {
    try {
      setLoading(true);
      const data = await contactApi.getAll();
      setMessages(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Error fetching messages:', error);
      toast.error('Failed to load support requests');
    } finally {
      setLoading(false);
    }
  };

  const handleStatusUpdate = async (id, status) => {
    try {
      const res = await contactApi.updateStatus(id, { status });
      const updatedDoc = res?.request;
      setMessages((prev) =>
        prev.map((msg) => (msg._id === id ? { ...msg, ...(updatedDoc || { status }) } : msg))
      );
      notifySidebarRefresh();
      toast.success(`Request marked as ${status}`);
    } catch (error) {
      toast.error('Failed to update status');
    }
  };

  const openReplyModal = (msg) => {
    setActiveRequest(msg);
    setReplyText(msg.repliedMessage || '');
    setNotesText(msg.superAdminNotes || '');
    setModalStatus(
      msg.requestType === 'setup_call' && msg.status === 'new' ? 'scheduled' : 'replied'
    );
    setSendEmailFlag(true);
  };

  const handleSaveReplyModal = async (e) => {
    e.preventDefault();
    if (!activeRequest) return;
    try {
      setSavingReply(true);
      const res = await contactApi.updateStatus(activeRequest._id, {
        status: modalStatus,
        superAdminNotes: notesText,
        repliedMessage: replyText,
        sendReplyEmail: sendEmailFlag && Boolean(replyText.trim()),
      });
      const updatedDoc = res?.request;
      setMessages((prev) =>
        prev.map((msg) =>
          msg._id === activeRequest._id
            ? {
                ...msg,
                ...(updatedDoc || {
                  status: modalStatus,
                  superAdminNotes: notesText,
                  repliedMessage: replyText,
                }),
              }
            : msg
        )
      );
      notifySidebarRefresh();
      toast.success(
        res?.emailSent
          ? 'Response saved and email sent to clinic!'
          : 'Request updated successfully'
      );
      setActiveRequest(null);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to update request');
    } finally {
      setSavingReply(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this request?')) return;
    try {
      await contactApi.delete(id);
      setMessages((prev) => prev.filter((msg) => msg._id !== id));
      notifySidebarRefresh();
      toast.success('Request deleted');
    } catch (error) {
      toast.error('Failed to delete request');
    }
  };

  const tabCounts = useMemo(() => {
    const counts = {
      all: messages.length,
      setup_call: 0,
      team_chat: 0,
      contact: 0,
      newCount: 0,
    };
    messages.forEach((m) => {
      const t = m.requestType || 'contact';
      if (counts[t] !== undefined) counts[t] += 1;
      if (m.status === 'new') counts.newCount += 1;
    });
    return counts;
  }, [messages]);

  const filteredMessages = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return messages.filter((msg) => {
      const reqType = msg.requestType || 'contact';
      const matchesType = typeFilter === 'all' || reqType === typeFilter;
      const matchesStatus = statusFilter === 'all' || msg.status === statusFilter;
      if (!matchesType || !matchesStatus) return false;
      if (!q) return true;

      const orgLabel =
        msg.organization ||
        msg.organizationId?.branding?.clinicName ||
        msg.organizationId?.name ||
        '';
      return (
        (msg.fullName || '').toLowerCase().includes(q) ||
        (msg.email || '').toLowerCase().includes(q) ||
        (msg.phone || '').toLowerCase().includes(q) ||
        orgLabel.toLowerCase().includes(q) ||
        (msg.subject || '').toLowerCase().includes(q) ||
        (msg.message || '').toLowerCase().includes(q) ||
        (msg.preferredSlot || '').toLowerCase().includes(q)
      );
    });
  }, [messages, typeFilter, statusFilter, searchTerm]);

  const getStatusBadge = (status) => {
    switch (status) {
      case 'new':
        return 'bg-blue-100 text-blue-700 border-blue-200';
      case 'read':
        return 'bg-amber-100 text-amber-700 border-amber-200';
      case 'scheduled':
        return 'bg-[#ebe5fc] text-[#5B21B6] border-purple-200';
      case 'replied':
        return 'bg-emerald-100 text-emerald-700 border-emerald-200';
      case 'resolved':
        return 'bg-slate-100 text-slate-700 border-slate-300';
      default:
        return 'bg-gray-100 text-gray-700 border-gray-200';
    }
  };

  const getTypeMeta = (requestType) => {
    switch (requestType) {
      case 'setup_call':
        return {
          label: 'Schedule Setup Call',
          badge: 'bg-[#ebe5fc] text-[#5B21B6] border-purple-200',
          bar: 'bg-[#5B21B6]',
          Icon: Headphones,
        };
      case 'team_chat':
        return {
          label: 'Team Chat Request',
          badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
          bar: 'bg-emerald-500',
          Icon: MessageSquare,
        };
      default:
        return {
          label: 'Contact Inquiry',
          badge: 'bg-sky-50 text-sky-700 border-sky-200',
          bar: 'bg-blue-500',
          Icon: Mail,
        };
    }
  };

  const formatDate = (date) => {
    if (!date) return '—';
    return new Date(date).toLocaleString('en-US', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="min-h-screen bg-gray-50 p-4 md:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-3xl font-black text-slate-900 tracking-tight">
                Support Requests & Messages
              </h1>
              {tabCounts.newCount > 0 && (
                <span className="px-3 py-1 rounded-full bg-rose-500 text-white text-xs font-black">
                  {tabCounts.newCount} New
                </span>
              )}
            </div>
            <p className="text-slate-500 font-medium mt-1">
              Onboarding setup call schedules, Get Started team chats, and contact form inquiries
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
            <div className="relative flex-1 md:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
              <input
                type="text"
                placeholder="Search clinic, name, phone..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl outline-none focus:border-indigo-500 transition-all font-medium text-slate-700 text-sm"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-4 py-2.5 bg-white border border-slate-200 rounded-xl outline-none focus:border-indigo-500 transition-all font-bold text-slate-700 text-sm"
            >
              <option value="all">All Statuses</option>
              <option value="new">New</option>
              <option value="read">Read</option>
              <option value="scheduled">Call Scheduled</option>
              <option value="replied">Replied</option>
              <option value="resolved">Resolved</option>
            </select>

            <button
              type="button"
              onClick={fetchMessages}
              className="p-2.5 bg-white border border-slate-200 rounded-xl text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              title="Refresh requests"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Request Type Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          {REQUEST_TYPE_TABS.map((tab) => {
            const active = typeFilter === tab.key;
            const count = tabCounts[tab.key] || 0;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setTypeFilter(tab.key)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border transition-all cursor-pointer ${
                  active
                    ? 'bg-[#5B21B6] text-white border-[#5B21B6] shadow-sm'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${
                    active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Content List */}
        {loading ? (
          <div className="bg-white rounded-[2rem] p-8 shadow-sm border border-slate-200">
            <TableSkeleton rows={6} cols={5} />
          </div>
        ) : filteredMessages.length === 0 ? (
          <div className="bg-white rounded-[2rem] p-20 shadow-sm border border-slate-200 text-center">
            <div className="w-20 h-20 bg-slate-50 rounded-3xl flex items-center justify-center text-slate-300 mx-auto mb-6">
              <MessageSquare size={40} />
            </div>
            <h3 className="text-xl font-black text-slate-900 mb-2">No support requests found</h3>
            <p className="text-slate-500 font-medium">
              When clinics request a Setup Call, Team Chat, or submit the Contact form, all details appear here.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredMessages.map((msg) => {
              const typeMeta = getTypeMeta(msg.requestType);
              const TypeIcon = typeMeta.Icon;
              const clinicName =
                msg.organization ||
                msg.organizationId?.branding?.clinicName ||
                msg.organizationId?.name ||
                'Independent / No Clinic';
              const clinicPlan = msg.clinicPlan || msg.organizationId?.planType || '';
              const phoneNum = msg.phone || msg.submittedById?.phone || msg.organizationId?.phone || '';
              const rawDigits = String(phoneNum).replace(/\D/g, '');
              const waDigits = rawDigits.length === 10 ? `91${rawDigits}` : rawDigits;

              return (
                <div
                  key={msg._id}
                  className="bg-white rounded-3xl p-6 shadow-sm border border-slate-200/80 hover:border-indigo-200 transition-all relative overflow-hidden"
                >
                  {msg.status === 'new' && (
                    <div className={`absolute top-0 left-0 w-1.5 h-full ${typeMeta.bar}`} />
                  )}

                  <div className="flex flex-col lg:flex-row gap-6">
                    {/* Left Column: Sender & Clinic Info */}
                    <div className="lg:w-[30%] space-y-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${typeMeta.badge}`}
                        >
                          <TypeIcon className="w-3.5 h-3.5" />
                          {typeMeta.label}
                        </span>
                        {msg.source === 'get_started' && (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                            <Sparkles className="w-3 h-3" />
                            Get Started
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 bg-[#ebe5fc] rounded-2xl flex items-center justify-center text-[#5B21B6] font-black text-base shrink-0">
                          {(msg.fullName || 'U').charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="font-black text-slate-900 truncate">{msg.fullName}</h4>
                            {msg.submittedByRole && (
                              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold uppercase">
                                {msg.submittedByRole}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500 mt-0.5">
                            <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="truncate">{clinicName}</span>
                            {clinicPlan && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[10px] uppercase">
                                {clinicPlan}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1.5 text-xs text-slate-600 font-medium">
                        <div className="flex items-center gap-2">
                          <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <a
                            href={`mailto:${msg.email}`}
                            className="truncate hover:text-[#5B21B6] hover:underline"
                          >
                            {msg.email}
                          </a>
                        </div>

                        {phoneNum && (
                          <div className="flex items-center justify-between gap-2">
                            <a
                              href={`tel:${phoneNum}`}
                              className="flex items-center gap-2 hover:text-[#5B21B6] font-semibold"
                            >
                              <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>{phoneNum}</span>
                            </a>
                            {waDigits && (
                              <a
                                href={`https://wa.me/${waDigits}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold hover:bg-emerald-100"
                              >
                                WhatsApp
                              </a>
                            )}
                          </div>
                        )}

                        <div className="flex items-center gap-2 text-slate-400">
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>{formatDate(msg.createdAt)}</span>
                        </div>
                      </div>

                      <div className="pt-1">
                        <span
                          className={`inline-block px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border ${getStatusBadge(
                            msg.status
                          )}`}
                        >
                          {msg.status}
                        </span>
                      </div>
                    </div>

                    {/* Middle Column: Schedule + Message + Reply/Notes */}
                    <div className="lg:flex-1 lg:border-l lg:border-slate-100 lg:pl-6 space-y-3">
                      <h3 className="text-base sm:text-lg font-black text-slate-900">
                        {msg.subject}
                      </h3>

                      {msg.requestType === 'setup_call' &&
                        (msg.preferredDate || msg.preferredSlot) && (
                          <div className="flex flex-wrap items-center gap-3 px-3.5 py-2.5 rounded-xl bg-[#ebe5fc]/45 border border-purple-200/80 text-xs">
                            <span className="inline-flex items-center gap-1.5 font-bold text-[#5B21B6]">
                              <Calendar className="w-4 h-4" />
                              Requested Call Slot:
                            </span>
                            {msg.preferredDate && (
                              <span className="px-2 py-0.5 rounded-lg bg-white border border-purple-200 font-semibold text-slate-800">
                                {msg.preferredDate}
                              </span>
                            )}
                            {msg.preferredSlot && (
                              <span className="px-2 py-0.5 rounded-lg bg-white border border-purple-200 font-semibold text-slate-800">
                                {msg.preferredSlot}
                              </span>
                            )}
                          </div>
                        )}

                      <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap bg-slate-50/70 rounded-2xl p-4 border border-slate-100">
                        {msg.message}
                      </p>

                      {msg.repliedMessage && (
                        <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-1">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Sent Response {msg.repliedAt ? `• ${formatDate(msg.repliedAt)}` : ''}
                          </p>
                          <p className="text-xs sm:text-sm text-slate-800 whitespace-pre-wrap">
                            {msg.repliedMessage}
                          </p>
                        </div>
                      )}

                      {msg.superAdminNotes && (
                        <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200/80 text-xs text-amber-900 flex items-start gap-2">
                          <FileText className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-700" />
                          <div>
                            <span className="font-bold">Internal Note: </span>
                            <span>{msg.superAdminNotes}</span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Right Column: Quick SuperAdmin Actions */}
                    <div className="lg:w-44 flex flex-wrap lg:flex-col gap-2 items-stretch justify-end lg:justify-start shrink-0">
                      <button
                        type="button"
                        onClick={() => openReplyModal(msg)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Reply / Note</span>
                      </button>

                      {msg.status === 'new' && (
                        <button
                          type="button"
                          onClick={() => handleStatusUpdate(msg._id, 'read')}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-bold transition-colors cursor-pointer"
                        >
                          <CheckCircle className="w-3.5 h-3.5" />
                          <span>Mark Read</span>
                        </button>
                      )}

                      {msg.requestType === 'setup_call' &&
                        !['scheduled', 'resolved'].includes(msg.status) && (
                          <button
                            type="button"
                            onClick={() => handleStatusUpdate(msg._id, 'scheduled')}
                            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#ebe5fc] text-[#5B21B6] hover:bg-purple-200/70 text-xs font-bold transition-colors cursor-pointer"
                          >
                            <Calendar className="w-3.5 h-3.5" />
                            <span>Mark Scheduled</span>
                          </button>
                        )}

                      {msg.status !== 'resolved' && (
                        <button
                          type="button"
                          onClick={() => handleStatusUpdate(msg._id, 'resolved')}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-bold transition-colors cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Mark Resolved</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleDelete(msg._id)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 text-rose-600 hover:bg-rose-100 text-xs font-bold transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* SuperAdmin Reply / Schedule / Notes Modal */}
      {activeRequest && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setActiveRequest(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-[#ebe5fc]/45">
              <div>
                <h3 className="text-sm font-black text-slate-900">
                  Respond to {activeRequest.fullName}
                </h3>
                <p className="text-xs text-slate-500">
                  {activeRequest.organization || activeRequest.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveRequest(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveReplyModal} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Request Status
                </label>
                <select
                  value={modalStatus}
                  onChange={(e) => setModalStatus(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-800 outline-none focus:border-[#5B21B6]"
                >
                  <option value="read">Read</option>
                  <option value="scheduled">Call Scheduled</option>
                  <option value="replied">Replied</option>
                  <option value="resolved">Resolved</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Reply Message (visible to clinic in Get Started & optional email)
                </label>
                <textarea
                  rows={3}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="e.g. We have scheduled your onboarding setup call for 11:00 AM..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none focus:border-[#5B21B6] resize-none"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendEmailFlag}
                  onChange={(e) => setSendEmailFlag(e.target.checked)}
                  className="rounded border-slate-300 text-[#5B21B6] focus:ring-[#5B21B6]"
                />
                <span>Also email this reply to {activeRequest.email}</span>
              </label>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  SuperAdmin Internal Notes
                </label>
                <textarea
                  rows={2}
                  value={notesText}
                  onChange={(e) => setNotesText(e.target.value)}
                  placeholder="Optional internal follow-up notes..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none focus:border-[#5B21B6] resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setActiveRequest(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingReply}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-bold shadow-sm cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{savingReply ? 'Saving...' : 'Save & Update'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Messages;
