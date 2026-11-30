import React, { useState, useEffect, useMemo } from 'react';
import {
  PieChart as PieChartIcon,
  BarChart2,
  TrendingUp,
  TrendingDown,
  Calendar,
  IndianRupee,
  ArrowUpRight,
  ArrowDownRight,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import { toast } from 'react-toastify';
import { expenseApi } from '../../../services/api';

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

const CATEGORY_COLORS = [
  '#6366f1', // Indigo
  '#10b981', // Emerald
  '#f59e0b', // Amber
  '#f43f5e', // Rose
  '#06b6d4', // Cyan
  '#8b5cf6', // Violet
  '#ec4899', // Pink
  '#14b8a6', // Teal
  '#f97316', // Orange
  '#64748b', // Slate
];

const formatCurrency = (val) => `₹${Number(val || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const MoreExpensesDashboard = () => {
  const now = new Date();
  const currentYear = now.getFullYear();
  const YEARS = Array.from({ length: 8 }, (_, i) => currentYear - 4 + i);

  const [scope, setScope] = useState('month'); // 'month' | 'year' | 'all'
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(currentYear);

  const [allExpenses, setAllExpenses] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchDashboardExpenses = async () => {
    setLoading(true);
    try {
      const params =
        scope === 'all'
          ? { filterType: 'all', page: 1, limit: 5000 }
          : { filterType: 'specificYear', year: selectedYear, page: 1, limit: 5000 };

      const res = await expenseApi.getOtherExpenses(params);
      setAllExpenses(res?.expenses || []);
    } catch (error) {
      console.error('Error loading More Expenses dashboard:', error);
      toast.error('Failed to load More Expenses dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardExpenses();
  }, [scope, selectedYear]);

  // Filter expenses for the active scope (Month / Year / All)
  const scopedExpenses = useMemo(() => {
    if (scope === 'all') return allExpenses;
    return allExpenses.filter((e) => {
      if (!e.purchaseDate) return false;
      const d = new Date(e.purchaseDate);
      if (isNaN(d.getTime())) return false;
      if (d.getFullYear() !== selectedYear) return false;
      if (scope === 'month' && d.getMonth() + 1 !== selectedMonth) return false;
      return true;
    });
  }, [allExpenses, scope, selectedYear, selectedMonth]);

  // Category aggregation for Donut/Pie chart (sorted High -> Low)
  const { categoryData, totalAmount, paidAmount, pendingAmount, highestCategory, lowestCategory } = useMemo(() => {
    const map = new Map();
    let total = 0;
    let paid = 0;
    let pending = 0;

    for (const exp of scopedExpenses) {
      const amt = Number(exp.totalAmount || 0);
      total += amt;
      if (exp.paymentStatus === 'Paid') paid += amt;
      else pending += amt;

      const cat = (exp.category || 'Other').trim() || 'Other';
      if (!map.has(cat)) {
        map.set(cat, { name: cat, value: 0, count: 0 });
      }
      const entry = map.get(cat);
      entry.value += amt;
      entry.count += 1;
    }

    const sorted = Array.from(map.values())
      .filter((c) => c.value > 0)
      .sort((a, b) => b.value - a.value)
      .map((item, idx) => ({
        ...item,
        color: CATEGORY_COLORS[idx % CATEGORY_COLORS.length],
        percentage: total > 0 ? Number(((item.value / total) * 100).toFixed(1)) : 0,
      }));

    return {
      categoryData: sorted,
      totalAmount: total,
      paidAmount: paid,
      pendingAmount: pending,
      highestCategory: sorted[0] || null,
      lowestCategory: sorted.length > 0 ? sorted[sorted.length - 1] : null,
    };
  }, [scopedExpenses]);

  // Month-by-Month trend for selectedYear (or current year in All mode)
  const { monthlyTrend, peakMonth, lowestActiveMonth, yearlyTotal } = useMemo(() => {
    const targetYear = scope === 'all' ? currentYear : selectedYear;
    const buckets = MONTHS.map((m) => ({
      month: m.short,
      fullMonth: m.label,
      monthNum: m.value,
      total: 0,
      count: 0,
      topCategory: '-',
      categoryMap: {},
    }));

    let yearSum = 0;
    for (const exp of allExpenses) {
      if (!exp.purchaseDate) continue;
      const d = new Date(exp.purchaseDate);
      if (isNaN(d.getTime()) || d.getFullYear() !== targetYear) continue;
      const mIdx = d.getMonth();
      const amt = Number(exp.totalAmount || 0);
      const cat = (exp.category || 'Other').trim() || 'Other';
      buckets[mIdx].total += amt;
      buckets[mIdx].count += 1;
      buckets[mIdx].categoryMap[cat] = (buckets[mIdx].categoryMap[cat] || 0) + amt;
      yearSum += amt;
    }

    for (const b of buckets) {
      const entries = Object.entries(b.categoryMap);
      if (entries.length > 0) {
        entries.sort((a, b2) => b2[1] - a[1]);
        b.topCategory = `${entries[0][0]} (${formatCurrency(entries[0][1])})`;
      }
    }

    const activeMonths = buckets.filter((b) => b.total > 0);
    const sortedActive = [...activeMonths].sort((a, b) => b.total - a.total);

    return {
      monthlyTrend: buckets,
      peakMonth: sortedActive[0] || null,
      lowestActiveMonth: sortedActive.length > 0 ? sortedActive[sortedActive.length - 1] : null,
      yearlyTotal: yearSum,
    };
  }, [allExpenses, scope, selectedYear, currentYear]);

  // Top individual expenses (High -> Low)
  const topExpenses = useMemo(() => {
    return [...scopedExpenses]
      .sort((a, b) => Number(b.totalAmount || 0) - Number(a.totalAmount || 0))
      .slice(0, 8);
  }, [scopedExpenses]);

  const activePeriodLabel =
    scope === 'all'
      ? 'All Time'
      : scope === 'year'
      ? `Year ${selectedYear}`
      : `${MONTHS.find((m) => m.value === selectedMonth)?.label} ${selectedYear}`;

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <div className="bg-white dark:bg-gray-800 border border-slate-200 dark:border-gray-700 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/30 text-indigo-600 dark:text-indigo-400">
            <PieChartIcon size={18} />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-800 dark:text-white">
              More Expenses Analytics — {activePeriodLabel}
            </h2>
            <p className="text-xs text-slate-500 dark:text-gray-400">
              Category share (%), highest/lowest expenses, and monthly comparison
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-gray-700 p-1">
            {[
              { id: 'month', label: 'Monthly' },
              { id: 'year', label: 'Yearly' },
              { id: 'all', label: 'Overall' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setScope(item.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  scope === item.id
                    ? 'bg-white dark:bg-gray-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                    : 'text-slate-600 dark:text-gray-300'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {scope === 'month' && (
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs font-semibold text-slate-700 dark:text-gray-200"
            >
              {MONTHS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          )}

          {scope !== 'all' && (
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs font-semibold text-slate-700 dark:text-gray-200"
            >
              {YEARS.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={fetchDashboardExpenses}
            className="p-2 rounded-xl border border-slate-200 dark:border-gray-700 text-slate-600 dark:text-gray-300 hover:bg-slate-50 dark:hover:bg-gray-700"
            title="Refresh Dashboard"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="bg-white dark:bg-gray-800 border border-slate-200 dark:border-gray-700 rounded-2xl p-12 flex items-center justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
        </div>
      ) : (
        <>
          {/* Summary & High/Low Insight Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-gray-800 border border-slate-200 dark:border-gray-700 rounded-2xl p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Total ({activePeriodLabel})
                </span>
                <IndianRupee size={16} className="text-indigo-600" />
              </div>
              <p className="text-2xl font-black text-slate-900 dark:text-white mt-2">
                {formatCurrency(totalAmount)}
              </p>
              <p className="text-xs text-slate-500 dark:text-gray-400 mt-1">
                Paid: {formatCurrency(paidAmount)} • Due: {formatCurrency(pendingAmount)}
              </p>
            </div>

            <div className="bg-white dark:bg-gray-800 border border-rose-200 dark:border-rose-900/40 rounded-2xl p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-rose-600">
                  Highest Category
                </span>
                <ArrowUpRight size={16} className="text-rose-600" />
              </div>
              <p className="text-lg font-black text-slate-900 dark:text-white mt-2 truncate">
                {highestCategory ? highestCategory.name : 'No Data'}
              </p>
              <p className="text-xs font-bold text-rose-600 mt-1">
                {highestCategory
                  ? `${formatCurrency(highestCategory.value)} (${highestCategory.percentage}%)`
                  : '—'}
              </p>
            </div>

            <div className="bg-white dark:bg-gray-800 border border-emerald-200 dark:border-emerald-900/40 rounded-2xl p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600">
                  Lowest Category
                </span>
                <ArrowDownRight size={16} className="text-emerald-600" />
              </div>
              <p className="text-lg font-black text-slate-900 dark:text-white mt-2 truncate">
                {lowestCategory ? lowestCategory.name : 'No Data'}
              </p>
              <p className="text-xs font-bold text-emerald-600 mt-1">
                {lowestCategory
                  ? `${formatCurrency(lowestCategory.value)} (${lowestCategory.percentage}%)`
                  : '—'}
              </p>
            </div>

            <div className="bg-white dark:bg-gray-800 border border-amber-200 dark:border-amber-900/40 rounded-2xl p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600">
                  Peak Month ({scope === 'all' ? currentYear : selectedYear})
                </span>
                <Calendar size={16} className="text-amber-600" />
              </div>
              <p className="text-lg font-black text-slate-900 dark:text-white mt-2">
                {peakMonth ? peakMonth.fullMonth : 'No Data'}
              </p>
              <p className="text-xs font-bold text-amber-600 mt-1">
                {peakMonth ? formatCurrency(peakMonth.total) : '—'}
                {lowestActiveMonth && peakMonth && lowestActiveMonth.monthNum !== peakMonth.monthNum
                  ? ` • Low: ${lowestActiveMonth.month} (${formatCurrency(lowestActiveMonth.total)})`
                  : ''}
              </p>
            </div>
          </div>

          {/* Circular Category Breakdown + Monthly Bar Chart */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Circular Donut Chart (Percentage Split) */}
            <div className="bg-white dark:bg-gray-800 border border-slate-200 dark:border-gray-700 rounded-2xl p-5 shadow-sm flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white flex items-center gap-2">
                    <PieChartIcon size={16} className="text-indigo-600" />
                    Category Percentage Split
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-gray-400">
                    Which category takes what % share in {activePeriodLabel}
                  </p>
                </div>
                <span className="text-xs font-bold text-indigo-600 bg-indigo-50 dark:bg-indigo-950/40 px-2.5 py-1 rounded-lg">
                  {categoryData.length} Categories
                </span>
              </div>

              {categoryData.length === 0 ? (
                <div className="flex-1 flex items-center justify-center py-14 text-xs text-slate-400">
                  No expenses recorded for {activePeriodLabel}.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center flex-1">
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={categoryData}
                          cx="50%"
                          cy="50%"
                          innerRadius={52}
                          outerRadius={86}
                          paddingAngle={3}
                          dataKey="value"
                          label={({ percentage }) => `${percentage}%`}
                          labelLine={false}
                        >
                          {categoryData.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(value, name, props) => [
                            `${formatCurrency(value)} (${props?.payload?.percentage || 0}%)`,
                            name,
                          ]}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                    {categoryData.map((cat) => (
                      <div key={cat.name} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: cat.color }}
                            />
                            <span className="font-bold text-slate-700 dark:text-slate-200 truncate">
                              {cat.name}
                            </span>
                          </div>
                          <span className="font-extrabold text-slate-900 dark:text-white shrink-0 ml-2">
                            {cat.percentage}% ({formatCurrency(cat.value)})
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-100 dark:bg-gray-700 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${cat.percentage}%`, backgroundColor: cat.color }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Monthly Trend Bar Chart */}
            <div className="bg-white dark:bg-gray-800 border border-slate-200 dark:border-gray-700 rounded-2xl p-5 shadow-sm flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white flex items-center gap-2">
                    <BarChart2 size={16} className="text-indigo-600" />
                    Monthly Trend ({scope === 'all' ? currentYear : selectedYear})
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-gray-400">
                    Compare which month had higher or lower expenses
                  </p>
                </div>
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-gray-700 px-2.5 py-1 rounded-lg">
                  Year Total: {formatCurrency(yearlyTotal)}
                </span>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthlyTrend} margin={{ top: 10, right: 10, left: 0, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(value) => [formatCurrency(value), 'Total Expense']} />
                    <Legend />
                    <Bar dataKey="total" name="Monthly Expense" fill="#6366f1" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Bottom Grid: Month-by-Month High/Low Table + Top Expenses */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-gray-800 border border-slate-200 dark:border-gray-700 rounded-2xl p-5 shadow-sm">
              <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white mb-3 flex items-center gap-2">
                <TrendingUp size={15} className="text-indigo-600" />
                Month-by-Month Top Category ({scope === 'all' ? currentYear : selectedYear})
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-gray-700 text-slate-500 uppercase">
                      <th className="py-2 pr-3">Month</th>
                      <th className="py-2 px-2">Entries</th>
                      <th className="py-2 px-2">Highest Category</th>
                      <th className="py-2 pl-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-gray-700">
                    {monthlyTrend.map((m) => (
                      <tr
                        key={m.monthNum}
                        className={
                          scope === 'month' && m.monthNum === selectedMonth
                            ? 'bg-indigo-50/60 dark:bg-indigo-950/30'
                            : ''
                        }
                      >
                        <td className="py-2 pr-3 font-bold text-slate-800 dark:text-white">{m.fullMonth}</td>
                        <td className="py-2 px-2 text-slate-600 dark:text-slate-300">{m.count}</td>
                        <td className="py-2 px-2 text-slate-600 dark:text-slate-300">{m.topCategory}</td>
                        <td className="py-2 pl-2 text-right font-bold text-indigo-600 dark:text-indigo-400">
                          {formatCurrency(m.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white dark:bg-gray-800 border border-slate-200 dark:border-gray-700 rounded-2xl p-5 shadow-sm">
              <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white mb-3 flex items-center gap-2">
                <TrendingDown size={15} className="text-rose-600" />
                Highest Expenses ({activePeriodLabel})
              </h3>
              {topExpenses.length === 0 ? (
                <p className="text-xs text-slate-400 py-8 text-center">No expenses found for this period.</p>
              ) : (
                <div className="space-y-2.5">
                  {topExpenses.map((exp, idx) => {
                    const pct = totalAmount > 0 ? ((Number(exp.totalAmount || 0) / totalAmount) * 100).toFixed(1) : '0.0';
                    return (
                      <div
                        key={exp._id || idx}
                        className="p-3 rounded-xl border border-slate-100 dark:border-gray-700 bg-slate-50/70 dark:bg-gray-900/40 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-800 dark:text-white truncate">
                            {exp.expenseName}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-gray-400">
                            {exp.category} • {exp.purchaseDate ? new Date(exp.purchaseDate).toLocaleDateString('en-GB') : '-'}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-xs font-black text-slate-900 dark:text-white">
                            {formatCurrency(exp.totalAmount)}
                          </p>
                          <p className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">{pct}% share</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default MoreExpensesDashboard;
