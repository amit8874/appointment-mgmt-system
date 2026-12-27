import React, { useState, useEffect, useMemo } from 'react';
import {
  Calendar as CalendarIcon,
  Plus,
  ChevronLeft,
  ChevronRight,
  Bell,
  Clock,
  CheckCircle2,
  X,
  Edit3,
  Trash2,
  BarChart2,
  List,
  Wallet,
  TrendingUp,
  IndianRupee,
  Search,
  Building2,
  AlertCircle,
  Loader2,
  Copy,
} from 'lucide-react';
import { toast } from 'react-toastify';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
} from 'recharts';
import { consultationVisitApi } from '../../../services/api';
import DateInput from '../../../components/common/DateInput';

const MONTHS = [
  { value: 1, label: 'January', short: 'Jan' },
  { value: 2, label: 'February', short: 'Feb' },
  { value: 3, label: 'March', short: 'Mar' },
  { value: 4, label: 'April', short: 'Apr' },
  { value: 5, label: 'May', short: 'May' },
  { value: 6, label: 'June', short: 'Jun' },
  { value: 7, label: 'July', short: 'Jul' },
  { value: 8, label: 'August', short: 'Aug' },
  { value: 9, label: 'September', short: 'Sep' },
  { value: 10, label: 'October', short: 'Oct' },
  { value: 11, label: 'November', short: 'Nov' },
  { value: 12, label: 'December', short: 'Dec' },
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const getLocalTodayStr = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

const formatCurrency = (val) => {
  const num = Number(val || 0);
  return `₹${num.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
};

const ConsultationVisits = () => {
  const todayStr = getLocalTodayStr();
  const now = new Date();
  const currentYear = now.getFullYear();
  const YEARS = Array.from({ length: 8 }, (_, i) => currentYear - 4 + i);

  const [selectedMonth, setSelectedMonth] = useState(now.getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [summaryScope, setSummaryScope] = useState('month'); // 'month' | 'year'
  const [activeView, setActiveView] = useState('calendar'); // 'calendar' | 'dashboard' | 'list'

  const [visits, setVisits] = useState([]);
  const [yearVisits, setYearVisits] = useState([]);
  const [dashboardData, setDashboardData] = useState({
    monthly: { totalVisits: 0, scheduledVisits: 0, completedVisits: 0, totalPaid: 0, totalPending: 0, totalExpense: 0, netAmount: 0 },
    yearly: { totalVisits: 0, scheduledVisits: 0, completedVisits: 0, totalPaid: 0, totalPending: 0, totalExpense: 0, netAmount: 0 },
    monthlyBreakdown: [],
    clinicBreakdown: [],
  });
  const [remindersData, setRemindersData] = useState({
    todayReminders: [],
    upcomingReminders: [],
    pendingPayments: [],
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Selected calendar day detail & search filters
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [paymentFilter, setPaymentFilter] = useState('All');

  // Add / Edit Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingVisit, setEditingVisit] = useState(null);
  const [formData, setFormData] = useState({
    clinicName: '',
    visitDate: todayStr,
    visitTime: '',
    amountPaid: '',
    paymentStatus: 'Paid',
    paymentMode: 'Cash',
    expenseAmount: '',
    status: 'Completed',
    reminderEnabled: true,
    notes: '',
  });

  const loadAllData = async () => {
    setLoading(true);
    try {
      const [visitsRes, dashRes, remRes] = await Promise.all([
        consultationVisitApi.getVisits({ year: selectedYear }),
        consultationVisitApi.getDashboard({ year: selectedYear, month: selectedMonth, scope: summaryScope }),
        consultationVisitApi.getReminders(todayStr),
      ]);

      const allYearVisits = visitsRes?.visits || [];
      setYearVisits(allYearVisits);
      const monthPrefix = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
      setVisits(allYearVisits.filter((v) => v.visitDate?.startsWith(monthPrefix)));

      if (dashRes?.success) {
        setDashboardData({
          monthly: dashRes.monthly || {},
          yearly: dashRes.yearly || {},
          monthlyBreakdown: dashRes.monthlyBreakdown || [],
          clinicBreakdown: dashRes.clinicBreakdown || [],
        });
      }

      if (remRes?.success) {
        setRemindersData({
          todayReminders: remRes.todayReminders || [],
          upcomingReminders: remRes.upcomingReminders || [],
          pendingPayments: remRes.pendingPayments || [],
        });
      }
    } catch (err) {
      console.error('Error loading consultation visits:', err);
      toast.error('Failed to load consultation visits');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllData();
  }, [selectedYear, selectedMonth, summaryScope]);

  const notifyUpdate = () => {
    window.dispatchEvent(new CustomEvent('consultation-visit-updated'));
  };

  const openAddModal = (dateStr = selectedDate || todayStr) => {
    const isFuture = dateStr > todayStr;
    setEditingVisit(null);
    setFormData({
      clinicName: '',
      visitDate: dateStr,
      visitTime: '',
      amountPaid: '',
      paymentStatus: isFuture ? 'Pending' : 'Paid',
      paymentMode: 'Cash',
      expenseAmount: '',
      status: isFuture ? 'Scheduled' : 'Completed',
      reminderEnabled: true,
      notes: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (visit) => {
    setEditingVisit(visit);
    setFormData({
      clinicName: visit.clinicName || '',
      visitDate: visit.visitDate || todayStr,
      visitTime: visit.visitTime || '',
      amountPaid: visit.amountPaid !== undefined ? String(visit.amountPaid) : '',
      paymentStatus: visit.paymentStatus || 'Paid',
      paymentMode: visit.paymentMode || 'Cash',
      expenseAmount: visit.expenseAmount !== undefined ? String(visit.expenseAmount) : '',
      status: visit.status || 'Completed',
      reminderEnabled: visit.reminderEnabled !== false,
      notes: visit.notes || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!formData.clinicName.trim()) {
      toast.error('Please enter clinic name');
      return;
    }
    if (!formData.visitDate) {
      toast.error('Please select visit date');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        clinicName: formData.clinicName.trim(),
        visitDate: formData.visitDate,
        visitTime: formData.visitTime.trim(),
        amountPaid: Number(formData.amountPaid) || 0,
        paymentStatus: formData.paymentStatus,
        paymentMode: formData.paymentMode,
        expenseAmount: Number(formData.expenseAmount) || 0,
        status: formData.status,
        reminderEnabled: Boolean(formData.reminderEnabled),
        notes: formData.notes.trim(),
      };

      if (editingVisit?._id) {
        await consultationVisitApi.updateVisit(editingVisit._id, payload);
        toast.success('Consultation visit updated');
      } else {
        await consultationVisitApi.createVisit(payload);
        toast.success('Consultation visit added');
      }

      const [y, m] = formData.visitDate.split('-').map(Number);
      if (y && m) {
        setSelectedYear(y);
        setSelectedMonth(m);
        setSelectedDate(formData.visitDate);
      }

      setModalOpen(false);
      await loadAllData();
      notifyUpdate();
    } catch (err) {
      console.error('Save consultation visit error:', err);
      toast.error(err?.response?.data?.message || 'Failed to save visit');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickUpdate = async (id, patchPayload, successMsg) => {
    try {
      await consultationVisitApi.updateStatus(id, patchPayload);
      toast.success(successMsg);
      await loadAllData();
      notifyUpdate();
    } catch (err) {
      toast.error('Failed to update visit');
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this consultation visit record?')) return;
    try {
      await consultationVisitApi.deleteVisit(id);
      toast.success('Consultation visit deleted');
      await loadAllData();
      notifyUpdate();
    } catch (err) {
      toast.error('Failed to delete consultation visit');
    }
  };

  const handlePrevMonth = () => {
    if (selectedMonth === 1) {
      setSelectedMonth(12);
      setSelectedYear((y) => y - 1);
    } else {
      setSelectedMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (selectedMonth === 12) {
      setSelectedMonth(1);
      setSelectedYear((y) => y + 1);
    } else {
      setSelectedMonth((m) => m + 1);
    }
  };

  const handleGoToday = () => {
    const t = new Date();
    setSelectedYear(t.getFullYear());
    setSelectedMonth(t.getMonth() + 1);
    setSelectedDate(todayStr);
  };

  // Calendar Grid calculation
  const calendarCells = useMemo(() => {
    const firstDayIndex = new Date(selectedYear, selectedMonth - 1, 1).getDay();
    const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
    const cells = [];

    for (let i = 0; i < firstDayIndex; i++) {
      cells.push({ empty: true, key: `empty-start-${i}` });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const dayVisits = visits.filter((v) => v.visitDate === dateStr);
      cells.push({ empty: false, day, dateStr, dayVisits, key: dateStr });
    }
    return cells;
  }, [selectedYear, selectedMonth, visits]);

  const selectedDayVisits = useMemo(() => {
    return yearVisits.filter((v) => v.visitDate === selectedDate);
  }, [yearVisits, selectedDate]);

  // Unique previously visited clinic names (sorted by frequency) for 1-tap auto-suggest
  const clinicSuggestions = useMemo(() => {
    const counts = new Map();
    for (const v of yearVisits) {
      const name = (v.clinicName || '').trim();
      if (!name) continue;
      counts.set(name, (counts.get(name) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name)
      .slice(0, 10);
  }, [yearVisits]);

  const handleRepeatVisit = (visit) => {
    setEditingVisit(null);
    setFormData({
      clinicName: visit.clinicName || '',
      visitDate: todayStr,
      visitTime: visit.visitTime || '',
      amountPaid: visit.amountPaid !== undefined ? String(visit.amountPaid) : '',
      paymentStatus: 'Pending',
      paymentMode: visit.paymentMode || 'Cash',
      expenseAmount: visit.expenseAmount !== undefined ? String(visit.expenseAmount) : '',
      status: 'Scheduled',
      reminderEnabled: true,
      notes: visit.notes || '',
    });
    setModalOpen(true);
  };

  const filteredListVisits = useMemo(() => {
    const base = summaryScope === 'year' ? yearVisits : visits;
    return base.filter((v) => {
      const matchesSearch =
        !searchQuery.trim() ||
        v.clinicName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        v.notes?.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesStatus = statusFilter === 'All' || v.status === statusFilter;
      const matchesPayment = paymentFilter === 'All' || v.paymentStatus === paymentFilter;
      return matchesSearch && matchesStatus && matchesPayment;
    });
  }, [summaryScope, yearVisits, visits, searchQuery, statusFilter, paymentFilter]);

  const activeSummary = summaryScope === 'year' ? dashboardData.yearly : dashboardData.monthly;
  const activeMonthLabel = MONTHS.find((m) => m.value === selectedMonth)?.label || '';

  return (
    <div className="p-4 sm:p-6 space-y-6 bg-gray-50 dark:bg-gray-900 min-h-full">
      {/* Top Banner */}
      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-5 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-xl bg-teal-600 text-white shadow-sm">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-gray-900 dark:text-white tracking-tight">
                Consultation Visits
              </h1>
              <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400">
                External clinic visits, payments received & visit expenses — completely separate from clinic expenses & billing
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Monthly vs Yearly Scope Toggle */}
          <div className="inline-flex rounded-xl bg-gray-100 dark:bg-gray-700 p-1">
            <button
              onClick={() => setSummaryScope('month')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                summaryScope === 'month'
                  ? 'bg-white dark:bg-gray-900 text-teal-700 dark:text-teal-400 shadow-sm'
                  : 'text-gray-600 dark:text-gray-300'
              }`}
            >
              Monthly
            </button>
            <button
              onClick={() => setSummaryScope('year')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                summaryScope === 'year'
                  ? 'bg-white dark:bg-gray-900 text-teal-700 dark:text-teal-400 shadow-sm'
                  : 'text-gray-600 dark:text-gray-300'
              }`}
            >
              Yearly
            </button>
          </div>

          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(Number(e.target.value))}
            className="px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 text-sm font-semibold text-gray-700 dark:text-gray-200"
          >
            {MONTHS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>

          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className="px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 text-sm font-semibold text-gray-700 dark:text-gray-200"
          >
            {YEARS.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>

          <button
            onClick={() => openAddModal(selectedDate || todayStr)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold shadow-sm transition"
          >
            <Plus className="w-4 h-4" />
            Add Visit
          </button>
        </div>
      </div>

      {/* Dedicated Consultation Visit Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-gray-800 rounded-2xl p-5 border border-gray-200 dark:border-gray-700 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
              Visits ({summaryScope === 'year' ? selectedYear : `${activeMonthLabel} ${selectedYear}`})
            </span>
            <CalendarIcon className="w-4 h-4 text-teal-600" />
          </div>
          <p className="text-2xl font-black text-gray-900 dark:text-white mt-2">
            {activeSummary.totalVisits || 0}
          </p>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            {activeSummary.completedVisits || 0} Completed • {activeSummary.scheduledVisits || 0} Scheduled
          </p>
        </div>

        <div className="bg-white dark:bg-gray-800 rounded-2xl p-5 border border-emerald-200 dark:border-emerald-900/40 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              Paid to Doctor
            </span>
            <IndianRupee className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-black text-emerald-700 dark:text-emerald-400 mt-2">
            {formatCurrency(activeSummary.totalPaid)}
          </p>
          <p className="text-xs text-amber-600 dark:text-amber-400 mt-1 font-semibold">
            Pending: {formatCurrency(activeSummary.totalPending)}
          </p>
        </div>

        <div className="bg-white dark:bg-gray-800 rounded-2xl p-5 border border-rose-200 dark:border-rose-900/40 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400">
              Doctor Visit Expenses
            </span>
            <Wallet className="w-4 h-4 text-rose-600" />
          </div>
          <p className="text-2xl font-black text-rose-700 dark:text-rose-400 mt-2">
            {formatCurrency(activeSummary.totalExpense)}
          </p>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            Shown only in Consultation Visits
          </p>
        </div>

        <div className="bg-white dark:bg-gray-800 rounded-2xl p-5 border border-indigo-200 dark:border-indigo-900/40 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
              Net Earnings
            </span>
            <TrendingUp className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-2xl font-black text-indigo-700 dark:text-indigo-400 mt-2">
            {formatCurrency(activeSummary.netAmount)}
          </p>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            Yearly Net ({selectedYear}): {formatCurrency(dashboardData.yearly?.netAmount)}
          </p>
        </div>
      </div>

      {/* View Switcher Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 dark:border-gray-700 pb-3">
        <button
          onClick={() => setActiveView('calendar')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition ${
            activeView === 'calendar'
              ? 'bg-teal-600 text-white shadow-sm'
              : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700'
          }`}
        >
          <CalendarIcon className="w-4 h-4" />
          Calendar & Reminders
        </button>
        <button
          onClick={() => setActiveView('dashboard')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition ${
            activeView === 'dashboard'
              ? 'bg-teal-600 text-white shadow-sm'
              : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700'
          }`}
        >
          <BarChart2 className="w-4 h-4" />
          Monthly & Yearly Dashboard
        </button>
        <button
          onClick={() => setActiveView('list')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition ${
            activeView === 'list'
              ? 'bg-teal-600 text-white shadow-sm'
              : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700'
          }`}
        >
          <List className="w-4 h-4" />
          All Visits ({filteredListVisits.length})
        </button>
      </div>

      {loading ? (
        <div className="bg-white dark:bg-gray-800 rounded-2xl p-12 flex items-center justify-center border border-gray-200 dark:border-gray-700">
          <Loader2 className="w-7 h-7 animate-spin text-teal-600" />
        </div>
      ) : null}

      {/* VIEW 1: CALENDAR & REMINDERS */}
      {!loading && activeView === 'calendar' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          {/* Calendar Grid (2 cols) */}
          <div className="xl:col-span-2 bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-4 sm:p-5 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-black text-gray-900 dark:text-white">
                {activeMonthLabel} {selectedYear}
              </h2>
              <div className="flex items-center gap-2">
                <button
                  onClick={handlePrevMonth}
                  className="p-2 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700"
                  title="Previous Month"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={handleGoToday}
                  className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-bold hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  Today
                </button>
                <button
                  onClick={handleNextMonth}
                  className="p-2 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700"
                  title="Next Month"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1.5 text-center mb-1.5">
              {WEEKDAYS.map((day) => (
                <div key={day} className="text-xs font-bold text-gray-500 dark:text-gray-400 py-1.5">
                  {day}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {calendarCells.map((cell) => {
                if (cell.empty) {
                  return <div key={cell.key} className="min-h-[92px] rounded-xl bg-gray-50/60 dark:bg-gray-900/30" />;
                }

                const isToday = cell.dateStr === todayStr;
                const isSelected = cell.dateStr === selectedDate;

                return (
                  <div
                    key={cell.key}
                    onClick={() => setSelectedDate(cell.dateStr)}
                    className={`min-h-[92px] rounded-xl border p-1.5 cursor-pointer transition flex flex-col ${
                      isSelected
                        ? 'border-teal-600 bg-teal-50/40 dark:bg-teal-950/20 ring-1 ring-teal-500'
                        : isToday
                        ? 'border-blue-400 bg-blue-50/40 dark:bg-blue-950/20'
                        : 'border-gray-200 dark:border-gray-700 hover:border-teal-300 bg-white dark:bg-gray-800'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span
                        className={`text-xs font-bold px-1.5 py-0.5 rounded-md ${
                          isToday
                            ? 'bg-blue-600 text-white'
                            : 'text-gray-700 dark:text-gray-200'
                        }`}
                      >
                        {cell.day}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedDate(cell.dateStr);
                          openAddModal(cell.dateStr);
                        }}
                        className="p-0.5 rounded text-gray-400 hover:text-teal-600 hover:bg-teal-50 dark:hover:bg-gray-700"
                        title={`Add visit on ${cell.dateStr}`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="space-y-1 overflow-y-auto max-h-[60px]">
                      {cell.dayVisits.map((v) => {
                        const badgeColor =
                          v.status === 'Scheduled'
                            ? 'bg-amber-100 text-amber-900 border-amber-200'
                            : v.status === 'Cancelled'
                            ? 'bg-rose-100 text-rose-800 border-rose-200 line-through'
                            : 'bg-emerald-100 text-emerald-900 border-emerald-200';
                        return (
                          <div
                            key={v._id}
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditModal(v);
                            }}
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded border truncate ${badgeColor}`}
                            title={`${v.clinicName} • Paid: ${formatCurrency(v.amountPaid)} • Exp: ${formatCurrency(v.expenseAmount)}`}
                          >
                            {v.clinicName} ({formatCurrency(v.amountPaid)})
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-4 mt-4 text-xs text-gray-500 dark:text-gray-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-amber-200 border border-amber-400 inline-block" /> Scheduled (Reminder)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-emerald-200 border border-emerald-400 inline-block" /> Completed
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-rose-200 border border-rose-400 inline-block" /> Cancelled
              </span>
            </div>
          </div>

          {/* Right Panel: Selected Day Visits + Calendar Reminders */}
          <div className="space-y-5">
            {/* Selected Date Details */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-4 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-sm font-black text-gray-900 dark:text-white">
                    Visits on {selectedDate}
                  </h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Click + to add a visit on this date
                  </p>
                </div>
                <button
                  onClick={() => openAddModal(selectedDate)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold"
                >
                  <Plus className="w-3.5 h-3.5" /> Add
                </button>
              </div>

              {selectedDayVisits.length === 0 ? (
                <p className="text-xs text-gray-500 dark:text-gray-400 py-4 text-center border border-dashed border-gray-200 dark:border-gray-700 rounded-xl">
                  No consultation visits recorded for {selectedDate}.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {selectedDayVisits.map((v) => (
                    <div
                      key={v._id}
                      className="p-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/50 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-gray-900 dark:text-white">{v.clinicName}</p>
                          <p className="text-xs text-gray-500 dark:text-gray-400">
                            {v.visitTime ? `${v.visitTime} • ` : ''}{v.status} • {v.paymentMode}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => handleRepeatVisit(v)}
                            className="p-1.5 rounded-lg text-gray-500 hover:text-teal-600 hover:bg-teal-50 dark:hover:bg-gray-800"
                            title="Repeat / Clone Visit"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => openEditModal(v)}
                            className="p-1.5 rounded-lg text-gray-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-gray-800"
                            title="Edit"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDelete(v._id)}
                            className="p-1.5 rounded-lg text-gray-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-gray-800"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-xs pt-1 border-t border-gray-200 dark:border-gray-700">
                        <span className="font-bold text-emerald-700 dark:text-emerald-400">
                          Fee: {formatCurrency(v.amountPaid)} ({v.paymentStatus})
                        </span>
                        <span className="font-bold text-rose-600 dark:text-rose-400">
                          Exp: {formatCurrency(v.expenseAmount)}
                        </span>
                      </div>

                      {v.notes && (
                        <p className="text-xs text-gray-600 dark:text-gray-300 italic">{v.notes}</p>
                      )}

                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {v.status === 'Scheduled' && (
                          <button
                            onClick={() => handleQuickUpdate(v._id, { status: 'Completed' }, 'Visit marked Completed')}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                          >
                            Mark Completed
                          </button>
                        )}
                        {v.paymentStatus === 'Pending' && v.status !== 'Cancelled' && (
                          <button
                            onClick={() => handleQuickUpdate(v._id, { paymentStatus: 'Paid' }, 'Payment marked Paid')}
                            className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold"
                          >
                            Mark Paid
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Upcoming & Today Calendar Reminders */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-amber-200 dark:border-amber-900/40 p-4 shadow-sm">
              <div className="flex items-center gap-2 mb-3">
                <Bell className="w-4 h-4 text-amber-600" />
                <h3 className="text-sm font-black text-gray-900 dark:text-white">
                  Upcoming Visit Reminders (Next 7 Days)
                </h3>
              </div>

              {remindersData.todayReminders.length === 0 && remindersData.upcomingReminders.length === 0 ? (
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  No scheduled consultation visit reminders in the next 7 days.
                </p>
              ) : (
                <div className="space-y-2">
                  {[...remindersData.todayReminders, ...remindersData.upcomingReminders].map((r) => {
                    const isToday = r.visitDate === todayStr;
                    return (
                      <div
                        key={r._id}
                        className={`p-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                          isToday
                            ? 'bg-amber-50 border-amber-300 dark:bg-amber-950/30 dark:border-amber-800'
                            : 'bg-gray-50 border-gray-200 dark:bg-gray-900/50 dark:border-gray-700'
                        }`}
                      >
                        <div>
                          <p className="font-bold text-gray-900 dark:text-white">
                            {isToday ? 'TODAY • ' : `${r.visitDate} • `}
                            {r.clinicName}
                          </p>
                          <p className="text-gray-600 dark:text-gray-400">
                            {r.visitTime ? `${r.visitTime} • ` : ''}Expected: {formatCurrency(r.amountPaid)}
                          </p>
                        </div>
                        <button
                          onClick={() => handleQuickUpdate(r._id, { status: 'Completed' }, 'Visit marked Completed')}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold shrink-0"
                        >
                          Done
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {remindersData.pendingPayments.length > 0 && (
                <div className="mt-4 pt-3 border-t border-gray-200 dark:border-gray-700">
                  <p className="text-xs font-bold text-rose-600 dark:text-rose-400 mb-2 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" /> Pending Payments ({remindersData.pendingPayments.length})
                  </p>
                  <div className="space-y-1.5">
                    {remindersData.pendingPayments.slice(0, 5).map((p) => (
                      <div key={p._id} className="flex items-center justify-between text-xs bg-rose-50/60 dark:bg-rose-950/20 px-2.5 py-1.5 rounded-lg">
                        <span className="truncate text-gray-800 dark:text-gray-200 font-medium">
                          {p.visitDate} • {p.clinicName} ({formatCurrency(p.amountPaid)})
                        </span>
                        <button
                          onClick={() => handleQuickUpdate(p._id, { paymentStatus: 'Paid' }, 'Marked Paid')}
                          className="text-blue-600 font-bold hover:underline ml-2 shrink-0"
                        >
                          Mark Paid
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: MONTHLY & YEARLY DEDICATED DASHBOARD */}
      {!loading && activeView === 'dashboard' && (
        <div className="space-y-6">
          {/* Yearly Chart */}
          <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-5 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
              <div>
                <h2 className="text-lg font-black text-gray-900 dark:text-white">
                  {selectedYear} Monthly Earnings vs Visit Expenses
                </h2>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Full year performance (Paid, Expense & Net) exclusively for Consultation Visits
                </p>
              </div>
              <div className="text-xs font-bold text-teal-700 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/30 px-3 py-1.5 rounded-xl">
                {selectedYear} Totals — Paid: {formatCurrency(dashboardData.yearly?.totalPaid)} | Exp: {formatCurrency(dashboardData.yearly?.totalExpense)} | Net: {formatCurrency(dashboardData.yearly?.netAmount)}
              </div>
            </div>

            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dashboardData.monthlyBreakdown}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip formatter={(value) => formatCurrency(value)} />
                  <Legend />
                  <Bar dataKey="paid" name="Paid to Doctor" fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expense" name="Visit Expense" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="net" name="Net Amount" fill="#6366f1" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Clinic-wise Breakdown */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-5 shadow-sm">
              <h3 className="text-base font-black text-gray-900 dark:text-white mb-3">
                Clinic-wise Summary ({summaryScope === 'year' ? selectedYear : `${activeMonthLabel} ${selectedYear}`})
              </h3>
              {dashboardData.clinicBreakdown.length === 0 ? (
                <p className="text-xs text-gray-500 py-6 text-center">No consultation visits in this period.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-gray-200 dark:border-gray-700 text-gray-500 uppercase">
                        <th className="py-2 pr-3">Clinic</th>
                        <th className="py-2 px-2">Visits</th>
                        <th className="py-2 px-2">Paid</th>
                        <th className="py-2 px-2">Expense</th>
                        <th className="py-2 pl-2">Net</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                      {dashboardData.clinicBreakdown.map((c) => (
                        <tr key={c.clinicName}>
                          <td className="py-2.5 pr-3 font-bold text-gray-900 dark:text-white">{c.clinicName}</td>
                          <td className="py-2.5 px-2">{c.visits}</td>
                          <td className="py-2.5 px-2 font-semibold text-emerald-600">{formatCurrency(c.paid)}</td>
                          <td className="py-2.5 px-2 font-semibold text-rose-600">{formatCurrency(c.expense)}</td>
                          <td className="py-2.5 pl-2 font-bold text-indigo-600">{formatCurrency(c.net)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Month-by-Month Yearly Table */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-5 shadow-sm">
              <h3 className="text-base font-black text-gray-900 dark:text-white mb-3">
                Month-by-Month Breakdown ({selectedYear})
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-gray-200 dark:border-gray-700 text-gray-500 uppercase">
                      <th className="py-2 pr-3">Month</th>
                      <th className="py-2 px-2">Visits</th>
                      <th className="py-2 px-2">Paid</th>
                      <th className="py-2 px-2">Pending</th>
                      <th className="py-2 px-2">Expense</th>
                      <th className="py-2 pl-2">Net</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                    {dashboardData.monthlyBreakdown.map((m) => (
                      <tr
                        key={m.monthNum}
                        className={m.monthNum === selectedMonth ? 'bg-teal-50/50 dark:bg-teal-950/20' : ''}
                      >
                        <td className="py-2 pr-3 font-bold text-gray-900 dark:text-white">{m.month}</td>
                        <td className="py-2 px-2">{m.visits}</td>
                        <td className="py-2 px-2 text-emerald-600 font-semibold">{formatCurrency(m.paid)}</td>
                        <td className="py-2 px-2 text-amber-600">{formatCurrency(m.pending)}</td>
                        <td className="py-2 px-2 text-rose-600">{formatCurrency(m.expense)}</td>
                        <td className="py-2 pl-2 text-indigo-600 font-bold">{formatCurrency(m.net)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 3: ALL VISITS LIST */}
      {!loading && activeView === 'list' && (
        <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search clinic name or notes..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-900 text-sm"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-900 text-sm"
            >
              <option value="All">All Statuses</option>
              <option value="Scheduled">Scheduled</option>
              <option value="Completed">Completed</option>
              <option value="Cancelled">Cancelled</option>
            </select>

            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-900 text-sm"
            >
              <option value="All">All Payments</option>
              <option value="Paid">Paid</option>
              <option value="Pending">Pending</option>
            </select>
          </div>

          {filteredListVisits.length === 0 ? (
            <p className="text-sm text-gray-500 text-center py-8">No consultation visits found.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-700 text-xs uppercase text-gray-500">
                    <th className="py-2.5 pr-3">Date & Time</th>
                    <th className="py-2.5 px-3">Clinic Name</th>
                    <th className="py-2.5 px-3">Amount</th>
                    <th className="py-2.5 px-3">Payment</th>
                    <th className="py-2.5 px-3">Expense</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 pl-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                  {filteredListVisits.map((v) => (
                    <tr key={v._id} className="hover:bg-gray-50 dark:hover:bg-gray-900/40">
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <span className="font-bold text-gray-900 dark:text-white">{v.visitDate}</span>
                        {v.visitTime && <span className="block text-xs text-gray-500">{v.visitTime}</span>}
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-bold text-gray-900 dark:text-white">{v.clinicName}</span>
                        {v.notes && <span className="block text-xs text-gray-500 truncate max-w-[220px]">{v.notes}</span>}
                      </td>
                      <td className="py-3 px-3 font-bold text-emerald-700 dark:text-emerald-400">
                        {formatCurrency(v.amountPaid)}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                            v.paymentStatus === 'Paid'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {v.paymentStatus} ({v.paymentMode})
                        </span>
                      </td>
                      <td className="py-3 px-3 font-bold text-rose-600">
                        {formatCurrency(v.expenseAmount)}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                            v.status === 'Scheduled'
                              ? 'bg-amber-100 text-amber-800'
                              : v.status === 'Completed'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {v.status}
                        </span>
                      </td>
                      <td className="py-3 pl-3 text-right whitespace-nowrap space-x-1">
                        {v.status === 'Scheduled' && (
                          <button
                            onClick={() => handleQuickUpdate(v._id, { status: 'Completed' }, 'Marked Completed')}
                            className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50"
                            title="Mark Completed"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          onClick={() => handleRepeatVisit(v)}
                          className="p-1.5 rounded-lg text-teal-600 hover:bg-teal-50"
                          title="Repeat / Clone Visit"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => openEditModal(v)}
                          className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50"
                          title="Edit"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(v._id)}
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ADD / EDIT VISIT MODAL */}
      {modalOpen && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-gray-800 rounded-2xl w-full max-w-lg shadow-2xl border border-gray-200 dark:border-gray-700 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-gray-700">
              <h3 className="text-lg font-black text-gray-900 dark:text-white">
                {editingVisit ? 'Edit Consultation Visit' : 'Add Consultation Visit'}
              </h3>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
              <div>
                <label className="block text-xs font-bold uppercase text-gray-600 dark:text-gray-300 mb-1">
                  Clinic Name *
                </label>
                <input
                  type="text"
                  required
                  list="consultation-clinic-suggestions"
                  value={formData.clinicName}
                  onChange={(e) => setFormData({ ...formData, clinicName: e.target.value })}
                  placeholder="Enter clinic / hospital name"
                  className="w-full px-3 py-2 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-sm"
                />
                <datalist id="consultation-clinic-suggestions">
                  {clinicSuggestions.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
                {clinicSuggestions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {clinicSuggestions.slice(0, 6).map((name) => (
                      <button
                        key={name}
                        type="button"
                        onClick={() => setFormData({ ...formData, clinicName: name })}
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-bold border transition ${
                          formData.clinicName === name
                            ? 'bg-teal-600 text-white border-teal-600'
                            : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 border-gray-200 dark:border-gray-600 hover:border-teal-400'
                        }`}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-gray-600 dark:text-gray-300 mb-1">
                    Visit Date *
                  </label>
                  <DateInput
                    required
                    value={formData.visitDate}
                    onChange={(e) => setFormData({ ...formData, visitDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-gray-600 dark:text-gray-300 mb-1">
                    Visit Time
                  </label>
                  <input
                    type="time"
                    value={formData.visitTime}
                    onChange={(e) => setFormData({ ...formData, visitTime: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-gray-600 dark:text-gray-300 mb-1">
                    Amount Paid to Doctor (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={formData.amountPaid}
                    onChange={(e) => setFormData({ ...formData, amountPaid: e.target.value })}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-gray-600 dark:text-gray-300 mb-1">
                    Doctor Visit Expense (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={formData.expenseAmount}
                    onChange={(e) => setFormData({ ...formData, expenseAmount: e.target.value })}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-gray-600 dark:text-gray-300 mb-1">
                    Payment Status
                  </label>
                  <select
                    value={formData.paymentStatus}
                    onChange={(e) => setFormData({ ...formData, paymentStatus: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-sm"
                  >
                    <option value="Paid">Paid</option>
                    <option value="Pending">Pending</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-gray-600 dark:text-gray-300 mb-1">
                    Payment Mode
                  </label>
                  <select
                    value={formData.paymentMode}
                    onChange={(e) => setFormData({ ...formData, paymentMode: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-sm"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Card">Card</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-gray-600 dark:text-gray-300 mb-1">
                    Visit Status
                  </label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-sm"
                  >
                    <option value="Scheduled">Scheduled</option>
                    <option value="Completed">Completed</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-bold text-gray-700 dark:text-gray-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.reminderEnabled}
                  onChange={(e) => setFormData({ ...formData, reminderEnabled: e.target.checked })}
                  className="rounded border-gray-300 text-teal-600 focus:ring-teal-500"
                />
                Show Calendar & Top Notification Reminder for this visit
              </label>

              <div>
                <label className="block text-xs font-bold uppercase text-gray-600 dark:text-gray-300 mb-1">
                  Notes
                </label>
                <textarea
                  rows={2}
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  placeholder="Optional visit details or expense note"
                  className="w-full px-3 py-2 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-200 dark:border-gray-700">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-gray-300 dark:border-gray-600 text-sm font-bold text-gray-700 dark:text-gray-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold disabled:opacity-60"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  {editingVisit ? 'Update Visit' : 'Save Visit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ConsultationVisits;
