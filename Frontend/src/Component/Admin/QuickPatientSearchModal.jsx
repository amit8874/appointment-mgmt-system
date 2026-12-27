import React, { useState, useEffect, useRef } from 'react';
import { Search, X, User, Phone, CalendarPlus, Wallet, ArrowRight, Loader2, Clock } from 'lucide-react';
import api from '../../services/api';
import OviaanSourceBadge from '../../components/common/OviaanSourceBadge';

const QuickPatientSearchModal = ({ isOpen, onClose, onSelectPatient, onRebook, onOpenBilling }) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setResults([]);
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setLoading(false);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const { data } = await api.get('/patients', {
          params: { search: trimmed, limit: 8, page: 1 },
        });
        const list = Array.isArray(data) ? data : (data?.patients || []);
        setResults(list);
        setSelectedIndex(0);
      } catch (err) {
        console.error('Quick search error:', err);
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [query, isOpen]);

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => Math.min(prev + 1, Math.max(0, results.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === 'Enter' && results[selectedIndex]) {
      e.preventDefault();
      onSelectPatient(results[selectedIndex]);
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[10050] flex items-start justify-center pt-16 sm:pt-24 px-4 bg-slate-900/50 backdrop-blur-sm">
      <div className="fixed inset-0" onClick={onClose} />
      <div className="relative w-full max-w-2xl bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-slate-200 dark:border-gray-700 overflow-hidden z-10">
        {/* Search Input */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200 dark:border-gray-700">
          <Search className="w-5 h-5 text-indigo-600 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search patient by Name, Mobile, or Patient ID... (Enter to open)"
            className="w-full bg-transparent text-sm sm:text-base font-medium text-slate-900 dark:text-white placeholder-slate-400 outline-none"
          />
          {loading && <Loader2 className="w-4 h-4 animate-spin text-indigo-600 shrink-0" />}
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-gray-700"
            title="Close (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results */}
        <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-gray-700">
          {!query.trim() ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-gray-400 space-y-1.5">
              <p className="font-bold text-slate-700 dark:text-gray-200">Quick Patient Lookup</p>
              <p>Type a patient's name, 10-digit mobile number, or Patient ID (e.g. 20261101) to jump straight to their profile, Rx, or bills.</p>
            </div>
          ) : loading && results.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">Searching patients...</div>
          ) : results.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-gray-400">
              No patients matched "{query}".
            </div>
          ) : (
            results.map((p, idx) => {
              const name = p.fullName || p.name || `${p.firstName || ''} ${p.lastName || ''}`.trim() || 'Patient';
              const due = Number(p.pendingAmount || 0);
              const isSelected = idx === selectedIndex;

              return (
                <div
                  key={p._id}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    onSelectPatient(p);
                    onClose();
                  }}
                  className={`px-4 py-3 cursor-pointer transition flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                    isSelected ? 'bg-indigo-50/80 dark:bg-indigo-950/30' : 'hover:bg-slate-50 dark:hover:bg-gray-700/40'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 font-black text-xs flex items-center justify-center shrink-0">
                      {name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white truncate">
                          <OviaanSourceBadge record={p} size="xs" />
                          <span className="truncate">{name}</span>
                        </span>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-gray-700 text-slate-600 dark:text-gray-300">
                          {p.patientId}
                        </span>
                        {due > 0 && (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800 inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" /> Due ₹{due.toLocaleString('en-IN')}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-gray-400 flex items-center gap-3 mt-0.5">
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3 h-3" /> {p.mobile || p.phone || 'N/A'}
                        </span>
                        {p.age && <span>{p.age} {p.ageType || 'Yrs'}</span>}
                        {p.gender && <span>{p.gender}</span>}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectPatient(p);
                        onClose();
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <User className="w-3 h-3" /> Profile
                    </button>
                    {onRebook && (
                      <button
                        type="button"
                        onClick={() => {
                          onRebook(p);
                          onClose();
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        <CalendarPlus className="w-3 h-3" /> Book
                      </button>
                    )}
                    {onOpenBilling && (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenBilling(p);
                          onClose();
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        <Wallet className="w-3 h-3" /> Bills
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2 bg-slate-50 dark:bg-gray-900/50 border-t border-slate-200 dark:border-gray-700 flex items-center justify-between text-[11px] text-slate-400">
          <span>Select a patient to open Profile, Book appointment, or view Billing</span>
          <span className="inline-flex items-center gap-1 font-semibold text-indigo-600">
            Instant Lookup <ArrowRight className="w-3 h-3" />
          </span>
        </div>
      </div>
    </div>
  );
};

export default QuickPatientSearchModal;
