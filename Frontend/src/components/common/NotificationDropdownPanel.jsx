import React, { useState, useRef, useEffect } from 'react';
import { Bell, ChevronDown, Calendar, Mail, FileText, Check, Loader2 } from 'lucide-react';

/**
 * Shared notification dropdown/panel matching the cleared-activity design:
 * - Defaults to 'Unread': shows unread notifications when any remain, and
 *   renders the lush "You've cleared all activity" view once all notifications are read.
 * - Includes an "Unread / All" filter selector in the header.
 */
const NotificationDropdownPanel = ({
  notifications = [],
  loading = false,
  onNotificationClick,
  onMarkAllAsRead,
  onClose,
  className = '',
}) => {
  const [filterMode, setFilterMode] = useState('unread'); // 'unread' | 'all'
  const [filterOpen, setFilterOpen] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const filterRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (filterRef.current && !filterRef.current.contains(e.target)) {
        setFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const isItemRead = (n) => Boolean(n?.isRead || n?.read);
  const unreadItems = (notifications || []).filter((n) => !isItemRead(n));
  const displayedItems = filterMode === 'unread' ? unreadItems : notifications || [];

  const handleMarkAll = async () => {
    if (!onMarkAllAsRead || unreadItems.length === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      await onMarkAllAsRead();
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <div
      className={`bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-slate-200/90 dark:border-gray-700 overflow-hidden ${className}`}
    >
      {/* Top Header */}
      <div className="px-4 py-3.5 flex items-center justify-between gap-2 border-b border-slate-100 dark:border-gray-700">
        <div className="flex items-center gap-2.5">
          <Bell className="w-4 h-4 text-slate-600 dark:text-slate-300 fill-slate-500/80" />
          <h3 className="text-sm sm:text-[15px] font-semibold text-slate-900 dark:text-white">
            Notifications
          </h3>
          {unreadItems.length > 0 && (
            <span className="px-1.5 py-0.5 text-[11px] font-bold rounded-full bg-[#EDE9FE] text-[#5B21B6]">
              {unreadItems.length}
            </span>
          )}
        </div>

        {/* Unread / All Dropdown Pill */}
        <div className="relative" ref={filterRef}>
          <button
            type="button"
            onClick={() => setFilterOpen((p) => !p)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EDE9FE] hover:bg-[#DDD6FE] text-[#5B21B6] text-xs font-semibold transition-colors cursor-pointer"
          >
            <span>{filterMode === 'unread' ? 'Unread' : 'All'}</span>
            <ChevronDown size={13} className={`transition-transform ${filterOpen ? 'rotate-180' : ''}`} />
          </button>

          {filterOpen && (
            <div className="absolute right-0 top-full mt-1.5 w-32 bg-white dark:bg-gray-800 border border-slate-200 dark:border-gray-700 rounded-xl shadow-xl py-1 z-50 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setFilterMode('unread');
                  setFilterOpen(false);
                }}
                className={`w-full px-3 py-2 text-left flex items-center justify-between cursor-pointer ${
                  filterMode === 'unread'
                    ? 'bg-purple-50 text-[#5B21B6]'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-gray-700'
                }`}
              >
                <span>Unread</span>
                {filterMode === 'unread' && <Check size={12} />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setFilterMode('all');
                  setFilterOpen(false);
                }}
                className={`w-full px-3 py-2 text-left flex items-center justify-between cursor-pointer ${
                  filterMode === 'all'
                    ? 'bg-purple-50 text-[#5B21B6]'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-gray-700'
                }`}
              >
                <span>All</span>
                {filterMode === 'all' && <Check size={12} />}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Body */}
      {loading ? (
        <div className="p-8 flex flex-col items-center justify-center gap-2 text-slate-400 text-xs">
          <Loader2 className="w-5 h-5 animate-spin text-[#5B21B6]" />
          <span>Loading notifications...</span>
        </div>
      ) : displayedItems.length === 0 ? (
        /* Cleared Activity Empty State matching screenshot */
        <div className="px-4 pt-3 pb-6 bg-white dark:bg-gray-800">
          <div
            className="relative rounded-2xl overflow-hidden px-5 py-6 shadow-inner"
            style={{
              background:
                'radial-gradient(circle at 22% 18%, rgba(163, 217, 119, 0.35), transparent 45%), radial-gradient(circle at 82% 75%, rgba(101, 163, 64, 0.32), transparent 50%), linear-gradient(135deg, #2b441b 0%, #3d5c27 45%, #1c2f13 100%)',
            }}
          >
            {/* Floating soft bokeh orbs */}
            <div className="absolute -top-6 -right-6 w-24 h-24 rounded-full bg-lime-200/15 blur-xl pointer-events-none" />
            <div className="absolute -bottom-8 -left-6 w-28 h-28 rounded-full bg-emerald-200/10 blur-2xl pointer-events-none" />

            {/* White Activity Card inside green botanical banner */}
            <div className="relative bg-white/95 rounded-2xl shadow-lg p-3.5 max-w-[260px] mx-auto border border-white/60">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold text-slate-800">Activity</span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#E3EFE0] text-[#356834] text-[10px] font-semibold">
                  <Check size={10} className="stroke-[2.5]" />
                  All cleared
                </span>
              </div>

              <div className="space-y-2.5">
                {[
                  { Icon: Calendar, width: 'w-28' },
                  { Icon: Mail, width: 'w-24' },
                  { Icon: FileText, width: 'w-32' },
                ].map(({ Icon, width }, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 flex-1 min-w-0">
                      <div className="w-6 h-6 rounded-md bg-slate-100 border border-slate-200/70 flex items-center justify-center text-slate-500 shrink-0">
                        <Icon size={12} />
                      </div>
                      <div className={`h-2 ${width} rounded-full bg-slate-100`} />
                    </div>
                    <div className="w-5 h-5 rounded-full bg-[#DCECD8] text-[#356834] flex items-center justify-center shrink-0">
                      <Check size={10} className="stroke-[2.5]" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="text-center mt-5 px-2">
            <h4
              className="text-xl font-semibold text-slate-900 dark:text-white tracking-tight"
              style={{ fontFamily: 'Georgia, Cambria, "Times New Roman", serif' }}
            >
              You’ve cleared all activity
            </h4>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              New workspace activity will show up here
            </p>
          </div>
        </div>
      ) : (
        <>
          <ul className="divide-y divide-slate-100 dark:divide-gray-700 max-h-80 overflow-y-auto">
            {displayedItems.map((n, idx) => {
              const unread = !isItemRead(n);
              return (
                <li
                  key={n.id || n._id || `notif-${idx}`}
                  onClick={() => {
                    if (onNotificationClick) onNotificationClick(n);
                    if (onClose) onClose();
                  }}
                  className={`px-4 py-3.5 hover:bg-purple-50/50 dark:hover:bg-gray-700/60 cursor-pointer transition-colors flex items-start gap-3 ${
                    unread ? 'bg-[#F8F6FF] dark:bg-indigo-950/20' : ''
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                      unread ? 'bg-[#5B21B6]' : 'bg-slate-300 dark:bg-slate-600'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-xs sm:text-sm leading-snug ${
                        unread
                          ? 'font-semibold text-slate-900 dark:text-white'
                          : 'font-normal text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {n.message || n.title || 'Notification'}
                    </p>
                    {n.time && (
                      <p className="text-[11px] text-slate-400 mt-1">{n.time}</p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          {unreadItems.length > 0 && onMarkAllAsRead && (
            <div className="px-4 py-2.5 border-t border-slate-100 dark:border-gray-700 bg-slate-50/60 dark:bg-gray-800/80 flex items-center justify-between">
              <span className="text-[11px] text-slate-500">
                {unreadItems.length} unread notification{unreadItems.length === 1 ? '' : 's'}
              </span>
              <button
                type="button"
                disabled={markingAll}
                onClick={handleMarkAll}
                className="text-xs font-semibold text-[#5B21B6] hover:text-[#4C1D95] hover:underline cursor-pointer disabled:opacity-50"
              >
                {markingAll ? 'Clearing...' : 'Mark all as read'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default NotificationDropdownPanel;
