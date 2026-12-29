import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Package,
  Plus,
  CheckCircle2,
  Clock,
  IndianRupee,
  ChevronDown,
  ChevronUp,
  Trash2,
  Edit2,
  Calendar,
  Sparkles,
  Loader2,
  X,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { dermatologyApi } from '../../../services/api';
import DateInput from '../../../components/common/DateInput';
import { formatDateDMY } from '../../../utils/billingCalculations';
import { getLocalTodayYMD } from '../../../utils/dateUtils';

const QUICK_PACKAGE_PRESETS = [
  {
    packageName: 'Laser Hair Reduction — 6 Sittings',
    category: 'Laser',
    totalSessions: 6,
    packagePrice: 18000,
    treatmentArea: 'Full Face',
  },
  {
    packageName: 'PRP Hair Restoration — 4 Sittings',
    category: 'PRP / GFC',
    totalSessions: 4,
    packagePrice: 15000,
    treatmentArea: 'Scalp',
  },
  {
    packageName: 'Acne / Brightening Chemical Peel — 6 Sittings',
    category: 'Chemical Peel',
    totalSessions: 6,
    packagePrice: 12000,
    treatmentArea: 'Full Face',
  },
  {
    packageName: 'HydraFacial Medi-Glow — 4 Sittings',
    category: 'Facial / Medi-Facial',
    totalSessions: 4,
    packagePrice: 12500,
    treatmentArea: 'Face & Neck',
  },
];

const PACKAGE_CATEGORIES = [
  'Laser',
  'Chemical Peel',
  'PRP / GFC',
  'Facial / Medi-Facial',
  'Injectable',
  'Hair Restoration',
  'General',
];

const SkinPackagesTab = ({ patientId, patientData, appointments = [], user }) => {
  const [packages, setPackages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState(null);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingPkg, setEditingPkg] = useState(null);
  const [consumeTargetPkg, setConsumeTargetPkg] = useState(null);
  const [saving, setSaving] = useState(false);

  const defaultDoctor = appointments?.[0]?.doctorName || patientData?.assignedDoctor || user?.name || '';

  const [pkgForm, setPkgForm] = useState({
    packageName: '',
    category: 'Laser',
    treatmentArea: '',
    totalSessions: 6,
    usedSessions: 0,
    packagePrice: '',
    paidAmount: '',
    paymentMode: 'UPI',
    startDate: getLocalTodayYMD(),
    expiryDate: '',
    doctorName: defaultDoctor,
    notes: '',
  });

  const [sittingForm, setSittingForm] = useState({
    date: getLocalTodayYMD(),
    doctorName: defaultDoctor,
    treatmentArea: '',
    parametersSummary: '',
    notes: '',
    additionalPayment: '',
  });

  const fetchPackages = useCallback(async () => {
    try {
      setLoading(true);
      const res = await dermatologyApi.getPackages(patientId);
      setPackages(Array.isArray(res) ? res : []);
    } catch (err) {
      console.error('Failed to load skin packages:', err);
      toast.error('Failed to load treatment packages');
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  useEffect(() => {
    if (patientId) fetchPackages();
  }, [patientId, fetchPackages]);

  const stats = useMemo(() => {
    const activePkgs = packages.filter((p) => p.status === 'Active');
    const remainingTotal = activePkgs.reduce((acc, p) => acc + (Number(p.remainingSessions) || 0), 0);
    const pendingBalance = packages
      .filter((p) => p.status !== 'Cancelled')
      .reduce((acc, p) => acc + (Number(p.balanceDue) || 0), 0);
    return {
      activeCount: activePkgs.length,
      remainingTotal,
      pendingBalance,
    };
  }, [packages]);

  const openCreateModal = (pkg = null) => {
    if (pkg) {
      setEditingPkg(pkg);
      setPkgForm({
        packageName: pkg.packageName || '',
        category: pkg.category || 'General',
        treatmentArea: pkg.treatmentArea || '',
        totalSessions: pkg.totalSessions || 1,
        usedSessions: pkg.usedSessions || 0,
        packagePrice: pkg.packagePrice ?? '',
        paidAmount: pkg.paidAmount ?? '',
        paymentMode: pkg.paymentMode || 'UPI',
        startDate: pkg.startDate ? new Date(pkg.startDate).toISOString().split('T')[0] : getLocalTodayYMD(),
        expiryDate: pkg.expiryDate ? new Date(pkg.expiryDate).toISOString().split('T')[0] : '',
        doctorName: pkg.doctorName || defaultDoctor,
        notes: pkg.notes || '',
      });
    } else {
      setEditingPkg(null);
      setPkgForm({
        packageName: '',
        category: 'Laser',
        treatmentArea: '',
        totalSessions: 6,
        usedSessions: 0,
        packagePrice: '',
        paidAmount: '',
        paymentMode: 'UPI',
        startDate: getLocalTodayYMD(),
        expiryDate: '',
        doctorName: defaultDoctor,
        notes: '',
      });
    }
    setShowCreateModal(true);
  };

  const handleSavePackage = async (e) => {
    e.preventDefault();
    if (!pkgForm.packageName.trim()) {
      toast.error('Please enter a package name');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...pkgForm,
        totalSessions: Number(pkgForm.totalSessions) || 1,
        usedSessions: Number(pkgForm.usedSessions) || 0,
        packagePrice: Number(pkgForm.packagePrice) || 0,
        paidAmount: Number(pkgForm.paidAmount) || 0,
      };
      if (editingPkg) {
        await dermatologyApi.updatePackage(editingPkg._id, payload);
        toast.success('Treatment package updated');
      } else {
        await dermatologyApi.createPackage(patientId, payload);
        toast.success('Treatment package created');
      }
      setShowCreateModal(false);
      fetchPackages();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to save package');
    } finally {
      setSaving(false);
    }
  };

  const openConsumeModal = (pkg) => {
    setConsumeTargetPkg(pkg);
    setSittingForm({
      date: getLocalTodayYMD(),
      doctorName: pkg.doctorName || defaultDoctor,
      treatmentArea: pkg.treatmentArea || '',
      parametersSummary: '',
      notes: '',
      additionalPayment: '',
    });
  };

  const handleConsumeSitting = async (e) => {
    e.preventDefault();
    if (!consumeTargetPkg) return;
    setSaving(true);
    try {
      await dermatologyApi.consumePackageSession(consumeTargetPkg._id, {
        ...sittingForm,
        additionalPayment: Number(sittingForm.additionalPayment) || 0,
      });
      toast.success('Sitting logged and deducted from package!');
      setConsumeTargetPkg(null);
      setExpandedId(consumeTargetPkg._id);
      fetchPackages();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to log sitting');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePackage = async (pkgId) => {
    if (!window.confirm('Delete this treatment package?')) return;
    try {
      await dermatologyApi.deletePackage(pkgId);
      toast.success('Package deleted');
      fetchPackages();
    } catch {
      toast.error('Failed to delete package');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & KPIs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-slate-800 flex items-center gap-2">
            <Package className="w-5 h-5 text-rose-600" />
            <span>Treatment Packages &amp; Sitting Tracker</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage multi-sitting skin &amp; hair packages, automatic session deductions, and balances
          </p>
        </div>
        <button
          type="button"
          onClick={() => openCreateModal()}
          className="flex items-center gap-2 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New Treatment Package</span>
        </button>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center gap-3 shadow-2xs">
          <div className="p-2.5 bg-rose-50 text-rose-600 rounded-xl">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Active Packages</p>
            <p className="text-xl font-black text-slate-800">{stats.activeCount}</p>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center gap-3 shadow-2xs">
          <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-xl">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Remaining Sittings</p>
            <p className="text-xl font-black text-emerald-700">{stats.remainingTotal}</p>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center gap-3 shadow-2xs">
          <div className="p-2.5 bg-amber-50 text-amber-600 rounded-xl">
            <IndianRupee className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Package Balance Due</p>
            <p className="text-xl font-black text-amber-700">₹{stats.pendingBalance.toLocaleString('en-IN')}</p>
          </div>
        </div>
      </div>

      {/* Packages List */}
      {loading ? (
        <div className="py-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-rose-600" />
        </div>
      ) : packages.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <Package className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-600">No treatment packages added for this patient yet.</p>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Sell a multi-sitting package (e.g., 6 Laser sittings or 4 PRP Hair sittings) and deduct sessions visit by visit.
          </p>
          <button
            type="button"
            onClick={() => openCreateModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-rose-600 text-white rounded-xl text-xs font-bold hover:bg-rose-700 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Create First Package
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {packages.map((pkg) => {
            const pct = Math.min(100, Math.round(((pkg.usedSessions || 0) / Math.max(1, pkg.totalSessions || 1)) * 100));
            const isExpanded = expandedId === pkg._id;
            const statusColor =
              pkg.status === 'Completed'
                ? 'bg-emerald-100 text-emerald-800'
                : pkg.status === 'Expired'
                ? 'bg-rose-100 text-rose-800'
                : pkg.status === 'Cancelled'
                ? 'bg-slate-200 text-slate-600'
                : 'bg-indigo-100 text-indigo-800';

            return (
              <div key={pkg._id} className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center flex-wrap gap-2">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${statusColor}`}>
                        {pkg.status}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">
                        {pkg.category}
                      </span>
                      {pkg.treatmentArea && (
                        <span className="text-[11px] font-semibold text-rose-600">• {pkg.treatmentArea}</span>
                      )}
                    </div>
                    <h4 className="text-base font-bold text-slate-900">{pkg.packageName}</h4>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" /> Start: {formatDateDMY(pkg.startDate)}
                      </span>
                      {pkg.expiryDate && (
                        <span className="flex items-center gap-1 text-amber-700 font-medium">
                          <Clock className="w-3.5 h-3.5" /> Expires: {formatDateDMY(pkg.expiryDate)}
                        </span>
                      )}
                      {pkg.doctorName && <span>Doctor: {pkg.doctorName}</span>}
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2">
                    {pkg.remainingSessions > 0 && pkg.status !== 'Cancelled' && (
                      <button
                        type="button"
                        onClick={() => openConsumeModal(pkg)}
                        className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" /> Log Sitting ({pkg.usedSessions + 1} of {pkg.totalSessions})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openCreateModal(pkg)}
                      className="p-2 border border-slate-200 hover:bg-slate-50 rounded-xl text-slate-600 cursor-pointer"
                      title="Edit Package"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeletePackage(pkg._id)}
                      className="p-2 border border-slate-200 hover:bg-rose-50 hover:text-rose-600 rounded-xl text-slate-500 cursor-pointer"
                      title="Delete Package"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Progress Bar + Sitting Dots + Financials */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center bg-slate-50/70 rounded-xl p-3.5 border border-slate-100">
                  <div className="lg:col-span-7 space-y-2">
                    <div className="flex justify-between text-xs font-bold">
                      <span className="text-slate-700">
                        Sittings Completed: {pkg.usedSessions} / {pkg.totalSessions}
                      </span>
                      <span className="text-rose-600">{pkg.remainingSessions} Remaining</span>
                    </div>
                    <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-rose-500 to-emerald-500 transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    {pkg.totalSessions <= 16 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {Array.from({ length: pkg.totalSessions }).map((_, idx) => {
                          const completed = idx < pkg.usedSessions;
                          return (
                            <span
                              key={idx}
                              className={`w-6 h-6 rounded-full text-[10px] font-bold flex items-center justify-center border ${
                                completed
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-white text-slate-400 border-slate-300'
                              }`}
                            >
                              {idx + 1}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="lg:col-span-5 grid grid-cols-3 gap-2 text-center bg-white rounded-xl p-2.5 border border-slate-200">
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Total</div>
                      <div className="text-xs font-black text-slate-800">₹{Number(pkg.packagePrice || 0).toLocaleString('en-IN')}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Paid</div>
                      <div className="text-xs font-black text-emerald-700">₹{Number(pkg.paidAmount || 0).toLocaleString('en-IN')}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Balance</div>
                      <div className={`text-xs font-black ${pkg.balanceDue > 0 ? 'text-rose-600' : 'text-slate-600'}`}>
                        ₹{Number(pkg.balanceDue || 0).toLocaleString('en-IN')}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Sitting History Toggle */}
                <div>
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : pkg._id)}
                    className="text-xs font-bold text-indigo-600 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    <span>Sitting History ({pkg.sessions?.length || 0} logged)</span>
                  </button>

                  {isExpanded && (
                    <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                      {!pkg.sessions || pkg.sessions.length === 0 ? (
                        <p className="text-xs text-slate-400">No sittings deducted yet.</p>
                      ) : (
                        pkg.sessions.map((s) => (
                          <div
                            key={s._id || s.sessionNumber}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50 rounded-xl p-3 border border-slate-200/70 text-xs"
                          >
                            <div>
                              <span className="font-black text-emerald-700">Sitting #{s.sessionNumber}</span>{' '}
                              <span className="text-slate-500">• {formatDateDMY(s.date)}</span>
                              {s.doctorName && <span className="text-slate-600 font-semibold"> • {s.doctorName}</span>}
                              {s.parametersSummary && (
                                <p className="text-slate-700 font-medium mt-0.5">Settings: {s.parametersSummary}</p>
                              )}
                              {s.notes && <p className="text-slate-500 mt-0.5">{s.notes}</p>}
                            </div>
                            {Number(s.additionalPayment) > 0 && (
                              <span className="px-2.5 py-1 bg-emerald-100 text-emerald-800 rounded-lg font-bold whitespace-nowrap">
                                +₹{Number(s.additionalPayment).toLocaleString('en-IN')} Paid
                              </span>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Package Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="p-4 sm:p-5 bg-slate-900 text-white flex items-center justify-between">
              <h4 className="font-bold text-sm uppercase tracking-wider">
                {editingPkg ? 'Edit Treatment Package' : 'Create Dermatology Package'}
              </h4>
              <button type="button" onClick={() => setShowCreateModal(false)} className="p-1 hover:bg-white/10 rounded-lg cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSavePackage} className="p-5 overflow-y-auto space-y-4">
              {!editingPkg && (
                <div className="space-y-1.5">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Quick Dermatology Presets</span>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_PACKAGE_PRESETS.map((preset) => (
                      <button
                        key={preset.packageName}
                        type="button"
                        onClick={() =>
                          setPkgForm((prev) => ({
                            ...prev,
                            packageName: preset.packageName,
                            category: preset.category,
                            totalSessions: preset.totalSessions,
                            packagePrice: String(preset.packagePrice),
                            treatmentArea: preset.treatmentArea,
                          }))
                        }
                        className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-semibold cursor-pointer"
                      >
                        {preset.packageName}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Package Name *</label>
                  <input
                    type="text"
                    required
                    value={pkgForm.packageName}
                    onChange={(e) => setPkgForm({ ...pkgForm, packageName: e.target.value })}
                    placeholder="e.g. Full Face Laser Hair Reduction (6 Sittings)"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Category</label>
                  <select
                    value={pkgForm.category}
                    onChange={(e) => setPkgForm({ ...pkgForm, category: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold"
                  >
                    {PACKAGE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Treatment Area</label>
                  <input
                    type="text"
                    value={pkgForm.treatmentArea}
                    onChange={(e) => setPkgForm({ ...pkgForm, treatmentArea: e.target.value })}
                    placeholder="e.g. Full Face, Scalp, Underarms"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Total Sittings *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={pkgForm.totalSessions}
                    onChange={(e) => setPkgForm({ ...pkgForm, totalSessions: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold"
                  />
                </div>
                {!editingPkg && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">Already Used Sittings</label>
                    <input
                      type="number"
                      min="0"
                      value={pkgForm.usedSessions}
                      onChange={(e) => setPkgForm({ ...pkgForm, usedSessions: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Total Package Price (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={pkgForm.packagePrice}
                    onChange={(e) => setPkgForm({ ...pkgForm, packagePrice: e.target.value })}
                    placeholder="18000"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Amount Paid So Far (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={pkgForm.paidAmount}
                    onChange={(e) => setPkgForm({ ...pkgForm, paidAmount: e.target.value })}
                    placeholder="9000"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Start Date</label>
                  <DateInput
                    value={pkgForm.startDate}
                    onChange={(e) => setPkgForm({ ...pkgForm, startDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Expiry Date (Optional)</label>
                  <DateInput
                    value={pkgForm.expiryDate}
                    onChange={(e) => setPkgForm({ ...pkgForm, expiryDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Notes</label>
                  <textarea
                    rows="2"
                    value={pkgForm.notes}
                    onChange={(e) => setPkgForm({ ...pkgForm, notes: e.target.value })}
                    placeholder="Terms, installment agreement, or pre-care note..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingPkg ? 'Save Package' : 'Create Package'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Consume Sitting Modal */}
      {consumeTargetPkg && (
        <div className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="p-4 bg-emerald-700 text-white flex items-center justify-between">
              <div>
                <h4 className="font-bold text-sm">Log Sitting #{consumeTargetPkg.usedSessions + 1}</h4>
                <p className="text-[11px] opacity-90">{consumeTargetPkg.packageName}</p>
              </div>
              <button type="button" onClick={() => setConsumeTargetPkg(null)} className="p-1 hover:bg-white/10 rounded-lg cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleConsumeSitting} className="p-5 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Sitting Date</label>
                  <DateInput
                    value={sittingForm.date}
                    onChange={(e) => setSittingForm({ ...sittingForm, date: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Doctor / Therapist</label>
                  <input
                    type="text"
                    value={sittingForm.doctorName}
                    onChange={(e) => setSittingForm({ ...sittingForm, doctorName: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Target Area</label>
                <input
                  type="text"
                  value={sittingForm.treatmentArea}
                  onChange={(e) => setSittingForm({ ...sittingForm, treatmentArea: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Parameters / Settings Used (Optional)</label>
                <input
                  type="text"
                  value={sittingForm.parametersSummary}
                  onChange={(e) => setSittingForm({ ...sittingForm, parametersSummary: e.target.value })}
                  placeholder="e.g. 14 J/cm², 12mm spot, cooling gel / 20% Peel 4 min"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
                />
              </div>
              {consumeTargetPkg.balanceDue > 0 && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Installment Payment Today (Due: ₹{consumeTargetPkg.balanceDue.toLocaleString('en-IN')})
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={consumeTargetPkg.balanceDue}
                    value={sittingForm.additionalPayment}
                    onChange={(e) => setSittingForm({ ...sittingForm, additionalPayment: e.target.value })}
                    placeholder="0"
                    className="w-full px-3 py-2 border border-emerald-300 rounded-xl text-xs font-bold"
                  />
                </div>
              )}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Clinical Notes</label>
                <textarea
                  rows="2"
                  value={sittingForm.notes}
                  onChange={(e) => setSittingForm({ ...sittingForm, notes: e.target.value })}
                  placeholder="Tolerance, redness, next sitting timing..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setConsumeTargetPkg(null)} className="px-4 py-2 text-xs font-bold text-slate-600 cursor-pointer">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Logging...' : 'Confirm Sitting & Deduct'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default SkinPackagesTab;
