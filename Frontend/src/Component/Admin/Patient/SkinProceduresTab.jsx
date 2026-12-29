import React, { useState, useEffect, useCallback } from 'react';
import {
  Activity,
  Plus,
  Trash2,
  Edit2,
  Zap,
  Droplets,
  Syringe,
  Calendar,
  Loader2,
  X,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { dermatologyApi } from '../../../services/api';
import { DERM_PROCEDURE_PRESETS, STANDARD_DERMATOLOGY_PROCEDURES } from './dermatologyUtils';
import DateInput from '../../../components/common/DateInput';
import { formatDateDMY } from '../../../utils/billingCalculations';
import { getLocalTodayYMD } from '../../../utils/dateUtils';

const PROCEDURE_TYPES = ['Laser', 'Chemical Peel', 'Injectable', 'PRP / GFC', 'Microneedling', 'Minor Surgery'];

const getEmptyParams = (type) => {
  if (type === 'Laser') {
    return { deviceName: '', wavelength: '', fluenceJcm2: '', spotSize: '', pulseWidth: '', passes: '1', coolingUsed: 'Sapphire Chill Tip' };
  }
  if (type === 'Chemical Peel') {
    return { peelAgent: '', concentration: '', coats: '1', contactTimeMins: '', neutralized: 'Self-Neutralizing' };
  }
  return { productName: '', brand: '', batchNumber: '', expiryDate: '', unitsOrVolume: '', dilution: '' };
};

const SkinProceduresTab = ({ patientId, patientData, appointments = [], user }) => {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState('ALL');
  const [showModal, setShowModal] = useState(false);
  const [editingLog, setEditingLog] = useState(null);
  const [saving, setSaving] = useState(false);

  const defaultDoctor = appointments?.[0]?.doctorName || patientData?.assignedDoctor || user?.name || '';

  const [form, setForm] = useState({
    procedureType: 'Laser',
    procedureName: '',
    treatmentArea: '',
    procedureDate: getLocalTodayYMD(),
    doctorName: defaultDoctor,
    anesthesia: '',
    immediateReaction: '',
    postCareAdvice: '',
    nextSittingDate: '',
    parameters: getEmptyParams('Laser'),
  });

  const fetchLogs = useCallback(async () => {
    try {
      setLoading(true);
      const res = await dermatologyApi.getProcedureLogs(patientId);
      setLogs(Array.isArray(res) ? res : []);
    } catch (err) {
      console.error('Error fetching procedure logs:', err);
      toast.error('Failed to load procedure flowsheets');
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  useEffect(() => {
    if (patientId) fetchLogs();
  }, [patientId, fetchLogs]);

  const openModal = (log = null) => {
    if (log) {
      setEditingLog(log);
      setForm({
        procedureType: log.procedureType || 'Laser',
        procedureName: log.procedureName || '',
        treatmentArea: log.treatmentArea || '',
        procedureDate: log.procedureDate ? new Date(log.procedureDate).toISOString().split('T')[0] : getLocalTodayYMD(),
        doctorName: log.doctorName || defaultDoctor,
        anesthesia: log.anesthesia || '',
        immediateReaction: log.immediateReaction || '',
        postCareAdvice: log.postCareAdvice || '',
        nextSittingDate: log.nextSittingDate ? new Date(log.nextSittingDate).toISOString().split('T')[0] : '',
        parameters: { ...getEmptyParams(log.procedureType || 'Laser'), ...(log.parameters || {}) },
      });
    } else {
      setEditingLog(null);
      setForm({
        procedureType: 'Laser',
        procedureName: '',
        treatmentArea: '',
        procedureDate: getLocalTodayYMD(),
        doctorName: defaultDoctor,
        anesthesia: '',
        immediateReaction: '',
        postCareAdvice: '',
        nextSittingDate: '',
        parameters: getEmptyParams('Laser'),
      });
    }
    setShowModal(true);
  };

  const handleTypeChange = (nextType) => {
    setForm((prev) => ({
      ...prev,
      procedureType: nextType,
      parameters: editingLog && editingLog.procedureType === nextType ? prev.parameters : getEmptyParams(nextType),
    }));
  };

  const updateParam = (key, val) => {
    setForm((prev) => ({
      ...prev,
      parameters: { ...(prev.parameters || {}), [key]: val },
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.procedureName.trim()) {
      toast.error('Please enter a procedure name');
      return;
    }
    setSaving(true);
    try {
      if (editingLog) {
        await dermatologyApi.updateProcedureLog(editingLog._id, form);
        toast.success('Procedure log updated');
      } else {
        await dermatologyApi.createProcedureLog(patientId, form);
        toast.success('Procedure flowsheet saved!');
      }
      setShowModal(false);
      fetchLogs();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to save procedure log');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (logId) => {
    if (!window.confirm('Delete this procedure flowsheet record?')) return;
    try {
      await dermatologyApi.deleteProcedureLog(logId);
      toast.success('Procedure log deleted');
      fetchLogs();
    } catch {
      toast.error('Failed to delete procedure log');
    }
  };

  const filteredLogs = filterType === 'ALL' ? logs : logs.filter((l) => l.procedureType === filterType);

  const renderTypeIcon = (type) => {
    if (type === 'Laser') return <Zap className="w-4 h-4 text-amber-600" />;
    if (type === 'Chemical Peel') return <Droplets className="w-4 h-4 text-emerald-600" />;
    return <Syringe className="w-4 h-4 text-rose-600" />;
  };

  const renderParametersSummary = (log) => {
    const p = log.parameters || {};
    const entries = Object.entries(p).filter(([, val]) => val !== undefined && String(val).trim() !== '');
    if (entries.length === 0) return null;
    return (
      <div className="flex flex-wrap gap-1.5 pt-1">
        {entries.map(([k, v]) => (
          <span
            key={k}
            className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-semibold"
          >
            <span className="text-slate-400 uppercase text-[9px] font-bold mr-1">
              {k.replace(/([A-Z])/g, ' $1').trim()}:
            </span>
            {String(v)}
          </span>
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-slate-800 flex items-center gap-2">
            <Activity className="w-5 h-5 text-rose-600" />
            <span>Dermatology Procedure Flowsheets</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Record exact Laser parameters (J/cm², spot size), Chemical Peel % &amp; time, and Injectable batch/units per visit
          </p>
        </div>
        <button
          type="button"
          onClick={() => openModal()}
          className="flex items-center gap-2 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shadow-sm cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" /> Log Procedure Settings
        </button>
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-1.5">
        {['ALL', ...PROCEDURE_TYPES].map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setFilterType(t)}
            className={`px-3 py-1 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
              filterType === t ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {/* Logs List */}
      {loading ? (
        <div className="py-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-rose-600" />
        </div>
      ) : filteredLogs.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <Zap className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-600">No dermatology procedure settings logged yet.</p>
          <button
            type="button"
            onClick={() => openModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-rose-600 text-white rounded-xl text-xs font-bold hover:bg-rose-700 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Add Procedure Log
          </button>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredLogs.map((log) => (
            <div key={log._id} className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center flex-wrap gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-rose-50 text-rose-700 border border-rose-200">
                      {renderTypeIcon(log.procedureType)}
                      {log.procedureType}
                    </span>
                    <span className="text-xs text-slate-500 flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" /> {formatDateDMY(log.procedureDate || log.createdAt)}
                    </span>
                    {log.doctorName && <span className="text-xs font-semibold text-slate-600">• {log.doctorName}</span>}
                  </div>
                  <h4 className="text-sm font-bold text-slate-900">
                    {log.procedureName}
                    {log.treatmentArea ? ` — ${log.treatmentArea}` : ''}
                  </h4>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openModal(log)}
                    className="p-1.5 border border-slate-200 rounded-lg text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(log._id)}
                    className="p-1.5 border border-slate-200 rounded-lg text-slate-500 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {renderParametersSummary(log)}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs pt-1">
                {log.anesthesia && (
                  <p className="text-slate-600"><strong>Topical / Anesthesia:</strong> {log.anesthesia}</p>
                )}
                {log.immediateReaction && (
                  <p className="text-slate-600"><strong>Immediate Response:</strong> {log.immediateReaction}</p>
                )}
                {log.postCareAdvice && (
                  <p className="text-slate-600 md:col-span-2"><strong>Post-Care Given:</strong> {log.postCareAdvice}</p>
                )}
                {log.nextSittingDate && (
                  <p className="text-emerald-700 font-bold">Next Sitting Recommended: {formatDateDMY(log.nextSittingDate)}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Flowsheet Modal */}
      {showModal && (
        <div className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="p-4 sm:p-5 bg-slate-900 text-white flex items-center justify-between">
              <h4 className="font-bold text-sm uppercase tracking-wider">
                {editingLog ? 'Edit Procedure Flowsheet' : 'Log Dermatology Procedure Settings'}
              </h4>
              <button type="button" onClick={() => setShowModal(false)} className="p-1 hover:bg-white/10 rounded-lg cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 overflow-y-auto space-y-4">
              {/* Type Pills */}
              <div className="flex flex-wrap gap-1.5">
                {PROCEDURE_TYPES.map((pt) => (
                  <button
                    key={pt}
                    type="button"
                    onClick={() => handleTypeChange(pt)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                      form.procedureType === pt
                        ? 'bg-rose-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {pt}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Procedure Name *</label>
                  <input
                    type="text"
                    required
                    list="derm-proc-list"
                    value={form.procedureName}
                    onChange={(e) => setForm({ ...form, procedureName: e.target.value })}
                    placeholder="e.g. Laser Hair Reduction / Salicylic 20% Peel"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold"
                  />
                  <datalist id="derm-proc-list">
                    {STANDARD_DERMATOLOGY_PROCEDURES.map((p) => (
                      <option key={p.name} value={p.name} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Body / Face Area</label>
                  <input
                    type="text"
                    value={form.treatmentArea}
                    onChange={(e) => setForm({ ...form, treatmentArea: e.target.value })}
                    placeholder="e.g. Both Cheeks, Forehead, Underarms"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Procedure Date</label>
                  <DateInput
                    value={form.procedureDate}
                    onChange={(e) => setForm({ ...form, procedureDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Performing Doctor</label>
                  <input
                    type="text"
                    value={form.doctorName}
                    onChange={(e) => setForm({ ...form, doctorName: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold"
                  />
                </div>
              </div>

              {/* Dynamic Structured Clinical Parameters */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                <h5 className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                  {form.procedureType} Technical &amp; Batch Safety Parameters
                </h5>

                {form.procedureType === 'Laser' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">Laser / Device</label>
                      <input
                        type="text"
                        list="laser-devices"
                        value={form.parameters.deviceName || ''}
                        onChange={(e) => updateParam('deviceName', e.target.value)}
                        placeholder="e.g. Diode 810nm / Q-Switched Nd:YAG"
                        className="w-full px-3 py-2 border border-slate-300 bg-white rounded-xl text-xs"
                      />
                      <datalist id="laser-devices">
                        {DERM_PROCEDURE_PRESETS.Laser.devices.map((d) => <option key={d} value={d} />)}
                      </datalist>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">Wavelength</label>
                      <input
                        type="text"
                        value={form.parameters.wavelength || ''}
                        onChange={(e) => updateParam('wavelength', e.target.value)}
                        placeholder="e.g. 1064 nm / 810 nm"
                        className="w-full px-3 py-2 border border-slate-300 bg-white rounded-xl text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">Fluence (J/cm²)</label>
                      <input
                        type="text"
                        value={form.parameters.fluenceJcm2 || ''}
                        onChange={(e) => updateParam('fluenceJcm2', e.target.value)}
                        placeholder="e.g. 14 J/cm²"
                        className="w-full px-3 py-2 border border-slate-300 bg-white rounded-xl text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">Spot Size</label>
                      <input
                        type="text"
                        list="spot-sizes"
                        value={form.parameters.spotSize || ''}
                        onChange={(e) => updateParam('spotSize', e.target.value)}
                        placeholder="e.g. 12x12 mm"
                        className="w-full px-3 py-2 border border-slate-300 bg-white rounded-xl text-xs"
                      />
                      <datalist id="spot-sizes">
                        {DERM_PROCEDURE_PRESETS.Laser.spotSizes.map((s) => <option key={s} value={s} />)}
                      </datalist>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">Pulse / Hz / Passes</label>
                      <input
                        type="text"
                        value={form.parameters.pulseWidth || ''}
                        onChange={(e) => updateParam('pulseWidth', e.target.value)}
                        placeholder="e.g. 20 ms • 4 Hz • 2 passes"
                        className="w-full px-3 py-2 border border-slate-300 bg-white rounded-xl text-xs"
                      />
                    </div>
                  </div>
                )}

                {form.procedureType === 'Chemical Peel' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">Peel Agent</label>
                      <input
                        type="text"
                        list="peel-agents"
                        value={form.parameters.peelAgent || ''}
                        onChange={(e) => updateParam('peelAgent', e.target.value)}
                        placeholder="e.g. Salicylic Acid"
                        className="w-full px-3 py-2 border border-slate-300 bg-white rounded-xl text-xs"
                      />
                      <datalist id="peel-agents">
                        {DERM_PROCEDURE_PRESETS['Chemical Peel'].agents.map((a) => <option key={a} value={a} />)}
                      </datalist>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">Strength %</label>
                      <input
                        type="text"
                        list="peel-concs"
                        value={form.parameters.concentration || ''}
                        onChange={(e) => updateParam('concentration', e.target.value)}
                        placeholder="e.g. 20%"
                        className="w-full px-3 py-2 border border-slate-300 bg-white rounded-xl text-xs"
                      />
                      <datalist id="peel-concs">
                        {DERM_PROCEDURE_PRESETS['Chemical Peel'].concentrations.map((c) => <option key={c} value={c} />)}
                      </datalist>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">Coats Applied</label>
                      <input
                        type="text"
                        value={form.parameters.coats || ''}
                        onChange={(e) => updateParam('coats', e.target.value)}
                        placeholder="e.g. 2 coats"
                        className="w-full px-3 py-2 border border-slate-300 bg-white rounded-xl text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">Contact Time</label>
                      <input
                        type="text"
                        value={form.parameters.contactTimeMins || ''}
                        onChange={(e) => updateParam('contactTimeMins', e.target.value)}
                        placeholder="e.g. 4 mins"
                        className="w-full px-3 py-2 border border-slate-300 bg-white rounded-xl text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">Neutralization</label>
                      <input
                        type="text"
                        value={form.parameters.neutralized || ''}
                        onChange={(e) => updateParam('neutralized', e.target.value)}
                        placeholder="e.g. Cold water + neutralizer / Leave-on overnight"
                        className="w-full px-3 py-2 border border-slate-300 bg-white rounded-xl text-xs"
                      />
                    </div>
                  </div>
                )}

                {!['Laser', 'Chemical Peel'].includes(form.procedureType) && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">Product / Injectable</label>
                      <input
                        type="text"
                        list="derm-injectables"
                        value={form.parameters.productName || ''}
                        onChange={(e) => updateParam('productName', e.target.value)}
                        placeholder="e.g. Botox / GFC / MNRF Tip"
                        className="w-full px-3 py-2 border border-slate-300 bg-white rounded-xl text-xs"
                      />
                      <datalist id="derm-injectables">
                        {DERM_PROCEDURE_PRESETS.Injectable.products.map((p) => <option key={p} value={p} />)}
                      </datalist>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">Brand &amp; Batch No.</label>
                      <input
                        type="text"
                        value={form.parameters.batchNumber || ''}
                        onChange={(e) => updateParam('batchNumber', e.target.value)}
                        placeholder="e.g. Allergan / Lot #C7821"
                        className="w-full px-3 py-2 border border-slate-300 bg-white rounded-xl text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">Units / Volume / Depth</label>
                      <input
                        type="text"
                        value={form.parameters.unitsOrVolume || ''}
                        onChange={(e) => updateParam('unitsOrVolume', e.target.value)}
                        placeholder="e.g. 24 Units / 4 ml / 1.5 mm"
                        className="w-full px-3 py-2 border border-slate-300 bg-white rounded-xl text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">Product Expiry</label>
                      <input
                        type="text"
                        value={form.parameters.expiryDate || ''}
                        onChange={(e) => updateParam('expiryDate', e.target.value)}
                        placeholder="MM/YYYY"
                        className="w-full px-3 py-2 border border-slate-300 bg-white rounded-xl text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">Dilution / Kit Details</label>
                      <input
                        type="text"
                        value={form.parameters.dilution || ''}
                        onChange={(e) => updateParam('dilution', e.target.value)}
                        placeholder="e.g. 2.5 ml normal saline / Double spin"
                        className="w-full px-3 py-2 border border-slate-300 bg-white rounded-xl text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Numbing / Anesthesia Used</label>
                  <input
                    type="text"
                    value={form.anesthesia}
                    onChange={(e) => setForm({ ...form, anesthesia: e.target.value })}
                    placeholder="e.g. Prilocaine + Lidocaine EMLA 45 min"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Immediate Skin Response</label>
                  <input
                    type="text"
                    value={form.immediateReaction}
                    onChange={(e) => setForm({ ...form, immediateReaction: e.target.value })}
                    placeholder="e.g. Mild erythema, frosting Grade 1, well tolerated"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Post-Procedure Care Instructions</label>
                  <textarea
                    rows="2"
                    value={form.postCareAdvice}
                    onChange={(e) => setForm({ ...form, postCareAdvice: e.target.value })}
                    placeholder="Ice compress tonight, soothing barrier cream, strict SPF 50+..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Next Sitting Date (Optional)</label>
                  <DateInput
                    value={form.nextSittingDate}
                    onChange={(e) => setForm({ ...form, nextSittingDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 text-xs font-bold text-slate-600 cursor-pointer">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingLog ? 'Save Changes' : 'Save Procedure Log'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default SkinProceduresTab;
