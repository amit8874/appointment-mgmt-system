import React, { useMemo, useState, useRef, useEffect } from 'react';
import { format, isSameDay, isToday } from 'date-fns';
import { Star, Palette, ChevronRight, ChevronDown, Clock } from 'lucide-react';
import {
  DEFAULT_CALENDAR_STATUSES,
  QUEUE_GROUP_META,
  resolveEventCalendarStatus,
  getSoftTintBg,
} from '../../../utils/calendarStatusConfig';
import OviaanSourceBadge from '../../../components/common/OviaanSourceBadge';

const QUEUE_CARDS = [
  { id: 'scheduled', label: 'Scheduled', barColor: QUEUE_GROUP_META.scheduled.barColor },
  { id: 'waiting', label: 'Waiting', barColor: QUEUE_GROUP_META.waiting.barColor },
  { id: 'engaged', label: 'Engaged', barColor: QUEUE_GROUP_META.engaged.barColor },
  { id: 'done', label: 'Done', barColor: QUEUE_GROUP_META.done.barColor },
];

export default function TodaySchedulePanel({
  isOpen = true,
  onClose,
  appointments = [],
  calendarStatuses = DEFAULT_CALENDAR_STATUSES,
  scheduleDate = new Date(),
  canManageStatuses = false,
  onOpenManageStatuses,
  onSelectCalendarStatus,
  onToggleStar,
  onSelectEvent,
}) {
  const [activeGroupFilter, setActiveGroupFilter] = useState('all');
  const [openMenuEventId, setOpenMenuEventId] = useState(null);
  const menuContainerRef = useRef(null);

  useEffect(() => {
    if (!openMenuEventId) return undefined;
    const handleOutside = (e) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target)) {
        setOpenMenuEventId(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [openMenuEventId]);

  const targetDate = useMemo(
    () => (scheduleDate instanceof Date && !isNaN(scheduleDate) ? scheduleDate : new Date()),
    [scheduleDate]
  );

  const dayAppointments = useMemo(() => {
    return appointments
      .filter((app) => app.start && isSameDay(app.start, targetDate))
      .map((app) => ({
        ...app,
        resolvedStatus: resolveEventCalendarStatus(app.resource, calendarStatuses),
      }))
      .sort((a, b) => a.start - b.start);
  }, [appointments, targetDate, calendarStatuses]);

  const counts = useMemo(() => {
    const summary = { scheduled: 0, waiting: 0, engaged: 0, done: 0 };
    dayAppointments.forEach((app) => {
      const grp = app.resolvedStatus?.queueGroup || 'scheduled';
      if (summary[grp] !== undefined) summary[grp] += 1;
    });
    return summary;
  }, [dayAppointments]);

  const visibleQueue = useMemo(() => {
    if (activeGroupFilter === 'all') return dayAppointments;
    return dayAppointments.filter(
      (app) => (app.resolvedStatus?.queueGroup || 'scheduled') === activeGroupFilter
    );
  }, [dayAppointments, activeGroupFilter]);

  if (!isOpen) return null;

  return (
    <>
      <div
        onClick={onClose}
        className="xl:hidden fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-[1px]"
        aria-hidden="true"
      />
      <aside className="fixed inset-y-0 right-0 z-50 w-[300px] max-w-[88vw] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] shadow-2xl xl:static xl:z-auto xl:pt-0 xl:pb-0 xl:shadow-none xl:w-[300px] 2xl:w-[320px] shrink-0 border-l border-slate-200 bg-white flex flex-col min-h-0 overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-slate-800 truncate">
            {isToday(targetDate) ? "Today's Schedule" : `Schedule • ${format(targetDate, 'MMM d')}`}
          </h3>
          <p className="text-[11px] text-slate-500 truncate">
            {format(targetDate, 'EEE, dd MMM yyyy')} • {dayAppointments.length} total
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {canManageStatuses && (
            <button
              type="button"
              onClick={onOpenManageStatuses}
              className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
              title="Customize calendar colors & labels"
            >
              <Palette className="w-4 h-4" />
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              title="Collapse Today's Schedule"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* 4 Status Counter Cards */}
      <div className="p-3 border-b border-slate-100 bg-slate-50/40 shrink-0">
        <div className="grid grid-cols-4 gap-1.5">
          {QUEUE_CARDS.map((card) => {
            const isSelected = activeGroupFilter === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() =>
                  setActiveGroupFilter((prev) => (prev === card.id ? 'all' : card.id))
                }
                className={`rounded-xl px-1.5 py-2 text-center border transition-all cursor-pointer flex flex-col items-center ${
                  isSelected
                    ? 'bg-sky-50 border-sky-400 shadow-2xs ring-1 ring-sky-200'
                    : 'bg-white border-slate-200/80 hover:border-slate-300'
                }`}
                title={`Filter ${card.label}`}
              >
                <span className="text-base font-bold text-slate-900 leading-none mb-1.5">
                  {counts[card.id] || 0}
                </span>
                <span
                  className="w-full h-1 rounded-full mb-1"
                  style={{ backgroundColor: card.barColor }}
                />
                <span
                  className={`text-[10px] font-semibold truncate w-full ${
                    isSelected ? 'text-sky-700' : 'text-slate-500'
                  }`}
                >
                  {card.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Queue List */}
      <div
        ref={menuContainerRef}
        className="flex-1 overflow-y-auto divide-y divide-slate-100 px-2 py-1"
      >
        {visibleQueue.length === 0 ? (
          <div className="py-12 px-4 text-center text-slate-400 flex flex-col items-center">
            <Clock className="w-6 h-6 mb-1.5 opacity-50" />
            <p className="text-xs font-medium text-slate-500">No appointments in this tab</p>
            {activeGroupFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setActiveGroupFilter('all')}
                className="mt-2 text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
              >
                Show all ({dayAppointments.length})
              </button>
            )}
          </div>
        ) : (
          visibleQueue.map((app) => {
            const st = app.resolvedStatus;
            const isStarred = Boolean(app.resource?.isStarred || app.resource?.rawApp?.isStarred);
            const menuOpen = openMenuEventId === app.id;

            return (
              <div
                key={`today-q-${app.id}`}
                className="py-2.5 px-2 rounded-xl hover:bg-slate-50/90 transition-colors flex items-start justify-between gap-2 relative"
              >
                <button
                  type="button"
                  onClick={() => onSelectEvent && onSelectEvent(app)}
                  className="flex items-start gap-2 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full mt-1 shrink-0 border border-black/10"
                    style={{ backgroundColor: st.color }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-slate-800 truncate flex items-center gap-1">
                      <OviaanSourceBadge record={app.resource} size="xs" />
                      <span className="truncate">{app.resource?.patientName || 'Patient'}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                      <span>{app.resource?.time || format(app.start, 'hh:mm a')}</span>
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-1 shrink-0 relative">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenMenuEventId((prev) => (prev === app.id ? null : app.id));
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-semibold border transition-colors cursor-pointer max-w-[115px]"
                    style={{
                      backgroundColor: getSoftTintBg(st.color, 0.14),
                      borderColor: getSoftTintBg(st.color, 0.35),
                      color: st.color,
                    }}
                    title="Change appointment status/color"
                  >
                    <span className="truncate">{st.label}</span>
                    <ChevronDown className="w-2.5 h-2.5 shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleStar && onToggleStar(app.id, !isStarred);
                    }}
                    className={`p-1 rounded-md transition-colors cursor-pointer ${
                      isStarred
                        ? 'text-amber-500 hover:bg-amber-50'
                        : 'text-slate-300 hover:text-amber-400 hover:bg-slate-100'
                    }`}
                    title={isStarred ? 'Unstar patient' : 'Star / prioritize patient'}
                  >
                    <Star className={`w-3.5 h-3.5 ${isStarred ? 'fill-amber-400' : ''}`} />
                  </button>

                  {menuOpen && (
                    <div
                      className="absolute right-0 top-full mt-1 w-48 bg-white rounded-xl shadow-2xl border border-slate-200 py-1 z-[80] max-h-60 overflow-y-auto"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {calendarStatuses.map((opt) => {
                        const isSelected = opt.key === st.key;
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => {
                              setOpenMenuEventId(null);
                              if (!isSelected && onSelectCalendarStatus) {
                                onSelectCalendarStatus(app.id, opt);
                              }
                            }}
                            className={`w-full px-3 py-1.5 text-left text-xs flex items-center gap-2 hover:bg-slate-50 cursor-pointer ${
                              isSelected ? 'font-bold bg-slate-50' : 'font-medium text-slate-700'
                            }`}
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/15"
                              style={{ backgroundColor: opt.color }}
                            />
                            <span className="truncate flex-1">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
    </>
  );
}
