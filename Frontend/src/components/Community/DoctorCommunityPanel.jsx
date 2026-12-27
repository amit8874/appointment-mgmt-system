import React, { useState, useEffect, useRef } from 'react';
import {
  ShieldCheck,
  Search,
  Send,
  Sparkles,
  ExternalLink,
  Clock,
  MapPin,
  User,
  ThumbsUp,
  RefreshCw,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Pencil,
  Trash2,
  X,
  Check,
  SlidersHorizontal
} from 'lucide-react';
import { communityApi } from '../../services/api';
import { toast } from 'react-toastify';

const DEFAULT_CATEGORIES = [
  'All',
  'General Health',
  'Dentist',
  'Skin & Hair',
  'Child Care',
  "Women's Health",
  'Orthopedics',
  'Heart & BP',
  'ENT',
  'Eye Care',
  'Mental Health',
  'Stomach & Digestion',
  'Ayurveda',
  'Other'
];

const DoctorCommunityPanel = () => {
  const [doctorStatus, setDoctorStatus] = useState({
    isVerifiedDoctor: false,
    doctor: null,
    availableDoctors: [],
    unansweredCount: 0,
    myRepliesCount: 0
  });
  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [questions, setQuestions] = useState([]);
  const [categories, setCategories] = useState(DEFAULT_CATEGORIES.slice(1));
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [sortBy, setSortBy] = useState('unanswered');
  const [searchText, setSearchText] = useState('');
  const [loading, setLoading] = useState(true);

  // Top-corner expandable search bar
  const [searchExpanded, setSearchExpanded] = useState(false);
  const searchInputRef = useRef(null);

  // Filter popover state (hidden until clicked; closes when applied)
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftCategory, setDraftCategory] = useState('All');
  const [draftSortBy, setDraftSortBy] = useState('unanswered');
  const filterRef = useRef(null);

  const [replyDrafts, setReplyDrafts] = useState({});
  const [replyingId, setReplyingId] = useState(null);
  const [draftingId, setDraftingId] = useState(null);

  // Edit / Delete reply states
  const [editingReplyId, setEditingReplyId] = useState(null);
  const [editReplyText, setEditReplyText] = useState('');
  const [savingEditId, setSavingEditId] = useState(null);
  const [confirmDeleteReplyId, setConfirmDeleteReplyId] = useState(null);
  const [deletingReplyId, setDeletingReplyId] = useState(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (filterOpen && filterRef.current && !filterRef.current.contains(e.target)) {
        setFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [filterOpen]);

  useEffect(() => {
    if (searchExpanded && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [searchExpanded]);

  const loadData = async () => {
    try {
      setLoading(true);
      const [statusRes, feedRes] = await Promise.all([
        communityApi.getDoctorStatus(),
        communityApi.getQuestions({
          category: selectedCategory,
          sort: sortBy,
          search: searchText.trim(),
          limit: 30
        })
      ]);
      setDoctorStatus(statusRes);
      if (!selectedDoctorId && statusRes?.doctor?.doctorId) {
        setSelectedDoctorId(statusRes.doctor.doctorId);
      }
      setQuestions(feedRes.questions || []);
      if (feedRes.categories?.length) setCategories(feedRes.categories);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load Community Q&A');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(loadData, 200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCategory, sortBy, searchText]);

  const activeDoctor =
    (doctorStatus.availableDoctors || []).find((d) => d.doctorId === selectedDoctorId) ||
    doctorStatus.doctor;

  const openFilterPopover = () => {
    setDraftCategory(selectedCategory);
    setDraftSortBy(sortBy);
    setFilterOpen((prev) => !prev);
  };

  const handleApplyFilter = () => {
    setSelectedCategory(draftCategory);
    setSortBy(draftSortBy);
    setFilterOpen(false);
  };

  const handleResetFilter = () => {
    setDraftCategory('All');
    setDraftSortBy('unanswered');
    setSelectedCategory('All');
    setSortBy('unanswered');
    setFilterOpen(false);
  };

  const handleAiDraft = async (qId) => {
    try {
      setDraftingId(qId);
      const res = await communityApi.generateAiDraft(qId);
      if (res?.draft) {
        setReplyDrafts((prev) => ({ ...prev, [qId]: res.draft }));
        toast.info('AI draft generated — review before publishing.');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not generate AI draft');
    } finally {
      setDraftingId(null);
    }
  };

  const handlePublishReply = async (qId) => {
    const msg = (replyDrafts[qId] || '').trim();
    if (msg.length < 10) {
      toast.error('Please write at least 10 characters in your reply.');
      return;
    }
    try {
      setReplyingId(qId);
      const prevQuestion = questions.find((q) => q._id === qId);
      const wasUnanswered = !prevQuestion?.replies?.length;
      const updated = await communityApi.replyToQuestion(qId, msg, selectedDoctorId);
      setReplyDrafts((prev) => ({ ...prev, [qId]: '' }));
      setQuestions((prev) => prev.map((q) => (q._id === qId ? updated : q)));
      setDoctorStatus((prev) => ({
        ...prev,
        unansweredCount: wasUnanswered ? Math.max(0, (prev.unansweredCount || 1) - 1) : prev.unansweredCount,
        myRepliesCount: wasUnanswered ? (prev.myRepliesCount || 0) + 1 : prev.myRepliesCount
      }));
      toast.success('Reply published to Oviaan Community!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to publish reply');
    } finally {
      setReplyingId(null);
    }
  };

  const handleStartEdit = (reply) => {
    setEditingReplyId(reply._id);
    setEditReplyText(reply.message || '');
    setConfirmDeleteReplyId(null);
  };

  const handleSaveEdit = async (qId, replyId) => {
    const msg = editReplyText.trim();
    if (msg.length < 10) {
      toast.error('Reply must be at least 10 characters long.');
      return;
    }
    try {
      setSavingEditId(replyId);
      const updated = await communityApi.updateReply(qId, replyId, msg);
      setQuestions((prev) => prev.map((q) => (q._id === qId ? updated : q)));
      setEditingReplyId(null);
      setEditReplyText('');
      toast.success('Reply updated successfully!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update reply');
    } finally {
      setSavingEditId(null);
    }
  };

  const handleDeleteReply = async (qId, replyId) => {
    try {
      setDeletingReplyId(replyId);
      const updated = await communityApi.deleteReply(qId, replyId);
      if (sortBy === 'my-replies' && !updated.replies?.some((r) => r.canManage)) {
        setQuestions((prev) => prev.filter((q) => q._id !== qId));
      } else {
        setQuestions((prev) => prev.map((q) => (q._id === qId ? updated : q)));
      }
      setConfirmDeleteReplyId(null);
      setDoctorStatus((prev) => ({
        ...prev,
        unansweredCount: updated.replies?.length === 0 ? (prev.unansweredCount || 0) + 1 : prev.unansweredCount,
        myRepliesCount: !updated.replies?.some((r) => r.canManage)
          ? Math.max(0, (prev.myRepliesCount || 1) - 1)
          : prev.myRepliesCount
      }));
      toast.success('Reply deleted');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete reply');
    } finally {
      setDeletingReplyId(null);
    }
  };

  const allCategoryOptions = ['All', ...categories.filter((c) => c !== 'All')];
  const sortLabelMap = {
    unanswered: 'Unanswered',
    'my-replies': 'My Replies',
    latest: 'All Latest',
    helpful: 'Most Helpful'
  };
  const hasActiveFilter = selectedCategory !== 'All' || sortBy !== 'unanswered';

  return (
    <div className="w-full px-3 sm:px-5 py-4 space-y-4">
      {/* Simple Full-Width Header Bar with Top-Corner Search & Filter */}
      <div className="bg-white border border-gray-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        {/* Left: Title + Doctor info + Quick My Replies / Public link */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 min-w-0">
          <div>
            <h1 className="text-base sm:text-lg font-semibold text-gray-900">Community Q&amp;A</h1>
            {activeDoctor && (
              <p className="text-xs text-gray-500 flex items-center gap-1">
                <ShieldCheck size={13} className="text-emerald-600 shrink-0" />
                <span>Dr. {activeDoctor.name} ({activeDoctor.specialization})</span>
              </p>
            )}
          </div>

          {doctorStatus.availableDoctors?.length > 1 && (
            <select
              value={selectedDoctorId}
              onChange={(e) => setSelectedDoctorId(e.target.value)}
              className="px-2.5 py-1 bg-gray-50 border border-gray-200 rounded-lg text-xs text-gray-700 outline-none"
            >
              {doctorStatus.availableDoctors.map((doc) => (
                <option key={doc.doctorId} value={doc.doctorId}>
                  Dr. {doc.name}
                </option>
              ))}
            </select>
          )}

          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setSortBy('unanswered')}
              className={`px-2.5 py-1 rounded-lg border transition-colors ${
                sortBy === 'unanswered'
                  ? 'bg-indigo-50 text-indigo-700 border-indigo-200 font-medium'
                  : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
              }`}
            >
              Unanswered ({doctorStatus.unansweredCount || 0})
            </button>
            <button
              type="button"
              onClick={() => setSortBy('my-replies')}
              className={`px-2.5 py-1 rounded-lg border transition-colors ${
                sortBy === 'my-replies'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 font-medium'
                  : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
              }`}
            >
              My Replies ({doctorStatus.myRepliesCount || 0})
            </button>
            <a
              href="/community"
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 inline-flex items-center gap-1"
            >
              Public Page <ExternalLink size={12} />
            </a>
          </div>
        </div>

        {/* Right Top Corner: Expandable Search + Filter Button + Refresh */}
        <div className="flex items-center gap-2 ml-auto">
          {/* Expandable Search Bar */}
          <div
            className={`flex items-center border rounded-lg bg-gray-50 transition-all duration-200 overflow-hidden ${
              searchExpanded || searchText
                ? 'w-56 sm:w-72 border-indigo-300 bg-white px-2.5'
                : 'w-9 border-gray-200 hover:bg-gray-100 justify-center cursor-pointer'
            }`}
            onClick={() => {
              if (!searchExpanded) setSearchExpanded(true);
            }}
          >
            <Search size={15} className="text-gray-500 shrink-0" />
            {(searchExpanded || searchText) && (
              <>
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  onBlur={() => {
                    if (!searchText.trim()) setSearchExpanded(false);
                  }}
                  placeholder="Search questions..."
                  className="w-full px-2 py-1.5 text-xs sm:text-sm text-gray-800 bg-transparent outline-none"
                />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSearchText('');
                    setSearchExpanded(false);
                  }}
                  className="p-0.5 text-gray-400 hover:text-gray-600 shrink-0"
                  aria-label="Close search"
                >
                  <X size={14} />
                </button>
              </>
            )}
            {!searchExpanded && !searchText && <span className="sr-only">Search</span>}
          </div>

          {/* Filter Button & Popover (Hidden until clicked, closes on Apply) */}
          <div className="relative" ref={filterRef}>
            <button
              type="button"
              onClick={openFilterPopover}
              className={`px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors ${
                hasActiveFilter
                  ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                  : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
              }`}
            >
              <SlidersHorizontal size={14} />
              <span>
                Filter
                {selectedCategory !== 'All' ? `: ${selectedCategory}` : sortBy !== 'unanswered' ? `: ${sortLabelMap[sortBy]}` : ''}
              </span>
            </button>

            {filterOpen && (
              <div className="absolute right-0 mt-2 w-72 sm:w-80 bg-white border border-gray-200 rounded-xl shadow-lg p-4 z-40 space-y-4">
                <div className="flex items-center justify-between border-b border-gray-100 pb-2">
                  <span className="text-xs font-semibold text-gray-800">Filter Questions</span>
                  <button
                    type="button"
                    onClick={handleResetFilter}
                    className="text-xs text-gray-500 hover:text-gray-800"
                  >
                    Reset
                  </button>
                </div>

                {/* Status / View */}
                <div>
                  <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wide mb-1.5">Show</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { id: 'unanswered', label: 'Unanswered' },
                      { id: 'my-replies', label: 'My Replies' },
                      { id: 'latest', label: 'All Latest' },
                      { id: 'helpful', label: 'Most Helpful' }
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setDraftSortBy(opt.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs text-left border transition-colors ${
                          draftSortBy === opt.id
                            ? 'bg-indigo-50 text-indigo-700 border-indigo-300 font-medium'
                            : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Side Category List inside Filter */}
                <div>
                  <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wide mb-1.5">Specialty / Category</p>
                  <div className="max-h-56 overflow-y-auto border border-gray-100 rounded-lg divide-y divide-gray-100">
                    {allCategoryOptions.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setDraftCategory(cat)}
                        className={`w-full px-3 py-2 text-xs text-left flex items-center justify-between transition-colors ${
                          draftCategory === cat
                            ? 'bg-indigo-50 text-indigo-700 font-medium'
                            : 'bg-white text-gray-700 hover:bg-gray-50'
                        }`}
                      >
                        <span>{cat}</span>
                        {draftCategory === cat && <Check size={13} className="text-indigo-600" />}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1 border-t border-gray-100">
                  <button
                    type="button"
                    onClick={() => setFilterOpen(false)}
                    className="px-3 py-1.5 text-xs text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyFilter}
                    className="px-4 py-1.5 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg"
                  >
                    Apply Filter
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={loadData}
            className="p-2 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-600"
            title="Refresh"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Warning if not a verified doctor */}
      {!loading && !doctorStatus.isVerifiedDoctor && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            Only clinics/doctors with an Active or Verified Doctor profile can publish answers. You can still view all questions below.
          </span>
        </div>
      )}

      {/* Full-Width Questions Feed */}
      {loading ? (
        <div className="bg-white border border-gray-200 rounded-xl py-16 text-center text-gray-500 text-sm">
          <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-indigo-600" />
          Loading questions...
        </div>
      ) : questions.length === 0 ? (
        <div className="bg-white border border-gray-200 rounded-xl p-10 text-center">
          <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
          <p className="text-sm font-medium text-gray-800">
            {sortBy === 'my-replies'
              ? 'You have not replied to any questions yet.'
              : 'No questions found for the current filter.'}
          </p>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={handleResetFilter}
              className="mt-3 px-4 py-1.5 text-xs font-medium text-indigo-600 border border-indigo-200 rounded-lg hover:bg-indigo-50"
            >
              Reset Filter
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {questions.map((q) => (
            <div key={q._id} className="bg-white border border-gray-200 rounded-xl p-4 sm:p-5 space-y-4">
              {/* Question Header */}
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  {q.author?.avatar ? (
                    <img src={q.author.avatar} alt={q.author.name} className="w-9 h-9 rounded-full object-cover border border-gray-200" />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-gray-100 text-gray-500 flex items-center justify-center">
                      <User size={16} />
                    </div>
                  )}
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium text-gray-900">{q.author?.name || 'Anonymous Patient'}</span>
                      <span className="px-2 py-0.5 rounded-md bg-gray-100 text-gray-700 text-xs">
                        {q.category}
                      </span>
                      {q.replies?.length === 0 ? (
                        <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 text-xs">
                          Unanswered
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-xs">
                          {q.replies.length} {q.replies.length === 1 ? 'Reply' : 'Replies'}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-xs text-gray-400 mt-0.5">
                      <span className="inline-flex items-center gap-1">
                        <Clock size={11} />
                        {new Date(q.createdAt).toLocaleDateString('en-GB')}
                      </span>
                      {q.city && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin size={11} />
                          {q.city}
                        </span>
                      )}
                      {q.patientAge && <span>Age: {q.patientAge}</span>}
                      {q.patientGender && <span>{q.patientGender}</span>}
                      <span className="inline-flex items-center gap-1">
                        <ThumbsUp size={11} />
                        {q.helpfulCount || 0}
                      </span>
                    </div>
                  </div>
                </div>

                <a
                  href={`/community/q/${q.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-indigo-600 hover:underline inline-flex items-center gap-1"
                >
                  Open Thread <ExternalLink size={12} />
                </a>
              </div>

              {/* Question Body */}
              <div>
                <h2 className="text-base font-semibold text-gray-900 mb-1">{q.title}</h2>
                <p className="text-sm text-gray-700 whitespace-pre-line leading-relaxed">{q.description}</p>
              </div>

              {/* Doctors-only / Public Image */}
              {q.attachmentUrl && (
                <div>
                  <p className="text-xs text-gray-500 mb-1">
                    Attached Photo {q.attachmentDoctorsOnly ? '(Doctors-only private)' : ''}
                  </p>
                  <img
                    src={q.attachmentUrl}
                    alt="Patient attachment"
                    className="max-h-64 rounded-lg border border-gray-200 object-contain bg-gray-50"
                  />
                </div>
              )}

              {/* Doctor Reply Chat Thread */}
              {q.replies && q.replies.length > 0 && (
                <div className="space-y-3 pt-3 border-t border-gray-100">
                  {q.replies.map((r) => {
                    const isEditing = editingReplyId === r._id;
                    const isConfirmingDelete = confirmDeleteReplyId === r._id;
                    return (
                      <div
                        key={r._id}
                        className="bg-gray-50 border border-gray-200 rounded-xl p-4 sm:p-5 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            {r.doctorPhoto ? (
                              <img src={r.doctorPhoto} alt={r.doctorName} className="w-8 h-8 rounded-full object-cover border border-gray-200" />
                            ) : (
                              <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 font-semibold flex items-center justify-center text-xs">
                                {(r.doctorName || 'D').charAt(0).toUpperCase()}
                              </div>
                            )}
                            <div>
                              <p className="text-sm font-medium text-gray-900">
                                Dr. {r.doctorName}
                                <span className="text-xs text-gray-500 font-normal ml-1.5">• {r.specialization}</span>
                              </p>
                              <p className="text-[11px] text-gray-400">
                                {new Date(r.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                                {r.updatedAt && <span className="ml-1">(edited)</span>}
                              </p>
                            </div>
                          </div>

                          {r.canManage && !isEditing && (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleStartEdit(r)}
                                className="px-2.5 py-1 bg-white hover:bg-gray-100 text-gray-700 border border-gray-200 rounded-lg text-xs inline-flex items-center gap-1"
                              >
                                <Pencil size={12} />
                                Edit
                              </button>
                              {isConfirmingDelete ? (
                                <div className="flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-lg px-2 py-0.5">
                                  <span className="text-[11px] text-rose-700">Delete?</span>
                                  <button
                                    type="button"
                                    disabled={deletingReplyId === r._id}
                                    onClick={() => handleDeleteReply(q._id, r._id)}
                                    className="px-2 py-0.5 bg-rose-600 text-white rounded text-[11px]"
                                  >
                                    {deletingReplyId === r._id ? '...' : 'Yes'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteReplyId(null)}
                                    className="px-2 py-0.5 bg-white text-gray-600 border border-gray-200 rounded text-[11px]"
                                  >
                                    No
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteReplyId(r._id)}
                                  className="px-2.5 py-1 bg-white hover:bg-rose-50 text-rose-600 border border-gray-200 rounded-lg text-xs inline-flex items-center gap-1"
                                >
                                  <Trash2 size={12} />
                                  Delete
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {isEditing ? (
                          <div className="space-y-2.5 pt-1">
                            <textarea
                              rows={6}
                              value={editReplyText}
                              onChange={(e) => setEditReplyText(e.target.value)}
                              className="w-full min-h-[150px] p-3.5 bg-white border border-gray-300 rounded-xl text-sm leading-relaxed outline-none focus:border-indigo-500 resize-y"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingReplyId(null);
                                  setEditReplyText('');
                                }}
                                className="px-3.5 py-1.5 bg-white text-gray-600 border border-gray-200 rounded-lg text-xs"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={savingEditId === r._id}
                                onClick={() => handleSaveEdit(q._id, r._id)}
                                className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-medium inline-flex items-center gap-1"
                              >
                                {savingEditId === r._id ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                                Save
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="text-sm sm:text-[15px] text-gray-700 whitespace-pre-line leading-relaxed">
                            {r.message}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Large Doctor Reply Chat Box */}
              {doctorStatus.isVerifiedDoctor && (
                <div className="bg-gray-50/70 border border-gray-200 rounded-xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-gray-700">
                      {q.replies?.some((r) => r.canManage) ? 'Add another reply' : 'Write your reply'}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleAiDraft(q._id)}
                      disabled={draftingId === q._id}
                      className="px-3 py-1 bg-white hover:bg-gray-100 text-gray-700 border border-gray-200 rounded-lg text-xs inline-flex items-center gap-1"
                    >
                      {draftingId === q._id ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                      AI Draft
                    </button>
                  </div>
                  <textarea
                    rows={6}
                    value={replyDrafts[q._id] || ''}
                    onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [q._id]: e.target.value }))}
                    placeholder="Write clear medical guidance for this patient..."
                    className="w-full min-h-[155px] p-3.5 bg-white border border-gray-300 rounded-xl text-sm sm:text-[15px] leading-relaxed outline-none focus:border-indigo-500 resize-y"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => handlePublishReply(q._id)}
                      disabled={replyingId === q._id}
                      className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-lg text-xs sm:text-sm font-medium inline-flex items-center gap-1.5"
                    >
                      {replyingId === q._id ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                      Publish Reply
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default DoctorCommunityPanel;
