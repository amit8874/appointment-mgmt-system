import React, { useState } from 'react';
import { Clock, Copy, Plus, Trash2, AlertCircle } from 'lucide-react';
import {
  WEEKDAYS,
  DEFAULT_WEEKDAY_SHIFTS,
  formatTime12h,
  formatShiftRange12h,
} from '../../utils/doctorScheduleUtils';

const SLOT_DURATION_OPTIONS = [5, 10, 15, 20, 30, 40, 60];

/**
 * Reusable day-by-day weekly schedule editor.
 * Allows configuring different Open/Closed status and multiple shifts per weekday,
 * with quick copy actions across weekdays/weekends.
 */
const WeeklyScheduleEditor = ({
  weeklySchedule = {},
  onChange,
  slotDuration,
  onSlotDurationChange,
  error = '',
}) => {
  const [selectedDay, setSelectedDay] = useState('monday');

  const activeDayMeta = WEEKDAYS.find((d) => d.key === selectedDay) || WEEKDAYS[0];
  const dayData = weeklySchedule[selectedDay] || { isAvailable: false, shifts: [] };
  const shifts = Array.isArray(dayData.shifts) ? dayData.shifts : [];

  const updateDay = (dayKey, updater) => {
    const current = weeklySchedule[dayKey] || { isAvailable: false, shifts: [] };
    const nextDay = typeof updater === 'function' ? updater(current) : updater;
    onChange({
      ...weeklySchedule,
      [dayKey]: nextDay,
    });
  };

  const handleToggleDay = () => {
    updateDay(selectedDay, (cur) => {
      const nextAvailable = !cur.isAvailable;
      const existingShifts = Array.isArray(cur.shifts) && cur.shifts.length > 0
        ? cur.shifts
        : DEFAULT_WEEKDAY_SHIFTS.map((s) => ({ ...s }));
      return {
        isAvailable: nextAvailable,
        shifts: nextAvailable ? existingShifts : cur.shifts || [],
      };
    });
  };

  const handleShiftChange = (shiftIdx, field, value) => {
    updateDay(selectedDay, (cur) => {
      const nextShifts = [...(cur.shifts || [])];
      nextShifts[shiftIdx] = { ...nextShifts[shiftIdx], [field]: value };
      return { ...cur, shifts: nextShifts };
    });
  };

  const handleAddShift = () => {
    updateDay(selectedDay, (cur) => {
      const currentShifts = Array.isArray(cur.shifts) ? cur.shifts : [];
      const fallbackShift =
        currentShifts.length > 0 ? { start: '17:00', end: '21:00' } : { start: '09:00', end: '13:00' };
      return {
        ...cur,
        isAvailable: true,
        shifts: [...currentShifts, fallbackShift],
      };
    });
  };

  const handleRemoveShift = (shiftIdx) => {
    updateDay(selectedDay, (cur) => ({
      ...cur,
      shifts: (cur.shifts || []).filter((_, i) => i !== shiftIdx),
    }));
  };

  const copyScheduleToDays = (targetKeys) => {
    const sourceShifts =
      Array.isArray(dayData.shifts) && dayData.shifts.length > 0
        ? dayData.shifts.map((s) => ({ start: s.start, end: s.end }))
        : dayData.isAvailable
        ? DEFAULT_WEEKDAY_SHIFTS.map((s) => ({ ...s }))
        : [];

    const next = { ...weeklySchedule };
    for (const key of targetKeys) {
      next[key] = {
        isAvailable: Boolean(dayData.isAvailable),
        shifts: sourceShifts.map((s) => ({ ...s })),
      };
    }
    onChange(next);
  };

  return (
    <div className="space-y-5">
      {/* Weekday Selector Tabs */}
      <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
        {WEEKDAYS.map(({ key, short }) => {
          const entry = weeklySchedule[key] || { isAvailable: false, shifts: [] };
          const isSelected = selectedDay === key;
          const isOpen = Boolean(entry.isAvailable);
          return (
            <button
              key={key}
              type="button"
              onClick={() => setSelectedDay(key)}
              className={`flex flex-col items-center p-2.5 rounded-lg border transition-all cursor-pointer ${
                isSelected
                  ? 'bg-indigo-600 border-indigo-600 text-white shadow-md'
                  : isOpen
                  ? 'bg-indigo-50/70 border-indigo-200 text-indigo-800 hover:border-indigo-400 dark:bg-indigo-900/20 dark:border-indigo-700 dark:text-indigo-200'
                  : 'bg-white border-slate-200 text-slate-500 hover:border-slate-300 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-400'
              }`}
            >
              <span className="text-[11px] font-bold uppercase tracking-wide">{short}</span>
              <span
                className={`mt-1 text-[9px] font-bold uppercase ${
                  isSelected
                    ? 'text-indigo-100'
                    : isOpen
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-400'
                }`}
              >
                {isOpen ? `${entry.shifts?.length || 1} shift` : 'Closed'}
              </span>
            </button>
          );
        })}
      </div>

      {/* Selected Day Schedule Panel */}
      <div className="p-4 sm:p-5 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h4 className="text-sm font-bold text-slate-800 dark:text-slate-100">
              {activeDayMeta.label} Schedule
            </h4>
            <button
              type="button"
              onClick={handleToggleDay}
              className={`px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wide transition-colors cursor-pointer ${
                dayData.isAvailable
                  ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200 dark:bg-emerald-900/40 dark:text-emerald-300'
                  : 'bg-slate-200 text-slate-600 hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-300'
              }`}
            >
              {dayData.isAvailable ? 'Open' : 'Closed'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => copyScheduleToDays(['monday', 'tuesday', 'wednesday', 'thursday', 'friday'])}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-indigo-600 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 transition-colors cursor-pointer"
              title="Copy this day's status and timings to Monday through Friday"
            >
              <Copy size={11} />
              Copy to Mon-Fri
            </button>
            <button
              type="button"
              onClick={() => copyScheduleToDays(['saturday', 'sunday'])}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-indigo-600 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 transition-colors cursor-pointer"
              title="Copy this day's status and timings to Saturday and Sunday"
            >
              <Copy size={11} />
              Copy to Sat-Sun
            </button>
            <button
              type="button"
              onClick={() => copyScheduleToDays(WEEKDAYS.map((d) => d.key))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              title="Copy this day's status and timings to all 7 days"
            >
              <Copy size={11} />
              Copy to All
            </button>
          </div>
        </div>

        {dayData.isAvailable ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                {activeDayMeta.label} Timings
              </span>
              <button
                type="button"
                onClick={handleAddShift}
                className="flex items-center gap-1 text-[11px] font-black text-indigo-600 dark:text-indigo-400 uppercase hover:text-indigo-700 transition-colors cursor-pointer"
              >
                <Plus size={14} /> Add Shift
              </button>
            </div>

            {shifts.length === 0 ? (
              <div className="p-4 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 text-center text-xs text-slate-500">
                No shifts added for {activeDayMeta.label}. Click <strong>+ Add Shift</strong> to configure timings.
              </div>
            ) : (
              shifts.map((shift, index) => {
                const invalidOrder = shift.start && shift.end && shift.start >= shift.end;
                return (
                  <div
                    key={index}
                    className="p-3 rounded-xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-2"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                      <div className="flex-1">
                        <label className="text-[10px] font-bold text-slate-400 uppercase mb-1 block">
                          Shift {index + 1} Start
                        </label>
                        <div className="relative">
                          <Clock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                          <input
                            type="time"
                            value={shift.start || ''}
                            onChange={(e) => handleShiftChange(index, 'start', e.target.value)}
                            className="w-full pl-9 pr-3 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-200 outline-none focus:border-indigo-500"
                          />
                        </div>
                      </div>

                      <div className="flex-1">
                        <label className="text-[10px] font-bold text-slate-400 uppercase mb-1 block">
                          Shift {index + 1} End
                        </label>
                        <div className="relative">
                          <Clock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                          <input
                            type="time"
                            value={shift.end || ''}
                            onChange={(e) => handleShiftChange(index, 'end', e.target.value)}
                            className="w-full pl-9 pr-3 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-200 outline-none focus:border-indigo-500"
                          />
                        </div>
                      </div>

                      {shifts.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveShift(index)}
                          className="p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors self-end cursor-pointer"
                          title="Remove shift"
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[11px]">
                      {invalidOrder ? (
                        <span className="text-rose-600 font-semibold flex items-center gap-1">
                          <AlertCircle size={12} />
                          End time must be after start time (for afternoon use PM, e.g. 12:00 PM - 2:00 PM).
                        </span>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400 font-medium">
                          Clinic hours: <strong className="text-slate-700 dark:text-slate-200">{formatTime12h(shift.start)} - {formatTime12h(shift.end)}</strong>
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        ) : (
          <div className="p-4 rounded-lg bg-white/80 dark:bg-slate-900/40 border border-dashed border-slate-200 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400 text-center">
            Clinic is marked <strong>Closed</strong> on {activeDayMeta.label}. Toggle <strong>Open</strong> above to set shifts for this day.
          </div>
        )}
      </div>

      {/* Slot Duration Selector (optional) */}
      {typeof onSlotDurationChange === 'function' && (
        <div className="space-y-2">
          <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
            Consultation Slot Duration
          </h4>
          <div className="flex flex-wrap gap-2">
            {SLOT_DURATION_OPTIONS.map((duration) => (
              <button
                key={duration}
                type="button"
                onClick={() => onSlotDurationChange(duration)}
                className={`px-3.5 py-1.5 text-xs font-bold border rounded transition-colors cursor-pointer ${
                  slotDuration === duration
                    ? 'bg-indigo-50 border-indigo-600 text-indigo-700 dark:bg-indigo-900/30 dark:border-indigo-400 dark:text-indigo-300'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {duration} min
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Full Week Overview Strip */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-white dark:bg-slate-900/50">
        <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 text-[10px] font-black uppercase tracking-wider text-slate-500">
          Weekly Summary (click any day to edit)
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {WEEKDAYS.map(({ key, label }) => {
            const entry = weeklySchedule[key] || { isAvailable: false, shifts: [] };
            const isSelected = selectedDay === key;
            const summaryText = entry.isAvailable
              ? (entry.shifts || []).map(formatShiftRange12h).filter(Boolean).join(', ') || 'No shifts set'
              : 'Closed';
            return (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedDay(key)}
                className={`w-full px-3.5 py-2 flex items-center justify-between text-xs text-left transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-indigo-50/70 dark:bg-indigo-900/25'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <span className={`font-bold ${isSelected ? 'text-indigo-700 dark:text-indigo-300' : 'text-slate-700 dark:text-slate-200'}`}>
                  {label}
                </span>
                <span
                  className={`font-semibold ${
                    entry.isAvailable
                      ? 'text-slate-600 dark:text-slate-300'
                      : 'text-rose-500 dark:text-rose-400'
                  }`}
                >
                  {summaryText}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
          <AlertCircle size={15} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
};

export default WeeklyScheduleEditor;
