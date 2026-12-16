import React, { useState, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import {
  Sparkles,
  Send,
  Plus,
  Menu,
  X,
  MessageSquare,
  Stethoscope,
  ShieldCheck,
  MapPin,
  Copy,
  Check,
  Trash2,
  Home,
  Users,
  ArrowUpRight,
  Loader2
} from 'lucide-react';
import { oviaanAiApi } from '../services/api';
import { toast } from 'react-toastify';

const STORAGE_KEY = 'oviaan_ai_sessions_v1';

const STARTER_PROMPTS = [
  {
    title: 'Dental Pain & Sensitivity',
    prompt: 'I have sharp tooth pain when drinking cold water. What could be the reason and what precautions should I take?'
  },
  {
    title: 'Skin Rash or Allergic Itching',
    prompt: 'I noticed red itchy rashes on my arm since 2 days. What are common causes and when should I see a skin specialist?'
  },
  {
    title: 'Fever, Cold & Body Ache',
    prompt: 'I have mild fever, sore throat, and body ache since yesterday. What home care is safe and when should I visit a doctor?'
  },
  {
    title: 'Find a Verified Specialist',
    prompt: 'I need a verified dentist or general physician for a checkup. Which specialists are available on Oviaan?'
  }
];

const loadSavedSessions = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const OviaanAI = () => {
  const location = useLocation();
  const navigate = useNavigate();

  const [sessions, setSessions] = useState(loadSavedSessions);
  const [activeSessionId, setActiveSessionId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [city, setCity] = useState('');
  const [loading, setLoading] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [copiedId, setCopiedId] = useState(null);

  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);
  const initialHandledRef = useRef(false);

  useEffect(() => {
    document.title = 'Oviaan AI | Instant Health Guidance & Verified Doctors';
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions.slice(0, 15)));
    } catch {
      // Ignore storage quota errors
    }
  }, [sessions]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const persistSession = (sessionId, updatedMessages, titleHint) => {
    setSessions((prev) => {
      const existing = prev.find((s) => s.id === sessionId);
      const firstUserText = titleHint || updatedMessages.find((m) => m.role === 'user')?.content || 'New Health Chat';
      const cleanTitle = firstUserText.slice(0, 48) + (firstUserText.length > 48 ? '...' : '');

      if (existing) {
        return prev.map((s) =>
          s.id === sessionId
            ? { ...s, title: s.title || cleanTitle, messages: updatedMessages, updatedAt: Date.now() }
            : s
        );
      }
      return [
        { id: sessionId, title: cleanTitle, messages: updatedMessages, updatedAt: Date.now() },
        ...prev
      ].slice(0, 15);
    });
  };

  const sendPrompt = async (promptText, opts = {}) => {
    const cleanText = String(promptText || '').trim();
    if (!cleanText || loading) return;

    const sessionId = opts.forceNewSession
      ? `ai_${Date.now()}`
      : activeSessionId || `ai_${Date.now()}`;

    if (!activeSessionId || opts.forceNewSession) {
      setActiveSessionId(sessionId);
    }

    const userMsg = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: cleanText,
      createdAt: Date.now()
    };

    const baseMessages = opts.forceNewSession ? [] : messages;
    const nextMessages = [...baseMessages, userMsg];
    setMessages(nextMessages);
    setInput('');
    if (!opts.keepCity && opts.city) setCity(opts.city);
    setLoading(true);

    persistSession(sessionId, nextMessages, opts.titleHint);

    try {
      const historyPayload = baseMessages.slice(-8).map((m) => ({
        role: m.role,
        content: m.content
      }));

      const res = await oviaanAiApi.chat({
        message: cleanText,
        history: historyPayload,
        category: opts.category || '',
        city: (opts.city !== undefined ? opts.city : city) || ''
      });

      const assistantMsg = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content: res.reply,
        doctors: res.doctors || [],
        matchedSpecialty: res.matchedSpecialty || '',
        createdAt: Date.now()
      };

      const finalMessages = [...nextMessages, assistantMsg];
      setMessages(finalMessages);
      persistSession(sessionId, finalMessages, opts.titleHint);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Oviaan AI could not respond right now.');
      const errorMsg = {
        id: `a_err_${Date.now()}`,
        role: 'assistant',
        content: 'Sorry, I encountered a temporary issue answering that. Please try sending your question again or browse **Find Doctors** on Oviaan.',
        doctors: [],
        createdAt: Date.now()
      };
      const finalMessages = [...nextMessages, errorMsg];
      setMessages(finalMessages);
      persistSession(sessionId, finalMessages, opts.titleHint);
    } finally {
      setLoading(false);
    }
  };

  // Handle incoming question from Community ("Ask Oviaan AI") or ?q= URL param
  useEffect(() => {
    if (initialHandledRef.current) return;

    const initialQuestion = location.state?.initialQuestion;
    const params = new URLSearchParams(location.search);
    const queryQ = params.get('q');

    if (initialQuestion) {
      initialHandledRef.current = true;
      const combined = initialQuestion.description
        ? `${initialQuestion.title}\n\n${initialQuestion.description}`
        : initialQuestion.title;
      sendPrompt(combined, {
        forceNewSession: true,
        category: initialQuestion.category || '',
        city: initialQuestion.city || '',
        titleHint: initialQuestion.title
      });
      // Clear navigation state cleanly so reload doesn't keep re-triggering
      navigate('/oviaan-ai', { replace: true, state: null });
    } else if (queryQ && queryQ.trim()) {
      initialHandledRef.current = true;
      sendPrompt(queryQ.trim(), { forceNewSession: true });
      navigate('/oviaan-ai', { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state, location.search]);

  const handleNewChat = () => {
    setActiveSessionId(null);
    setMessages([]);
    setInput('');
    setSidebarOpen(false);
    textareaRef.current?.focus();
  };

  const handleSelectSession = (session) => {
    setActiveSessionId(session.id);
    setMessages(session.messages || []);
    setSidebarOpen(false);
  };

  const handleDeleteSession = (e, sessionId) => {
    e.stopPropagation();
    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    if (activeSessionId === sessionId) {
      setActiveSessionId(null);
      setMessages([]);
    }
  };

  const handleCopy = (id, text) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendPrompt(input);
    }
  };

  return (
    <div className="h-screen flex bg-[#f8fafc] text-slate-800 font-sans overflow-hidden">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar (ChatGPT / Gemini Style) */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 w-72 bg-[#f1f5f9] border-r border-slate-200 flex flex-col transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand Header */}
        <div className="p-4 flex items-center justify-between border-b border-slate-200/80">
          <Link to="/" className="flex items-center gap-2.5">
            <img src="/logo.png" alt="Oviaan" className="h-9 w-auto" />
            <div>
              <span className="font-semibold text-sm text-slate-900 block leading-none">Oviaan AI</span>
              <span className="text-[11px] text-slate-500">Health Assistant</span>
            </div>
          </Link>
          <button
            onClick={() => setSidebarOpen(false)}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 lg:hidden"
            aria-label="Close sidebar"
          >
            <X size={18} />
          </button>
        </div>

        {/* New Chat Button */}
        <div className="p-3">
          <button
            onClick={handleNewChat}
            className="w-full py-2.5 px-3.5 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl text-sm font-medium text-slate-800 flex items-center gap-2 shadow-2xs transition-colors"
          >
            <Plus size={16} className="text-indigo-600" />
            New Chat
          </button>
        </div>

        {/* Recent Chats & Quick Prompts */}
        <div className="flex-1 overflow-y-auto px-3 space-y-5">
          {sessions.length > 0 && (
            <div>
              <p className="px-2 text-[11px] font-medium text-slate-500 uppercase tracking-wider mb-1.5">
                Recent Chats
              </p>
              <div className="space-y-1">
                {sessions.map((s) => (
                  <div
                    key={s.id}
                    onClick={() => handleSelectSession(s)}
                    className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs cursor-pointer transition-colors ${
                      activeSessionId === s.id
                        ? 'bg-white text-indigo-700 font-medium shadow-2xs border border-slate-200'
                        : 'text-slate-700 hover:bg-slate-200/60'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <MessageSquare size={13} className="shrink-0 text-slate-400" />
                      <span className="truncate">{s.title}</span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteSession(e, s.id)}
                      className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-rose-600 rounded transition-opacity"
                      title="Delete chat"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <p className="px-2 text-[11px] font-medium text-slate-500 uppercase tracking-wider mb-1.5">
              Quick Health Topics
            </p>
            <div className="space-y-1">
              {STARTER_PROMPTS.map((item, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setSidebarOpen(false);
                    sendPrompt(item.prompt, { forceNewSession: true, titleHint: item.title });
                  }}
                  className="w-full text-left px-2.5 py-2 rounded-lg text-xs text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 transition-colors truncate"
                >
                  {item.title}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Bottom Navigation Links */}
        <div className="p-3 border-t border-slate-200/80 space-y-1 text-xs">
          <Link
            to="/community"
            className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-slate-700 hover:bg-slate-200/60 font-medium"
          >
            <Users size={14} className="text-emerald-600" />
            Oviaan Community Q&amp;A
          </Link>
          <Link
            to="/find-doctors"
            className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-slate-700 hover:bg-slate-200/60 font-medium"
          >
            <Stethoscope size={14} className="text-blue-600" />
            Find Verified Doctors
          </Link>
          <Link
            to="/"
            className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-slate-600 hover:bg-slate-200/60"
          >
            <Home size={14} />
            Back to Home
          </Link>
        </div>
      </aside>

      {/* Main Chat Workspace */}
      <div className="flex-1 flex flex-col min-w-0 bg-white">
        {/* Top Bar */}
        <header className="h-14 border-b border-slate-200 px-4 flex items-center justify-between gap-3 shrink-0 bg-white">
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setSidebarOpen(true)}
              className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open menu"
            >
              <Menu size={18} />
            </button>
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-indigo-600 to-blue-500 text-white flex items-center justify-center shadow-xs">
                <Sparkles size={15} />
              </div>
              <span className="font-semibold text-sm sm:text-base text-slate-900">Oviaan AI</span>
              <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-medium">
                <ShieldCheck size={11} />
                Verified Oviaan Doctors Only
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Optional City Input for Local Doctor Matching */}
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 border border-slate-200 rounded-lg bg-slate-50 text-xs">
              <MapPin size={13} className="text-slate-400" />
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Your city (optional)"
                className="w-32 bg-transparent outline-none text-slate-700 placeholder:text-slate-400"
              />
            </div>

            <button
              onClick={handleNewChat}
              className="px-3 py-1.5 border border-slate-200 hover:bg-slate-50 rounded-lg text-xs font-medium text-slate-700 flex items-center gap-1"
            >
              <Plus size={14} />
              <span className="hidden sm:inline">New Chat</span>
            </button>
          </div>
        </header>

        {/* Scrollable Chat Thread */}
        <div className="flex-1 overflow-y-auto px-4 py-6">
          <div className="max-w-3xl mx-auto">
            {messages.length === 0 ? (
              <div className="py-10 sm:py-16 text-center space-y-8">
                <div className="space-y-3">
                  <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-tr from-indigo-600 to-blue-500 text-white flex items-center justify-center shadow-lg shadow-indigo-500/20">
                    <Sparkles size={26} />
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight">
                    How can Oviaan AI help you today?
                  </h1>
                  <p className="text-sm text-slate-500 max-w-lg mx-auto">
                    Ask any health question for instant medical guidance. When you need a real consultation, we recommend only verified doctors registered on Oviaan.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
                  {STARTER_PROMPTS.map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => sendPrompt(item.prompt, { titleHint: item.title })}
                      className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 hover:bg-indigo-50/50 hover:border-indigo-200 transition-all group"
                    >
                      <p className="text-sm font-medium text-slate-900 group-hover:text-indigo-700 mb-1">
                        {item.title}
                      </p>
                      <p className="text-xs text-slate-500 line-clamp-2">{item.prompt}</p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {messages.map((msg) => (
                  <div key={msg.id}>
                    {msg.role === 'user' ? (
                      <div className="flex justify-end">
                        <div className="max-w-[85%] sm:max-w-xl bg-[#eef2ff] border border-indigo-100 text-slate-900 px-4 py-3 rounded-2xl rounded-tr-sm text-sm sm:text-[15px] leading-relaxed whitespace-pre-line">
                          {msg.content}
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start gap-3.5">
                        <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-indigo-600 to-blue-500 text-white flex items-center justify-center shrink-0 mt-0.5">
                          <Sparkles size={15} />
                        </div>

                        <div className="flex-1 min-w-0 space-y-4">
                          <div className="prose prose-slate prose-sm sm:prose-base max-w-none text-slate-800 leading-relaxed [&_h3]:text-base [&_h3]:font-semibold [&_h3]:mt-3 [&_h3]:mb-1.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:mb-2.5">
                            <ReactMarkdown>{msg.content}</ReactMarkdown>
                          </div>

                          {/* Verified Oviaan Software Doctors Cards */}
                          {msg.doctors && msg.doctors.length > 0 && (
                            <div className="pt-2 space-y-2.5">
                              <div className="flex items-center gap-2 text-xs font-medium text-emerald-700">
                                <ShieldCheck size={14} />
                                <span>
                                  Verified {msg.matchedSpecialty ? `${msg.matchedSpecialty} ` : ''}Doctors Available on Oviaan
                                </span>
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {msg.doctors.map((doc) => (
                                  <div
                                    key={doc.id || doc._id}
                                    className="bg-emerald-50/40 border border-emerald-200 rounded-xl p-3.5 flex flex-col justify-between gap-3"
                                  >
                                    <div className="flex items-start gap-3">
                                      {doc.photo ? (
                                        <img
                                          src={doc.photo}
                                          alt={doc.name}
                                          className="w-11 h-11 rounded-full object-cover border border-emerald-200 shrink-0"
                                        />
                                      ) : (
                                        <div className="w-11 h-11 rounded-full bg-emerald-600 text-white font-semibold flex items-center justify-center text-sm shrink-0">
                                          {(doc.name || 'D').charAt(0).toUpperCase()}
                                        </div>
                                      )}
                                      <div className="min-w-0">
                                        <p className="text-sm font-semibold text-slate-900 truncate">
                                          Dr. {doc.name}
                                        </p>
                                        <p className="text-xs text-emerald-800 font-medium truncate">
                                          {doc.specialization}
                                          {doc.experience ? ` • ${doc.experience} yrs` : ''}
                                        </p>
                                        <p className="text-[11px] text-slate-500 truncate">{doc.clinicName}</p>
                                        {doc.address && (
                                          <p className="text-[11px] text-slate-500 truncate">{doc.address}</p>
                                        )}
                                      </div>
                                    </div>

                                    <div className="flex items-center justify-between pt-2 border-t border-emerald-100">
                                      <span className="text-xs font-semibold text-slate-800">
                                        {doc.fee ? `₹${doc.fee} Consultation` : 'Verified Clinic'}
                                      </span>
                                      <Link
                                        to={`/doctor/${doc.id}`}
                                        className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-medium inline-flex items-center gap-1 transition-colors"
                                      >
                                        View &amp; Book
                                        <ArrowUpRight size={12} />
                                      </Link>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => handleCopy(msg.id, msg.content)}
                              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-700 px-2 py-1 rounded-md hover:bg-slate-100 transition-colors"
                            >
                              {copiedId === msg.id ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                              {copiedId === msg.id ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ))}

                {loading && (
                  <div className="flex items-start gap-3.5">
                    <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-indigo-600 to-blue-500 text-white flex items-center justify-center shrink-0">
                      <Loader2 size={15} className="animate-spin" />
                    </div>
                    <div className="text-sm text-slate-500 pt-1.5">
                      Oviaan AI is preparing your answer...
                    </div>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>
            )}
          </div>
        </div>

        {/* Bottom Prompt Bar + Disclaimer */}
        <div className="border-t border-slate-100 bg-white px-4 pt-3 pb-4 shrink-0">
          <div className="max-w-3xl mx-auto">
            <div className="flex items-end gap-2 border border-slate-300 focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-100 rounded-2xl bg-slate-50 focus-within:bg-white p-2.5 transition-all">
              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask Oviaan AI about any health concern or symptom..."
                className="flex-1 bg-transparent px-2 py-1.5 text-sm sm:text-[15px] text-slate-900 placeholder:text-slate-400 outline-none resize-none max-h-36"
              />
              <button
                type="button"
                disabled={!input.trim() || loading}
                onClick={() => sendPrompt(input)}
                className="p-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white rounded-xl transition-colors shrink-0"
                aria-label="Send message"
              >
                <Send size={16} />
              </button>
            </div>

            <p className="text-center text-[11px] text-slate-400 mt-2">
              Oviaan AI can make mistakes. Always check important health information and consult a verified doctor for medical diagnosis or treatment.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default OviaanAI;
