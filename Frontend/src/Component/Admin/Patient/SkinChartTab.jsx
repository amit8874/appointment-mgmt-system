import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  MapPin,
  Plus,
  Trash2,
  CheckCircle2,
  Sparkles,
  Loader2,
  X,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { dermatologyApi } from '../../../services/api';
import { SKIN_ZONES, SKIN_MARKER_CATEGORIES } from './dermatologyUtils';
import { formatDateDMY } from '../../../utils/billingCalculations';

const VIEW_TABS = [
  { id: 'face', label: 'Face & Neck Map' },
  { id: 'scalp', label: 'Scalp / Hair Map' },
  { id: 'body', label: 'Body Map' },
];

const SEVERITIES = ['Mild', 'Moderate', 'Severe', 'Maintained'];
const STATUSES = ['Active', 'Improving', 'Resolved'];

const AnatomySvg = ({ view, onCanvasClick }) => {
  const handleSvgClick = (e) => {
    const svg = e.currentTarget;
    const rect = svg.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
    onCanvasClick({ x: Math.min(96, Math.max(4, x)), y: Math.min(96, Math.max(4, y)) });
  };

  return (
    <svg
      viewBox="0 0 100 100"
      onClick={handleSvgClick}
      className="w-full h-full select-none cursor-crosshair"
    >
      <defs>
        <linearGradient id="skinSilhouette" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fdf2f8" />
          <stop offset="100%" stopColor="#f8fafc" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="100" height="100" rx="8" fill="url(#skinSilhouette)" stroke="#e2e8f0" strokeWidth="0.6" />

      {view === 'face' && (
        <g stroke="#94a3b8" strokeWidth="0.8" fill="#fff7ed" fillOpacity="0.75">
          {/* Neck */}
          <path d="M38 74 L38 92 L62 92 L62 74" />
          {/* Ears */}
          <ellipse cx="19" cy="46" rx="3" ry="7" />
          <ellipse cx="81" cy="46" rx="3" ry="7" />
          {/* Face contour */}
          <path d="M22 36 C22 14, 78 14, 78 36 C78 58, 66 76, 50 76 C34 76, 22 58, 22 36 Z" />
          {/* Hairline & Brows */}
          <path d="M24 27 Q50 17 76 27" fill="none" strokeDasharray="1.5 1" stroke="#cbd5e1" />
          <path d="M31 32 Q37 29 43 32" fill="none" stroke="#64748b" />
          <path d="M57 32 Q63 29 69 32" fill="none" stroke="#64748b" />
          {/* Eyes */}
          <ellipse cx="37" cy="36" rx="5.5" ry="2.4" fill="#ffffff" />
          <ellipse cx="63" cy="36" rx="5.5" ry="2.4" fill="#ffffff" />
          <circle cx="37" cy="36" r="1.4" fill="#475569" />
          <circle cx="63" cy="36" r="1.4" fill="#475569" />
          {/* Nose */}
          <path d="M50 36 L47 49 L53 49" fill="none" stroke="#94a3b8" />
          {/* Lips */}
          <path d="M41 59 Q50 56 59 59 Q50 64 41 59 Z" fill="#fecdd3" stroke="#e11d48" strokeWidth="0.5" />
          {/* Cheek guide contours */}
          <circle cx="32" cy="50" r="6" fill="none" strokeDasharray="1 1" stroke="#cbd5e1" />
          <circle cx="68" cy="50" r="6" fill="none" strokeDasharray="1 1" stroke="#cbd5e1" />
        </g>
      )}

      {view === 'scalp' && (
        <g stroke="#94a3b8" strokeWidth="0.8" fill="#fef3c7" fillOpacity="0.45">
          {/* Top-down head */}
          <ellipse cx="50" cy="50" rx="28" ry="36" />
          {/* Nose indicator at top */}
          <path d="M45 14 L50 8 L55 14" fill="#fff7ed" />
          {/* Ears */}
          <ellipse cx="20" cy="48" rx="3" ry="7" />
          <ellipse cx="80" cy="48" rx="3" ry="7" />
          {/* Hairline & Partition guides */}
          <path d="M26 32 Q50 24 74 32" fill="none" stroke="#64748b" strokeDasharray="2 1" />
          <line x1="50" y1="22" x2="50" y2="82" stroke="#cbd5e1" strokeDasharray="1.5 1.5" />
          <circle cx="50" cy="68" r="9" fill="none" stroke="#cbd5e1" strokeDasharray="1.5 1" />
          <text x="50" y="94" textAnchor="middle" fontSize="3.4" fill="#64748b" stroke="none">Occiput / Back</text>
          <text x="50" y="7" textAnchor="middle" fontSize="3.4" fill="#64748b" stroke="none">Forehead / Front</text>
        </g>
      )}

      {view === 'body' && (
        <g stroke="#94a3b8" strokeWidth="0.7" fill="#fff7ed" fillOpacity="0.8">
          {/* Head */}
          <circle cx="50" cy="12" r="6.5" />
          {/* Neck */}
          <rect x="47" y="18.5" width="6" height="4" />
          {/* Torso */}
          <path d="M35 23 L65 23 L61 52 L39 52 Z" />
          {/* Arms */}
          <path d="M35 23 L22 28 L16 50 L21 51 L28 33 L35 30 Z" />
          <path d="M65 23 L78 28 L84 50 L79 51 L72 33 L65 30 Z" />
          {/* Legs */}
          <path d="M39 52 L49 52 L47 88 L40 88 Z" />
          <path d="M51 52 L61 52 L60 88 L53 88 Z" />
          <line x1="36" y1="36" x2="64" y2="36" stroke="#cbd5e1" strokeDasharray="1.5 1" />
        </g>
      )}
    </svg>
  );
};

const SkinChartTab = ({ patientId, patientData, appointments = [], user }) => {
  const [markers, setMarkers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeView, setActiveView] = useState('face');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [saving, setSaving] = useState(false);

  const [draftPin, setDraftPin] = useState(null); // { x, y, zoneId, zoneLabel }
  const [pinForm, setPinForm] = useState({
    category: 'acne',
    title: '',
    severity: 'Moderate',
    status: 'Active',
    treatmentApplied: '',
    notes: '',
  });

  const defaultDoctor = appointments?.[0]?.doctorName || patientData?.assignedDoctor || user?.name || '';

  const fetchMarkers = useCallback(async () => {
    try {
      setLoading(true);
      const res = await dermatologyApi.getSkinChart(patientId);
      setMarkers(Array.isArray(res) ? res : []);
    } catch (err) {
      console.error('Error fetching skin chart:', err);
      toast.error('Failed to load skin map');
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  useEffect(() => {
    if (patientId) fetchMarkers();
  }, [patientId, fetchMarkers]);

  const viewZones = useMemo(() => SKIN_ZONES.filter((z) => z.view === activeView), [activeView]);

  const visibleMarkers = useMemo(() => {
    return markers.filter((m) => {
      if (m.view !== activeView) return false;
      if (statusFilter !== 'ALL' && m.status !== statusFilter) return false;
      return true;
    });
  }, [markers, activeView, statusFilter]);

  const findNearestZone = (x, y) => {
    let best = { id: 'custom', label: `${activeView.toUpperCase()} (${x}%, ${y}%)`, dist: Infinity };
    for (const z of viewZones) {
      const dist = Math.hypot(z.x - x, z.y - y);
      if (dist < best.dist) {
        best = { id: z.id, label: z.label, dist };
      }
    }
    return best.dist <= 16 ? best : { id: 'custom', label: `Custom Zone (${x}%, ${y}%)` };
  };

  const handleCanvasClick = ({ x, y }) => {
    const zone = findNearestZone(x, y);
    setDraftPin({ x, y, zoneId: zone.id, zoneLabel: zone.label });
  };

  const handleSelectZoneButton = (zone) => {
    setDraftPin({ x: zone.x, y: zone.y, zoneId: zone.id, zoneLabel: zone.label });
  };

  const handleCreatePin = async (e) => {
    e.preventDefault();
    if (!draftPin || !pinForm.title.trim()) {
      toast.error('Click the map (or pick a zone) and enter finding details');
      return;
    }
    setSaving(true);
    try {
      await dermatologyApi.createSkinChartMarker(patientId, {
        view: activeView,
        zoneId: draftPin.zoneId,
        zoneLabel: draftPin.zoneLabel,
        x: draftPin.x,
        y: draftPin.y,
        doctorName: defaultDoctor,
        ...pinForm,
      });
      toast.success('Skin map finding saved!');
      setDraftPin(null);
      setPinForm({
        category: 'acne',
        title: '',
        severity: 'Moderate',
        status: 'Active',
        treatmentApplied: '',
        notes: '',
      });
      fetchMarkers();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to save skin pin');
    } finally {
      setSaving(false);
    }
  };

  const handleCycleStatus = async (marker) => {
    const nextIdx = (STATUSES.indexOf(marker.status) + 1) % STATUSES.length;
    const nextStatus = STATUSES[nextIdx];
    try {
      await dermatologyApi.updateSkinChartMarker(marker._id, { status: nextStatus });
      toast.success(`Marked as ${nextStatus}`);
      fetchMarkers();
    } catch {
      toast.error('Failed to update status');
    }
  };

  const handleDeletePin = async (markerId) => {
    if (!window.confirm('Remove this skin map pin?')) return;
    try {
      await dermatologyApi.deleteSkinChartMarker(markerId);
      toast.success('Pin deleted');
      fetchMarkers();
    } catch {
      toast.error('Failed to delete pin');
    }
  };

  const getCategoryMeta = (catId) =>
    SKIN_MARKER_CATEGORIES.find((c) => c.id === catId) || SKIN_MARKER_CATEGORIES[0];

  return (
    <div className="space-y-5">
      {/* Header & View Switcher */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-slate-800 flex items-center gap-2">
            <MapPin className="w-5 h-5 text-rose-600" />
            <span>Interactive Face, Scalp &amp; Body Skin Map</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Tap directly on any spot or anatomical zone to plot acne, pigmentation, lesions, hair loss, or Botox/laser points
          </p>
        </div>

        <div className="flex bg-slate-100 p-1 rounded-xl gap-1">
          {VIEW_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setActiveView(t.id);
                setDraftPin(null);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeView === t.id ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Interactive Map Canvas */}
        <div className="lg:col-span-6 space-y-3">
          <div className="relative bg-white border border-slate-200 rounded-2xl p-3 shadow-2xs aspect-square max-w-[460px] mx-auto">
            <AnatomySvg view={activeView} onCanvasClick={handleCanvasClick} />

            {/* Existing Saved Pins */}
            {visibleMarkers.map((m, idx) => {
              const cat = getCategoryMeta(m.category);
              return (
                <div
                  key={m._id}
                  style={{ left: `${m.x}%`, top: `${m.y}%`, backgroundColor: cat.color }}
                  title={`${m.zoneLabel}: ${m.title} (${m.status})`}
                  className="absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full text-white text-[10px] font-black flex items-center justify-center shadow-md ring-2 ring-white pointer-events-none"
                >
                  {idx + 1}
                </div>
              );
            })}

            {/* Pending Draft Pin */}
            {draftPin && (
              <div
                style={{ left: `${draftPin.x}%`, top: `${draftPin.y}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-slate-900 text-white text-xs font-black flex items-center justify-center shadow-lg ring-4 ring-rose-400 animate-pulse pointer-events-none"
              >
                +
              </div>
            )}
          </div>

          {/* Quick Zone Buttons */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3">
            <p className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-2">
              Quick Anatomical Zones ({VIEW_TABS.find((t) => t.id === activeView)?.label})
            </p>
            <div className="flex flex-wrap gap-1.5">
              {viewZones.map((z) => (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => handleSelectZoneButton(z)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                    draftPin?.zoneId === z.id
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-rose-300'
                  }`}
                >
                  {z.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Pin Form + Recorded Pins List */}
        <div className="lg:col-span-6 space-y-4">
          {draftPin ? (
            <form onSubmit={handleCreatePin} className="bg-rose-50/60 border border-rose-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-rose-600">New Pin Selected</span>
                  <h4 className="text-sm font-bold text-slate-900">{draftPin.zoneLabel}</h4>
                </div>
                <button type="button" onClick={() => setDraftPin(null)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Finding / Lesion / Injection *</label>
                  <input
                    type="text"
                    required
                    value={pinForm.title}
                    onChange={(e) => setPinForm({ ...pinForm, title: e.target.value })}
                    placeholder="e.g. Grade 3 Inflammatory Acne / Melasma Patch / Botox 12U"
                    className="w-full px-3 py-2 border border-slate-300 bg-white rounded-xl text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Category</label>
                  <select
                    value={pinForm.category}
                    onChange={(e) => setPinForm({ ...pinForm, category: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 bg-white rounded-xl text-xs font-semibold"
                  >
                    {SKIN_MARKER_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>{c.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Severity / Grade</label>
                  <select
                    value={pinForm.severity}
                    onChange={(e) => setPinForm({ ...pinForm, severity: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 bg-white rounded-xl text-xs font-semibold"
                  >
                    {SEVERITIES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Treatment / Procedure Planned Here</label>
                  <input
                    type="text"
                    value={pinForm.treatmentApplied}
                    onChange={(e) => setPinForm({ ...pinForm, treatmentApplied: e.target.value })}
                    placeholder="e.g. Salicylic 20% spot peel / MNRF 1.5mm / 10 units"
                    className="w-full px-3 py-2 border border-slate-300 bg-white rounded-xl text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Clinical Notes</label>
                  <textarea
                    rows="2"
                    value={pinForm.notes}
                    onChange={(e) => setPinForm({ ...pinForm, notes: e.target.value })}
                    placeholder="Size, border, depth, pigment or patient discomfort notes..."
                    className="w-full px-3 py-2 border border-slate-300 bg-white rounded-xl text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setDraftPin(null)} className="px-3 py-1.5 text-xs font-bold text-slate-600 cursor-pointer">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save Finding Pin'}
                </button>
              </div>
            </form>
          ) : (
            <div className="bg-slate-50 border border-dashed border-slate-300 rounded-2xl p-4 flex items-center gap-3 text-xs text-slate-600">
              <Sparkles className="w-5 h-5 text-rose-500 shrink-0" />
              <span>Click anywhere on the diagram (or choose a zone below the map) to drop a new skin pin.</span>
            </div>
          )}

          {/* Recorded Findings List */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-2xs">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-600">
                Mapped Findings ({visibleMarkers.length})
              </h4>
              <div className="flex gap-1">
                {['ALL', ...STATUSES].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold cursor-pointer ${
                      statusFilter === st ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div className="py-8 flex justify-center">
                <Loader2 className="w-5 h-5 animate-spin text-rose-600" />
              </div>
            ) : visibleMarkers.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">No pins recorded for this view yet.</p>
            ) : (
              <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                {visibleMarkers.map((m, idx) => {
                  const cat = getCategoryMeta(m.category);
                  return (
                    <div key={m._id} className="p-3 rounded-xl border border-slate-200 hover:border-rose-200 transition-colors space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            style={{ backgroundColor: cat.color }}
                            className="w-5 h-5 rounded-full text-white text-[10px] font-black flex items-center justify-center shrink-0"
                          >
                            {idx + 1}
                          </span>
                          <div>
                            <h5 className="text-xs font-bold text-slate-900">{m.title}</h5>
                            <p className="text-[10px] font-semibold text-slate-500">
                              {m.zoneLabel} • {cat.label} • Severity: {m.severity}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCycleStatus(m)}
                            title="Click to cycle status"
                            className={`px-2 py-0.5 rounded-full text-[10px] font-black cursor-pointer ${
                              m.status === 'Resolved'
                                ? 'bg-emerald-100 text-emerald-800'
                                : m.status === 'Improving'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            <CheckCircle2 className="w-3 h-3 inline mr-0.5" />
                            {m.status}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePin(m._id)}
                            className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      {m.treatmentApplied && (
                        <p className="text-[11px] font-medium text-indigo-700 bg-indigo-50/60 px-2 py-1 rounded-lg">
                          Treatment: {m.treatmentApplied}
                        </p>
                      )}
                      {m.notes && <p className="text-[11px] text-slate-600">{m.notes}</p>}
                      <p className="text-[10px] text-slate-400">
                        {formatDateDMY(m.recordedDate || m.createdAt)} {m.doctorName ? `• ${m.doctorName}` : ''}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default SkinChartTab;
