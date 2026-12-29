import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Shield,
  Printer,
  CheckCircle2,
  Save,
  RotateCcw,
  FileText,
  Camera,
  Loader2,
  History,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { useAuth } from '../../../context/AuthContext';
import { medicalRecordApi } from '../../../services/api';
import DateInput from '../../../components/common/DateInput';
import { getLocalTodayYMD } from '../../../utils/dateUtils';
import { SKIN_CONSENT_FORMS } from './dermatologyUtils';

const PHOTO_PRIVACY_LABELS = {
  medical_only: 'Medical File Only (Strict Privacy — No Social/Marketing)',
  educational_masked: 'Clinic Portfolio / Education Allowed (Identity Masked)',
  declined: 'Clinical Photography Declined',
};

const SkinConsentFormModal = ({ isOpen, onClose, patientData = {}, initialFormType = 'laser', onSaved }) => {
  const { user } = useAuth();
  const clinicInfo = useMemo(() => user?.organization || user?.organizationId || {}, [user?.organization, user?.organizationId]);
  const validInitial = SKIN_CONSENT_FORMS.some((f) => f.id === initialFormType) ? initialFormType : 'laser';

  const [selectedFormId, setSelectedFormId] = useState(validInitial);
  const [saving, setSaving] = useState(false);
  const [showSavedHistory, setShowSavedHistory] = useState(false);
  const [savedConsents, setSavedConsents] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [viewingHistoryItem, setViewingHistoryItem] = useState(null);

  const canvasRef = useRef(null);
  const isDrawingRef = useRef(false);
  const [signatureDataUrl, setSignatureDataUrl] = useState('');

  const [formData, setFormData] = useState({
    clinicName: '',
    clinicAddress: '',
    clinicPhone: '',
    patientName: '',
    patientAge: '',
    patientGender: '',
    patientContact: '',
    consentDate: getLocalTodayYMD(),
    doctorName: '',
    targetArea: '',
    procedureDetail: '',
    // Skin Safety Screening Checklist
    allergies: false,
    allergiesDetail: '',
    isotretinoin: false,
    keloidTendency: false,
    activeInfection: false,
    pregnancy: false,
    recentSunburnOrRetinoid: false,
    bloodThinners: false,
    photoPrivacy: 'medical_only',
    consentConfirmed: true,
    noGuaranteeConfirmed: true,
  });

  useEffect(() => {
    if (!isOpen) return;
    const nextType = SKIN_CONSENT_FORMS.some((f) => f.id === initialFormType) ? initialFormType : 'laser';
    setSelectedFormId(nextType);
    setViewingHistoryItem(null);

    let addrStr = '';
    if (clinicInfo.address) {
      if (typeof clinicInfo.address === 'string') {
        addrStr = clinicInfo.address;
      } else {
        const { street, city, state, zipCode, country } = clinicInfo.address;
        addrStr = [street, city, state, zipCode, country].filter(Boolean).join(', ');
      }
    }

    setFormData((prev) => ({
      ...prev,
      clinicName: clinicInfo.name || clinicInfo.clinicName || 'Skin & Dermatology Clinic',
      clinicAddress: addrStr || '',
      clinicPhone: clinicInfo.phone || clinicInfo.mobile || '',
      patientName:
        patientData?.name ||
        patientData?.fullName ||
        `${patientData?.firstName || ''} ${patientData?.lastName || ''}`.trim() ||
        '',
      patientAge: patientData?.age || '',
      patientGender: patientData?.gender || '',
      patientContact:
        patientData?.mobile ||
        patientData?.phone ||
        patientData?.contactNumber ||
        patientData?.contact ||
        '',
      doctorName: patientData?.assignedDoctor || user?.name || '',
      consentDate: getLocalTodayYMD(),
      targetArea: '',
      procedureDetail: '',
    }));
    setSignatureDataUrl('');
  }, [isOpen, initialFormType, patientData, clinicInfo, user]);

  useEffect(() => {
    const pid = patientData?._id || patientData?.patientId;
    if (!isOpen || !pid) return;
    setLoadingHistory(true);
    medicalRecordApi
      .getByPatient(pid)
      .then((records) => {
        const list = Array.isArray(records) ? records : [];
        const consents = list.filter((r) => r.type === 'Consent');
        setSavedConsents(consents);
      })
      .catch(() => {})
      .finally(() => setLoadingHistory(false));
  }, [isOpen, patientData]);

  if (!isOpen) return null;

  const activeTemplate =
    SKIN_CONSENT_FORMS.find((f) => f.id === selectedFormId) || SKIN_CONSENT_FORMS[0];

  const handleFieldChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const toggleCheck = (field) => {
    setFormData((prev) => ({ ...prev, [field]: !prev[field] }));
  };

  // Canvas signature drawing handlers
  const getPoint = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const startDraw = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const pt = getPoint(e);
    isDrawingRef.current = true;
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#0f172a';
  };

  const moveDraw = (e) => {
    if (!isDrawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const pt = getPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const endDraw = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas) {
      setSignatureDataUrl(canvas.toDataURL('image/png'));
    }
  };

  const clearSignature = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setSignatureDataUrl('');
  };

  const handleSaveConsent = async () => {
    const resolvedPatientId = patientData?._id || patientData?.patientId;
    if (!resolvedPatientId) {
      toast.error('Patient ID is missing; cannot save consent.');
      return;
    }
    if (!formData.consentConfirmed || !formData.noGuaranteeConfirmed) {
      toast.warning('Please confirm both patient consent checkboxes before saving.');
      return;
    }

    setSaving(true);
    try {
      const payloadData = {
        formId: activeTemplate.id,
        formTitle: activeTemplate.title,
        ...formData,
        photoPrivacyLabel: PHOTO_PRIVACY_LABELS[formData.photoPrivacy],
        signatureDataUrl,
        signedAt: new Date().toISOString(),
      };

      await medicalRecordApi.create({
        patientId: resolvedPatientId,
        organizationId: user?.organizationId || user?.organization?._id,
        type: 'Consent',
        title: `${activeTemplate.shortTitle} Consent (${formData.consentDate})`,
        description: JSON.stringify(payloadData),
        doctorId: patientData?.assignedDoctorId || user?._id || undefined,
        doctorName: formData.doctorName || user?.name || 'Dermatologist',
        status: 'Completed',
        date: new Date(),
      });

      toast.success(`${activeTemplate.shortTitle} consent saved to patient chart!`);
      const updated = await medicalRecordApi.getByPatient(resolvedPatientId).catch(() => []);
      setSavedConsents((Array.isArray(updated) ? updated : []).filter((r) => r.type === 'Consent'));
      if (onSaved) onSaved();
    } catch (err) {
      console.error('Error saving skin consent:', err);
      toast.error(err?.response?.data?.message || 'Failed to save consent form');
    } finally {
      setSaving(false);
    }
  };

  const loadSavedConsentSnapshot = (record) => {
    try {
      const parsed = typeof record.description === 'string' ? JSON.parse(record.description) : record.description;
      if (!parsed) return;
      setViewingHistoryItem(record);
      if (parsed.formId) setSelectedFormId(parsed.formId);
      setFormData((prev) => ({
        ...prev,
        ...parsed,
      }));
      setSignatureDataUrl(parsed.signatureDataUrl || '');
      setShowSavedHistory(false);
    } catch {
      toast.info('Preview unavailable for this legacy consent record');
    }
  };

  const safetyFlags = [
    { key: 'allergies', label: 'Known Drug / Topical / Lidocaine Allergy' },
    { key: 'isotretinoin', label: 'Oral Isotretinoin in Last 6 Months' },
    { key: 'keloidTendency', label: 'Keloid or Hypertrophic Scar Tendency' },
    { key: 'activeInfection', label: 'Active Cold Sore (Herpes) / Skin Infection' },
    { key: 'pregnancy', label: 'Pregnant or Breastfeeding' },
    { key: 'recentSunburnOrRetinoid', label: 'Recent Sunburn / Retinoid / Exfoliant Use' },
    { key: 'bloodThinners', label: 'Aspirin / Blood Thinners / Vitamin E' },
  ];

  const printableData = viewingHistoryItem
    ? (() => {
        try {
          return {
            ...formData,
            ...(typeof viewingHistoryItem.description === 'string'
              ? JSON.parse(viewingHistoryItem.description)
              : {}),
          };
        } catch {
          return formData;
        }
      })()
    : formData;

  return (
    <>
      <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto no-print">
        <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl w-full max-w-4xl border border-slate-200 dark:border-slate-800 max-h-[92vh] flex flex-col overflow-hidden">
          {/* Header */}
          <div className="bg-slate-900 p-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 shrink-0">
            <div>
              <h4 className="text-base sm:text-lg font-black uppercase tracking-tight flex items-center gap-2">
                <Shield className="w-5 h-5 text-rose-400" /> Dermatology Digital Consent Form
              </h4>
              <p className="text-xs opacity-90 font-semibold mt-0.5">
                {formData.patientName || 'Patient'} • {activeTemplate.shortTitle}
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setShowSavedHistory((prev) => !prev)}
                className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-xs font-bold rounded-xl border border-slate-700 transition-colors cursor-pointer"
              >
                <History className="w-3.5 h-3.5 text-amber-400" />
                <span>Saved ({savedConsents.length})</span>
              </button>
              <select
                value={selectedFormId}
                onChange={(e) => {
                  setViewingHistoryItem(null);
                  setSelectedFormId(e.target.value);
                }}
                className="bg-slate-800 text-white text-xs font-bold px-3 py-2 rounded-xl border border-slate-700 focus:outline-none focus:ring-2 focus:ring-rose-500 cursor-pointer"
              >
                {SKIN_CONSENT_FORMS.map((ft) => (
                  <option key={ft.id} value={ft.id}>
                    {ft.shortTitle}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={onClose}
                className="p-2 hover:bg-white/10 rounded-xl transition-all font-bold cursor-pointer text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>
          </div>

          {/* Template Pills */}
          <div className="bg-slate-100 dark:bg-slate-800/70 px-5 py-2.5 border-b border-slate-200 dark:border-slate-700 flex gap-2 overflow-x-auto no-scrollbar shrink-0">
            {SKIN_CONSENT_FORMS.map((ft) => (
              <button
                key={ft.id}
                type="button"
                onClick={() => {
                  setViewingHistoryItem(null);
                  setSelectedFormId(ft.id);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  selectedFormId === ft.id
                    ? 'bg-rose-600 text-white shadow-sm'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 border border-slate-200 dark:border-slate-700'
                }`}
              >
                {ft.shortTitle}
              </button>
            ))}
          </div>

          {/* Saved History Drawer */}
          {showSavedHistory && (
            <div className="bg-amber-50/70 dark:bg-amber-950/20 border-b border-amber-200 dark:border-amber-800/40 px-5 py-3 max-h-44 overflow-y-auto shrink-0">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-300">
                  Previously Saved Consents
                </span>
                {loadingHistory && <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600" />}
              </div>
              {savedConsents.length === 0 ? (
                <p className="text-xs text-slate-500">No dermatology consents saved yet for this patient.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {savedConsents.map((item) => (
                    <button
                      key={item._id}
                      type="button"
                      onClick={() => loadSavedConsentSnapshot(item)}
                      className="flex items-center justify-between p-2.5 bg-white dark:bg-slate-800 rounded-xl border border-amber-200/70 dark:border-slate-700 hover:border-rose-400 text-left transition-all cursor-pointer"
                    >
                      <div>
                        <p className="text-xs font-bold text-slate-800 dark:text-white">{item.title}</p>
                        <p className="text-[10px] text-slate-500">
                          {item.doctorName || 'Doctor'} • {item.date ? new Date(item.date).toLocaleDateString('en-GB') : ''}
                        </p>
                      </div>
                      <FileText className="w-4 h-4 text-rose-500 shrink-0" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Body */}
          <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
            {viewingHistoryItem && (
              <div className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800 flex items-center justify-between">
                <span>Viewing saved signed consent: {viewingHistoryItem.title}</span>
                <button
                  type="button"
                  onClick={() => setViewingHistoryItem(null)}
                  className="underline text-emerald-700 cursor-pointer"
                >
                  Create New
                </button>
              </div>
            )}

            {/* Patient & Procedure Meta */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
              <div>
                <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">Patient Name</label>
                <input
                  type="text"
                  value={formData.patientName}
                  onChange={(e) => handleFieldChange('patientName', e.target.value)}
                  className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">Age / Gender</label>
                <input
                  type="text"
                  value={`${formData.patientAge || ''}${formData.patientGender ? ` / ${formData.patientGender}` : ''}`}
                  onChange={(e) => {
                    const [age, gender] = e.target.value.split('/').map((s) => s.trim());
                    handleFieldChange('patientAge', age || '');
                    if (gender !== undefined) handleFieldChange('patientGender', gender);
                  }}
                  placeholder="Age / Gender"
                  className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">Treating Doctor</label>
                <input
                  type="text"
                  value={formData.doctorName}
                  onChange={(e) => handleFieldChange('doctorName', e.target.value)}
                  className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">Date</label>
                <DateInput
                  value={formData.consentDate}
                  onChange={(e) => handleFieldChange('consentDate', e.target.value)}
                  className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">Treatment Area / Body Zone</label>
                <input
                  type="text"
                  value={formData.targetArea}
                  onChange={(e) => handleFieldChange('targetArea', e.target.value)}
                  placeholder="e.g. Full Face, Both Cheeks, Scalp Vertex, Underarms"
                  className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">Specific Procedure / Product Planned</label>
                <input
                  type="text"
                  value={formData.procedureDetail}
                  onChange={(e) => handleFieldChange('procedureDetail', e.target.value)}
                  placeholder="e.g. Salicylic 20% Peel / Diode Laser Session 2 / Glabella 20U"
                  className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-white"
                />
              </div>
            </div>

            {/* Medical & Skin Safety Screening */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
              <h5 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Dermatology Safety Screening Checklist (Check if Applicable)
              </h5>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {safetyFlags.map((flag) => (
                  <label
                    key={flag.key}
                    className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                      formData[flag.key]
                        ? 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/30 dark:border-rose-800 dark:text-rose-200'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(formData[flag.key])}
                      onChange={() => toggleCheck(flag.key)}
                      className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                    />
                    <span>{flag.label}</span>
                  </label>
                ))}
              </div>
              {formData.allergies && (
                <input
                  type="text"
                  value={formData.allergiesDetail}
                  onChange={(e) => handleFieldChange('allergiesDetail', e.target.value)}
                  placeholder="Specify allergy details (e.g. Lidocaine, Benzoyl Peroxide, Fragrance)..."
                  className="w-full px-3 py-2 text-xs font-medium rounded-xl border border-rose-200 bg-rose-50/40 text-slate-800"
                />
              )}
            </div>

            {/* Consent Terms */}
            <div className="bg-rose-50/50 dark:bg-rose-950/10 border border-rose-200/70 dark:border-rose-900/40 rounded-2xl p-4 space-y-2.5">
              <h5 className="text-xs font-black uppercase tracking-wider text-rose-900 dark:text-rose-300">
                {activeTemplate.title}
              </h5>
              <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">{activeTemplate.intro}</p>
              <ul className="list-disc pl-5 space-y-1 text-xs text-slate-700 dark:text-slate-300">
                {activeTemplate.risks.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
              <p className="text-[11px] font-bold text-rose-700 dark:text-rose-300 pt-1">
                Pre/Post-Care Key Note: {activeTemplate.prePostCare}
              </p>
            </div>

            {/* Photography Privacy Selector */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center gap-2">
                <Camera className="w-4 h-4 text-indigo-600" />
                <h5 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Clinical Photo Privacy Permission
                </h5>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {Object.entries(PHOTO_PRIVACY_LABELS).map(([key, label]) => (
                  <label
                    key={key}
                    className={`flex items-start gap-2 p-2.5 rounded-xl border text-[11px] font-semibold cursor-pointer ${
                      formData.photoPrivacy === key
                        ? 'bg-indigo-50 border-indigo-300 text-indigo-900 dark:bg-indigo-950/30 dark:border-indigo-700 dark:text-indigo-200'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="photoPrivacy"
                      checked={formData.photoPrivacy === key}
                      onChange={() => handleFieldChange('photoPrivacy', key)}
                      className="mt-0.5 text-indigo-600"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Confirmation & Signature Pad */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.consentConfirmed}
                  onChange={() => toggleCheck('consentConfirmed')}
                  className="rounded text-rose-600"
                />
                <span>Patient confirms all questions were answered and voluntarily consents to this procedure.</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.noGuaranteeConfirmed}
                  onChange={() => toggleCheck('noGuaranteeConfirmed')}
                  className="rounded text-rose-600"
                />
                <span>Patient understands medical/aesthetic results vary individually and cannot be guaranteed 100%.</span>
              </label>

              <div className="pt-2">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                    Patient / Guardian Digital Signature
                  </span>
                  <button
                    type="button"
                    onClick={clearSignature}
                    className="flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> Clear Signature
                  </button>
                </div>
                <div className="bg-slate-50 border-2 border-dashed border-slate-300 rounded-xl overflow-hidden touch-none">
                  {viewingHistoryItem && signatureDataUrl ? (
                    <img src={signatureDataUrl} alt="Saved signature" className="h-28 w-full object-contain bg-white" />
                  ) : (
                    <canvas
                      ref={canvasRef}
                      width={640}
                      height={140}
                      onMouseDown={startDraw}
                      onMouseMove={moveDraw}
                      onMouseUp={endDraw}
                      onMouseLeave={endDraw}
                      onTouchStart={startDraw}
                      onTouchMove={moveDraw}
                      onTouchEnd={endDraw}
                      className="w-full h-28 bg-white cursor-crosshair"
                    />
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="p-4 sm:p-5 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-3 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 rounded-xl transition-colors cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-5 py-2.5 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold flex items-center gap-2 transition-colors shadow-sm cursor-pointer"
            >
              <Printer className="w-4 h-4" /> Print Form
            </button>
            <button
              type="button"
              onClick={handleSaveConsent}
              disabled={saving}
              className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold flex items-center gap-2 transition-colors shadow-md disabled:opacity-50 cursor-pointer"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Save Signed Consent</span>
            </button>
          </div>
        </div>
      </div>

      {/* PRINT-ONLY PORTAL */}
      {createPortal(
        <div className="print-only w-full max-w-full text-black bg-white font-sans p-6" style={{ boxSizing: 'border-box' }}>
          <div className="border-b-2 border-slate-900 pb-3 mb-4 flex justify-between items-center">
            <div>
              <h1 className="text-lg font-black uppercase tracking-tight">{printableData.clinicName}</h1>
              {printableData.clinicAddress && <p className="text-xs text-slate-600">{printableData.clinicAddress}</p>}
              {printableData.clinicPhone && <p className="text-xs text-slate-600">Tel: {printableData.clinicPhone}</p>}
            </div>
            <div className="text-right">
              <div className="text-xs font-black uppercase tracking-widest text-rose-700">Informed Consent Form</div>
              <div className="text-xs font-bold mt-0.5">{activeTemplate.title}</div>
              <div className="text-xs text-slate-500">Date: {printableData.consentDate}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs border border-slate-300 rounded-lg p-3 mb-4 bg-slate-50">
            <div><strong>Patient Name:</strong> {printableData.patientName || '-'}</div>
            <div><strong>Age / Gender:</strong> {printableData.patientAge || '-'} / {printableData.patientGender || '-'}</div>
            <div><strong>Contact:</strong> {printableData.patientContact || '-'}</div>
            <div><strong>Dermatologist:</strong> {printableData.doctorName || '-'}</div>
            <div><strong>Target Area:</strong> {printableData.targetArea || '-'}</div>
            <div><strong>Planned Procedure:</strong> {printableData.procedureDetail || '-'}</div>
          </div>

          <div className="mb-4 text-xs">
            <h2 className="font-bold uppercase tracking-wider mb-1.5 border-b border-slate-300 pb-1">Medical &amp; Skin Safety Declaration</h2>
            <div className="grid grid-cols-2 gap-1.5">
              {safetyFlags.map((flag) => (
                <div key={flag.key} className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 inline shrink-0" />
                  <span>{flag.label}: <strong>{printableData[flag.key] ? 'YES' : 'NO'}</strong></span>
                </div>
              ))}
            </div>
            {printableData.allergies && printableData.allergiesDetail && (
              <p className="mt-1.5"><strong>Allergy Note:</strong> {printableData.allergiesDetail}</p>
            )}
          </div>

          <div className="mb-4 text-xs space-y-2 border border-slate-300 rounded-lg p-3">
            <p>{activeTemplate.intro}</p>
            <ul className="list-disc pl-5 space-y-1">
              {activeTemplate.risks.map((r, i) => <li key={i}>{r}</li>)}
            </ul>
            <p><strong>Pre/Post-Care Advice:</strong> {activeTemplate.prePostCare}</p>
          </div>

          <div className="mb-6 text-xs border border-slate-300 rounded-lg p-3">
            <strong>Clinical Photography Permission:</strong> {PHOTO_PRIVACY_LABELS[printableData.photoPrivacy]}
          </div>

          <div className="grid grid-cols-2 gap-8 pt-4 text-xs">
            <div>
              {signatureDataUrl ? (
                <img src={signatureDataUrl} alt="Patient signature" className="h-16 object-contain border-b border-slate-900 mb-1" />
              ) : (
                <div className="h-14 border-b border-slate-900 mb-1" />
              )}
              <div className="font-bold">Patient / Guardian Signature &amp; Date</div>
            </div>
            <div>
              <div className="h-16 border-b border-slate-900 mb-1" />
              <div className="font-bold">Dermatologist Signature ({printableData.doctorName || 'Doctor'})</div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};

export default SkinConsentFormModal;
