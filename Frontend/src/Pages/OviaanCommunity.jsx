import React, { useState, useEffect, useRef } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import {
  MessageSquarePlus,
  Search,
  ThumbsUp,
  Share2,
  ShieldCheck,
  Stethoscope,
  MessageCircle,
  Send,
  Sparkles,
  Flag,
  Lock,
  ArrowLeft,
  Award,
  User,
  LogOut,
  Edit3,
  Clock,
  Eye,
  MapPin,
  Loader2,
  AlertTriangle,
  Pencil,
  Trash2,
  X,
  Check,
  SlidersHorizontal
} from 'lucide-react';
import PublicHeader from '../components/Shared/PublicHeader';
import PublicFooter from '../components/Shared/PublicFooter';
import CommunityAuthModal from '../components/Community/CommunityAuthModal';
import AskQuestionModal from '../components/Community/AskQuestionModal';
import { communityApi } from '../services/api';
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

const OviaanCommunity = () => {
  const { slug } = useParams();
  const navigate = useNavigate();

  const [questions, setQuestions] = useState([]);
  const [singleQuestion, setSingleQuestion] = useState(null);
  const [categories, setCategories] = useState(DEFAULT_CATEGORIES.slice(1));
  const [categoryCounts, setCategoryCounts] = useState({});
  const [topDoctors, setTopDoctors] = useState([]);
  const [stats, setStats] = useState({ totalQuestions: 0, verifiedDoctorsCount: 0 });
  const [loading, setLoading] = useState(true);

  const [selectedCategory, setSelectedCategory] = useState('All');
  const [sortBy, setSortBy] = useState('latest');
  const [searchInput, setSearchInput] = useState('');
  const [searchText, setSearchText] = useState('');

  // Left Filter Popover (hidden until clicked, closes when applied)
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftCategory, setDraftCategory] = useState('All');
  const [draftSortBy, setDraftSortBy] = useState('latest');
  const filterRef = useRef(null);

  // Community user (WhatsApp OTP)
  const [communityUser, setCommunityUser] = useState(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isAskModalOpen, setIsAskModalOpen] = useState(false);
  const [justPublishedQuestion, setJustPublishedQuestion] = useState(null);

  // Verified CMS Doctor status
  const [doctorStatus, setDoctorStatus] = useState({ isVerifiedDoctor: false, doctor: null, myRepliesCount: 0 });

  // Reply drafts keyed by questionId
  const [replyDrafts, setReplyDrafts] = useState({});
  const [replyingId, setReplyingId] = useState(null);
  const [draftingAiId, setDraftingAiId] = useState(null);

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

  const loadCommunityProfile = async () => {
    const token = localStorage.getItem('community_token');
    if (!token) {
      setCommunityUser(null);
      return;
    }
    try {
      const profile = await communityApi.getProfile();
      setCommunityUser(profile);
    } catch {
      localStorage.removeItem('community_token');
      setCommunityUser(null);
    }
  };

  const loadDoctorStatus = async () => {
    const cmsToken = localStorage.getItem('token');
    if (!cmsToken) {
      setDoctorStatus({ isVerifiedDoctor: false, doctor: null, myRepliesCount: 0 });
      return;
    }
    try {
      const res = await communityApi.getDoctorStatus();
      setDoctorStatus(res);
    } catch {
      setDoctorStatus({ isVerifiedDoctor: false, doctor: null, myRepliesCount: 0 });
    }
  };

  const loadFeed = async () => {
    try {
      setLoading(true);
      if (slug) {
        const [qData, feedMeta] = await Promise.all([
          communityApi.getQuestion(slug),
          communityApi.getQuestions({ limit: 5 })
        ]);
        setSingleQuestion(qData);
        setTopDoctors(feedMeta.topDoctors || []);
        setStats(feedMeta.stats || { totalQuestions: 0, verifiedDoctorsCount: 0 });
      } else {
        setSingleQuestion(null);
        const data = await communityApi.getQuestions({
          category: selectedCategory,
          sort: sortBy,
          search: searchText.trim(),
          limit: 20
        });
        setQuestions(data.questions || []);
        if (data.categories?.length) setCategories(data.categories);
        setCategoryCounts(data.categoryCounts || {});
        setTopDoctors(data.topDoctors || []);
        setStats(data.stats || { totalQuestions: 0, verifiedDoctorsCount: 0 });
      }
    } catch (err) {
      if (slug) {
        toast.error('Question not found');
        navigate('/community');
      } else {
        toast.error('Failed to load community questions');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCommunityProfile();
    loadDoctorStatus();
  }, []);

  useEffect(() => {
    const timer = setTimeout(loadFeed, slug ? 0 : 200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, selectedCategory, sortBy, searchText]);

  // Dynamic SEO Title, Meta Tags & QAPage JSON-LD
  useEffect(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.oviaan.com';
    const title = singleQuestion
      ? `${singleQuestion.title} | Ask Verified Doctors - Oviaan Community`
      : 'Oviaan Community | Ask Health Questions to Verified Doctors Free';
    const description = singleQuestion
      ? `${singleQuestion.description.slice(0, 150)}... Read verified doctor answers on Oviaan Community.`
      : 'Ask your health questions publicly or anonymously and get trusted medical guidance from Verified Doctors on Oviaan Community.';
    const url = singleQuestion
      ? `${origin}/community/q/${singleQuestion.slug}`
      : `${origin}/community`;

    document.title = title;

    const upsertMeta = (sel, attr, val, content) => {
      let el = document.head.querySelector(sel);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, val);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };
    upsertMeta('meta[name="description"]', 'name', 'description', description);
    upsertMeta('meta[property="og:title"]', 'property', 'og:title', title);
    upsertMeta('meta[property="og:description"]', 'property', 'og:description', description);
    upsertMeta('meta[property="og:url"]', 'property', 'og:url', url);

    let jsonLd = document.getElementById('community-jsonld');
    if (!jsonLd) {
      jsonLd = document.createElement('script');
      jsonLd.id = 'community-jsonld';
      jsonLd.type = 'application/ld+json';
      document.head.appendChild(jsonLd);
    }

    if (singleQuestion) {
      jsonLd.textContent = JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'QAPage',
        mainEntity: {
          '@type': 'Question',
          name: singleQuestion.title,
          text: singleQuestion.description,
          dateCreated: singleQuestion.createdAt,
          answerCount: singleQuestion.replies?.length || 0,
          upvoteCount: singleQuestion.helpfulCount || 0,
          author: {
            '@type': 'Person',
            name: singleQuestion.author?.name || 'Anonymous Patient'
          },
          suggestedAnswer: (singleQuestion.replies || []).map((r) => ({
            '@type': 'Answer',
            text: r.message,
            dateCreated: r.createdAt,
            upvoteCount: r.helpfulCount || 0,
            author: {
              '@type': 'Person',
              name: `Dr. ${r.doctorName}`
            }
          }))
        }
      });
    } else {
      jsonLd.textContent = JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: title,
        description,
        url
      });
    }

    return () => {
      const el = document.getElementById('community-jsonld');
      if (el) el.remove();
    };
  }, [singleQuestion]);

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
    setDraftSortBy('latest');
    setSelectedCategory('All');
    setSortBy('latest');
    setFilterOpen(false);
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setSearchText(searchInput);
  };

  const handleQuestionCreated = (newQ) => {
    if (!slug) {
      setQuestions((prev) => [newQ, ...prev]);
      setStats((prev) => ({ ...prev, totalQuestions: (prev.totalQuestions || 0) + 1 }));
    }
    setJustPublishedQuestion(newQ);
  };

  const handleToggleHelpful = async (qId) => {
    try {
      const res = await communityApi.toggleHelpful(qId);
      const updater = (item) =>
        item._id === qId
          ? { ...item, helpfulCount: res.helpfulCount, hasVotedHelpful: res.hasVotedHelpful }
          : item;
      setQuestions((prev) => prev.map(updater));
      if (singleQuestion?._id === qId) {
        setSingleQuestion((prev) => updater(prev));
      }
    } catch {
      toast.error('Could not update vote');
    }
  };

  const handleToggleReplyHelpful = async (qId, replyId) => {
    try {
      const res = await communityApi.toggleReplyHelpful(qId, replyId);
      const updater = (item) => {
        if (item._id !== qId) return item;
        return {
          ...item,
          replies: (item.replies || []).map((r) =>
            r._id === replyId
              ? { ...r, helpfulCount: res.helpfulCount, hasVotedHelpful: res.hasVotedHelpful }
              : r
          )
        };
      };
      setQuestions((prev) => prev.map(updater));
      if (singleQuestion?._id === qId) {
        setSingleQuestion((prev) => updater(prev));
      }
    } catch {
      toast.error('Could not update vote');
    }
  };

  const handleReplySubmit = async (qId) => {
    const text = (replyDrafts[qId] || '').trim();
    if (text.length < 10) {
      toast.error('Please write at least 10 characters in your medical reply');
      return;
    }
    try {
      setReplyingId(qId);
      const updated = await communityApi.replyToQuestion(qId, text);
      setReplyDrafts((prev) => ({ ...prev, [qId]: '' }));
      setQuestions((prev) => prev.map((q) => (q._id === qId ? updated : q)));
      if (singleQuestion?._id === qId) {
        setSingleQuestion(updated);
      }
      toast.success('Verified Doctor reply published!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to publish reply');
    } finally {
      setReplyingId(null);
    }
  };

  const handleAiDraft = async (qId) => {
    try {
      setDraftingAiId(qId);
      const res = await communityApi.generateAiDraft(qId);
      if (res?.draft) {
        setReplyDrafts((prev) => ({ ...prev, [qId]: res.draft }));
        toast.info('AI draft generated — please review before publishing.');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not generate AI draft');
    } finally {
      setDraftingAiId(null);
    }
  };

  const handleStartEditReply = (reply) => {
    setEditingReplyId(reply._id);
    setEditReplyText(reply.message || '');
    setConfirmDeleteReplyId(null);
  };

  const handleSaveEditReply = async (qId, replyId) => {
    const msg = editReplyText.trim();
    if (msg.length < 10) {
      toast.error('Reply must be at least 10 characters long');
      return;
    }
    try {
      setSavingEditId(replyId);
      const updated = await communityApi.updateReply(qId, replyId, msg);
      setQuestions((prev) => prev.map((q) => (q._id === qId ? updated : q)));
      if (singleQuestion?._id === qId) {
        setSingleQuestion(updated);
      }
      setEditingReplyId(null);
      setEditReplyText('');
      toast.success('Reply updated!');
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
      if (singleQuestion?._id === qId) {
        setSingleQuestion(updated);
      }
      setConfirmDeleteReplyId(null);
      toast.success('Reply deleted');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete reply');
    } finally {
      setDeletingReplyId(null);
    }
  };

  const handleShareWhatsApp = (q) => {
    const url = `${window.location.origin}/community/q/${q.slug}`;
    const text = `Check this health Q&A answered by Verified Doctors on Oviaan Community:\n"${q.title}"\n${url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  const handleReport = async (qId) => {
    try {
      const res = await communityApi.reportQuestion(qId);
      toast.success(res.message || 'Reported for review');
    } catch {
      toast.error('Failed to report question');
    }
  };

  const handleCommunityLogout = () => {
    localStorage.removeItem('community_token');
    setCommunityUser(null);
    toast.info('Logged out of Community profile');
  };

  const allCategoryOptions = ['All', ...categories.filter((c) => c !== 'All')];
  const sortLabelMap = {
    latest: 'Latest',
    helpful: 'Most Helpful',
    unanswered: 'Unanswered',
    'my-replies': 'My Replies'
  };
  const hasActiveFilter = selectedCategory !== 'All' || sortBy !== 'latest';
  const displayList = singleQuestion ? [singleQuestion] : questions;

  return (
    <div className="min-h-screen bg-[#f8fafc] font-sans text-slate-800">
      <PublicHeader />

      {/* Simple, Clean Top Banner */}
      <section className="pt-28 pb-6 px-4 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-xs text-indigo-700 font-medium mb-1">
              <Stethoscope size={14} />
              <span>Oviaan Public Health Q&amp;A</span>
              <span className="text-slate-300">•</span>
              <span className="text-slate-600">{stats.totalQuestions} Questions</span>
              <span className="text-slate-300">•</span>
              <span className="text-emerald-700">{stats.verifiedDoctorsCount} Verified Doctors</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-semibold text-slate-900 tracking-tight">
              Oviaan Community
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Ask your health questions publicly or anonymously and get clear answers from Verified Doctors.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {communityUser ? (
              <div className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 flex items-center gap-2.5">
                {communityUser.avatar ? (
                  <img src={communityUser.avatar} alt={communityUser.name} className="w-7 h-7 rounded-full object-cover border border-slate-200" />
                ) : (
                  <div className="w-7 h-7 rounded-full bg-indigo-600 text-white font-medium text-xs flex items-center justify-center">
                    {(communityUser.name || 'U').charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="text-left leading-tight">
                  <p className="text-xs font-medium text-slate-900">{communityUser.name || 'Member'}</p>
                  <p className="text-[10px] text-emerald-700">WhatsApp Verified</p>
                </div>
                <button
                  onClick={() => setIsAuthModalOpen(true)}
                  className="p-1 text-slate-400 hover:text-indigo-600 rounded"
                  title="Edit Profile"
                >
                  <Edit3 size={13} />
                </button>
                <button
                  onClick={handleCommunityLogout}
                  className="p-1 text-slate-400 hover:text-rose-600 rounded"
                  title="Logout"
                >
                  <LogOut size={13} />
                </button>
              </div>
            ) : (
              <button
                onClick={() => setIsAuthModalOpen(true)}
                className="px-4 py-2 bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-300 rounded-xl font-medium text-xs sm:text-sm flex items-center gap-1.5 transition-colors"
              >
                <MessageCircle size={15} />
                WhatsApp Login
              </button>
            )}

            <Link
              to="/oviaan-ai"
              className="px-4 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl font-medium text-xs sm:text-sm flex items-center gap-1.5 transition-colors"
            >
              <Sparkles size={15} />
              Ask Oviaan AI
            </Link>

            <button
              onClick={() => setIsAskModalOpen(true)}
              className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-medium text-xs sm:text-sm flex items-center gap-1.5 shadow-sm transition-colors"
            >
              <MessageSquarePlus size={16} />
              Ask a Question
            </button>
          </div>
        </div>

        {/* Simple Toolbar: Filter on Left, Search + Search Button in Middle */}
        {!slug && (
          <div className="max-w-7xl mx-auto mt-5 pt-4 border-t border-slate-100 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            {/* Left: Filter Button (all options inside, hidden until clicked) */}
            <div className="relative flex items-center gap-2 shrink-0" ref={filterRef}>
              <button
                type="button"
                onClick={openFilterPopover}
                className={`px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-medium flex items-center gap-2 transition-colors ${
                  hasActiveFilter
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <SlidersHorizontal size={15} />
                <span>
                  Filter
                  {selectedCategory !== 'All'
                    ? `: ${selectedCategory}`
                    : sortBy !== 'latest'
                    ? `: ${sortLabelMap[sortBy]}`
                    : ''}
                </span>
              </button>

              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={handleResetFilter}
                  className="text-xs text-slate-500 hover:text-slate-800 px-2 py-1"
                >
                  Reset
                </button>
              )}

              {filterOpen && (
                <div className="absolute left-0 top-full mt-2 w-72 sm:w-80 bg-white border border-slate-200 rounded-xl shadow-xl p-4 z-50 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <span className="text-xs font-semibold text-slate-800">Filter Questions</span>
                    <button
                      type="button"
                      onClick={handleResetFilter}
                      className="text-xs text-slate-500 hover:text-slate-800"
                    >
                      Reset
                    </button>
                  </div>

                  {/* Sort / View */}
                  <div>
                    <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wide mb-1.5">Show</p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {[
                        { id: 'latest', label: 'Latest' },
                        { id: 'helpful', label: 'Most Helpful' },
                        { id: 'unanswered', label: 'Unanswered' },
                        ...(doctorStatus.isVerifiedDoctor
                          ? [{ id: 'my-replies', label: `My Replies (${doctorStatus.myRepliesCount || 0})` }]
                          : [])
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setDraftSortBy(opt.id)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs text-left border transition-colors ${
                            draftSortBy === opt.id
                              ? 'bg-indigo-50 text-indigo-700 border-indigo-300 font-medium'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Specialty / Category List */}
                  <div>
                    <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wide mb-1.5">
                      Specialty / Category
                    </p>
                    <div className="max-h-56 overflow-y-auto border border-slate-100 rounded-lg divide-y divide-slate-100">
                      {allCategoryOptions.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setDraftCategory(cat)}
                          className={`w-full px-3 py-2 text-xs text-left flex items-center justify-between transition-colors ${
                            draftCategory === cat
                              ? 'bg-indigo-50 text-indigo-700 font-medium'
                              : 'bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span>
                            {cat}
                            {cat !== 'All' && categoryCounts[cat] ? ` (${categoryCounts[cat]})` : ''}
                          </span>
                          {draftCategory === cat && <Check size={13} className="text-indigo-600" />}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setFilterOpen(false)}
                      className="px-3 py-1.5 text-xs text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"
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

            {/* Middle: Search Input + Search Button */}
            <form
              onSubmit={handleSearchSubmit}
              className="flex-1 max-w-xl mx-auto w-full flex items-center border border-slate-300 rounded-xl bg-slate-50 focus-within:bg-white focus-within:border-blue-500 overflow-hidden transition-colors"
            >
              <Search size={16} className="text-slate-400 ml-3.5 shrink-0" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  if (!e.target.value.trim()) setSearchText('');
                }}
                placeholder="Search symptoms, tooth pain, skin, fever, questions..."
                className="w-full px-3 py-2 text-sm text-slate-800 bg-transparent outline-none"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setSearchText('');
                  }}
                  className="p-1.5 text-slate-400 hover:text-slate-600 shrink-0"
                  aria-label="Clear search"
                >
                  <X size={14} />
                </button>
              )}
              <button
                type="submit"
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-medium shrink-0 transition-colors"
              >
                Search
              </button>
            </form>

            {/* Right: Subtle Verified Doctor indicator (if logged in) */}
            <div className="hidden md:flex items-center justify-end min-w-[140px] shrink-0">
              {doctorStatus.isVerifiedDoctor && doctorStatus.doctor && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
                  <ShieldCheck size={14} className="text-emerald-600" />
                  Dr. {doctorStatus.doctor.name}
                </span>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left/Center Column: Feed or Single Thread */}
        <div className="lg:col-span-8 space-y-5">
          {slug && (
            <button
              onClick={() => navigate('/community')}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:text-indigo-800"
            >
              <ArrowLeft size={16} />
              Back to all community questions
            </button>
          )}

          {/* Questions List */}
          {loading ? (
            <div className="space-y-4">
              {[1, 2, 3].map((n) => (
                <div key={n} className="bg-white rounded-xl border border-slate-200 p-5 animate-pulse space-y-3">
                  <div className="h-4 bg-slate-200 rounded w-1/3" />
                  <div className="h-5 bg-slate-200 rounded w-3/4" />
                  <div className="h-14 bg-slate-100 rounded w-full" />
                </div>
              ))}
            </div>
          ) : displayList.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center">
              <MessageSquarePlus className="w-10 h-10 text-indigo-300 mx-auto mb-2" />
              <h3 className="text-base font-semibold text-slate-900">No questions match yet</h3>
              <p className="text-sm text-slate-500 mt-1 mb-5">
                Be the first to ask a question here — Verified Doctors are ready to help.
              </p>
              <button
                onClick={() => setIsAskModalOpen(true)}
                className="px-5 py-2.5 bg-blue-600 text-white rounded-xl font-medium text-sm hover:bg-blue-700"
              >
                Ask a Question Now
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {displayList.map((q) => (
                <article
                  key={q._id}
                  className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4"
                >
                  {/* User Question Block — Subtle Blue/Slate Color Accent */}
                  <div className="bg-gradient-to-br from-blue-50/60 via-slate-50/60 to-white border border-blue-100 border-l-4 border-l-blue-500 rounded-xl p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <div className="flex items-center gap-3">
                        {q.author?.avatar ? (
                          <img src={q.author.avatar} alt={q.author.name} className="w-9 h-9 rounded-full object-cover border border-blue-200" />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center">
                            <User size={16} />
                          </div>
                        )}
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-medium text-slate-900">{q.author?.name || 'Anonymous Patient'}</span>
                            <span className="text-[11px] px-2 py-0.5 rounded-md bg-blue-100/80 text-blue-800 font-medium">
                              Patient Question
                            </span>
                            {q.author?.isVerifiedUser && (
                              <span className="text-[11px] px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                                WhatsApp Verified
                              </span>
                            )}
                            <span className="text-[11px] px-2 py-0.5 rounded-md bg-white text-indigo-700 border border-indigo-100">
                              {q.category}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 text-xs text-slate-400 mt-0.5 flex-wrap">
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
                          </div>
                        </div>
                      </div>

                      <button
                        onClick={() => handleReport(q._id)}
                        className="p-1.5 text-slate-400 hover:text-rose-500 rounded-lg hover:bg-white"
                        title="Report inappropriate content"
                      >
                        <Flag size={14} />
                      </button>
                    </div>

                    <Link
                      to={`/community/q/${q.slug}`}
                      className="block text-base md:text-lg font-semibold text-slate-900 hover:text-blue-600 transition-colors mb-1.5"
                    >
                      {q.title}
                    </Link>
                    <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                      {q.description}
                    </p>

                    {q.attachmentUrl && (
                      <div className="mt-3">
                        <img
                          src={q.attachmentUrl}
                          alt="Patient uploaded symptom reference"
                          className="max-h-72 rounded-xl border border-slate-200 object-contain bg-white"
                        />
                      </div>
                    )}
                    {q.attachmentLocked && (
                      <div className="mt-3 bg-white border border-slate-200 rounded-xl p-2.5 flex items-center gap-2 text-xs text-slate-600">
                        <Lock size={14} className="text-indigo-500 shrink-0" />
                        <span>Patient attached a private medical photo (visible only to Verified Doctors).</span>
                      </div>
                    )}
                  </div>

                  {/* Engagement Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => handleToggleHelpful(q._id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                          q.hasVotedHelpful
                            ? 'bg-blue-50 text-blue-700 border-blue-200'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <ThumbsUp size={13} />
                        Helpful ({q.helpfulCount || 0})
                      </button>

                      <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                        <MessageCircle size={14} />
                        {q.replies?.length || 0} Verified {q.replies?.length === 1 ? 'Reply' : 'Replies'}
                      </span>

                      <span className="hidden sm:inline-flex items-center gap-1 text-xs text-slate-400">
                        <Eye size={13} />
                        {q.viewsCount || 0}
                      </span>
                    </div>

                    <button
                      onClick={() => handleShareWhatsApp(q)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition-colors"
                    >
                      <Share2 size={13} />
                      Share on WhatsApp
                    </button>
                  </div>

                  {/* Verified Doctor Replies — Distinct Emerald/Teal Color Effect */}
                  {q.replies && q.replies.length > 0 && (
                    <div className="space-y-3 pt-2 border-t border-slate-100">
                      {q.replies.map((reply) => {
                        const isEditing = editingReplyId === reply._id;
                        const isConfirmingDelete = confirmDeleteReplyId === reply._id;
                        return (
                          <div
                            key={reply._id}
                            className="bg-gradient-to-br from-emerald-50/80 via-teal-50/40 to-blue-50/40 border border-emerald-200 border-l-4 border-l-emerald-500 rounded-xl p-4 sm:p-5 space-y-3"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="flex items-center gap-3">
                                {reply.doctorPhoto ? (
                                  <img
                                    src={reply.doctorPhoto}
                                    alt={reply.doctorName}
                                    className="w-10 h-10 rounded-full object-cover border-2 border-white shadow-xs"
                                  />
                                ) : (
                                  <div className="w-10 h-10 rounded-full bg-emerald-600 text-white font-semibold flex items-center justify-center text-sm shadow-xs">
                                    {(reply.doctorName || 'D').charAt(0).toUpperCase()}
                                  </div>
                                )}
                                <div>
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-semibold text-sm sm:text-base text-slate-900">
                                      Dr. {reply.doctorName}
                                    </span>
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-medium">
                                      <ShieldCheck size={10} />
                                      Verified Doctor
                                    </span>
                                  </div>
                                  <p className="text-xs text-emerald-800">
                                    {reply.specialization}
                                    {reply.qualification ? ` • ${reply.qualification}` : ''}
                                    {reply.experience ? ` • ${reply.experience} yrs exp` : ''}
                                  </p>
                                  {reply.clinicName && (
                                    <p className="text-[11px] text-slate-500">{reply.clinicName}</p>
                                  )}
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                {reply.canManage && !isEditing && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleStartEditReply(reply)}
                                      className="px-2.5 py-1 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs flex items-center gap-1"
                                    >
                                      <Pencil size={12} />
                                      Edit
                                    </button>
                                    {isConfirmingDelete ? (
                                      <div className="flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-lg px-2 py-0.5">
                                        <span className="text-[11px] text-rose-700">Delete?</span>
                                        <button
                                          type="button"
                                          disabled={deletingReplyId === reply._id}
                                          onClick={() => handleDeleteReply(q._id, reply._id)}
                                          className="px-2 py-0.5 bg-rose-600 text-white rounded text-[11px]"
                                        >
                                          {deletingReplyId === reply._id ? '...' : 'Yes'}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteReplyId(null)}
                                          className="px-2 py-0.5 bg-white text-slate-600 border border-slate-200 rounded text-[11px]"
                                        >
                                          No
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteReplyId(reply._id)}
                                        className="px-2.5 py-1 bg-white hover:bg-rose-50 text-rose-600 border border-slate-200 rounded-lg text-xs flex items-center gap-1"
                                      >
                                        <Trash2 size={12} />
                                        Delete
                                      </button>
                                    )}
                                  </>
                                )}

                                {reply.doctorId && (
                                  <Link
                                    to={`/doctor/${reply.doctorId}`}
                                    className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-medium text-center shrink-0 transition-colors"
                                  >
                                    Book Appointment
                                  </Link>
                                )}
                              </div>
                            </div>

                            {isEditing ? (
                              <div className="space-y-2.5 pt-1">
                                <textarea
                                  rows={6}
                                  value={editReplyText}
                                  onChange={(e) => setEditReplyText(e.target.value)}
                                  className="w-full min-h-[150px] p-3.5 bg-white border border-emerald-300 rounded-xl text-sm sm:text-[15px] leading-relaxed outline-none focus:ring-2 focus:ring-emerald-500 resize-y"
                                />
                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingReplyId(null);
                                      setEditReplyText('');
                                    }}
                                    className="px-3.5 py-1.5 bg-white text-slate-600 border border-slate-200 rounded-lg text-xs flex items-center gap-1"
                                  >
                                    <X size={13} />
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    disabled={savingEditId === reply._id}
                                    onClick={() => handleSaveEditReply(q._id, reply._id)}
                                    className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-medium flex items-center gap-1"
                                  >
                                    {savingEditId === reply._id ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                                    Save
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <p className="text-sm sm:text-[15px] text-slate-800 leading-relaxed whitespace-pre-line">
                                {reply.message}
                              </p>
                            )}

                            <div className="pt-1 flex items-center justify-between text-xs">
                              <button
                                onClick={() => handleToggleReplyHelpful(q._id, reply._id)}
                                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg font-medium border transition-colors ${
                                  reply.hasVotedHelpful
                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                }`}
                              >
                                <ThumbsUp size={12} />
                                Helpful ({reply.helpfulCount || 0})
                              </button>
                              <span className="text-[11px] text-slate-500">
                                Answered {new Date(reply.createdAt).toLocaleDateString('en-GB')}
                                {reply.updatedAt ? ' (edited)' : ''}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Inline Verified Doctor Reply Box */}
                  {doctorStatus.isVerifiedDoctor && (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
                          <Stethoscope size={15} className="text-emerald-600" />
                          Reply as Dr. {doctorStatus.doctor?.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleAiDraft(q._id)}
                          disabled={draftingAiId === q._id}
                          className="inline-flex items-center gap-1.5 px-3 py-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs transition-colors"
                        >
                          {draftingAiId === q._id ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : (
                            <Sparkles size={12} />
                          )}
                          AI Draft
                        </button>
                      </div>
                      <textarea
                        rows={6}
                        value={replyDrafts[q._id] || ''}
                        onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [q._id]: e.target.value }))}
                        placeholder="Write clear medical guidance for this patient..."
                        className="w-full min-h-[155px] p-3.5 bg-white border border-slate-300 rounded-xl text-sm sm:text-[15px] leading-relaxed outline-none focus:ring-2 focus:ring-emerald-500 resize-y"
                      />
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleReplySubmit(q._id)}
                          disabled={replyingId === q._id}
                          className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-lg text-xs sm:text-sm font-medium flex items-center gap-1.5"
                        >
                          {replyingId === q._id ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                          Publish Answer
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>

        {/* Right Sidebar — Simple & Valuable Info */}
        <aside className="lg:col-span-4 space-y-5">
          {/* Top Contributors */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
            <div className="flex items-center gap-2 mb-3">
              <Award className="w-4 h-4 text-amber-500" />
              <h2 className="font-semibold text-sm text-slate-900">Top Community Doctors</h2>
            </div>
            {topDoctors.length === 0 ? (
              <p className="text-xs text-slate-500">
                Verified doctors answering questions appear here on the community leaderboard.
              </p>
            ) : (
              <div className="space-y-2.5">
                {topDoctors.map((doc, idx) => (
                  <Link
                    key={doc._id || idx}
                    to={doc._id ? `/doctor/${doc._id}` : '/find-doctors'}
                    className="flex items-center justify-between gap-3 p-2 rounded-xl hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {doc.doctorPhoto ? (
                        <img src={doc.doctorPhoto} alt={doc.doctorName} className="w-9 h-9 rounded-full object-cover shrink-0 border border-slate-200" />
                      ) : (
                        <div className="w-9 h-9 rounded-full bg-indigo-50 text-indigo-700 font-semibold text-xs flex items-center justify-center shrink-0">
                          {(doc.doctorName || 'D').charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">Dr. {doc.doctorName}</p>
                        <p className="text-[11px] text-slate-500 truncate">{doc.specialization}</p>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 rounded-md text-[11px] font-medium shrink-0">
                      {doc.repliesCount} {doc.repliesCount === 1 ? 'reply' : 'replies'}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Are you a Verified Doctor? */}
          {!doctorStatus.isVerifiedDoctor && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
              <div className="flex items-center gap-2 mb-1.5">
                <Stethoscope className="w-4 h-4 text-indigo-600" />
                <h3 className="font-semibold text-sm text-slate-900">Are you a Doctor?</h3>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed mb-3.5">
                Sign in with your verified Oviaan account to answer patient questions and receive appointment bookings.
              </p>
              <div className="flex gap-2">
                <Link
                  to="/login"
                  className="flex-1 text-center py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-medium text-xs transition-colors"
                >
                  Doctor Login
                </Link>
                <Link
                  to="/register-organization"
                  className="flex-1 text-center py-2 bg-white border border-slate-300 text-slate-700 rounded-lg font-medium text-xs hover:bg-slate-50 transition-colors"
                >
                  Register Clinic
                </Link>
              </div>
            </div>
          )}

          {/* Medical Disclaimer */}
          <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <h4 className="text-xs font-semibold text-amber-900">Medical Disclaimer</h4>
              <p className="text-xs text-amber-800 leading-relaxed mt-1">
                Information shared on Oviaan Community is for educational guidance only and does not replace an in-person examination. In an emergency, visit a hospital immediately.
              </p>
            </div>
          </div>
        </aside>
      </main>

      <PublicFooter />

      {/* Modals */}
      <CommunityAuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        existingUser={communityUser}
        onAuthSuccess={(user) => setCommunityUser(user)}
      />

      <AskQuestionModal
        isOpen={isAskModalOpen}
        onClose={() => setIsAskModalOpen(false)}
        communityUser={communityUser}
        onOpenAuth={() => setIsAuthModalOpen(true)}
        onQuestionCreated={handleQuestionCreated}
      />

      {/* Post-Publish Quick Answer Modal: Ask Oviaan AI */}
      {justPublishedQuestion && (
        <div className="fixed inset-0 z-[230] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-6 space-y-4 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-indigo-600 to-blue-500 text-white flex items-center justify-center shrink-0 shadow-md shadow-indigo-500/20">
                  <Sparkles size={20} />
                </div>
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                    Question Published!
                  </span>
                  <h3 className="text-base font-semibold text-slate-900 leading-snug">
                    Want a quick answer right now?
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const published = justPublishedQuestion;
                  setJustPublishedQuestion(null);
                  if (slug && published?.slug) navigate(`/community/q/${published.slug}`);
                }}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-700">
              <p className="font-medium text-slate-900 line-clamp-2">&ldquo;{justPublishedQuestion.title}&rdquo;</p>
              <p className="text-slate-500 mt-1">
                Verified doctors will answer on Community soon. Meanwhile, <strong>Oviaan AI</strong> can give you an instant guidance reply and match verified Oviaan doctors.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  const q = justPublishedQuestion;
                  setJustPublishedQuestion(null);
                  navigate('/oviaan-ai', { state: { initialQuestion: q } });
                }}
                className="flex-1 py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-medium flex items-center justify-center gap-2 shadow-sm transition-colors"
              >
                <Sparkles size={15} />
                Ask Oviaan AI
              </button>
              <button
                type="button"
                onClick={() => {
                  const published = justPublishedQuestion;
                  setJustPublishedQuestion(null);
                  if (slug && published?.slug) navigate(`/community/q/${published.slug}`);
                }}
                className="py-2.5 px-4 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl text-sm font-medium transition-colors"
              >
                Stay on Community
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default OviaanCommunity;
