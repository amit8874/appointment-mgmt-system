import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronDown,
  Plus,
  Stethoscope,
  Loader2,
  IndianRupee,
  ArrowRight,
  Clock,
  Heart,
  Edit2,
  X,
  Check,
  Search,
} from 'lucide-react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';
import { toast } from 'react-toastify';
import { billingApi, diagnosisApi, patientApi } from '../../../services/api';
import { calculateInvoiceTotals, formatDateDMY } from '../../../utils/billingCalculations';
import { normalizePharmacyInvoice } from '../../../utils/pharmacyInvoiceCalculator';

const STATUS_COLORS = {
  Confirmed: '#7c3aed',
  Completed: '#10b981',
  Pending: '#f59e0b',
  Cancelled: '#ef4444',
  Arrived: '#0ea5e9',
  'In-Progress': '#6366f1',
  Missed: '#f97316',
  Other: '#64748b',
};

const SERVICE_PALETTE = [
  '#7c3aed',
  '#2563eb',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#06b6d4',
  '#8b5cf6',
  '#64748b',
];

const DEFAULT_CONDITION_SUGGESTIONS = [
  'Hypertension',
  'Type 2 Diabetes Mellitus',
  'Asthma',
  'Hypothyroidism',
  'Migraine',
  'GERD (Acid Reflux)',
  'Allergic Rhinitis',
  'Anemia',
  'Osteoarthritis',
  'Coronary Artery Disease',
  'Dental Caries',
  'Gingivitis',
  'Periodontitis',
  'Bruxism',
  'TMJ Disorder',
];

const DEFAULT_ALLERGY_SUGGESTIONS = [
  'Penicillin',
  'Amoxicillin',
  'Sulfa Drugs',
  'Aspirin',
  'NSAIDs / Ibuprofen',
  'Lidocaine (Local Anesthetic)',
  'Latex',
  'Iodine / Contrast Dye',
  'Peanuts',
  'Tree Nuts',
  'Shellfish',
  'Dairy / Lactose',
  'Eggs',
  'Pollen',
  'Dust Mites',
];

const splitChips = (raw) => {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x).trim()).filter(Boolean);
  }
  const str = String(raw).trim();
  if (!str || /^(none|no history recorded|none reported|none recorded|n\/a|-)$/i.test(str)) {
    return [];
  }
  return str
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
};

const parseApptDateYmd = (rawDate) => {
  if (!rawDate) return '';
  const str = String(rawDate).trim();
  const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return '';
};

const normalizeStatusLabel = (rawStatus) => {
  const s = String(rawStatus || '').toLowerCase().trim();
  if (s === 'confirmed' || s === 'scheduled') return 'Confirmed';
  if (s === 'pending') return 'Pending';
  if (s === 'completed' || s === 'checkout') return 'Completed';
  if (s === 'cancelled') return 'Cancelled';
  if (s === 'arrived' || s === 'waiting') return 'Arrived';
  if (s === 'in-progress' || s === 'with-doctor') return 'In-Progress';
  if (s === 'missed') return 'Missed';
  return 'Other';
};

const isPastAppointment = (appt, todayYmd) => {
  const status = String(appt?.status || '').toLowerCase().trim();
  if (['completed', 'checkout', 'missed', 'cancelled'].includes(status)) {
    return true;
  }
  const ymd = parseApptDateYmd(appt?.date || appt?.appointmentDate);
  if (ymd && ymd < todayYmd) {
    return true;
  }
  return false;
};

const formatCurrency = (amount) => {
  const num = Number(amount) || 0;
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const MultiTagSuggestInput = ({
  label,
  placeholder,
  selectedItems,
  onChange,
  suggestions = [],
  chipTone = 'violet',
}) => {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const filteredSuggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    const selectedSet = new Set(selectedItems.map((i) => i.toLowerCase()));
    return suggestions
      .filter((item) => {
        if (selectedSet.has(item.toLowerCase())) return false;
        if (!q) return true;
        return item.toLowerCase().includes(q);
      })
      .slice(0, 25);
  }, [query, suggestions, selectedItems]);

  const trimmedQuery = query.trim();
  const exactAlreadySelected = selectedItems.some(
    (i) => i.toLowerCase() === trimmedQuery.toLowerCase()
  );
  const exactInSuggestions = suggestions.some(
    (s) => s.toLowerCase() === trimmedQuery.toLowerCase()
  );

  const addItem = (item) => {
    const clean = String(item || '').trim();
    if (!clean) return;
    if (!selectedItems.some((i) => i.toLowerCase() === clean.toLowerCase())) {
      onChange([...selectedItems, clean]);
    }
    setQuery('');
  };

  const removeItem = (itemToRemove) => {
    onChange(selectedItems.filter((i) => i !== itemToRemove));
  };

  const chipClasses =
    chipTone === 'rose'
      ? 'bg-rose-50 text-rose-800 border-rose-200'
      : 'bg-slate-100 text-slate-800 border-slate-200';

  return (
    <div ref={containerRef} className="relative">
      <label className="block text-xs font-semibold text-slate-700 mb-1.5">{label}</label>
      <div
        onClick={() => setIsOpen(true)}
        className="min-h-[46px] w-full rounded-xl border border-slate-300 focus-within:border-violet-600 focus-within:ring-2 focus-within:ring-violet-100 bg-white px-2.5 py-2 flex flex-wrap items-center gap-1.5 cursor-text transition-all"
      >
        {selectedItems.map((item) => (
          <span
            key={item}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium ${chipClasses}`}
          >
            <span>{item}</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                removeItem(item);
              }}
              className="text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label={`Remove ${item}`}
            >
              <X size={12} />
            </button>
          </span>
        ))}

        <input
          type="text"
          value={query}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && trimmedQuery) {
              e.preventDefault();
              addItem(trimmedQuery);
            } else if (e.key === 'Backspace' && !query && selectedItems.length > 0) {
              removeItem(selectedItems[selectedItems.length - 1]);
            }
          }}
          placeholder={selectedItems.length === 0 ? placeholder : 'Add more or type custom...'}
          className="flex-1 min-w-[140px] text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 outline-none bg-transparent py-0.5"
        />
      </div>

      {isOpen && (
        <div className="absolute left-0 right-0 mt-1.5 z-50 bg-white border border-slate-200 rounded-xl shadow-xl max-h-56 overflow-y-auto py-1">
          {trimmedQuery && !exactAlreadySelected && !exactInSuggestions && (
            <button
              type="button"
              onClick={() => addItem(trimmedQuery)}
              className="w-full px-3 py-2 text-left text-xs font-semibold text-violet-700 hover:bg-violet-50 flex items-center gap-2 border-b border-slate-100 cursor-pointer"
            >
              <Plus size={14} />
              <span>Add &ldquo;{trimmedQuery}&rdquo;</span>
            </button>
          )}

          {filteredSuggestions.length > 0 ? (
            filteredSuggestions.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => addItem(item)}
                className="w-full px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="truncate">{item}</span>
                <Plus size={13} className="text-slate-400 shrink-0" />
              </button>
            ))
          ) : (
            !trimmedQuery && (
              <div className="px-3 py-2.5 text-xs text-slate-400 flex items-center gap-1.5">
                <Search size={13} />
                <span>All suggestions added. Type to add a custom item.</span>
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
};

const TabOverview = ({
  patient,
  appointments = [],
  user,
  onRebook,
  onNavigateTab,
  onEditProfile,
  onPatientUpdated,
  availableTabs = [],
}) => {
  const [chartMode, setChartMode] = useState('status'); // 'status' | 'service'
  const [apptSubTab, setApptSubTab] = useState('upcoming'); // 'upcoming' | 'past' | 'all'
  const [activeVisitDropdown, setActiveVisitDropdown] = useState(null);

  // Right-side Drawer Modal for Conditions & Allergies
  const [showConditionDrawer, setShowConditionDrawer] = useState(false);
  const [conditionChips, setConditionChips] = useState([]);
  const [allergyChips, setAllergyChips] = useState([]);
  const [medicationsInput, setMedicationsInput] = useState('');
  const [conditionSuggestions, setConditionSuggestions] = useState(DEFAULT_CONDITION_SUGGESTIONS);
  const [savingConditions, setSavingConditions] = useState(false);

  const [paymentSummary, setPaymentSummary] = useState({
    loading: true,
    totalBilled: 0,
    totalPaid: 0,
    totalDue: 0,
    invoiceCount: 0,
  });

  const visitNavSections = useMemo(
    () => availableTabs.filter((t) => t.key !== 'overview' && t.key !== 'personal'),
    [availableTabs]
  );

  // Load master diagnosis suggestions to enrich Conditions suggestions
  useEffect(() => {
    let cancelled = false;
    diagnosisApi
      .getMaster()
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res) ? res : res?.data || [];
        const formatted = list
          .map((d) => {
            if (!d?.name) return '';
            return d.icdCode ? `${d.icdCode} ${d.name}` : d.name;
          })
          .filter(Boolean);
        if (formatted.length > 0) {
          const merged = Array.from(new Set([...formatted, ...DEFAULT_CONDITION_SUGGESTIONS]));
          setConditionSuggestions(merged);
        }
      })
      .catch(() => {
        // Keep built-in defaults silently
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Fetch overall patient payment summary (across all bill types)
  useEffect(() => {
    const lookupId = patient?._id || patient?.patientId;
    if (!lookupId) {
      setPaymentSummary({
        loading: false,
        totalBilled: 0,
        totalPaid: 0,
        totalDue: 0,
        invoiceCount: 0,
      });
      return;
    }

    let cancelled = false;
    setPaymentSummary((prev) => ({ ...prev, loading: true }));

    billingApi
      .getByPatient(lookupId, { page: 1, limit: 500 })
      .then((res) => {
        if (cancelled) return;
        const bills = res?.bills || [];
        if (bills.length > 0) {
          const calculated = bills.map((b) =>
            b.billType === 'Pharmacy' ? normalizePharmacyInvoice(b) : calculateInvoiceTotals(b)
          );
          const totalBilled = calculated.reduce((sum, t) => sum + (Number(t.grandTotal) || 0), 0);
          const totalPaid = calculated.reduce((sum, t) => sum + (Number(t.paidAmount) || 0), 0);
          const totalDue = calculated.reduce((sum, t) => sum + (Number(t.dueAmount) || 0), 0);
          setPaymentSummary({
            loading: false,
            totalBilled,
            totalPaid,
            totalDue,
            invoiceCount: res?.summary?.invoiceCount ?? bills.length,
          });
        } else {
          const sum = res?.summary || {};
          setPaymentSummary({
            loading: false,
            totalBilled: Number(sum.totalBilled) || 0,
            totalPaid: Number(sum.totalPaid) || 0,
            totalDue: Number(sum.totalDue) || 0,
            invoiceCount: Number(sum.invoiceCount) || 0,
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPaymentSummary({
            loading: false,
            totalBilled: 0,
            totalPaid: 0,
            totalDue: 0,
            invoiceCount: 0,
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [patient?._id, patient?.patientId]);

  const openConditionDrawer = () => {
    setConditionChips(splitChips(patient?.pastMedicalHistory || patient?.medicalHistory));
    setAllergyChips(splitChips(patient?.allergies));
    setMedicationsInput(patient?.currentMedications || '');
    setShowConditionDrawer(true);
  };

  const handleSaveConditionsAndAllergies = async () => {
    if (!patient?._id) return;
    setSavingConditions(true);
    try {
      const conditionsStr = conditionChips.join(', ');
      const allergiesStr = allergyChips.join(', ');
      const medicationsStr = medicationsInput.trim();

      const updated = await patientApi.update(patient._id, {
        pastMedicalHistory: conditionsStr,
        medicalHistory: conditionsStr,
        allergies: allergiesStr,
        currentMedications: medicationsStr,
      });

      toast.success('Conditions & allergies updated!');
      setShowConditionDrawer(false);
      if (onPatientUpdated) {
        onPatientUpdated(
          updated || {
            pastMedicalHistory: conditionsStr,
            medicalHistory: conditionsStr,
            allergies: allergiesStr,
            currentMedications: medicationsStr,
          }
        );
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to update conditions & allergies.');
    } finally {
      setSavingConditions(false);
    }
  };

  const todayYmd = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }, []);

  const sortedAppointments = useMemo(() => {
    return [...appointments].sort((a, b) => {
      const da = parseApptDateYmd(a?.date || a?.appointmentDate) || '';
      const db = parseApptDateYmd(b?.date || b?.appointmentDate) || '';
      if (da !== db) return db.localeCompare(da);
      return String(b?.time || '').localeCompare(String(a?.time || ''));
    });
  }, [appointments]);

  const upcomingAppointments = useMemo(() => {
    return sortedAppointments
      .filter((a) => !isPastAppointment(a, todayYmd))
      .sort((a, b) => {
        const da = parseApptDateYmd(a?.date || a?.appointmentDate) || '';
        const db = parseApptDateYmd(b?.date || b?.appointmentDate) || '';
        if (da !== db) return da.localeCompare(db);
        return String(a?.time || '').localeCompare(String(b?.time || ''));
      });
  }, [sortedAppointments, todayYmd]);

  const pastAppointments = useMemo(
    () => sortedAppointments.filter((a) => isPastAppointment(a, todayYmd)),
    [sortedAppointments, todayYmd]
  );

  const chartData = useMemo(() => {
    if (sortedAppointments.length === 0) return [];
    const counts = new Map();

    if (chartMode === 'status') {
      sortedAppointments.forEach((appt) => {
        const label = normalizeStatusLabel(appt?.status);
        counts.set(label, (counts.get(label) || 0) + 1);
      });
      return Array.from(counts.entries()).map(([name, value]) => ({
        name,
        value,
        color: STATUS_COLORS[name] || STATUS_COLORS.Other,
      }));
    }

    sortedAppointments.forEach((appt) => {
      const rawService = appt?.reason || appt?.specialty || 'Consultation';
      const label = String(rawService).trim() || 'Consultation';
      counts.set(label, (counts.get(label) || 0) + 1);
    });
    return Array.from(counts.entries()).map(([name, value], idx) => ({
      name,
      value,
      color: SERVICE_PALETTE[idx % SERVICE_PALETTE.length],
    }));
  }, [sortedAppointments, chartMode]);

  const displayedAppointments =
    apptSubTab === 'upcoming'
      ? upcomingAppointments
      : apptSubTab === 'past'
      ? pastAppointments
      : sortedAppointments;

  const getStatusBadgeClasses = (rawStatus) => {
    const label = normalizeStatusLabel(rawStatus);
    if (label === 'Confirmed' || label === 'Pending') {
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    }
    if (label === 'Completed') {
      return 'bg-violet-50 text-violet-700 border-violet-200';
    }
    if (label === 'Cancelled' || label === 'Missed') {
      return 'bg-rose-50 text-rose-700 border-rose-200';
    }
    return 'bg-slate-100 text-slate-700 border-slate-200';
  };

  const existingConditions = splitChips(patient?.pastMedicalHistory || patient?.medicalHistory);
  const existingAllergies = splitChips(patient?.allergies);

  const bmiValue = (() => {
    const h = parseFloat(patient?.vitals?.height || patient?.height || 0) / 100;
    const w = parseFloat(patient?.vitals?.weight || patient?.weight || 0);
    return h > 0 && w > 0 ? (w / (h * h)).toFixed(1) : '--';
  })();

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mt-2 lg:mt-4">
      {/* LEFT: Appointment History Card */}
      <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/90 shadow-sm p-5 sm:p-6 flex flex-col self-start">
        <div className="flex items-center justify-between gap-3 flex-wrap mb-5">
          <div className="flex items-center gap-2 text-slate-900">
            <CalendarIcon size={18} className="text-slate-600" />
            <h2 className="text-base font-bold tracking-tight">Appointment history</h2>
          </div>

          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => setChartMode('status')}
              className={`px-3 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                chartMode === 'status'
                  ? 'bg-violet-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Status
            </button>
            <button
              type="button"
              onClick={() => setChartMode('service')}
              className={`px-3 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                chartMode === 'service'
                  ? 'bg-violet-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Service
            </button>
          </div>
        </div>

        {/* Single Donut Ring Chart + Legend */}
        <div className="flex flex-col sm:flex-row items-center gap-6 py-2 mb-5">
          <div className="w-40 h-40 shrink-0 relative">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={
                    chartData.length > 0
                      ? chartData
                      : [{ name: 'No appointments', value: 1, color: '#e2e8f0' }]
                  }
                  cx="50%"
                  cy="50%"
                  innerRadius={48}
                  outerRadius={72}
                  paddingAngle={chartData.length > 1 ? 2 : 0}
                  dataKey="value"
                  stroke="none"
                >
                  {(chartData.length > 0
                    ? chartData
                    : [{ name: 'No appointments', value: 1, color: '#e2e8f0' }]
                  ).map((entry, idx) => (
                    <Cell key={`cell-${idx}`} fill={entry.color} />
                  ))}
                </Pie>
                {chartData.length > 0 && (
                  <Tooltip
                    formatter={(val, name) => [`${val} appointment${val === 1 ? '' : 's'}`, name]}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px',
                    }}
                  />
                )}
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="flex-1 min-w-0 w-full sm:w-auto">
            <p className="text-sm font-bold text-slate-900 mb-2.5">
              Total appointments ({sortedAppointments.length})
            </p>
            {chartData.length === 0 ? (
              <p className="text-xs text-slate-400">No appointments recorded yet.</p>
            ) : (
              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                {chartData.map((item) => (
                  <div key={item.name} className="flex items-center gap-2 text-xs text-slate-700">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="truncate font-medium">
                      {item.name} ({item.value})
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Upcoming / Past / All Tabs */}
        <div className="flex items-center gap-5 border-b border-slate-200 mb-4">
          {[
            { id: 'upcoming', label: `Upcoming (${upcomingAppointments.length})` },
            { id: 'past', label: `Past (${pastAppointments.length})` },
            { id: 'all', label: `All (${sortedAppointments.length})` },
          ].map((t) => {
            const active = apptSubTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setApptSubTab(t.id)}
                className={`pb-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-violet-700 text-violet-800'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Appointment Timeline List */}
        <div className="relative pl-5 space-y-3">
          <div className="absolute left-[7px] top-2 bottom-2 w-0.5 bg-slate-200" />

          <div className="relative flex items-center gap-2 text-xs font-semibold text-slate-700 mb-2">
            <span className="absolute -left-5 w-3.5 h-3.5 rounded-full bg-violet-700 border-2 border-white shadow-2xs" />
            <span>
              {apptSubTab === 'upcoming'
                ? 'Upcoming appointments'
                : apptSubTab === 'past'
                ? 'Past appointments'
                : 'All appointments'}
            </span>
          </div>

          {displayedAppointments.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3.5 flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-500">
                <div className="w-7 h-7 rounded-lg bg-slate-200/70 flex items-center justify-center text-slate-500 shrink-0">
                  <CalendarIcon size={14} />
                </div>
                <span>
                  {apptSubTab === 'upcoming'
                    ? 'No upcoming appointments'
                    : apptSubTab === 'past'
                    ? 'No past appointments'
                    : 'No appointments found'}
                </span>
              </div>

              {onRebook && (
                <button
                  type="button"
                  onClick={onRebook}
                  className="inline-flex items-center gap-1 text-xs font-bold text-violet-700 hover:text-violet-900 cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Book appointment</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {displayedAppointments.map((appt) => {
                const isDropdownOpen = activeVisitDropdown === appt._id;
                const formattedDate = appt.date ? formatDateDMY(appt.date) : 'N/A';

                return (
                  <div
                    key={appt._id}
                    className="relative rounded-xl border border-slate-200 bg-white hover:border-violet-200 p-3 transition-colors"
                  >
                    <span
                      className={`absolute -left-5 top-4 w-3 h-3 rounded-full border-2 border-white shadow-2xs ${
                        isPastAppointment(appt, todayYmd) ? 'bg-indigo-600' : 'bg-emerald-500'
                      }`}
                    />

                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap relative">
                          <button
                            type="button"
                            onClick={() =>
                              setActiveVisitDropdown(isDropdownOpen ? null : appt._id)
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-violet-50 border border-slate-200 hover:border-violet-300 text-xs font-bold text-slate-800 transition-colors cursor-pointer"
                            title="Jump to a patient section for this visit date"
                          >
                            <span>
                              {formattedDate}
                              {appt.time ? ` • ${appt.time}` : ''}
                            </span>
                            <ChevronDown
                              size={13}
                              className={`text-slate-400 transition-transform ${
                                isDropdownOpen ? 'rotate-180' : ''
                              }`}
                            />
                          </button>

                          <span
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-wider ${getStatusBadgeClasses(
                              appt.status
                            )}`}
                          >
                            {normalizeStatusLabel(appt.status)}
                          </span>

                          {isDropdownOpen && (
                            <>
                              <div
                                className="fixed inset-0 z-40"
                                onClick={() => setActiveVisitDropdown(null)}
                              />
                              <div className="absolute left-0 top-full mt-1.5 z-50 bg-white border border-slate-200 rounded-xl shadow-xl p-1.5 w-60 space-y-0.5">
                                <div className="px-2.5 py-1.5 border-b border-slate-100 flex items-center justify-between text-[10px] font-bold uppercase text-slate-500">
                                  <span>Jump to visit section</span>
                                  <span className="text-violet-700">{formattedDate}</span>
                                </div>
                                <div className="max-h-56 overflow-y-auto py-0.5">
                                  {visitNavSections.map((sec) => (
                                    <button
                                      key={sec.key}
                                      type="button"
                                      onClick={() => {
                                        setActiveVisitDropdown(null);
                                        if (onNavigateTab) {
                                          onNavigateTab(sec.key, appt.date);
                                        }
                                      }}
                                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold text-slate-700 hover:bg-violet-50 hover:text-violet-900 transition-colors cursor-pointer"
                                    >
                                      <sec.icon size={14} className="text-slate-400 shrink-0" />
                                      <span>{sec.name}</span>
                                    </button>
                                  ))}
                                </div>
                              </div>
                            </>
                          )}
                        </div>

                        <div className="mt-1.5 flex items-center gap-3 flex-wrap text-xs text-slate-600">
                          {appt.doctorName && (
                            <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                              <Stethoscope size={12} className="text-slate-400" />
                              Dr. {String(appt.doctorName).replace(/^Dr\.?\s*/i, '')}
                            </span>
                          )}
                          {(appt.reason || appt.specialty) && (
                            <span className="text-slate-500 truncate">
                              {appt.reason || appt.specialty}
                            </span>
                          )}
                        </div>
                      </div>

                      {appt.amount > 0 && (
                        <span className="text-xs font-semibold text-slate-700 shrink-0">
                          ₹{Number(appt.amount).toLocaleString('en-IN')}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}

              {apptSubTab === 'upcoming' && onRebook && (
                <button
                  type="button"
                  onClick={onRebook}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-violet-700 hover:text-violet-900 pt-1 cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Book appointment</span>
                </button>
              )}
            </div>
          )}

          <div className="relative flex items-center gap-2 text-xs text-slate-400 pt-1">
            <span className="absolute -left-5 w-3 h-3 rounded-full bg-slate-300 border-2 border-white" />
            <Clock size={12} />
            <span>No more appointments</span>
          </div>
        </div>
      </div>

      {/* RIGHT COLUMN: Overall Payment + Vitals & Metrics + Conditions & Allergies */}
      <div className="lg:col-span-5 space-y-5">
        {/* 1. Overall Payment Summary Card */}
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-5 sm:p-6">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <IndianRupee size={14} className="text-violet-700" />
              Overall Payment
            </span>
            <span className="text-[11px] font-medium text-slate-400">
              {paymentSummary.invoiceCount} invoice{paymentSummary.invoiceCount === 1 ? '' : 's'}
            </span>
          </div>

          {paymentSummary.loading ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 size={16} className="animate-spin text-violet-700" />
              <span>Loading payment summary...</span>
            </div>
          ) : (
            <>
              <div className="rounded-xl bg-[#faf8f5] border border-slate-100 py-6 px-4 text-center">
                <div className="text-3xl sm:text-4xl font-extrabold text-[#3b1d8a] tracking-tight">
                  {formatCurrency(paymentSummary.totalBilled)}
                </div>
                <p className="text-xs font-semibold text-slate-500 mt-1.5 uppercase tracking-wider">
                  Total Billed
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2.5 mt-3">
                <div className="rounded-xl bg-[#faf8f5] border border-slate-100 py-3 px-2 text-center">
                  <div className="text-sm sm:text-base font-bold text-emerald-700 truncate">
                    {formatCurrency(paymentSummary.totalPaid)}
                  </div>
                  <p className="text-[11px] font-medium text-slate-500 mt-0.5">Paid</p>
                </div>

                <div className="rounded-xl bg-[#faf8f5] border border-slate-100 py-3 px-2 text-center">
                  <div
                    className={`text-sm sm:text-base font-bold truncate ${
                      paymentSummary.totalDue > 0 ? 'text-rose-600' : 'text-slate-700'
                    }`}
                  >
                    {formatCurrency(paymentSummary.totalDue)}
                  </div>
                  <p className="text-[11px] font-medium text-slate-500 mt-0.5">Pending</p>
                </div>

                <div className="rounded-xl bg-[#faf8f5] border border-slate-100 py-3 px-2 text-center">
                  <div className="text-sm sm:text-base font-bold text-slate-800 truncate">
                    {formatCurrency(paymentSummary.totalBilled)}
                  </div>
                  <p className="text-[11px] font-medium text-slate-500 mt-0.5">Total Billed</p>
                </div>
              </div>

              {onNavigateTab && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('billing')}
                  className="mt-4 w-full flex items-center justify-center gap-1.5 py-2 rounded-xl border border-slate-200 hover:border-violet-300 hover:bg-violet-50/50 text-xs font-semibold text-violet-700 transition-colors cursor-pointer"
                >
                  <span>View Billing &amp; Invoices</span>
                  <ArrowRight size={13} />
                </button>
              )}
            </>
          )}
        </div>

        {/* 2. Vitals & Metrics Card (moved from Personal Info) */}
        {user?.role !== 'receptionist' && (
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <div className="p-1.5 bg-indigo-50 rounded-lg">
                  <Heart size={14} className="text-indigo-600" />
                </div>
                <span>Vitals &amp; Metrics</span>
              </h3>
              {onEditProfile && (
                <button
                  type="button"
                  onClick={onEditProfile}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-violet-700 hover:bg-violet-50 transition-colors cursor-pointer"
                  title="Edit Vitals"
                >
                  <Edit2 size={14} />
                </button>
              )}
            </div>

            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="rounded-xl bg-[#faf8f5] border border-slate-100 py-3 px-2">
                <div className="text-base sm:text-lg font-bold text-slate-800">{bmiValue}</div>
                <div className="text-[10px] font-semibold text-slate-400 uppercase mt-0.5">BMI</div>
              </div>
              <div className="rounded-xl bg-[#faf8f5] border border-slate-100 py-3 px-2">
                <div className="text-base sm:text-lg font-bold text-slate-800">
                  {patient?.vitals?.weight || patient?.weight || '--'}
                  <span className="text-xs font-medium text-slate-500 ml-0.5">kg</span>
                </div>
                <div className="text-[10px] font-semibold text-slate-400 uppercase mt-0.5">
                  Weight
                </div>
              </div>
              <div className="rounded-xl bg-[#faf8f5] border border-slate-100 py-3 px-2">
                <div className="text-base sm:text-lg font-bold text-slate-800">
                  {patient?.vitals?.height || patient?.height || '--'}
                  <span className="text-xs font-medium text-slate-500 ml-0.5">cm</span>
                </div>
                <div className="text-[10px] font-semibold text-slate-400 uppercase mt-0.5">
                  Height
                </div>
              </div>
              <div className="rounded-xl bg-[#faf8f5] border border-slate-100 py-3 px-2">
                <div className="text-sm sm:text-base font-bold text-slate-800 truncate">
                  {patient?.vitals?.bloodPressure || patient?.bloodPressure || '--'}
                </div>
                <div className="text-[10px] font-semibold text-slate-400 uppercase mt-0.5">BP</div>
              </div>
            </div>
          </div>
        )}

        {/* 3. Conditions & Allergies Card (moved from Personal Info, opens Right Drawer Modal) */}
        {user?.role !== 'receptionist' && (
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2">
                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-xs font-black italic">
                  dX
                </span>
                <h3 className="text-sm font-bold text-slate-900">Conditions &amp; Allergies</h3>
              </div>

              <button
                type="button"
                onClick={openConditionDrawer}
                className="inline-flex items-center gap-1 text-xs font-bold text-violet-700 hover:text-violet-900 px-2 py-1 rounded-lg hover:bg-violet-50 transition-colors cursor-pointer"
              >
                <Plus size={14} />
                <span>New condition</span>
              </button>
            </div>

            <div className="space-y-3.5">
              {/* Conditions */}
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">
                  Conditions / Past Medical History
                </span>
                {existingConditions.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {existingConditions.map((cond, idx) => (
                      <span
                        key={`${cond}-${idx}`}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-xs font-medium text-slate-700"
                      >
                        {cond}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">
                    Manage conditions and allergies for accurate care planning.
                  </p>
                )}
              </div>

              {/* Known Allergies */}
              <div>
                <span className="text-[10px] font-bold text-rose-500 uppercase tracking-wider block mb-1.5">
                  Known Allergies
                </span>
                {existingAllergies.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {existingAllergies.map((allergy, idx) => (
                      <span
                        key={`${allergy}-${idx}`}
                        className="px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700"
                      >
                        {allergy}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 italic">None reported</p>
                )}
              </div>

              {/* Current Medications */}
              {patient?.currentMedications && (
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                    Current Medications
                  </span>
                  <div className="rounded-lg bg-slate-50 border border-slate-100 px-3 py-2 text-xs text-slate-600 font-medium">
                    {patient.currentMedications}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* RIGHT-HAND SIDE DRAWER MODAL: Add / Edit Conditions & Allergies (matching screenshot) */}
      {showConditionDrawer && (
        <div className="fixed inset-0 z-[9999] flex justify-end">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={() => !savingConditions && setShowConditionDrawer(false)}
          />

          {/* Slide-over Panel */}
          <div className="relative flex h-full w-full max-w-lg bg-white shadow-2xl border-l border-slate-200 flex-col">
            {/* Circular Close Button outside top-left edge on desktop (matches screenshot) */}
            <button
              type="button"
              onClick={() => !savingConditions && setShowConditionDrawer(false)}
              className="hidden sm:flex absolute -left-12 top-5 w-9 h-9 rounded-full bg-white border border-slate-200 shadow-lg items-center justify-center text-slate-600 hover:text-slate-900 cursor-pointer"
              aria-label="Close"
            >
              <X size={16} />
            </button>

            {/* Drawer Header */}
            <div className="px-6 py-5 border-b border-slate-100 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700 font-black text-xs italic shrink-0">
                  dX
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Conditions &amp; Allergies
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Select multiple from suggestions or type your own and press Enter.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => !savingConditions && setShowConditionDrawer(false)}
                className="sm:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
              <MultiTagSuggestInput
                label="Conditions"
                placeholder="Type to search or add condition..."
                selectedItems={conditionChips}
                onChange={setConditionChips}
                suggestions={conditionSuggestions}
                chipTone="violet"
              />

              <MultiTagSuggestInput
                label="Known Allergies"
                placeholder="Type to search or add allergy..."
                selectedItems={allergyChips}
                onChange={setAllergyChips}
                suggestions={DEFAULT_ALLERGY_SUGGESTIONS}
                chipTone="rose"
              />

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Current Medications <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <textarea
                  rows={3}
                  value={medicationsInput}
                  onChange={(e) => setMedicationsInput(e.target.value)}
                  placeholder="Enter any ongoing medications..."
                  className="w-full rounded-xl border border-slate-300 focus:border-violet-600 focus:ring-2 focus:ring-violet-100 px-3 py-2 text-xs sm:text-sm text-slate-800 outline-none resize-none"
                />
              </div>
            </div>

            {/* Drawer Footer */}
            <div className="px-6 py-4 border-t border-slate-100 bg-white flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowConditionDrawer(false)}
                disabled={savingConditions}
                className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm font-semibold text-violet-700 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveConditionsAndAllergies}
                disabled={savingConditions}
                className="flex-1 sm:flex-none px-6 py-2.5 rounded-xl bg-violet-700 hover:bg-violet-800 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 shadow-sm transition-colors cursor-pointer"
              >
                {savingConditions ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Check size={15} />
                    <span>Save</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default TabOverview;
