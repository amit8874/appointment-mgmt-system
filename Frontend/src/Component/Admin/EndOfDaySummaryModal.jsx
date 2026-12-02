import React, { useState, useEffect } from 'react';
import {
  X,
  IndianRupee,
  Users,
  Calendar,
  TrendingDown,
  Clock,
  CheckCircle2,
  Printer,
  RefreshCw,
  Loader2,
  Wallet,
} from 'lucide-react';
import { format, addDays } from 'date-fns';
import api, { expenseApi } from '../../services/api';

const formatCurrency = (val) => `₹${Number(val || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const EndOfDaySummaryModal = ({ isOpen, onClose }) => {
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState({
    todayDate: '',
    totalAppointments: 0,
    completedAppts: 0,
    waitingAppts: 0,
    cancelledAppts: 0,
    totalBilled: 0,
    totalCollected: 0,
    totalDue: 0,
    modeSplit: { Cash: 0, UPI: 0, Card: 0, Bank: 0, Other: 0 },
    todayExpenses: 0,
    netCashToday: 0,
    tomorrowCount: 0,
    tomorrowFirst: null,
  });

  const loadSummary = async () => {
    setLoading(true);
    try {
      const now = new Date();
      const todayStr = format(now, 'yyyy-MM-dd');
      const tomorrowStr = format(addDays(now, 1), 'yyyy-MM-dd');

      const [todayApptRes, tomorrowApptRes, billsRes, expRes] = await Promise.all([
        api.get(`/appointments/today?date=${todayStr}`).catch(() => ({ data: [] })),
        api.get(`/appointments/today?date=${tomorrowStr}`).catch(() => ({ data: [] })),
        api.get('/billing', { params: { limit: 5000, page: 1 } }).catch(() => ({ data: [] })),
        expenseApi.getUnifiedExpenses({ filterType: 'today' }).catch(() => ({ summary: { grandTotal: 0 } })),
      ]);

      const todayAppts = Array.isArray(todayApptRes.data) ? todayApptRes.data : [];
      const tomorrowAppts = Array.isArray(tomorrowApptRes.data)
        ? tomorrowApptRes.data.filter((a) => a.status !== 'cancelled')
        : [];

      const completedAppts = todayAppts.filter((a) => ['completed', 'checkout'].includes(a.status)).length;
      const cancelledAppts = todayAppts.filter((a) => a.status === 'cancelled').length;
      const waitingAppts = todayAppts.length - completedAppts - cancelledAppts;

      const toLocalDateStr = (raw) => {
        if (!raw) return null;
        const parsed = new Date(raw);
        return isNaN(parsed.getTime()) ? null : format(parsed, 'yyyy-MM-dd');
      };

      const rawBills = Array.isArray(billsRes.data) ? billsRes.data : (billsRes.data?.bills || []);

      let totalBilled = 0;
      let totalCollected = 0;
      let totalDue = 0;
      const modeSplit = { Cash: 0, UPI: 0, Card: 0, Bank: 0, Other: 0 };

      const addModeAmount = (mode, amt) => {
        if (!(amt > 0)) return;
        const m = String(mode || 'Other').toLowerCase();
        if (m.includes('cash')) modeSplit.Cash += amt;
        else if (m.includes('upi')) modeSplit.UPI += amt;
        else if (m.includes('card')) modeSplit.Card += amt;
        else if (m.includes('bank') || m.includes('net')) modeSplit.Bank += amt;
        else modeSplit.Other += amt;
      };

      for (const b of rawBills) {
        if (b.status === 'Cancelled' || b.status === 'Dead') continue;

        const isBillToday = toLocalDateStr(b.date || b.createdAt) === todayStr;
        const grand = Number(b.grandTotal || b.netAmount || b.amount || 0);
        const paid =
          b.status === 'Paid'
            ? Number(b.paidAmount > 0 ? b.paidAmount : grand)
            : Number(b.paidAmount || 0);
        const due =
          b.status === 'Paid'
            ? 0
            : b.dueAmount !== undefined && b.dueAmount !== null
            ? Math.max(0, Number(b.dueAmount))
            : Math.max(0, grand - paid);

        if (isBillToday) {
          totalBilled += grand;
          totalDue += due;
        }

        if (Array.isArray(b.installments) && b.installments.length > 0) {
          for (const inst of b.installments) {
            const instAmt = Number(inst.amount || 0);
            if (instAmt <= 0) continue;
            const instDateStr = toLocalDateStr(inst.date || b.date || b.createdAt);
            if (instDateStr === todayStr) {
              totalCollected += instAmt;
              addModeAmount(inst.paymentMethod || b.paymentMethod, instAmt);
            }
          }
        } else if (isBillToday && paid > 0) {
          totalCollected += paid;

          const items = Array.isArray(b.items) ? b.items : [];
          const hasItemModes = items.some((it) => Boolean(it.paymentMode || it.paymentMethod));
          if (hasItemModes) {
            const itemSplits = items.map((it) => {
              const cost = Number(
                it.subtotal ??
                  ((Number(it.qty || 1) * Number(it.unitPrice ?? it.cost ?? it.price ?? 0)) - Number(it.discount || 0))
              ) || 0;
              const itemPaid = Number(
                it.paidAmount !== undefined
                  ? it.paidAmount
                  : it.status === 'Pending'
                  ? 0
                  : cost
              ) || 0;
              return { mode: it.paymentMode || it.paymentMethod || b.paymentMethod, amount: itemPaid };
            });
            const splitSum = itemSplits.reduce((s, it) => s + it.amount, 0);
            if (Math.abs(splitSum - paid) <= 0.01) {
              for (const s of itemSplits) {
                addModeAmount(s.mode, s.amount);
              }
            } else {
              addModeAmount(b.paymentMethod, paid);
            }
          } else {
            addModeAmount(b.paymentMethod, paid);
          }
        }
      }

      const todayExpenses = Number(expRes?.summary?.grandTotal ?? expRes?.total ?? expRes?.totalExpenses ?? 0);
      const sortedTomorrow = [...tomorrowAppts].sort((a, b) =>
        String(a.time || '').localeCompare(String(b.time || ''))
      );

      setSummary({
        todayDate: format(now, 'dd MMM yyyy (EEEE)'),
        totalAppointments: todayAppts.length,
        completedAppts,
        waitingAppts,
        cancelledAppts,
        totalBilled,
        totalCollected,
        totalDue,
        modeSplit,
        todayExpenses,
        netCashToday: totalCollected - todayExpenses,
        tomorrowCount: tomorrowAppts.length,
        tomorrowFirst: sortedTomorrow[0] || null,
      });
    } catch (err) {
      console.error('Error loading EOD summary:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) loadSummary();
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[10050] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
      <div className="fixed inset-0" onClick={onClose} />
      <div id="eod-summary-print-area" className="relative w-full max-w-2xl bg-white dark:bg-gray-800 rounded-3xl shadow-2xl border border-slate-200 dark:border-gray-700 overflow-hidden z-10 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-indigo-600 to-blue-600 text-white flex items-center justify-between">
          <div>
            <h2 className="text-lg font-black tracking-tight">End-of-Day Summary</h2>
            <p className="text-xs text-indigo-100 font-medium">{summary.todayDate || 'Today'}</p>
          </div>
          <div className="flex items-center gap-2 no-print">
            <button
              onClick={loadSummary}
              className="p-2 rounded-xl bg-white/15 hover:bg-white/25 transition"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={() => window.print()}
              className="p-2 rounded-xl bg-white/15 hover:bg-white/25 transition"
              title="Print Summary"
            >
              <Printer className="w-4 h-4" />
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-xl bg-white/15 hover:bg-white/25 transition"
              title="Close (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {loading ? (
            <div className="py-12 flex items-center justify-center">
              <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
            </div>
          ) : (
            <>
              {/* Top 4 KPI Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-2xl bg-blue-50 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/40">
                  <div className="flex items-center justify-between text-blue-700 dark:text-blue-400">
                    <span className="text-[11px] font-bold uppercase">Patients Today</span>
                    <Users className="w-4 h-4" />
                  </div>
                  <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
                    {summary.totalAppointments}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {summary.completedAppts} Done • {summary.waitingAppts} Queue
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/40">
                  <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400">
                    <span className="text-[11px] font-bold uppercase">Collected</span>
                    <IndianRupee className="w-4 h-4" />
                  </div>
                  <p className="text-2xl font-black text-emerald-700 dark:text-emerald-400 mt-1">
                    {formatCurrency(summary.totalCollected)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Billed: {formatCurrency(summary.totalBilled)}
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900/40">
                  <div className="flex items-center justify-between text-amber-700 dark:text-amber-400">
                    <span className="text-[11px] font-bold uppercase">Today's Due</span>
                    <Clock className="w-4 h-4" />
                  </div>
                  <p className="text-2xl font-black text-amber-700 dark:text-amber-400 mt-1">
                    {formatCurrency(summary.totalDue)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">Pending balance</p>
                </div>

                <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-900/40">
                  <div className="flex items-center justify-between text-rose-700 dark:text-rose-400">
                    <span className="text-[11px] font-bold uppercase">Clinic Expense</span>
                    <TrendingDown className="w-4 h-4" />
                  </div>
                  <p className="text-2xl font-black text-rose-700 dark:text-rose-400 mt-1">
                    {formatCurrency(summary.todayExpenses)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Net: {formatCurrency(summary.netCashToday)}
                  </p>
                </div>
              </div>

              {/* Payment Mode Breakdown */}
              <div className="bg-slate-50 dark:bg-gray-900/50 rounded-2xl p-4 border border-slate-200 dark:border-gray-700">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-gray-200 mb-3 flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-indigo-600" />
                  Collection by Payment Mode
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-center">
                  {Object.entries(summary.modeSplit).map(([mode, amt]) => (
                    <div
                      key={mode}
                      className="bg-white dark:bg-gray-800 rounded-xl p-2.5 border border-slate-200 dark:border-gray-700"
                    >
                      <p className="text-[11px] font-bold text-slate-500 uppercase">{mode}</p>
                      <p className="text-sm font-black text-slate-900 dark:text-white mt-0.5">
                        {formatCurrency(amt)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Tomorrow Preview */}
              <div className="bg-indigo-50/70 dark:bg-indigo-950/20 rounded-2xl p-4 border border-indigo-100 dark:border-indigo-900/40 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-indigo-600 text-white">
                    <Calendar className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-xs font-black uppercase tracking-wider text-indigo-800 dark:text-indigo-300">
                      Tomorrow's Schedule
                    </p>
                    <p className="text-sm font-bold text-slate-800 dark:text-white">
                      {summary.tomorrowCount} Appointment{summary.tomorrowCount === 1 ? '' : 's'} booked
                      {summary.tomorrowFirst
                        ? ` • First: ${summary.tomorrowFirst.time || 'Morning'} (${summary.tomorrowFirst.patientName})`
                        : ''}
                    </p>
                  </div>
                </div>
                <CheckCircle2 className="w-5 h-5 text-indigo-600 shrink-0 hidden sm:block" />
              </div>
            </>
          )}
        </div>

        <div className="px-6 py-3.5 bg-slate-50 dark:bg-gray-900/50 border-t border-slate-200 dark:border-gray-700 flex justify-end no-print">
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-900 dark:bg-indigo-600 text-white text-xs font-bold hover:opacity-90 transition"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

export default EndOfDaySummaryModal;
