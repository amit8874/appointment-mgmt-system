import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Maximize2,
  Minimize2,
  Calendar as CalendarIcon,
  CalendarCheck,
  Award,
  Timer,
  ListChecks,
  DoorOpen,
  CalendarX,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  User as UserIcon,
  Users,
  Check,
  Search,
  Loader2,
  Repeat,
} from 'lucide-react';
import {
  format,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  addMonths,
  subMonths,
  isSameMonth,
  isSameDay,
} from 'date-fns';
import { toast } from 'react-toastify';
import { calendarTaskApi } from '../../../services/api';

const MODE_META = {
  task: { label: 'Task', heading: 'Task details', icon: ListChecks, requiresTeamMember: true },
  program: { label: 'Program', heading: 'Program details', icon: Award, requiresTeamMember: false },
  reminder: { label: 'Reminder', heading: 'Reminder details', icon: Timer, requiresTeamMember: false },
  meeting: { label: 'Meeting', heading: 'Meeting details', icon: CalendarX, requiresTeamMember: false },
  out_of_office: {
    label: 'Out of office',
    heading: 'Out of office details',
    icon: DoorOpen,
    requiresTeamMember: false,
  },
};

const REPEAT_OPTIONS = [
  { value: 'none', label: "Doesn't repeat" },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
];

const TIME_SLOTS_24H = (() => {
  const slots = [];
  for (let h = 0; h < 24; h += 1) {
    for (let m = 0; m < 60; m += 30) {
      const value = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      const period = h >= 12 ? 'PM' : 'AM';
      const h12 = h % 12 || 12;
      const label = `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
      slots.push({ value, label });
    }
  }
  return slots;
})();

const QUICK_AVAILABLE_TIMES = [
  '09:00',
  '10:00',
  '11:00',
  '12:00',
  '14:00',
  '15:00',
  '16:00',
  '17:00',
  '18:00',
];

const formatTime12 = (timeStr = '16:00') => {
  const clean = String(timeStr || '').trim();
  if (/AM|PM/i.test(clean)) return clean;
  const match = clean.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return '04:00 PM';
  const h = Number(match[1]);
  const m = Number(match[2]);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
};

const addOneHour = (time24 = '16:00') => {
  const [hStr, mStr] = String(time24).split(':');
  const total = ((Number(hStr) || 16) * 60 + (Number(mStr) || 0) + 60) % (24 * 60);
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`;
};

const CalendarTaskDrawer = ({
  isOpen,
  initialMode = 'task',
  initialDate = new Date(),
  editingTask = null,
  doctors = [],
  currentUser = null,
  onClose,
  onBookAppointment,
  onSaved,
}) => {
  const [mode, setMode] = useState(initialMode || 'task');
  const [isExpandedWidth, setIsExpandedWidth] = useState(false);
  const [showDateTimePicker, setShowDateTimePicker] = useState(false);
  const [miniMonth, setMiniMonth] = useState(() => new Date(initialDate || new Date()));
  const [slotPage, setSlotPage] = useState(0);

  const [selectedDate, setSelectedDate] = useState(() => new Date(initialDate || new Date()));
  const [startTime, setStartTime] = useState('16:00');
  const [endTime, setEndTime] = useState('17:00');
  const [repeat, setRepeat] = useState('none');

  const [title, setTitle] = useState('Task');
  const [selectedMemberIds, setSelectedMemberIds] = useState([]);
  const [fetchedTeamMembers, setFetchedTeamMembers] = useState([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const [showTeamDropdown, setShowTeamDropdown] = useState(false);
  const [teamSearch, setTeamSearch] = useState('');
  const teamDropdownRef = useRef(null);
  const [description, setDescription] = useState('');
  const [submittedAttempt, setSubmittedAttempt] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setTeamLoading(true);
    calendarTaskApi
      .getTeamMembers()
      .then((list) => {
        if (!cancelled && Array.isArray(list)) {
          setFetchedTeamMembers(list);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setTeamLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!showTeamDropdown) return;
    const handleOutside = (e) => {
      if (teamDropdownRef.current && !teamDropdownRef.current.contains(e.target)) {
        setShowTeamDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showTeamDropdown]);

  const teamMembers = useMemo(() => {
    if (fetchedTeamMembers.length > 0) {
      return fetchedTeamMembers.map((m) => ({
        ...m,
        id: String(m.memberId || m.userId || m.staffId),
      }));
    }
    const map = new Map();
    if (currentUser?._id || currentUser?.name) {
      const uid = String(currentUser._id || currentUser.id || 'owner');
      map.set(uid, {
        id: uid,
        memberId: uid,
        userId: uid,
        staffId: uid,
        name: currentUser.name || 'Admin Owner',
        role: currentUser.role || 'Admin',
        roleType: 'admin',
      });
    }
    (doctors || []).forEach((doc) => {
      const did = String(doc.id || doc._id || doc.doctorId || '');
      if (!did) return;
      const cleanName = String(doc.name || 'Doctor').trim();
      if (![...map.values()].some((m) => m.name.toLowerCase() === cleanName.toLowerCase())) {
        map.set(did, {
          id: did,
          memberId: did,
          userId: '',
          staffId: did,
          name: cleanName.startsWith('Dr') ? cleanName : `Dr. ${cleanName}`,
          role: doc.specialization || 'Doctor',
          roleType: 'doctor',
        });
      }
    });
    return Array.from(map.values());
  }, [fetchedTeamMembers, doctors, currentUser]);

  useEffect(() => {
    if (!isOpen) return;
    if (editingTask) {
      setMode(editingTask.eventType || 'task');
      const parsedDate = editingTask.date ? new Date(`${editingTask.date}T00:00:00`) : new Date();
      setSelectedDate(Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate);
      setMiniMonth(Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate);
      setStartTime(editingTask.startTime || '16:00');
      setEndTime(editingTask.endTime || '17:00');
      setRepeat(editingTask.repeat || 'none');
      setTitle(editingTask.title || 'Task');

      if (Array.isArray(editingTask.teamMembers) && editingTask.teamMembers.length > 0) {
        setSelectedMemberIds(
          editingTask.teamMembers.map((m) => String(m.memberId || m.userId || m.staffId)).filter(Boolean)
        );
      } else if (editingTask.teamMemberId) {
        setSelectedMemberIds(
          String(editingTask.teamMemberId)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        );
      } else {
        setSelectedMemberIds([]);
      }
      setDescription(editingTask.description || '');
    } else {
      const nextMode = initialMode || 'task';
      const baseDate = initialDate ? new Date(initialDate) : new Date();
      setMode(nextMode);
      setSelectedDate(baseDate);
      setMiniMonth(baseDate);
      setStartTime('16:00');
      setEndTime('17:00');
      setRepeat('none');
      setTitle(MODE_META[nextMode]?.label || 'Task');
      setSelectedMemberIds([]);
      setDescription('');
    }
    setSubmittedAttempt(false);
    setShowDateTimePicker(false);
    setShowTeamDropdown(false);
    setTeamSearch('');
  }, [isOpen, initialMode, initialDate, editingTask]);

  if (!isOpen) return null;

  const activeMeta = MODE_META[mode] || MODE_META.task;
  const repeatLabel = REPEAT_OPTIONS.find((r) => r.value === repeat)?.label || "Doesn't repeat";
  const selectedMembers = teamMembers.filter((m) => selectedMemberIds.includes(m.id));
  const isAllSelected = teamMembers.length > 0 && selectedMembers.length === teamMembers.length;
  const showTeamError = activeMeta.requiresTeamMember && selectedMemberIds.length === 0;

  const toggleMember = (id) => {
    setSelectedMemberIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAll = () => {
    if (isAllSelected) {
      setSelectedMemberIds([]);
    } else {
      setSelectedMemberIds(teamMembers.map((m) => m.id));
    }
  };

  const handleModeSwitch = (nextMode) => {
    const prevDefaultTitle = MODE_META[mode]?.label;
    setMode(nextMode);
    if (!title.trim() || title.trim() === prevDefaultTitle) {
      setTitle(MODE_META[nextMode]?.label || 'Task');
    }
    setSubmittedAttempt(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmittedAttempt(true);

    if (activeMeta.requiresTeamMember && selectedMemberIds.length === 0) {
      toast.error('Please choose at least one team member.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        eventType: mode,
        title: title.trim() || activeMeta.label,
        date: format(selectedDate, 'yyyy-MM-dd'),
        startTime,
        endTime,
        repeat,
        teamMemberIds: selectedMemberIds,
        teamMembers: selectedMembers,
        allTeamSelected: isAllSelected,
        description: description.trim(),
      };

      if (editingTask?._id) {
        await calendarTaskApi.update(editingTask._id, payload);
        toast.success(`${activeMeta.label} updated!`);
      } else {
        await calendarTaskApi.create(payload);
        toast.success(`${activeMeta.label} created!`);
      }

      onSaved?.();
      onClose();
    } catch (error) {
      toast.error(error?.response?.data?.message || `Failed to save ${activeMeta.label.toLowerCase()}.`);
    } finally {
      setSaving(false);
    }
  };

  const renderMiniCalendar = () => {
    const monthStart = startOfMonth(miniMonth);
    const monthEnd = endOfMonth(monthStart);
    const calStart = startOfWeek(monthStart);
    const calEnd = endOfWeek(monthEnd);
    const days = eachDayOfInterval({ start: calStart, end: calEnd });

    return (
      <div className="w-56 shrink-0">
        <div className="flex items-center justify-between mb-3">
          <span className="text-sm font-bold text-slate-800">
            {format(miniMonth, 'MMMM yyyy')}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setMiniMonth((m) => subMonths(m, 1))}
              className="p-1 rounded-md hover:bg-slate-100 text-slate-500 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setMiniMonth((m) => addMonths(m, 1))}
              className="p-1 rounded-md hover:bg-slate-100 text-slate-500 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-slate-400 mb-1.5">
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, idx) => (
            <div key={idx} className="py-1">
              {d}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-y-1 text-center text-xs">
          {days.map((day) => {
            const inMonth = isSameMonth(day, miniMonth);
            const selected = isSameDay(day, selectedDate);
            return (
              <button
                key={day.toISOString()}
                type="button"
                onClick={() => setSelectedDate(day)}
                className={`w-7 h-7 mx-auto rounded-full flex items-center justify-center font-medium transition-colors cursor-pointer ${
                  selected
                    ? 'bg-[#5B21B6] text-white font-bold shadow-xs'
                    : inMonth
                    ? 'text-slate-800 hover:bg-purple-50'
                    : 'text-slate-300 hover:bg-slate-50'
                }`}
              >
                {format(day, 'd')}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const visibleSlots = QUICK_AVAILABLE_TIMES.slice(slotPage * 4, slotPage * 4 + 4);

  const railButtons = [
    {
      id: 'book_appointment',
      label: 'Book appointment',
      icon: CalendarCheck,
      onClick: () => {
        onClose();
        onBookAppointment?.();
      },
    },
    {
      id: 'program',
      label: 'Program',
      icon: Award,
      onClick: () => handleModeSwitch('program'),
    },
    {
      id: 'reminder',
      label: 'Reminder',
      icon: Timer,
      onClick: () => handleModeSwitch('reminder'),
    },
    {
      id: 'task',
      label: 'Task',
      icon: ListChecks,
      onClick: () => handleModeSwitch('task'),
    },
    {
      id: 'out_of_office',
      label: 'Out of office',
      icon: DoorOpen,
      onClick: () => handleModeSwitch('out_of_office'),
    },
    {
      id: 'meeting',
      label: 'Meeting',
      icon: CalendarX,
      onClick: () => handleModeSwitch('meeting'),
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[10000] bg-slate-900/45 backdrop-blur-[1px] flex justify-end"
      onClick={onClose}
    >
      <div
        className="flex items-start h-full max-w-full"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Left Floating Circular Icon Rail (Desktop - exact Image 3 & 4 look) */}
        <div className="hidden sm:flex flex-col items-center gap-3 pt-4 pr-3 select-none">
          <button
            type="button"
            onClick={onClose}
            title="Close"
            className="w-10 h-10 rounded-full bg-white text-slate-700 hover:bg-slate-50 shadow-lg flex items-center justify-center transition-transform hover:scale-105 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setIsExpandedWidth((v) => !v)}
            title={isExpandedWidth ? 'Collapse drawer' : 'Expand drawer'}
            className="w-10 h-10 rounded-full bg-white text-slate-600 hover:bg-slate-50 shadow-lg flex items-center justify-center transition-transform hover:scale-105 cursor-pointer mb-2"
          >
            {isExpandedWidth ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          {railButtons.map((btn) => {
            const Icon = btn.icon;
            const isActive = mode === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={btn.onClick}
                title={btn.label}
                className={`w-10 h-10 rounded-full shadow-lg flex items-center justify-center transition-all cursor-pointer ${
                  isActive
                    ? 'bg-[#5B21B6] text-white scale-105 ring-2 ring-purple-200'
                    : 'bg-white text-slate-700 hover:bg-purple-50 hover:text-[#5B21B6]'
                }`}
              >
                <Icon className="w-4 h-4" />
              </button>
            );
          })}
        </div>

        {/* Main White Slide-Over Panel */}
        <form
          onSubmit={handleSubmit}
          className={`bg-white h-full w-screen ${
            isExpandedWidth ? 'sm:w-[700px]' : 'sm:w-[540px]'
          } shadow-2xl border-l border-slate-200 flex flex-col transition-all duration-200`}
        >
          {/* Mobile Top Rail Bar */}
          <div className="flex sm:hidden items-center justify-between px-4 py-3 border-b border-slate-200 bg-slate-50">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {railButtons.map((btn) => {
                const Icon = btn.icon;
                const isActive = mode === btn.id;
                return (
                  <button
                    key={btn.id}
                    type="button"
                    onClick={btn.onClick}
                    title={btn.label}
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                      isActive
                        ? 'bg-[#5B21B6] text-white'
                        : 'bg-white border border-slate-200 text-slate-600'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Top Date & Time Header + Right Avatar Pill */}
          <div className="px-6 pt-5 pb-4 border-b border-slate-100 relative">
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setShowDateTimePicker((v) => !v)}
                className="flex items-start gap-3 px-3 py-2 -ml-2 rounded-xl hover:bg-slate-50 border border-transparent hover:border-slate-200 transition-all text-left cursor-pointer"
              >
                <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center text-slate-600 shrink-0 mt-0.5">
                  <CalendarIcon className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-base font-bold text-slate-900">
                      {format(selectedDate, 'EEE, d MMM')}
                    </span>
                    {showDateTimePicker ? (
                      <ChevronUp className="w-4 h-4 text-[#5B21B6]" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#5B21B6]" />
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {formatTime12(startTime)} – {formatTime12(endTime)} • {repeatLabel}
                  </p>
                </div>
              </button>

              {/* Right Quick Team Member Indicator Pill */}
              <button
                type="button"
                onClick={() => setShowTeamDropdown((v) => !v)}
                className={`px-2.5 py-1.5 rounded-lg border flex items-center gap-1.5 cursor-pointer transition-colors ${
                  showTeamError && submittedAttempt
                    ? 'border-rose-400 bg-rose-50/70 text-rose-500'
                    : showTeamError
                    ? 'border-rose-300 bg-rose-50/40 text-rose-400'
                    : 'border-indigo-200 bg-indigo-50/70 text-[#5B21B6]'
                }`}
                title={
                  selectedMembers.length > 0
                    ? selectedMembers.map((m) => m.name).join(', ')
                    : 'Select team members'
                }
              >
                <div className="w-6 h-6 rounded-full bg-white/90 flex items-center justify-center text-[11px] font-bold">
                  {isAllSelected ? (
                    'All'
                  ) : selectedMembers.length > 1 ? (
                    selectedMembers.length
                  ) : selectedMembers.length === 1 ? (
                    selectedMembers[0].name.replace(/^Dr\.\s*/i, '').charAt(0).toUpperCase()
                  ) : (
                    <UserIcon className="w-3.5 h-3.5" />
                  )}
                </div>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Image 3: Expandable Date / Time / Available Times / Recurrence Popover */}
            {showDateTimePicker && (
              <div className="mt-3 p-4 rounded-xl border border-slate-200 bg-white shadow-xl space-y-4">
                <div className="flex flex-col md:flex-row gap-5">
                  {renderMiniCalendar()}

                  <div className="flex-1 space-y-4 min-w-0">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                        Start and end time
                      </label>
                      <div className="flex items-center gap-1.5">
                        <select
                          value={startTime}
                          onChange={(e) => {
                            const nextStart = e.target.value;
                            setStartTime(nextStart);
                            setEndTime(addOneHour(nextStart));
                          }}
                          className="flex-1 px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-bold text-[#5B21B6] bg-white outline-none focus:border-[#5B21B6]"
                        >
                          {TIME_SLOTS_24H.map((slot) => (
                            <option key={slot.value} value={slot.value}>
                              {slot.label}
                            </option>
                          ))}
                        </select>
                        <span className="text-slate-400 text-xs">-</span>
                        <select
                          value={endTime}
                          onChange={(e) => setEndTime(e.target.value)}
                          className="flex-1 px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-bold text-[#5B21B6] bg-white outline-none focus:border-[#5B21B6]"
                        >
                          {TIME_SLOTS_24H.map((slot) => (
                            <option key={slot.value} value={slot.value}>
                              {slot.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xs font-semibold text-slate-600">Available times</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={slotPage === 0}
                            onClick={() => setSlotPage((p) => Math.max(0, p - 1))}
                            className="p-0.5 rounded hover:bg-slate-100 text-slate-400 disabled:opacity-40 cursor-pointer"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={(slotPage + 1) * 4 >= QUICK_AVAILABLE_TIMES.length}
                            onClick={() =>
                              setSlotPage((p) =>
                                (p + 1) * 4 < QUICK_AVAILABLE_TIMES.length ? p + 1 : p
                              )
                            }
                            className="p-0.5 rounded hover:bg-slate-100 text-slate-400 disabled:opacity-40 cursor-pointer"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {visibleSlots.map((slotVal) => (
                          <button
                            key={slotVal}
                            type="button"
                            onClick={() => {
                              setStartTime(slotVal);
                              setEndTime(addOneHour(slotVal));
                            }}
                            className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                              startTime === slotVal
                                ? 'bg-[#5B21B6] text-white border-[#5B21B6]'
                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-purple-300'
                            }`}
                          >
                            {formatTime12(slotVal)}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Bottom Repeat + Confirm Row */}
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                  <div className="relative flex items-center">
                    <Repeat className="w-3.5 h-3.5 text-[#5B21B6] absolute left-2.5 pointer-events-none" />
                    <select
                      value={repeat}
                      onChange={(e) => setRepeat(e.target.value)}
                      className="pl-8 pr-7 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-[#5B21B6] bg-white outline-none focus:border-[#5B21B6] cursor-pointer"
                    >
                      {REPEAT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowDateTimePicker(false)}
                    className="px-4 py-1.5 rounded-lg bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                  >
                    Confirm
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Image 4: Task / Event Details Form Body */}
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
            <h3 className="text-base font-bold text-slate-900">{activeMeta.heading}</h3>

            {/* Event Name */}
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                Event name
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={activeMeta.label}
                maxLength={200}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-900 outline-none focus:border-[#5B21B6] focus:ring-2 focus:ring-purple-500/15"
              />
            </div>

            {/* Multi-Select Team Member (Doctors, Receptionists, Admins + Select All) */}
            <div ref={teamDropdownRef} className="relative">
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-slate-600">
                  Team member
                </label>
                {teamMembers.length > 0 && (
                  <button
                    type="button"
                    onClick={handleToggleSelectAll}
                    className="text-[11px] font-bold text-[#5B21B6] hover:underline cursor-pointer"
                  >
                    {isAllSelected ? 'Clear all' : `Select all (${teamMembers.length})`}
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowTeamDropdown((v) => !v)}
                className={`w-full min-h-[44px] px-3.5 py-2 rounded-lg border text-sm font-medium bg-white flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                  showTeamError
                    ? 'border-rose-400 text-slate-500'
                    : showTeamDropdown
                    ? 'border-[#5B21B6] ring-2 ring-purple-500/15 text-slate-900'
                    : 'border-slate-300 text-slate-900 hover:border-slate-400'
                }`}
              >
                <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0">
                  {selectedMembers.length === 0 ? (
                    <span className="text-slate-400">Choose team members</span>
                  ) : isAllSelected ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-purple-100 text-[#5B21B6] text-xs font-bold">
                      <Users className="w-3.5 h-3.5" />
                      <span>All team members ({teamMembers.length})</span>
                    </span>
                  ) : (
                    selectedMembers.map((member) => (
                      <span
                        key={member.id}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-50 border border-purple-200 text-[#5B21B6] text-xs font-semibold"
                      >
                        <span className="truncate max-w-[140px]">{member.name}</span>
                        <span
                          role="button"
                          tabIndex={-1}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleMember(member.id);
                          }}
                          className="hover:text-rose-600 rounded-full cursor-pointer"
                          title={`Remove ${member.name}`}
                        >
                          <X className="w-3 h-3" />
                        </span>
                      </span>
                    ))
                  )}
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                    showTeamDropdown ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {showTeamDropdown && (
                <div className="absolute left-0 right-0 mt-1.5 rounded-xl bg-white border border-slate-200 shadow-2xl z-40 overflow-hidden">
                  {teamMembers.length > 5 && (
                    <div className="p-2 border-b border-slate-100">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={teamSearch}
                          onChange={(e) => setTeamSearch(e.target.value)}
                          placeholder="Search doctor or receptionist..."
                          className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:border-[#5B21B6]"
                        />
                      </div>
                    </div>
                  )}

                  {/* Select All Row */}
                  {teamMembers.length > 0 && (
                    <button
                      type="button"
                      onClick={handleToggleSelectAll}
                      className="w-full px-3.5 py-2.5 border-b border-slate-100 bg-purple-50/40 hover:bg-purple-50 flex items-center justify-between gap-2 text-xs font-bold text-[#5B21B6] cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                            isAllSelected
                              ? 'bg-[#5B21B6] border-[#5B21B6] text-white'
                              : 'bg-white border-slate-300'
                          }`}
                        >
                          {isAllSelected && <Check className="w-3 h-3 stroke-[3]" />}
                        </span>
                        <span>Select All Team Members</span>
                      </div>
                      <span className="text-[11px] text-slate-500 font-semibold">
                        {selectedMembers.length}/{teamMembers.length}
                      </span>
                    </button>
                  )}

                  <div className="max-h-56 overflow-y-auto divide-y divide-slate-50">
                    {teamLoading && teamMembers.length === 0 ? (
                      <div className="p-4 flex items-center justify-center gap-2 text-xs text-slate-500">
                        <Loader2 className="w-4 h-4 animate-spin text-[#5B21B6]" />
                        <span>Loading team members...</span>
                      </div>
                    ) : (
                      teamMembers
                        .filter((m) => {
                          if (!teamSearch.trim()) return true;
                          const q = teamSearch.toLowerCase();
                          return (
                            m.name.toLowerCase().includes(q) ||
                            String(m.role || '').toLowerCase().includes(q)
                          );
                        })
                        .map((member) => {
                          const checked = selectedMemberIds.includes(member.id);
                          const isReceptionist =
                            member.roleType === 'receptionist' ||
                            String(member.role || '').toLowerCase().includes('receptionist');
                          const isDoctor = member.roleType === 'doctor';
                          const badgeClasses = isReceptionist
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : isDoctor
                            ? 'bg-blue-50 text-blue-700 border-blue-200'
                            : 'bg-purple-50 text-[#5B21B6] border-purple-200';

                          return (
                            <button
                              key={member.id}
                              type="button"
                              onClick={() => toggleMember(member.id)}
                              className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                                checked ? 'bg-purple-50/50' : 'hover:bg-slate-50'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span
                                  className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                    checked
                                      ? 'bg-[#5B21B6] border-[#5B21B6] text-white'
                                      : 'bg-white border-slate-300'
                                  }`}
                                >
                                  {checked && <Check className="w-3 h-3 stroke-[3]" />}
                                </span>
                                <div className="min-w-0">
                                  <p className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                                    {member.name}
                                  </p>
                                </div>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${badgeClasses}`}
                              >
                                {member.role || 'Staff'}
                              </span>
                            </button>
                          );
                        })
                    )}
                  </div>
                </div>
              )}

              {showTeamError && (
                <p className="text-xs font-medium text-rose-500 mt-1.5">
                  A team member is required
                </p>
              )}
            </div>

            {/* Description */}
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                Description
              </label>
              <textarea
                rows={5}
                maxLength={1000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={`Add ${activeMeta.label.toLowerCase()} description...`}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 outline-none focus:border-[#5B21B6] focus:ring-2 focus:ring-purple-500/15 resize-y"
              />
              <p className="text-xs text-slate-500 mt-1">
                {description.length}/1000
              </p>
            </div>
          </div>

          {/* Sticky Footer: Cancel + Create */}
          <div className="px-6 py-4 border-t border-slate-200 bg-white flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-bold text-[#5B21B6] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 rounded-lg bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-sm font-bold shadow-sm transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{editingTask ? 'Save' : 'Create'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CalendarTaskDrawer;
