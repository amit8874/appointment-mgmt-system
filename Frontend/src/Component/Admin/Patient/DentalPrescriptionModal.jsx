import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  X, 
  Save, 
  Printer, 
  Calendar, 
  User, 
  Clock, 
  Plus, 
  Trash2, 
  Check, 
  ClipboardCheck, 
  Smile, 
  Sparkles, 
  AlertCircle,
  FileText,
  RotateCcw,
  CheckCircle2,
  ChevronDown,
  Activity,
  Star,
  Receipt,
  Calculator,
  CreditCard
} from 'lucide-react';
import { toast } from 'react-toastify';
import { format, addDays } from 'date-fns';
import { useAuth } from '../../../context/AuthContext';
import { medicalRecordApi, appointmentApi, patientApi, centralDoctorApi, dentistApi } from '../../../services/api';
import {
  getUpperArchTeeth,
  getLowerArchTeeth,
  getToothDisplayName,
  getToothLabel,
  STANDARD_DENTAL_PROCEDURES,
  mergeServiceSuggestions,
  getDeterministicServiceColor,
} from './dentalUtils';
import DentalMedicineAutocomplete, { CLINIC_PAD_MEDICINES, saveDoctorCustomMedicine } from './DentalMedicineAutocomplete';
import RealisticDentalOdontogram from './RealisticDentalOdontogram';
import ServiceSuggestionInput from '../../../components/Shared/ServiceSuggestionInput';
import DateInput from '../../../components/common/DateInput';

// Common dental medicines presets
const COMMON_DENTAL_MEDS = [
  { name: 'Amoxicillin 500mg', form: 'Cap', dose: '1 Cap', frequency: '1-0-1', duration: '5 days', instructions: 'After Food' },
  { name: 'Augmentin 625mg', form: 'Tab', dose: '1 Tab', frequency: '1-0-1', duration: '5 days', instructions: 'After Food' },
  { name: 'Metrogyl 400mg', form: 'Tab', dose: '1 Tab', frequency: '1-0-1', duration: '5 days', instructions: 'After Food' },
  { name: 'Zerodol-SP', form: 'Tab', dose: '1 Tab', frequency: '1-0-1', duration: '3 days', instructions: 'After Food' },
  { name: 'Ketorolac DT 10mg', form: 'Tab', dose: '1 Tab', frequency: 'SOS', duration: '3 days', instructions: 'Dissolve in water, after food' },
  { name: 'Pan-D', form: 'Cap', dose: '1 Cap', frequency: '1-0-0', duration: '5 days', instructions: 'Before Food (Empty Stomach)' },
  { name: 'Chlorhexidine 0.2% Mouthwash', form: 'Mouthwash', dose: '10 ml', frequency: '1-0-1', duration: '7 days', instructions: 'Rinse for 1 min, do not eat/drink for 30 mins' },
  { name: 'Choline Salicylate Gel', form: 'Gel', dose: 'Pea-size', frequency: '1-1-1', duration: '5 days', instructions: 'Apply locally over ulcer/painful area' }
];

// Helper to format date in Day/Month/Year (DD/MM/YYYY)
const formatDateDMY = (dateVal) => {
  if (!dateVal) return '';
  try {
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return String(dateVal);
    return format(d, 'dd/MM/yyyy');
  } catch (e) {
    return String(dateVal);
  }
};

const DentalPrescriptionModal = ({
  isOpen,
  onClose,
  patient,
  onSaveSuccess,
  editData = null,
  onSwitchToGeneral = null,
  onPrintDirect = null
}) => {
  const { user } = useAuth();
  const [isSaving, setIsSaving] = useState(false);

  // Section 1: Patient Information
  const [patientName, setPatientName] = useState('');
  const [patientIdDisplay, setPatientIdDisplay] = useState('');
  const [ageSex, setAgeSex] = useState('');
  const [examinationDate, setExaminationDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));

  // Section 2: Chief Complaint, History & K/C/O
  const [chiefComplaint, setChiefComplaint] = useState('');
  const [duration, setDuration] = useState('');
  const [medicalHistory, setMedicalHistory] = useState('');
  const [dentalHistory, setDentalHistory] = useState('');
  const [medicalDentalHistory, setMedicalDentalHistory] = useState('');
  const [kcoMedication, setKcoMedication] = useState('');

  // Section 3: Oral Examination findings (Text Bar + Recommendations)
  const [oralExamText, setOralExamText] = useState('');

  // Section 4: Interactive Tooth Selection (Odontogram with Multi-Teeth & Procedure Prompts)
  const [selectedTeeth, setSelectedTeeth] = useState([]); // array of { toothId, procedure, condition, notes }
  const [activeSelectedTeethIds, setActiveSelectedTeethIds] = useState([]); // tooth IDs currently clicked/selected
  const [toothProcedureText, setToothProcedureText] = useState('Full mouth cleaning');
  const [toothProcedureNotes, setToothProcedureNotes] = useState('');

  // Section 5: Diagnosis and Treatment Plan
  const [diagnosis, setDiagnosis] = useState('');
  const [treatmentPlanned, setTreatmentPlanned] = useState('');
  const [treatmentPerformedToday, setTreatmentPerformedToday] = useState('');

  // Section 6: Prescription and Follow-up
  const [medications, setMedications] = useState([
    { name: '', form: 'Tab', dose: '1 Tab', when: 'After Food', frequency: '', duration: '5 days', instructions: '' }
  ]);
  const [advice, setAdvice] = useState('');
  const [nextAppointmentDate, setNextAppointmentDate] = useState('');
  const [nextAppointmentNotes, setNextAppointmentNotes] = useState('');
  const [customFooterText, setCustomFooterText] = useState('');

  // Section 7: Treatment Charges & Payment Summary (Printable on Prescription)
  const [includeFeeTable, setIncludeFeeTable] = useState(true);
  const [isBlankFeeTable, setIsBlankFeeTable] = useState(false);
  const [consultationFees, setConsultationFees] = useState('');
  const [xrayFees, setXrayFees] = useState('');
  const [xrayRequiredType, setXrayRequiredType] = useState('if-required'); // 'if-required' | 'required'
  const [procedureName, setProcedureName] = useState('');
  const [procedureFees, setProcedureFees] = useState('');
  const [discount, setDiscount] = useState('');
  const [discountType, setDiscountType] = useState('fixed'); // 'fixed' | 'percentage'
  const [totalAmount, setTotalAmount] = useState('');
  const [amountPaid, setAmountPaid] = useState('');
  const [amountDue, setAmountDue] = useState('');
  const [patientTreatmentsList, setPatientTreatmentsList] = useState([]);
  const [customProcedures, setCustomProcedures] = useState([]);

  const fetchCustomProcedures = () => {
    dentistApi.getCustomProcedures()
      .then((res) => setCustomProcedures(Array.isArray(res) ? res : []))
      .catch((err) => console.warn('Could not fetch global/org services in dental prescription:', err));
  };

  const mergedServices = React.useMemo(
    () => mergeServiceSuggestions(STANDARD_DENTAL_PROCEDURES, customProcedures),
    [customProcedures]
  );

  // Fetch patient's existing dental treatments & shared services catalog
  useEffect(() => {
    if (!isOpen) return;
    fetchCustomProcedures();
    window.addEventListener('clinicServicesUpdated', fetchCustomProcedures);
    const pId = patient?._id || patient?.patientId || patient?.id;
    if (pId) {
      dentistApi.getPatientTreatments(pId)
        .then(res => {
          if (Array.isArray(res)) setPatientTreatmentsList(res);
        })
        .catch(err => {
          console.warn("Could not fetch patient treatments for prescription fee suggestions:", err);
        });
    }
    return () => window.removeEventListener('clinicServicesUpdated', fetchCustomProcedures);
  }, [patient, isOpen]);

  // Recalculate totals helper
  const recalculateTotals = (cVal, xVal, pVal, dVal, dType, paidVal) => {
    const c = parseFloat(cVal) || 0;
    const x = parseFloat(xVal) || 0;
    const p = parseFloat(pVal) || 0;
    const d = parseFloat(dVal) || 0;
    const type = dType || discountType;
    const hasAny = cVal !== '' || xVal !== '' || pVal !== '' || dVal !== '';

    if (!hasAny) {
      setTotalAmount('');
      setAmountDue('');
      return;
    }

    const sub = c + x + p;
    let discAmt = 0;
    if (d > 0) {
      discAmt = type === 'percentage' ? (sub * d) / 100 : d;
    }
    const tot = Math.max(0, sub - discAmt);
    const totStr = Number.isInteger(tot) ? tot.toString() : tot.toFixed(2);
    setTotalAmount(tot > 0 ? totStr : '0');

    if (paidVal !== '') {
      const paid = parseFloat(paidVal) || 0;
      const due = Math.max(0, tot - paid);
      setAmountDue(Number.isInteger(due) ? due.toString() : due.toFixed(2));
    } else {
      setAmountDue(tot > 0 ? totStr : '0');
    }
  };

  const handleConsultationChange = (val) => {
    setConsultationFees(val);
    recalculateTotals(val, xrayFees, procedureFees, discount, discountType, amountPaid);
  };

  const handleXrayChange = (val) => {
    setXrayFees(val);
    recalculateTotals(consultationFees, val, procedureFees, discount, discountType, amountPaid);
  };

  const handleProcedureFeeChange = (val) => {
    setProcedureFees(val);
    recalculateTotals(consultationFees, xrayFees, val, discount, discountType, amountPaid);
  };

  const handleDiscountChange = (val) => {
    setDiscount(val);
    recalculateTotals(consultationFees, xrayFees, procedureFees, val, discountType, amountPaid);
  };

  const handleDiscountTypeChange = (type) => {
    setDiscountType(type);
    recalculateTotals(consultationFees, xrayFees, procedureFees, discount, type, amountPaid);
  };

  const handleAmountPaidChange = (val) => {
    setAmountPaid(val);
    const tot = parseFloat(totalAmount) || 0;
    if (val === '') {
      setAmountDue(totalAmount);
    } else {
      const paid = parseFloat(val) || 0;
      setAmountDue(Math.max(0, tot - paid).toString());
    }
  };

  const handleTotalAmountChange = (val) => {
    setTotalAmount(val);
    const tot = parseFloat(val) || 0;
    const paid = parseFloat(amountPaid) || 0;
    setAmountDue(Math.max(0, tot - paid).toString());
  };

  const handleSelectProcedureRecommendation = (pName, fee) => {
    if (pName) {
      setProcedureName(prev => {
        if (!prev) return pName;
        if (prev.toLowerCase().includes(pName.toLowerCase())) return prev;
        return `${prev}, ${pName}`;
      });
    }
    if (fee !== undefined && fee !== null && fee !== '') {
      const currentProcFee = parseFloat(procedureFees) || 0;
      const newProcFee = currentProcFee > 0 ? (currentProcFee + parseFloat(fee)) : parseFloat(fee);
      const strFee = newProcFee.toString();
      setProcedureFees(strFee);
      recalculateTotals(consultationFees, xrayFees, strFee, discount, discountType, amountPaid);
    }
  };

  // Prepopulate patient information on load
  useEffect(() => {
    if (patient) {
      setPatientName(patient.fullName || `${patient.firstName || ''} ${patient.lastName || ''}`.trim() || '');
      setPatientIdDisplay(patient.patientId || patient._id || 'From Oviaan');
      const age = patient.age ? `${patient.age} Y` : '';
      const gender = patient.gender || patient.sex || '';
      setAgeSex([age, gender].filter(Boolean).join(' / '));
    }
  }, [patient]);

  // Load existing editData if editing
  useEffect(() => {
    if (editData) {
      try {
        let parsed = null;
        if (typeof editData.description === 'string' && editData.description.trim().startsWith('{')) {
          parsed = JSON.parse(editData.description);
        } else if (typeof editData.notes === 'string' && editData.notes.trim().startsWith('{')) {
          parsed = JSON.parse(editData.notes);
        } else if (editData.parsedData) {
          parsed = editData.parsedData;
        }

        if (parsed) {
          if (parsed.chiefComplaint) setChiefComplaint(parsed.chiefComplaint);
          else if (parsed.complaints?.length) {
            setChiefComplaint(parsed.complaints.map(c => typeof c === 'string' ? c : c.name).join(', '));
            if (parsed.complaints[0]?.duration) setDuration(parsed.complaints[0].duration);
          }
          if (parsed.complaintDuration) setDuration(parsed.complaintDuration);
          if (parsed.duration) setDuration(parsed.duration);
          if (parsed.medicalHistory) setMedicalHistory(parsed.medicalHistory);
          if (parsed.dentalHistory) setDentalHistory(parsed.dentalHistory);
          if (parsed.medicalDentalHistory) {
            setMedicalDentalHistory(parsed.medicalDentalHistory);
            if (!parsed.dentalHistory && !parsed.medicalHistory) {
              setDentalHistory(parsed.medicalDentalHistory);
            }
          }
          if (parsed.kcoMedication) setKcoMedication(parsed.kcoMedication);
          else if (parsed.kco) setKcoMedication(parsed.kco);
          if (parsed.oralExamination) {
            if (typeof parsed.oralExamination === 'string') {
              setOralExamText(parsed.oralExamination);
            } else if (typeof parsed.oralExamination === 'object') {
              const items = [];
              Object.entries(parsed.oralExamination).forEach(([k, v]) => {
                if (v && (v.active || typeof v === 'string')) {
                  const label = k === 'stains' ? 'Stains' : k === 'calculus' ? 'Calculus' : k === 'decayedTeeth' ? 'Decayed teeth' : k === 'grosslyDecayedTeeth' ? 'Grossly decayed teeth' : k === 'mobileTeeth' ? 'Mobile teeth' : k === 'top' ? 'Tenderness on percussion (TOP)' : k;
                  const sev = v.severity ? ` (${v.severity})` : '';
                  const notes = v.notes ? `: ${v.notes}` : '';
                  items.push(`${label}${sev}${notes}`);
                }
              });
              setOralExamText(items.join(', '));
            }
          }
          if (parsed.selectedTeeth) setSelectedTeeth(parsed.selectedTeeth);
          if (parsed.diagnosis?.length) {
            setDiagnosis(parsed.diagnosis.map(d => typeof d === 'string' ? d : d.name).join(', '));
          } else if (typeof parsed.diagnosis === 'string') {
            setDiagnosis(parsed.diagnosis);
          }
          if (parsed.treatmentPlanned) setTreatmentPlanned(parsed.treatmentPlanned);
          else if (parsed.treatmentPlans?.length) {
            setTreatmentPlanned(parsed.treatmentPlans.map(t => typeof t === 'string' ? t : (t.procedure || t.name)).join(', '));
          } else if (parsed.dentalTreatments?.length) {
            setTreatmentPlanned(parsed.dentalTreatments.map(t => typeof t === 'string' ? t : (t.procedure || t.name)).join(', '));
          }
          if (parsed.treatmentPerformedToday) setTreatmentPerformedToday(parsed.treatmentPerformedToday);
          if (parsed.medications?.length) setMedications(parsed.medications);
          if (parsed.advice) setAdvice(parsed.advice);
          if (parsed.nextAppointmentDate) setNextAppointmentDate(parsed.nextAppointmentDate);
          if (parsed.nextAppointmentNotes || parsed.doctorNotes || parsed.notes) {
            setNextAppointmentNotes(parsed.nextAppointmentNotes || parsed.doctorNotes || (typeof parsed.notes === 'string' && !parsed.notes.startsWith('{') ? parsed.notes : ''));
          }
          if (parsed.examinationDate) setExaminationDate(parsed.examinationDate);
          if (parsed.footerSubText || parsed.additionalFooterNote || parsed.customFooterText) {
            setCustomFooterText(parsed.footerSubText || parsed.additionalFooterNote || parsed.customFooterText);
          }
          if (parsed.feeDetails) {
            if (typeof parsed.feeDetails.includeFeeTable === 'boolean') {
              setIncludeFeeTable(parsed.feeDetails.includeFeeTable);
            }
            if (typeof parsed.feeDetails.isBlank === 'boolean') {
              setIsBlankFeeTable(parsed.feeDetails.isBlank);
            }
            if (parsed.feeDetails.consultationFees !== undefined) setConsultationFees(String(parsed.feeDetails.consultationFees));
            if (parsed.feeDetails.xrayFees !== undefined) setXrayFees(String(parsed.feeDetails.xrayFees));
            if (parsed.feeDetails.xrayRequiredType) setXrayRequiredType(parsed.feeDetails.xrayRequiredType);
            if (parsed.feeDetails.procedureName !== undefined) setProcedureName(String(parsed.feeDetails.procedureName));
            if (parsed.feeDetails.procedureFees !== undefined) setProcedureFees(String(parsed.feeDetails.procedureFees));
            if (parsed.feeDetails.discount !== undefined) setDiscount(String(parsed.feeDetails.discount));
            if (parsed.feeDetails.discountType) setDiscountType(parsed.feeDetails.discountType);
            if (parsed.feeDetails.totalAmount !== undefined) setTotalAmount(String(parsed.feeDetails.totalAmount));
            if (parsed.feeDetails.amountPaid !== undefined) setAmountPaid(String(parsed.feeDetails.amountPaid));
            if (parsed.feeDetails.amountDue !== undefined) setAmountDue(String(parsed.feeDetails.amountDue));
          }
        }
      } catch (e) {
        console.warn("Could not parse prescription edit data:", e);
      }
    }
  }, [editData]);

  // Tooth Click in Odontogram (Multi-Tooth Selection & Multi-Procedure Support)
  const handleToothClick = (toothId) => {
    const sId = String(toothId);
    setActiveSelectedTeethIds(prev => {
      const exists = prev.includes(sId);
      return exists ? prev.filter(id => id !== sId) : [...prev, sId];
    });
  };

  const handleSelectAllTeeth = () => {
    const all32 = [
      '18','17','16','15','14','13','12','11',
      '21','22','23','24','25','26','27','28',
      '48','47','46','45','44','43','42','41',
      '31','32','33','34','35','36','37','38'
    ];
    setActiveSelectedTeethIds(all32);
    setToothProcedureText('Full mouth cleaning');
  };

  const handleSelectUpperArch = () => {
    const upper = ['18','17','16','15','14','13','12','11','21','22','23','24','25','26','27','28'];
    setActiveSelectedTeethIds(upper);
  };

  const handleSelectLowerArch = () => {
    const lower = ['48','47','46','45','44','43','42','41','31','32','33','34','35','36','37','38'];
    setActiveSelectedTeethIds(lower);
  };

  const handleClearTeethSelection = () => {
    setActiveSelectedTeethIds([]);
  };

  const handleSaveTeethProcedure = () => {
    if (!activeSelectedTeethIds.length) return;
    const procedure = (toothProcedureText || 'Full mouth cleaning').trim();
    const notes = (toothProcedureNotes || '').trim();

    const existingKeys = new Set(
      selectedTeeth.map(t =>
        `${String(t.toothId)}:::${String(t.procedure || t.condition || '').trim().toLowerCase()}:::${String(t.notes || '').trim().toLowerCase()}`
      )
    );

    const newlyAdded = [];
    activeSelectedTeethIds.forEach(id => {
      const sId = String(id);
      const key = `${sId}:::${procedure.toLowerCase()}:::${notes.toLowerCase()}`;
      if (!existingKeys.has(key)) {
        existingKeys.add(key);
        newlyAdded.push({
          toothId: sId,
          procedure,
          condition: procedure,
          notes
        });
      }
    });

    if (newlyAdded.length === 0) {
      toast.info('This service is already added for the selected tooth/teeth');
    } else {
      setSelectedTeeth(prev => [...prev, ...newlyAdded]);
    }
    setActiveSelectedTeethIds([]);
    setToothProcedureText('');
    setToothProcedureNotes('');
  };

  const handleRemoveTeethGroup = (teethIdsToRemove, targetProc, targetRawNotes = '') => {
    const removeSet = new Set((Array.isArray(teethIdsToRemove) ? teethIdsToRemove : [teethIdsToRemove]).map(String));
    if (!targetProc) {
      setSelectedTeeth(prev => prev.filter(t => !removeSet.has(String(t.toothId))));
      return;
    }
    const normProc = String(targetProc).trim().toLowerCase();
    const normNotes = String(targetRawNotes || '').trim().toLowerCase();
    setSelectedTeeth(prev =>
      prev.filter(t => {
        const tId = String(t.toothId);
        if (!removeSet.has(tId)) return true;
        const tProc = String(t.procedure || t.condition || 'Procedure').trim().toLowerCase();
        const tNotes = String(t.notes || '').trim().toLowerCase();
        return !(tProc === normProc && tNotes === normNotes);
      })
    );
  };

  // Medicine table handlers
  const handleAddMedicationRow = () => {
    setMedications(prev => [
      ...prev,
      { name: '', form: 'Tab', dose: '1 Tab', when: 'After Food', frequency: '', duration: '5 days', instructions: '' }
    ]);
  };

  const handleMedicationChange = (index, field, value) => {
    setMedications(prev => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      return copy;
    });
  };

  const handleSelectMedicationItem = (index, item) => {
    if (!item) return;

    // Map form to valid select options
    let formVal = item.form || item.type || 'Tab';
    const fLower = formVal.toLowerCase();
    if (fLower.includes('cap')) formVal = 'Cap';
    else if (fLower.includes('gel') || fLower.includes('paint') || fLower.includes('cream')) formVal = 'Gel';
    else if (fLower.includes('mouth') || fLower.includes('rinse') || fLower.includes('liquid') || fLower.includes('gargle')) formVal = 'Mouthwash';
    else if (fLower.includes('syr')) formVal = 'Syr';
    else if (fLower.includes('inj')) formVal = 'Inj';
    else if (fLower.includes('other') || fLower.includes('brush') || fLower.includes('paste')) formVal = 'Other';
    else formVal = 'Tab';

    setMedications(prev => {
      const copy = [...prev];
      copy[index] = {
        ...copy[index],
        name: item.name || '',
        form: formVal,
        dose: item.dose || (formVal === 'Cap' ? '1 Cap' : formVal === 'Gel' ? 'Few drops' : formVal === 'Mouthwash' ? '10 ml' : '1 Tab'),
        frequency: '',
        when: item.when || 'After Food',
        duration: item.duration || '5 days',
        instructions: item.instructions || item.composition || item.genericName || ''
      };
      return copy;
    });
  };

  const handleRemoveMedication = (index) => {
    setMedications(prev => prev.filter((_, i) => i !== index));
  };

  const handleQuickAddPreset = (med) => {
    setMedications(prev => {
      // If the first row is completely empty, replace it
      if (prev.length === 1 && !prev[0].name.trim()) {
        return [med];
      }
      return [...prev, med];
    });
  };

  // SAVE PRESCRIPTION RECORD
  const handleSaveRecord = async (triggerPrint = false) => {
    if (!patient?._id) {
      toast.error("Invalid patient reference");
      return;
    }

    const docId = patient?.assignedDoctorId || user?._id || user?.id || null;
    const docName = patient?.assignedDoctor || user?.name || user?.fullName || '';

    setIsSaving(true);
    try {
      const activeMeds = medications.filter(m => m.name && m.name.trim() !== '');

      // Auto-save any custom medicine written by doctor so it shows in suggestions next time
      try {
        activeMeds.forEach(m => {
          if (m.name && m.name.trim()) {
            saveDoctorCustomMedicine(m, docId || 'default');
          }
        });
      } catch (e) {
        console.warn("Could not auto-save doctor custom medicine:", e);
      }

      // Auto-save any custom dental services/procedures globally & update org price
      try {
        const servicesToSync = [];
        if (procedureName && procedureName.trim()) {
          const parsedProcFee = parseFloat(procedureFees);
          servicesToSync.push({
            name: procedureName.trim(),
            defaultCost: !isNaN(parsedProcFee) && parsedProcFee > 0 ? parsedProcFee : undefined,
          });
        }
        (selectedTeeth || []).forEach((t) => {
          const proc = String(t?.procedure || t?.condition || '').trim();
          if (proc) {
            servicesToSync.push({ name: proc });
          }
        });
        if (servicesToSync.length > 0) {
          dentistApi.syncCustomProceduresBulk(servicesToSync)
            .then(() => fetchCustomProcedures())
            .catch((syncErr) => console.warn('Could not sync dental services from prescription:', syncErr));
        }
      } catch (e) {
        console.warn('Could not queue dental services sync:', e);
      }

      const subtotalForDiscount = (parseFloat(consultationFees) || 0) + (parseFloat(xrayFees) || 0) + (parseFloat(procedureFees) || 0);
      const calculatedDiscountAmount = discountType === 'percentage'
        ? Math.round(((subtotalForDiscount * (parseFloat(discount) || 0)) / 100) * 100) / 100
        : (parseFloat(discount) || 0);

      const detailedData = {
        isDental: true,
        patientName,
        patientId: patientIdDisplay,
        ageSex,
        examinationDate,
        chiefComplaint,
        complaintDuration: duration,
        complaints: chiefComplaint ? [{ name: chiefComplaint, duration }] : [],
        medicalHistory: medicalHistory.trim() || undefined,
        dentalHistory: dentalHistory.trim() || medicalDentalHistory.trim() || undefined,
        medicalDentalHistory: (dentalHistory.trim() || medicalDentalHistory.trim() || medicalHistory.trim()) || undefined,
        kcoMedication: kcoMedication.trim(),
        kco: kcoMedication.trim(),
        oralExamination: oralExamText.trim(),
        selectedTeeth,
        diagnosis: diagnosis ? [{ name: diagnosis }] : [],
        treatmentPlanned,
        treatmentPerformedToday,
        treatmentPlans: treatmentPlanned ? [{ name: treatmentPlanned }] : [],
        dentalTreatments: treatmentPlanned ? [{ name: treatmentPlanned }] : [],
        medications: activeMeds,
        advice,
        nextAppointmentDate,
        nextAppointmentNotes: nextAppointmentNotes.trim() || undefined,
        doctorNotes: nextAppointmentNotes.trim() || undefined,
        notes: nextAppointmentNotes.trim() || undefined,
        followUpDate: nextAppointmentDate,
        footerSubText: customFooterText.trim() || undefined,
        additionalFooterNote: customFooterText.trim() || undefined,
        customFooterText: customFooterText.trim() || undefined,
        feeDetails: {
          includeFeeTable,
          xrayRequiredType,
          consultationFees: consultationFees.trim(),
          xrayFees: xrayFees.trim(),
          procedureName: procedureName.trim(),
          procedureFees: procedureFees.trim(),
          discount: discount.trim(),
          discountType,
          discountAmount: calculatedDiscountAmount ? calculatedDiscountAmount.toString() : '0',
          totalAmount: totalAmount.trim(),
          amountPaid: amountPaid.trim(),
          amountDue: amountDue.trim(),
          isBlank: isBlankFeeTable
        }
      };

      const recordData = {
        patientId: patient._id,
        organizationId: user?.organizationId || user?.organization?._id,
        type: 'Prescription',
        title: `Dental Examination & Prescription - ${examinationDate || format(new Date(), 'dd/MM/yyyy')}`,
        description: JSON.stringify(detailedData),
        doctorId: docId,
        doctorName: docName,
        status: 'Completed',
        date: examinationDate ? new Date(examinationDate) : new Date()
      };

      let savedRecord = null;
      if (editData && editData.id) {
        if (editData.type === 'Visit Note') {
          savedRecord = await appointmentApi.updateNotes(editData.id, recordData.description);
          toast.success("Dental visit note updated!");
        } else {
          savedRecord = await medicalRecordApi.update(editData.id, recordData);
          toast.success("Dental prescription updated!");
        }
      } else {
        savedRecord = await medicalRecordApi.create(recordData);
        toast.success("Dental examination record saved successfully!");
      }

      if (onSaveSuccess) onSaveSuccess();

      if (triggerPrint && onPrintDirect) {
        let doctorObj = null;
        if (docId) {
          try {
            doctorObj = await centralDoctorApi.getById(docId);
          } catch (e) {
            console.warn("Could not fetch doctor info in modal:", e);
          }
        }
        if (!doctorObj && (user?._id === docId || user?.id === docId || !docId)) {
          doctorObj = user;
        }

        const prescriptionPayload = {
          ...recordData,
          _id: savedRecord?._id || editData?.id,
          id: savedRecord?._id || editData?.id,
          notes: recordData.description,
          description: recordData.description,
          parsedNotes: detailedData,
          doctor: doctorObj || user,
          doctorId: docId,
          doctorName: doctorObj?.name || docName,
          qualification: doctorObj?.qualification || user?.qualification || '',
          specialty: doctorObj?.specialization || doctorObj?.specialty || user?.specialization || '',
          doctorQualification: doctorObj?.qualification || user?.qualification || '',
          doctorSpecialization: doctorObj?.specialization || doctorObj?.specialty || user?.specialization || '',
          doctorSignature: doctorObj?.doctorSignature || user?.doctorSignature,
          doctorStamp: doctorObj?.doctorStamp || user?.doctorStamp,
          registrationNumber: doctorObj?.registrationNumber || doctorObj?.licenseNumber || user?.registrationNumber,
          date: examinationDate ? new Date(examinationDate) : new Date(),
          ...detailedData
        };

        await onPrintDirect(prescriptionPayload);
      }

      onClose();
    } catch (err) {
      console.error("Save Dental Record Error:", err);
      toast.error("Failed to save dental record.");
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[9999] flex flex-col p-0 bg-black/50 backdrop-blur-sm overflow-hidden">
        {/* Main Dialog Window - Pure White Background & Dark Black Text */}
        <motion.div
          initial={{ opacity: 0, scale: 0.99 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.99 }}
          transition={{ duration: 0.2 }}
          className="bg-white w-full h-full text-black shadow-2xl overflow-hidden flex flex-col rounded-none border-0"
        >
          {/* Top Header Bar */}
          <div className="px-6 py-4 sm:px-8 sm:py-4 border-b border-slate-300 bg-white flex items-center justify-between gap-4 sticky top-0 z-30 shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-slate-100 border border-slate-300 text-black flex items-center justify-center">
                <ClipboardCheck size={20} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base sm:text-lg font-black tracking-tight text-black flex items-center gap-2">
                    Oviaan — Dental Examination
                  </h2>
                  <span className="text-[10px] font-black uppercase tracking-wider bg-black text-white px-2.5 py-0.5 rounded-full">
                    Dental EMR
                  </span>
                </div>
                <p className="text-xs text-black font-bold mt-0.5">Suggested digital form layout</p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {onSwitchToGeneral && (
                <button
                  type="button"
                  onClick={onSwitchToGeneral}
                  className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-400 hover:border-black bg-white text-black hover:bg-slate-100 text-xs font-bold transition-all cursor-pointer"
                  title="Switch back to standard multi-specialty prescription modal"
                >
                  <RotateCcw size={13} />
                  <span>General Form</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="w-9 h-9 rounded-2xl bg-white hover:bg-slate-100 border border-slate-400 text-black flex items-center justify-center transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Form Scrollable Content */}
          <div className="flex-1 p-5 sm:p-8 lg:p-10 space-y-8 overflow-y-auto custom-scrollbar w-full bg-white text-black">
            {/* ============================================================== */}
            {/* 1. PATIENT INFORMATION */}
            {/* ============================================================== */}
            <div className="space-y-4">
              <h3 className="text-sm font-black text-black tracking-wide uppercase flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-black text-white flex items-center justify-center text-xs">1</span>
                Patient information
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-black mb-1.5">Patient name</label>
                  <input
                    type="text"
                    value={patientName}
                    onChange={(e) => setPatientName(e.target.value)}
                    placeholder="Enter patient name"
                    className="w-full bg-white border border-slate-400 focus:border-black rounded-xl px-3.5 py-2.5 text-sm font-bold text-black placeholder:text-neutral-600 outline-none transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-black mb-1.5">Patient ID</label>
                  <input
                    type="text"
                    value={patientIdDisplay}
                    onChange={(e) => setPatientIdDisplay(e.target.value)}
                    placeholder="From Oviaan"
                    className="w-full bg-white border border-slate-400 focus:border-black rounded-xl px-3.5 py-2.5 text-sm font-bold text-black placeholder:text-neutral-600 outline-none transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-black mb-1.5">Age / Sex</label>
                  <input
                    type="text"
                    value={ageSex}
                    onChange={(e) => setAgeSex(e.target.value)}
                    placeholder="Enter details"
                    className="w-full bg-white border border-slate-400 focus:border-black rounded-xl px-3.5 py-2.5 text-sm font-bold text-black placeholder:text-neutral-600 outline-none transition-colors"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-black">Examination date</label>
                    {examinationDate && (
                      <span className="text-[11px] font-bold text-black bg-slate-100 border border-slate-400 px-2 py-0.5 rounded-md">
                        {formatDateDMY(examinationDate)}
                      </span>
                    )}
                  </div>
                  <DateInput
                    value={examinationDate}
                    onChange={(e) => setExaminationDate(e.target.value)}
                    className="w-full bg-white border border-slate-400 focus:border-black rounded-xl px-3.5 py-2.5 text-sm font-bold text-black outline-none transition-colors"
                  />
                  <p className="text-[10px] text-black mt-1 font-bold">
                    Format: <span className="text-black font-black">{formatDateDMY(examinationDate)}</span> (Day/Month/Year)
                  </p>
                </div>
              </div>
            </div>

            {/* ============================================================== */}
            {/* 2. CHIEF COMPLAINT AND HISTORY */}
            {/* ============================================================== */}
            <div className="space-y-4 pt-2 border-t border-slate-300">
              <h3 className="text-sm font-black text-black tracking-wide uppercase flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-black text-white flex items-center justify-center text-xs">2</span>
                Chief complaint and history
              </h3>

              <div className="space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-black">Chief complaint</label>
                    <span className="text-[10px] text-black font-bold">Quick suggestions:</span>
                  </div>
                  <input
                    type="text"
                    value={chiefComplaint}
                    onChange={(e) => setChiefComplaint(e.target.value)}
                    placeholder="e.g. Tooth pain, swelling, bleeding gums"
                    className="w-full bg-white border border-slate-400 focus:border-black rounded-xl px-3.5 py-2.5 text-sm font-bold text-black placeholder:text-neutral-600 outline-none transition-colors mb-2"
                  />
                  {/* Quick dental complaint chips */}
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      'Pain in upper tooth',
                      'Pain in lower tooth',
                      'Sensitivity to cold/hot',
                      'Swelling & bleeding gums',
                      'Food lodgement',
                      'Broken tooth / filling',
                      'Loose tooth'
                    ].map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => setChiefComplaint(prev => prev ? `${prev}, ${chip}` : chip)}
                        className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-white border border-slate-400 text-black hover:bg-black hover:text-white transition-colors cursor-pointer"
                      >
                        + {chip}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-black mb-1.5">Duration</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={duration}
                      onChange={(e) => setDuration(e.target.value)}
                      placeholder="e.g. 7 days"
                      className="flex-1 bg-white border border-slate-400 focus:border-black rounded-xl px-3.5 py-2 text-sm font-bold text-black placeholder:text-neutral-600 outline-none transition-colors"
                    />
                    <div className="flex items-center gap-1">
                      {['2 days', '5 days', '1 week', '2 weeks'].map(d => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setDuration(d)}
                          className={`text-[10px] font-bold px-2.5 py-2 rounded-xl border transition-colors cursor-pointer ${
                            duration === d ? 'bg-black border-black text-white' : 'bg-white border-slate-400 text-black hover:bg-slate-100'
                          }`}
                        >
                          {d}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-black mb-1.5">Medical History</label>
                  <textarea
                    rows={2}
                    value={medicalHistory}
                    onChange={(e) => setMedicalHistory(e.target.value)}
                    placeholder="General medical conditions, systemic illness, drug allergies"
                    className="w-full bg-white border border-slate-400 focus:border-black rounded-xl px-3.5 py-2.5 text-sm font-bold text-black placeholder:text-neutral-600 outline-none transition-colors"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {['No systemic illness', 'Hypertension', 'Diabetic', 'Penicillin Allergy', 'Asthma', 'Cardiac Condition', 'Thyroid Disorder'].map((alert) => (
                      <button
                        key={alert}
                        type="button"
                        onClick={() => setMedicalHistory(prev => prev ? `${prev}, ${alert}` : alert)}
                        className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-white border border-slate-400 text-black hover:bg-black hover:text-white transition-colors cursor-pointer"
                      >
                        + {alert}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-black mb-1.5">Dental History</label>
                  <textarea
                    rows={2}
                    value={dentalHistory}
                    onChange={(e) => setDentalHistory(e.target.value)}
                    placeholder="Previous dental treatments, restorations, extractions, RCT"
                    className="w-full bg-white border border-slate-400 focus:border-black rounded-xl px-3.5 py-2.5 text-sm font-bold text-black placeholder:text-neutral-600 outline-none transition-colors"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {['No prior dental issues', 'Previous RCT done', 'Previous Extraction', 'Past Dental Surgery', 'Crown/Bridge Restoration', 'Bleeding gums history'].map((alert) => (
                      <button
                        key={alert}
                        type="button"
                        onClick={() => setDentalHistory(prev => prev ? `${prev}, ${alert}` : alert)}
                        className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-white border border-slate-400 text-black hover:bg-black hover:text-white transition-colors cursor-pointer"
                      >
                        + {alert}
                      </button>
                    ))}
                  </div>
                </div>

                {/* K/C/O - Medication , Under Medication Section */}
                <div className="p-4 bg-white rounded-2xl border border-slate-400 space-y-3 mt-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black text-black uppercase tracking-wider flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-black"></span>
                      K/C/O - Medication , Under Medication
                    </label>
                    <span className="text-[10px] text-black font-bold">Quick prefill chips:</span>
                  </div>

                  <textarea
                    rows={3}
                    value={kcoMedication}
                    onChange={(e) => setKcoMedication(e.target.value)}
                    placeholder="Enter ongoing medication details, dosage, or medical conditions in text format (e.g. Under Medication: Tab Telmisartan 40mg OD, Tab Metformin 500mg BD)"
                    className="w-full bg-white border border-slate-400 focus:border-black rounded-xl px-3.5 py-2.5 text-sm font-bold text-black placeholder:text-neutral-600 outline-none transition-colors"
                  />

                  {/* Chips for Medication, Under Medication, and Common K/C/O Conditions */}
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { label: 'Under Medication', text: 'Under Medication: ' },
                      { label: 'Medication', text: 'Medication: ' },
                      { label: 'No Active Medication', text: 'Not under any active medication' },
                      { label: 'K/C/O HTN', text: 'K/C/O Hypertension (Under Medication)' },
                      { label: 'K/C/O Diabetes', text: 'K/C/O Diabetes Mellitus (Under Medication)' },
                      { label: 'K/C/O Thyroid', text: 'K/C/O Hypothyroidism (Under Medication)' },
                      { label: 'K/C/O Cardiac', text: 'K/C/O Cardiac condition (Under Medication)' },
                      { label: 'K/C/O Asthma', text: 'K/C/O Bronchial Asthma' },
                      { label: 'Blood Thinners', text: 'Under Medication: Blood Thinners (Aspirin / Clopidogrel)' },
                      { label: 'Penicillin Allergy', text: 'Drug Allergy: Penicillin' }
                    ].map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        onClick={() => {
                          setKcoMedication(prev => {
                            if (!prev || !prev.trim()) return chip.text;
                            if (chip.text.endsWith(': ')) return `${prev.trim()}\n${chip.text}`;
                            return `${prev.trim()}, ${chip.text}`;
                          });
                        }}
                        className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-white border border-slate-400 text-black hover:bg-black hover:text-white transition-colors shadow-2xs cursor-pointer"
                      >
                        + {chip.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* ============================================================== */}
            {/* 3. ORAL EXAMINATION (Text Bar + Options Below) */}
            {/* ============================================================== */}
            <div className="space-y-3 pt-2 border-t border-slate-300">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-black text-black tracking-wide uppercase flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-black text-white flex items-center justify-center text-xs">3</span>
                    Oral examination
                  </h3>
                  <p className="text-xs text-black mt-0.5 font-bold">Write findings in text bar or click quick recommendation options below.</p>
                </div>
                <span className="text-[10px] text-black font-bold">Quick suggestions:</span>
              </div>

              {/* Text Bar */}
              <input
                type="text"
                value={oralExamText}
                onChange={(e) => setOralExamText(e.target.value)}
                placeholder="Enter oral examination findings (e.g. Stains (Moderate), Calculus (Subgingival), Deep caries #16)"
                className="w-full bg-white border border-slate-400 focus:border-black rounded-xl px-3.5 py-2.5 text-sm font-bold text-black placeholder:text-neutral-600 outline-none transition-colors"
              />

              {/* Options shown below the text bar */}
              <div className="flex flex-wrap gap-1.5">
                {[
                  'Stains (Mild)',
                  'Stains (Moderate)',
                  'Stains (Severe)',
                  'Calculus (Supragingival)',
                  'Calculus (Subgingival)',
                  'Calculus (Generalized)',
                  'Enamel Caries',
                  'Dentin Caries',
                  'Deep Caries',
                  'Grossly Decayed / Root Stumps',
                  'Mobile Teeth (Grade I)',
                  'Mobile Teeth (Grade II)',
                  'Tenderness on Percussion (+)',
                  'Gingival Bleeding / Inflammation',
                  'Halitosis (Bad Breath)',
                  'Plaque Accumulation',
                  'Abrasion / Attrition',
                  'Sensitivity / Hypersensitivity'
                ].map(opt => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setOralExamText(prev => prev ? `${prev}, ${opt}` : opt)}
                    className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-white border border-slate-400 text-black hover:bg-black hover:text-white transition-colors cursor-pointer"
                  >
                    + {opt}
                  </button>
                ))}
              </div>
            </div>

            {/* ============================================================== */}
            {/* 4. TOOTH CHART (ODONTOGRAM & PROCEDURE SELECTOR) */}
            {/* ============================================================== */}
            <div className="space-y-4 pt-2 border-t border-slate-300">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-black tracking-wide uppercase flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-black text-white flex items-center justify-center text-xs">4</span>
                    Tooth chart (odontogram)
                  </h3>
                  <p className="text-xs text-black mt-0.5 font-bold">Select tooth or multiple teeth to specify the procedure being performed.</p>
                </div>

                {/* Quick Multi-Teeth Batch Selectors */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={handleSelectAllTeeth}
                    className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-black border border-black text-white hover:bg-neutral-800 transition-colors cursor-pointer"
                  >
                    + Full Mouth (All Teeth)
                  </button>
                  <button
                    type="button"
                    onClick={handleSelectUpperArch}
                    className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-white border border-slate-400 text-black hover:bg-slate-100 transition-colors cursor-pointer"
                  >
                    Upper Arch
                  </button>
                  <button
                    type="button"
                    onClick={handleSelectLowerArch}
                    className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-white border border-slate-400 text-black hover:bg-slate-100 transition-colors cursor-pointer"
                  >
                    Lower Arch
                  </button>
                  {selectedTeeth.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedTeeth([])}
                      className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-400 text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer ml-1"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {/* Realistic Anatomical Odontogram Chart */}
              <RealisticDentalOdontogram
                selectedTeeth={[
                  ...selectedTeeth,
                  ...activeSelectedTeethIds.map(id => ({ toothId: id, condition: toothProcedureText || 'Selected' }))
                ]}
                onToothClick={handleToothClick}
                onBatchSelect={(newIds) => {
                  setActiveSelectedTeethIds(newIds.map(String));
                }}
                theme="light"
              />

              {/* Tooth Procedure Action Prompt (Shown when 1 or more teeth are selected) */}
              {activeSelectedTeethIds.length > 0 && (
                <div className="p-4 bg-white rounded-2xl border-2 border-black space-y-3.5 shadow-lg animate-in fade-in zoom-in-95">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-black text-black uppercase tracking-wide flex items-center gap-1.5">
                        <Sparkles size={14} className="text-black" />
                        What are you doing on {activeSelectedTeethIds.length === 32 ? 'Full Mouth (All 32 Teeth)' : activeSelectedTeethIds.length === 1 ? `Tooth #${activeSelectedTeethIds[0]}` : `Selected Teeth (${activeSelectedTeethIds.length})`}?
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-black text-white">
                        {activeSelectedTeethIds.length === 32 ? 'All Teeth Selected' : `Teeth #${activeSelectedTeethIds.join(', #')}`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleClearTeethSelection}
                      className="text-black hover:bg-slate-100 p-1 rounded-lg transition-colors cursor-pointer"
                      title="Close"
                    >
                      <X size={15} />
                    </button>
                  </div>

                  {/* Show any services already added to the currently selected teeth */}
                  {(() => {
                    const activeSet = new Set(activeSelectedTeethIds.map(String));
                    const existingOnSelected = selectedTeeth.filter(t => activeSet.has(String(t.toothId)));
                    if (existingOnSelected.length === 0) return null;
                    return (
                      <div className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-[11px] text-slate-800 flex flex-wrap items-center gap-1.5">
                        <span className="font-black uppercase text-[10px] text-slate-600 mr-1">Already added:</span>
                        {existingOnSelected.map((ex, eIdx) => (
                          <span key={eIdx} className="px-2 py-0.5 bg-white border border-slate-300 rounded-md font-bold text-black">
                            #{ex.toothId}: {ex.procedure || ex.condition}
                          </span>
                        ))}
                      </div>
                    );
                  })()}

                  {/* Free-typing Text Bar */}
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-black flex items-center justify-between">
                      <span>Procedure / Action being performed:</span>
                      <span className="text-[10px] text-black">Type freely or click recommendation below</span>
                    </label>
                    <ServiceSuggestionInput
                      value={toothProcedureText}
                      services={mergedServices}
                      onChange={(val) => setToothProcedureText(val)}
                      onSelectService={(srv) => setToothProcedureText(srv.name)}
                      placeholder="e.g. Full mouth cleaning, Root Canal Treatment, Composite filling..."
                      dropdownHeader="Dental & Clinic Services"
                      className="w-full bg-white border border-black focus:border-black rounded-xl px-3.5 py-2.5 text-sm font-bold text-black placeholder:text-neutral-600 outline-none"
                    />
                  </div>

                  {/* Comprehensive Recommendations / Procedures ("show all type") */}
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-extrabold uppercase text-black tracking-wider">
                      Procedure Recommendations:
                    </span>
                    <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto custom-scrollbar p-0.5">
                      {Array.from(
                        new Map(
                          [
                            ...mergedServices.map((srv) => ({
                              name: srv.name,
                              color: srv.color || getDeterministicServiceColor(srv.name),
                            })),
                            ...[
                              'Full Mouth Cleaning',
                              'Scaling & Polishing',
                              'Root Canal Treatment (RCT)',
                              'Composite Tooth Restoration',
                              'Biomechanical Preparation (BMP)',
                              'Canal Obturation',
                              'Painless Tooth Extraction',
                              'Surgical Extraction / Impaction',
                              'Crown Preparation',
                              'Crown & Bridge Fitting',
                              'Zirconia Crown',
                              'Cavity / Deep Caries Filling',
                              'Bleaching / Teeth Whitening',
                              'GIC Restoration',
                              'Dental Implant Placement',
                              'Post & Core Buildup',
                              'Gingival Curettage / Flap Surgery',
                              'Temporary Dressing',
                              'Topical Fluoride Application',
                              'Tooth Sensitivity Treatment',
                              'Orthodontic Wire Adjustment',
                              'Missing Tooth'
                            ].map((name) => ({ name, color: getDeterministicServiceColor(name) })),
                          ].map((entry) => [entry.name.toLowerCase(), entry])
                        ).values()
                      ).map((procObj) => (
                        <button
                          key={procObj.name}
                          type="button"
                          onClick={() => setToothProcedureText(procObj.name)}
                          className={`inline-flex items-center gap-1.5 text-[10px] font-bold px-2.5 py-1 rounded-lg border transition-all cursor-pointer ${
                            toothProcedureText === procObj.name
                              ? 'bg-black border-black text-white font-black shadow-sm'
                              : 'bg-white border-slate-400 text-black hover:bg-slate-100 hover:border-black'
                          }`}
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-[3px] border border-black/15 shrink-0"
                            style={{ backgroundColor: procObj.color }}
                          />
                          <span>+ {procObj.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Notes / Clinical Observations */}
                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <input
                      type="text"
                      value={toothProcedureNotes}
                      onChange={(e) => setToothProcedureNotes(e.target.value)}
                      placeholder="Optional details / notes (e.g. Supragingival calculus removed, Class II mesio-occlusal)"
                      className="flex-1 bg-white border border-slate-400 focus:border-black rounded-xl px-3 py-2 text-xs font-bold text-black placeholder:text-neutral-600 outline-none"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleSaveTeethProcedure}
                        className="px-5 py-2 bg-black hover:bg-neutral-800 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-md transition-colors cursor-pointer flex items-center gap-1.5"
                      >
                        <Check size={14} strokeWidth={3} /> Save Procedure
                      </button>
                      <button
                        type="button"
                        onClick={handleClearTeethSelection}
                        className="px-3.5 py-2 bg-white border border-slate-400 hover:bg-slate-100 text-black font-bold text-xs rounded-xl transition-colors cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Recorded Teeth List (Grouped Cleanly by Procedure) */}
              {selectedTeeth.length > 0 && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase text-black tracking-wider">
                      Recorded Procedures in Treatment Plan ({new Set(selectedTeeth.map(t => String(t.toothId))).size} teeth • {selectedTeeth.length} {selectedTeeth.length === 1 ? 'service' : 'services'}):
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedTeeth([])}
                      className="text-[10px] font-bold text-rose-700 hover:text-rose-900 cursor-pointer"
                    >
                      Clear All
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(() => {
                      const groups = new Map();
                      selectedTeeth.forEach(t => {
                        const proc = t.procedure || t.condition || 'Procedure';
                        const rawNotes = t.notes || '';
                        const notes = rawNotes ? ` (${rawNotes})` : '';
                        const key = `${proc}:::${notes}`;
                        if (!groups.has(key)) groups.set(key, { proc, rawNotes, notes, teeth: [] });
                        const tId = String(t.toothId);
                        if (!groups.get(key).teeth.includes(tId)) {
                          groups.get(key).teeth.push(tId);
                        }
                      });

                      return Array.from(groups.values()).map(({ proc, rawNotes, notes, teeth }, gIdx) => {
                        const isFullMouth = teeth.length >= 28;
                        const label = isFullMouth
                          ? 'Full Mouth (All Teeth)'
                          : teeth.length > 1
                          ? `Teeth #${teeth.join(', #')}`
                          : `Tooth #${teeth[0]}`;

                        return (
                          <div
                            key={gIdx}
                            className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-white border border-black text-xs font-bold text-black shadow-sm"
                          >
                            <span>
                              <span className="text-black font-black">{label}:</span>{' '}
                              <span className="text-black font-bold">{proc}</span>
                              {notes && <span className="text-black font-medium"> {notes}</span>}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemoveTeethGroup(teeth, proc, rawNotes)}
                              className="text-black hover:text-rose-700 ml-1 p-0.5 rounded transition-colors cursor-pointer"
                              title="Remove"
                            >
                              <X size={13} />
                            </button>
                          </div>
                        );
                      });
                    })()}
                  </div>
                </div>
              )}
            </div>

            {/* ============================================================== */}
            {/* 5. DIAGNOSIS AND TREATMENT PLAN */}
            {/* ============================================================== */}
            <div className="space-y-4 pt-2 border-t border-slate-300">
              <h3 className="text-sm font-black text-black tracking-wide uppercase flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-black text-white flex items-center justify-center text-xs">5</span>
                Diagnosis and treatment plan
              </h3>

              <div className="space-y-3">
                {/* Diagnosis */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-black">Diagnosis</label>
                    <span className="text-[10px] text-black font-bold">Quick suggestions:</span>
                  </div>
                  <input
                    type="text"
                    value={diagnosis}
                    onChange={(e) => setDiagnosis(e.target.value)}
                    placeholder="Enter or select diagnosis"
                    className="w-full bg-white border border-slate-400 focus:border-black rounded-xl px-3.5 py-2.5 text-sm font-bold text-black placeholder:text-neutral-600 outline-none transition-colors mb-2"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      'Acute Irreversible Pulpitis',
                      'Chronic Pulpitis',
                      'Apical Periodontitis',
                      'Dental Caries',
                      'Chronic Generalized Gingivitis',
                      'Periodontitis',
                      'Impacted 3rd Molar',
                      'Periapical Abscess'
                    ].map(d => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setDiagnosis(prev => prev ? `${prev}, ${d}` : d)}
                        className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-white border border-slate-400 text-black hover:bg-black hover:text-white transition-colors cursor-pointer"
                      >
                        + {d}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Treatment planned */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-black">Treatment planned</label>
                    <span className="text-[10px] text-black font-bold">Quick suggestions:</span>
                  </div>
                  <ServiceSuggestionInput
                    value={treatmentPlanned}
                    services={mergedServices}
                    appendMode={true}
                    onChange={(val) => setTreatmentPlanned(val)}
                    onSelectService={(_srv, nextVal) => setTreatmentPlanned(nextVal)}
                    placeholder="Enter proposed treatment"
                    dropdownHeader="Planned Treatment Services"
                    wrapperClassName="mb-2"
                    className="w-full bg-white border border-slate-400 focus:border-black rounded-xl px-3.5 py-2.5 text-sm font-bold text-black placeholder:text-neutral-600 outline-none transition-colors"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {Array.from(
                      new Map(
                        [
                          ...mergedServices.map((srv) => ({
                            name: srv.name,
                            color: srv.color || getDeterministicServiceColor(srv.name),
                          })),
                          ...[
                            'Root Canal Treatment (RCT)',
                            'Composite Tooth Restoration',
                            'Painless Tooth Extraction',
                            'Scaling & Polishing',
                            'Zirconia / Ceramic Crown',
                            'Crown & Bridge',
                            'Complete Denture',
                            'Orthodontic Treatment'
                          ].map((name) => ({ name, color: getDeterministicServiceColor(name) })),
                        ].map((entry) => [entry.name.toLowerCase(), entry])
                      ).values()
                    ).map((tpObj) => (
                      <button
                        key={tpObj.name}
                        type="button"
                        onClick={() => setTreatmentPlanned(prev => prev ? `${prev}, ${tpObj.name}` : tpObj.name)}
                        className="inline-flex items-center gap-1.5 text-[10px] font-bold px-2.5 py-1 rounded-lg bg-white border border-slate-400 text-black hover:bg-black hover:text-white transition-colors cursor-pointer"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-[3px] border border-black/15 shrink-0"
                          style={{ backgroundColor: tpObj.color }}
                        />
                        <span>+ {tpObj.name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Treatment performed today */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-black">Treatment performed today</label>
                    <span className="text-[10px] text-black font-bold">Quick suggestions:</span>
                  </div>
                  <input
                    type="text"
                    value={treatmentPerformedToday}
                    onChange={(e) => setTreatmentPerformedToday(e.target.value)}
                    placeholder="Enter completed procedure"
                    className="w-full bg-white border border-slate-400 focus:border-black rounded-xl px-3.5 py-2.5 text-sm font-bold text-black placeholder:text-neutral-600 outline-none transition-colors mb-2"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      'Access opening & pulpectomy done under LA',
                      'Biomechanical preparation & cleaning done',
                      'Canal obturation completed',
                      'Temporary dressing placed (Cavit/IRM)',
                      'Permanent composite restoration done',
                      'Extraction completed uneventfully under LA',
                      'Full mouth scaling completed',
                      'Suture removal done'
                    ].map(p => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setTreatmentPerformedToday(prev => prev ? `${prev}, ${p}` : p)}
                        className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-white border border-slate-400 text-black hover:bg-black hover:text-white transition-colors cursor-pointer"
                      >
                        + {p}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* ============================================================== */}
            {/* 6. PRESCRIPTION AND FOLLOW-UP */}
            {/* ============================================================== */}
            <div className="space-y-4 pt-2 border-t border-slate-300">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-black text-black tracking-wide uppercase flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-black text-white flex items-center justify-center text-xs">6</span>
                    Prescription and follow-up
                  </h3>
                  <p className="text-xs text-black mt-1 font-bold">Medicines and dosage</p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAddMedicationRow}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-black hover:bg-neutral-800 text-white rounded-xl text-xs font-black transition-colors cursor-pointer"
                  >
                    <Plus size={14} /> Add Medicine
                  </button>
                </div>
              </div>

              {/* 1-Click Dental Presets + Repeat Last Rx */}
              <div className="p-3.5 bg-white rounded-2xl border border-slate-400 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[10px] font-black uppercase text-black tracking-wider flex items-center gap-1.5">
                    <Star size={11} className="text-black fill-black" />
                    Quick Presets & Doctor's Clinic Pad:
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!patient?._id && !patient?.patientId) return;
                      try {
                        const records = await medicalRecordApi.getByPatient(patient._id || patient.patientId);
                        const list = Array.isArray(records) ? records : [];
                        const lastRx = list.find(
                          (r) => r.type === 'Prescription' && r._id !== editData?.id && r.description
                        );
                        if (!lastRx) {
                          toast.info('No previous prescription found for this patient.');
                          return;
                        }
                        const parsed = JSON.parse(lastRx.description);
                        if (Array.isArray(parsed?.medications) && parsed.medications.length > 0) {
                          setMedications(parsed.medications.map((m) => ({
                            name: m.name || '',
                            form: m.form || 'Tab',
                            dose: m.dose || '',
                            when: m.when || 'After Food',
                            frequency: m.frequency || '',
                            duration: m.duration || '',
                            instructions: m.instructions || '',
                          })));
                        }
                        if (parsed?.chiefComplaint) setChiefComplaint(parsed.chiefComplaint);
                        if (parsed?.advice) setAdvice(parsed.advice);
                        toast.success('Loaded previous prescription!');
                      } catch (err) {
                        toast.info('Could not load previous prescription.');
                      }
                    }}
                    className="text-xs font-bold px-3 py-1 rounded-xl bg-black hover:bg-neutral-800 text-white transition-colors flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    ↻ Repeat Last Rx
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMedications([
                        { name: 'Caremox AG Plus', form: 'Tab', dose: '625mg', when: 'After Food', frequency: '', duration: '5 days', instructions: 'After food with full glass of water' },
                        { name: 'Yenfenac SP', form: 'Tab', dose: '1 Tab', when: 'After Food', frequency: '', duration: '3 days', instructions: 'For pain and swelling after meals' },
                        { name: 'Roben DSR', form: 'Cap', dose: '1 Cap', when: 'Before Food', frequency: '', duration: '5 days', instructions: 'Morning 30 mins before breakfast' }
                      ]);
                      toast.info("Applied Clinic Kit: Caremox AG Plus + Yenfenac SP + Roben DSR");
                    }}
                    className="text-xs font-bold px-3 py-1.5 rounded-xl bg-white border border-slate-400 text-black hover:bg-black hover:text-white transition-colors flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    ★ Clinic Kit (Caremox + Yenfenac SP + Roben DSR)
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMedications([
                        { name: 'Densoform (Gumpaint)', form: 'Gel', dose: 'Few drops', when: 'After Food', frequency: '', duration: '5 days', instructions: 'Massage over gums after brushing; no water for 15 mins' },
                        { name: 'Olsept - M.W', form: 'Mouthwash', dose: '10 ml', when: 'After Food', frequency: '', duration: '7 days', instructions: 'Swish undiluted for 1 min twice daily' },
                        { name: 'Denseal', form: 'Gel', dose: 'Pea-size', when: 'After Food', frequency: '', duration: '14 days', instructions: 'Apply on sensitive teeth 10 mins before brushing' }
                      ]);
                      toast.info("Applied Clinic Gum & Sensitivity Kit");
                    }}
                    className="text-xs font-bold px-3 py-1.5 rounded-xl bg-white border border-slate-400 text-black hover:bg-black hover:text-white transition-colors flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    ★ Gum & Sensitivity (Densoform + Olsept + Denseal)
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMedications([
                        { name: 'Augmentin 625mg', form: 'Tab', dose: '1 Tab', when: 'After Food', frequency: '', duration: '5 days', instructions: 'Complete full course' },
                        { name: 'Ketorolac DT 10mg', form: 'Tab', dose: '1 Tab', when: 'After Food', frequency: '', duration: '3 days', instructions: 'Dissolve in half glass water' },
                        { name: 'Pan-D', form: 'Cap', dose: '1 Cap', when: 'Before Food', frequency: '', duration: '5 days', instructions: 'Morning empty stomach' },
                        { name: 'Chlorhexidine 0.2% Mouthwash', form: 'Mouthwash', dose: '10 ml', when: 'After Food', frequency: '', duration: '7 days', instructions: 'Rinse for 1 min' }
                      ]);
                      toast.info("Applied Severe Infection / Surgical set");
                    }}
                    className="text-xs font-bold px-3 py-1.5 rounded-xl bg-white border border-slate-400 text-black hover:bg-black hover:text-white transition-colors cursor-pointer"
                  >
                    ⚡ Severe Infection (Augmentin + Ketorolac + Pan-D)
                  </button>
                </div>
              </div>

              {/* Medicine Rows */}
              <div className="space-y-2.5">
                {medications.map((med, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 bg-white rounded-2xl border border-slate-400 space-y-2 hover:border-black transition-colors"
                  >
                    <div className="grid grid-cols-12 gap-2 items-center">
                      <div className="col-span-12 sm:col-span-6 relative z-20">
                        <DentalMedicineAutocomplete
                          value={med.name}
                          doctorId={user?._id || user?.id || patient?.assignedDoctorId || 'default'}
                          onChange={(val) => handleMedicationChange(idx, 'name', val)}
                          onSelect={(selected) => handleSelectMedicationItem(idx, selected)}
                          placeholder="Type 1-2 chars (Caremox, Yenfenac, Densoform...)"
                        />
                      </div>

                      <div className="col-span-6 sm:col-span-2">
                        <select
                          value={med.form}
                          onChange={(e) => handleMedicationChange(idx, 'form', e.target.value)}
                          className="w-full bg-white border border-slate-400 focus:border-black rounded-xl px-2.5 py-2 text-xs font-bold text-black outline-none"
                        >
                          <option value="Tab">Tab</option>
                          <option value="Cap">Cap</option>
                          <option value="Gel">Gel</option>
                          <option value="Mouthwash">Mouthwash</option>
                          <option value="Syr">Syrup</option>
                          <option value="Inj">Inj</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>

                      <div className="col-span-4 sm:col-span-3">
                        <input
                          type="text"
                          value={med.duration}
                          onChange={(e) => handleMedicationChange(idx, 'duration', e.target.value)}
                          placeholder="Duration (5 days)"
                          className="w-full bg-white border border-slate-400 focus:border-black rounded-xl px-2.5 py-2 text-xs font-bold text-black placeholder:text-neutral-600 outline-none"
                        />
                      </div>

                      <div className="col-span-2 sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleRemoveMedication(idx)}
                          className="w-8 h-8 rounded-xl bg-white border border-slate-300 hover:bg-rose-50 hover:border-rose-400 text-black hover:text-rose-700 flex items-center justify-center transition-colors cursor-pointer"
                          title="Remove Medicine"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <select
                        value={med.frequency || ''}
                        onChange={(e) => handleMedicationChange(idx, 'frequency', e.target.value)}
                        className="w-36 bg-white border border-slate-400 focus:border-black rounded-xl px-2.5 py-1 text-[11px] font-bold text-black outline-none"
                      >
                        <option value="">No Frequency</option>
                        <option value="1-0-1">1-0-1 (Twice daily)</option>
                        <option value="1-0-0">1-0-0 (Morning)</option>
                        <option value="0-0-1">0-0-1 (Night)</option>
                        <option value="0-1-0">0-1-0 (Afternoon)</option>
                        <option value="1-1-1">1-1-1 (Thrice daily)</option>
                        <option value="SOS">SOS (As needed)</option>
                        <option value="1-1-1-1">1-1-1-1 (4 times)</option>
                      </select>
                      <input
                        type="text"
                        value={med.instructions}
                        onChange={(e) => handleMedicationChange(idx, 'instructions', e.target.value)}
                        placeholder="Instructions (e.g. After Food, rinse for 1 min, do not chew...)"
                        className="flex-1 bg-white border border-slate-400 focus:border-black rounded-xl px-3 py-1 text-[11px] font-bold text-black placeholder:text-neutral-600 outline-none"
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Advice */}
              <div className="space-y-2 pt-2">
                <label className="block text-xs font-bold text-black">Advice / Instructions</label>
                <textarea
                  rows={2}
                  value={advice}
                  onChange={(e) => setAdvice(e.target.value)}
                  placeholder="Instructions and advice (e.g. Warm saline rinses, soft diet, avoid hard/sticky food, do not spit vigorously)"
                  className="w-full bg-white border border-slate-400 focus:border-black rounded-xl px-3.5 py-2.5 text-sm font-bold text-black placeholder:text-neutral-600 outline-none transition-colors"
                />
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'Warm saline rinses 3-4 times a day',
                    'Soft & liquid diet for 2 days',
                    'Avoid chewing on treated side',
                    'Do not spit / rinse for 24 hours',
                    'Take cold ice cream / cold drinks after extraction',
                    'Maintain oral hygiene gently'
                  ].map(adv => (
                    <button
                      key={adv}
                      type="button"
                      onClick={() => setAdvice(prev => prev ? `${prev}, ${adv}` : adv)}
                      className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-white border border-slate-400 text-black hover:bg-black hover:text-white transition-colors cursor-pointer"
                    >
                      + {adv}
                    </button>
                  ))}
                </div>
              </div>

              {/* Next Appointment Date & Doctor's Notes */}
              <div className="p-4 bg-white rounded-2xl border border-slate-400 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-black uppercase tracking-wider flex items-center gap-1.5">
                    <Calendar size={14} className="text-black" />
                    Next Visit Date & Doctor's Notes
                  </label>
                  <div className="flex items-center gap-2">
                    {nextAppointmentDate && (
                      <span className="text-[11px] font-bold text-black bg-slate-100 border border-slate-400 px-2 py-0.5 rounded-md">
                        {formatDateDMY(nextAppointmentDate)}
                      </span>
                    )}
                    <span className="text-[10px] font-bold text-black">Quick selection:</span>
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <DateInput
                      value={nextAppointmentDate}
                      onChange={(e) => setNextAppointmentDate(e.target.value)}
                      className="w-full bg-white border border-slate-400 focus:border-black rounded-xl px-3.5 py-2.5 text-sm font-bold text-black outline-none"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 mt-2">
                      <p className="text-[10px] text-black font-bold">
                        Follow-Up Date: <span className="text-black font-black">{formatDateDMY(nextAppointmentDate) || 'Not scheduled'}</span> (Day/Month/Year)
                      </p>
                      <div className="flex items-center gap-1.5">
                        {[
                          { label: 'Tomorrow', days: 1 },
                          { label: '3 Days', days: 3 },
                          { label: '1 Week', days: 7 },
                          { label: '2 Weeks', days: 14 }
                        ].map(({ label, days }) => (
                          <button
                            key={label}
                            type="button"
                            onClick={() => setNextAppointmentDate(format(addDays(new Date(), days), 'yyyy-MM-dd'))}
                            className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-white border border-slate-400 text-black hover:bg-black hover:text-white transition-colors cursor-pointer"
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Doctor Notes below Next Visit Date */}
                  <div className="pt-2 border-t border-slate-300">
                    <label className="block text-xs font-bold text-black mb-1.5 flex items-center justify-between">
                      <span>Doctor's Notes (Next Visit / Procedure Instructions)</span>
                      <span className="text-[10px] text-black font-semibold">Prints below Next Visit Date on prescription</span>
                    </label>
                    <textarea
                      rows={2}
                      value={nextAppointmentNotes}
                      onChange={(e) => setNextAppointmentNotes(e.target.value)}
                      placeholder="Write doctor's notes, planned procedure, or instructions for next visit (e.g. Canal Obturation / Crown Cementation)..."
                      className="w-full bg-white border border-slate-400 focus:border-black rounded-xl px-3.5 py-2 text-sm font-bold text-black outline-none placeholder:text-neutral-600 transition-colors"
                    />
                  </div>
                </div>
              </div>

              {/* Optional Additional Footer Note (prints in plain black text below red footer notice strip) */}
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-black">
                    Additional Footer Note (Optional)
                  </label>
                  <span className="text-[10px] text-black font-semibold">Prints in plain black text directly below footer notice strip</span>
                </div>
                <input
                  type="text"
                  value={customFooterText}
                  onChange={(e) => setCustomFooterText(e.target.value)}
                  placeholder="Optional custom footer text (leave empty to use clinic template default)"
                  className="w-full bg-white border border-slate-400 focus:border-black rounded-xl px-3.5 py-2 text-xs font-bold text-black outline-none placeholder:text-neutral-600 transition-colors"
                />
              </div>
            </div>

            {/* ============================================================== */}
            {/* 7. TREATMENT CHARGES & PAYMENT SUMMARY (PRINTABLE ON PRESCRIPTION) */}
            {/* ============================================================== */}
            <div className="space-y-4 pt-3 border-t border-slate-300">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-black tracking-wide uppercase flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-black text-white flex items-center justify-center text-xs">7</span>
                    Treatment Charges & Payment Summary
                  </h3>
                  <p className="text-xs text-black mt-0.5 font-bold">
                    Prints on prescription below Notes & above footer for patient estimation & billing receipt
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 cursor-pointer bg-white border border-slate-400 px-3 py-1.5 rounded-xl hover:border-black transition-colors">
                    <input
                      type="checkbox"
                      checked={includeFeeTable}
                      onChange={(e) => setIncludeFeeTable(e.target.checked)}
                      className="w-4 h-4 rounded text-black focus:ring-black border-black bg-white cursor-pointer"
                    />
                    <span className="text-xs font-bold text-black">
                      Include on Prescription
                    </span>
                  </label>
                </div>
              </div>

              {includeFeeTable && (
                <div className="space-y-4 bg-white p-4 sm:p-5 rounded-2xl border border-slate-400">
                  {/* Top Mode Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-300">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isBlankFeeTable}
                        onChange={(e) => setIsBlankFeeTable(e.target.checked)}
                        className="w-4 h-4 rounded text-black focus:ring-black border-black bg-white cursor-pointer"
                      />
                      <span className="text-xs font-bold text-black">
                        Print blank boxes for manual handwriting (doctor writes with pen on paper)
                      </span>
                    </label>

                    {(consultationFees || xrayFees || procedureFees || discount || amountPaid || procedureName) && (
                      <button
                        type="button"
                        onClick={() => {
                          setConsultationFees('');
                          setXrayFees('');
                          setProcedureName('');
                          setProcedureFees('');
                          setDiscount('');
                          setTotalAmount('');
                          setAmountPaid('');
                          setAmountDue('');
                        }}
                        className="text-[11px] font-bold text-rose-700 hover:text-rose-900 cursor-pointer"
                      >
                        Reset / Clear Amounts
                      </button>
                    )}
                  </div>

                  {/* Main Grid: Inputs on Left, Real-Time Print Table Preview on Right */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                    {/* Left Column: Form Inputs & Recommendations (7 cols) */}
                    <div className="lg:col-span-7 space-y-3.5">
                      {/* Consultation Fees */}
                      {(() => {
                        const consultSvc = mergedServices.find(
                          (s) => s.name.toLowerCase() === 'consultation fee' || s.name.toLowerCase() === 'consultant fee'
                        );
                        const clinicConsultFee = Number(consultSvc?.defaultCost || 0);
                        const quickBtns = [
                          { label: 'Free (₹0)', val: '0' },
                          { label: '₹200', val: '200' },
                          { label: '₹300', val: '300' },
                          { label: '₹500', val: '500' },
                        ];
                        if (clinicConsultFee > 0 && !quickBtns.some((b) => Number(b.val) === clinicConsultFee)) {
                          quickBtns.push({ label: `Clinic (₹${clinicConsultFee})`, val: String(clinicConsultFee) });
                        }
                        return (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between flex-wrap gap-1.5">
                              <label className="text-xs font-bold text-black inline-flex items-center gap-1.5">
                                {consultSvc?.color && (
                                  <span
                                    className="w-3 h-3 rounded-[3px] border border-black/15 shrink-0"
                                    style={{ backgroundColor: consultSvc.color }}
                                    title="Consultation Fee color"
                                  />
                                )}
                                <span>Consultation Fees (₹)</span>
                              </label>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {quickBtns.map(btn => (
                                  <button
                                    key={btn.val}
                                    type="button"
                                    onClick={() => handleConsultationChange(btn.val)}
                                    className={`text-[10px] font-bold px-2.5 py-0.5 rounded-lg border transition-colors cursor-pointer ${
                                      consultationFees === btn.val
                                        ? 'bg-black border-black text-white'
                                        : 'bg-white border-slate-400 text-black hover:bg-slate-100'
                                    }`}
                                  >
                                    {btn.label}
                                  </button>
                                ))}
                              </div>
                            </div>
                            <input
                              type="number"
                              value={consultationFees}
                              onChange={(e) => handleConsultationChange(e.target.value)}
                              placeholder="e.g. 500"
                              className="w-full bg-white border border-slate-400 focus:border-black rounded-xl px-3 py-2 text-sm font-bold text-black placeholder:text-neutral-600 outline-none"
                            />
                          </div>
                        );
                      })()}

                      {/* Digital X-ray */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <div className="flex items-center gap-2.5">
                            <label className="text-xs font-bold text-black">Digital X-ray (₹)</label>
                            {/* Option 1: If required | Option 2: Required */}
                            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-400">
                              <button
                                type="button"
                                onClick={() => setXrayRequiredType('if-required')}
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-md transition-all cursor-pointer ${
                                  xrayRequiredType === 'if-required'
                                    ? 'bg-black text-white shadow-xs font-black'
                                    : 'text-black hover:bg-white'
                                }`}
                              >
                                If required
                              </button>
                              <button
                                type="button"
                                onClick={() => setXrayRequiredType('required')}
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-md transition-all cursor-pointer ${
                                  xrayRequiredType === 'required'
                                    ? 'bg-black text-white shadow-xs font-black'
                                    : 'text-black hover:bg-white'
                                }`}
                              >
                                Required
                              </button>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {[
                              { label: '₹0', val: '0' },
                              { label: '₹150', val: '150' },
                              { label: '₹250', val: '250' },
                              { label: '₹350', val: '350' },
                              { label: '₹500', val: '500' }
                            ].map(btn => (
                              <button
                                key={btn.val}
                                type="button"
                                onClick={() => handleXrayChange(btn.val)}
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border transition-colors cursor-pointer ${
                                  xrayFees === btn.val
                                    ? 'bg-black border-black text-white'
                                    : 'bg-white border-slate-400 text-black hover:bg-slate-100'
                                }`}
                              >
                                {btn.label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <input
                          type="number"
                          value={xrayFees}
                          onChange={(e) => handleXrayChange(e.target.value)}
                          placeholder="Leave blank if not applicable (will not show on print)"
                          className="w-full bg-white border border-slate-400 focus:border-black rounded-xl px-3 py-2 text-sm font-bold text-black placeholder:text-neutral-600 outline-none"
                        />
                      </div>

                      {/* Procedures Fees & Procedure Selection */}
                      <div className="space-y-2 p-3 rounded-xl bg-white border border-slate-400">
                        <label className="text-xs font-bold text-black flex items-center justify-between">
                          <span>Procedures & Treatment Charges</span>
                          <span className="text-[10px] text-black font-semibold">Type freely or tap recommendation below</span>
                        </label>

                        <div className="grid grid-cols-12 gap-2">
                          <div className="col-span-8">
                            <ServiceSuggestionInput
                              value={procedureName}
                              services={mergedServices}
                              onChange={(val) => {
                                setProcedureName(val);
                                if (!procedureFees) {
                                  const match = mergedServices.find(
                                    (s) => s.name.toLowerCase() === val.trim().toLowerCase()
                                  );
                                  if (match && match.defaultCost > 0) {
                                    const feeStr = String(match.defaultCost);
                                    setProcedureFees(feeStr);
                                    recalculateTotals(consultationFees, xrayFees, feeStr, discount, discountType, amountPaid);
                                  }
                                }
                              }}
                              onSelectService={(srv) =>
                                handleSelectProcedureRecommendation(
                                  srv.name,
                                  srv.defaultCost > 0 ? String(srv.defaultCost) : ''
                                )
                              }
                              placeholder="Procedure name (e.g. Full mouth scaling, RCT...)"
                              dropdownHeader="Dental & Clinic Services"
                              className="w-full bg-white border border-slate-400 focus:border-black rounded-xl px-3 py-2 text-xs font-bold text-black placeholder:text-neutral-600 outline-none"
                            />
                          </div>
                          <div className="col-span-4">
                            <input
                              type="number"
                              value={procedureFees}
                              onChange={(e) => handleProcedureFeeChange(e.target.value)}
                              placeholder="Fee (₹)"
                              className="w-full bg-white border border-slate-400 focus:border-black rounded-xl px-3 py-2 text-xs font-bold text-black placeholder:text-neutral-600 outline-none"
                            />
                          </div>
                        </div>

                        {/* Smart Recommendations based on user input & planned treatments */}
                        <div className="space-y-1.5 pt-1 border-t border-slate-300">
                          <span className="text-[10px] font-black uppercase text-black tracking-wider">
                            Quick Recommendations & Treatments:
                          </span>
                          <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto custom-scrollbar p-0.5">
                            {/* Done Today */}
                            {treatmentPerformedToday && (
                              <button
                                type="button"
                                onClick={() => handleSelectProcedureRecommendation(treatmentPerformedToday, procedureFees || '1000')}
                                className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-emerald-50 border border-emerald-500 text-black hover:bg-emerald-100 transition-colors flex items-center gap-1 cursor-pointer"
                              >
                                ★ Done Today: {treatmentPerformedToday}
                              </button>
                            )}

                            {/* Treatment Planned */}
                            {treatmentPlanned && (
                              <button
                                type="button"
                                onClick={() => handleSelectProcedureRecommendation(treatmentPlanned, procedureFees || '3000')}
                                className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-slate-100 border border-black text-black hover:bg-slate-200 transition-colors flex items-center gap-1 cursor-pointer"
                              >
                                📋 Planned: {treatmentPlanned}
                              </button>
                            )}

                            {/* Odontogram Procedures */}
                            {Array.isArray(selectedTeeth) && selectedTeeth.length > 0 && (() => {
                              const uniqueOdonto = Array.from(new Set(selectedTeeth.map(t => t.procedure || t.condition).filter(Boolean)));
                              return uniqueOdonto.map(proc => (
                                <button
                                  key={proc}
                                  type="button"
                                  onClick={() => handleSelectProcedureRecommendation(proc)}
                                  className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-400 text-black hover:bg-slate-200 transition-colors cursor-pointer"
                                >
                                  🦷 Odontogram: {proc}
                                </button>
                              ));
                            })()}

                            {/* Patient's Active Treatments from DB */}
                            {patientTreatmentsList.length > 0 && patientTreatmentsList.map(item => (
                              <button
                                key={item._id}
                                type="button"
                                onClick={() => handleSelectProcedureRecommendation(
                                  item.procedure || item.procedureName,
                                  item.estimatedCost || item.netAmount || ''
                                )}
                                className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-400 text-black hover:bg-slate-200 transition-colors cursor-pointer"
                              >
                                📑 Active Plan: {item.procedure || item.procedureName} {item.estimatedCost ? `(₹${item.estimatedCost})` : ''}
                              </button>
                            ))}

                            {/* Common & Saved Global/Clinic Services Presets */}
                            {mergedServices.map(p => (
                              <button
                                key={p.name}
                                type="button"
                                onClick={() => handleSelectProcedureRecommendation(p.name, p.defaultCost > 0 ? String(p.defaultCost) : '')}
                                className="inline-flex items-center gap-1.5 text-[10px] font-bold px-2.5 py-1 rounded-lg bg-white border border-slate-400 text-black hover:bg-black hover:text-white transition-colors cursor-pointer"
                              >
                                {p.color && (
                                  <span
                                    className="w-2.5 h-2.5 rounded-[3px] shrink-0 border border-black/15"
                                    style={{ backgroundColor: p.color }}
                                  />
                                )}
                                <span>+ {p.name} {p.defaultCost > 0 ? `(₹${p.defaultCost})` : ''}</span>
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Quick Procedure Fee Adders */}
                        <div className="flex items-center gap-1.5 flex-wrap pt-1">
                          <span className="text-[9px] font-bold text-black">Quick Fee:</span>
                          {['500', '1000', '1500', '2000', '3000', '5000'].map(val => (
                            <button
                              key={val}
                              type="button"
                              onClick={() => {
                                const current = parseFloat(procedureFees) || 0;
                                const n = current + parseFloat(val);
                                handleProcedureFeeChange(n.toString());
                              }}
                              className="text-[9px] font-bold px-2 py-0.5 rounded bg-white border border-slate-400 hover:bg-black hover:text-white text-black transition-colors cursor-pointer"
                            >
                              +₹{val}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Discount & Amount Paid */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between flex-wrap gap-1">
                            <div className="flex items-center gap-2">
                              <label className="text-xs font-bold text-black">Discount</label>
                              {/* ₹ vs % Toggle */}
                              <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-400">
                                <button
                                  type="button"
                                  onClick={() => handleDiscountTypeChange('fixed')}
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded-md transition-all cursor-pointer ${
                                    discountType === 'fixed'
                                      ? 'bg-black text-white shadow-xs font-black'
                                      : 'text-black hover:bg-white'
                                  }`}
                                >
                                  ₹ (Rs)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDiscountTypeChange('percentage')}
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded-md transition-all cursor-pointer ${
                                    discountType === 'percentage'
                                      ? 'bg-black text-white shadow-xs font-black'
                                      : 'text-black hover:bg-white'
                                  }`}
                                >
                                  % (Percent)
                                </button>
                              </div>
                            </div>
                            <div className="flex items-center gap-1">
                              {discountType === 'percentage' ? (
                                ['5', '10', '15', '20'].map(d => (
                                  <button
                                    key={d}
                                    type="button"
                                    onClick={() => handleDiscountChange(d)}
                                    className={`text-[9px] font-bold px-1.5 py-0.5 rounded border transition-colors cursor-pointer ${
                                      discount === d
                                        ? 'bg-black border-black text-white'
                                        : 'bg-white border-slate-400 text-black hover:bg-slate-100'
                                    }`}
                                  >
                                    {d}%
                                  </button>
                                ))
                              ) : (
                                ['100', '200', '500'].map(d => (
                                  <button
                                    key={d}
                                    type="button"
                                    onClick={() => handleDiscountChange(d)}
                                    className={`text-[9px] font-bold px-1.5 py-0.5 rounded border transition-colors cursor-pointer ${
                                      discount === d
                                        ? 'bg-black border-black text-white'
                                        : 'bg-white border-slate-400 text-black hover:bg-slate-100'
                                    }`}
                                  >
                                    ₹{d}
                                  </button>
                                ))
                              )}
                            </div>
                          </div>
                          <div>
                            <input
                              type="number"
                              value={discount}
                              onChange={(e) => handleDiscountChange(e.target.value)}
                              placeholder={discountType === 'percentage' ? 'e.g. 10 (%)' : 'e.g. 200 (₹)'}
                              className="w-full bg-white border border-slate-400 focus:border-black rounded-xl px-3 py-2 text-xs font-bold text-black placeholder:text-neutral-600 outline-none"
                            />
                            {discountType === 'percentage' && discount && (
                              <div className="text-[10px] text-black font-bold mt-1">
                                {(() => {
                                  const sub = (parseFloat(consultationFees) || 0) + (parseFloat(xrayFees) || 0) + (parseFloat(procedureFees) || 0);
                                  const amt = ((sub * parseFloat(discount)) / 100);
                                  return `Discount applied: ₹${Number.isInteger(amt) ? amt : amt.toFixed(2)} (${discount}% off subtotal ₹${sub})`;
                                })()}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-bold text-black">Amount Paid (₹)</label>
                            <div className="flex items-center gap-1">
                              {totalAmount && (
                                <button
                                  type="button"
                                  onClick={() => handleAmountPaidChange(totalAmount)}
                                  className="text-[9px] font-bold px-2 py-0.5 rounded bg-black text-white hover:bg-neutral-800 cursor-pointer"
                                >
                                  Paid Full
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleAmountPaidChange('0')}
                                className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-white border border-slate-400 text-black hover:bg-slate-100 cursor-pointer"
                              >
                                ₹0
                              </button>
                            </div>
                          </div>
                          <input
                            type="number"
                            value={amountPaid}
                            onChange={(e) => handleAmountPaidChange(e.target.value)}
                            placeholder="Amount received today"
                            className="w-full bg-white border border-slate-400 focus:border-black rounded-xl px-3 py-2 text-xs font-bold text-black placeholder:text-neutral-600 outline-none"
                          />
                        </div>
                      </div>

                      {/* Total Amount & Balance Due Auto-calculated */}
                      <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-300">
                        <div className="p-2.5 rounded-xl bg-white border border-slate-400 space-y-1">
                          <div className="text-[10px] font-bold uppercase text-black">Total Amount (₹)</div>
                          <input
                            type="number"
                            value={totalAmount}
                            onChange={(e) => handleTotalAmountChange(e.target.value)}
                            placeholder="0"
                            className="w-full bg-transparent font-black text-base text-black outline-none"
                          />
                        </div>

                        <div className={`p-2.5 rounded-xl border space-y-1 ${
                          parseFloat(amountDue) > 0 
                            ? 'bg-rose-50 border-rose-400 text-black' 
                            : 'bg-emerald-50 border-emerald-400 text-black'
                        }`}>
                          <div className="text-[10px] font-bold uppercase text-black">
                            {parseFloat(amountDue) > 0 ? 'Amount Due (₹)' : 'Balance Status'}
                          </div>
                          <div className="font-black text-base text-black">
                            {amountDue !== '' ? `₹${amountDue}` : '₹0'}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Right Column: Live Prescription Table Preview (5 cols) */}
                    <div className="lg:col-span-5 flex flex-col justify-start">
                      <div className="p-4 rounded-xl bg-white text-black shadow-md border border-slate-400 space-y-2">
                        <div className="flex items-center justify-between pb-1 border-b border-slate-300">
                          <span className="text-[10px] font-black uppercase text-black tracking-wider">
                            Printable Prescription Preview:
                          </span>
                          <span className="text-[9px] font-bold text-black bg-slate-100 border border-slate-300 px-2 py-0.5 rounded">
                            {isBlankFeeTable ? 'Blank Grid Mode' : 'Calculated Mode'}
                          </span>
                        </div>

                        {/* If doctor hasn't written in any part and not blank mode */}
                        {!isBlankFeeTable && !consultationFees && !xrayFees && !procedureFees && !procedureName && !totalAmount && !amountPaid && !discount ? (
                          <div className="py-6 px-3 text-center bg-slate-50 rounded-lg border border-dashed border-slate-400 space-y-1.5">
                            <Receipt className="w-8 h-8 mx-auto text-black stroke-1.5" />
                            <p className="text-xs font-bold text-black">No fees entered yet</p>
                            <p className="text-[11px] text-black font-medium leading-tight">
                              The fee table will not be printed on prescription, download, or WhatsApp unless you enter fees on the left or choose "Print blank boxes".
                            </p>
                          </div>
                        ) : (
                          <>
                            {/* The dynamic table showing only filled sections */}
                            <table className="w-full border-collapse border border-black text-[11px] leading-tight bg-white">
                              <tbody>
                                {(consultationFees || isBlankFeeTable) && (
                                  <tr className="border-b border-black">
                                    <td className="py-1 px-2 border-r border-black font-semibold text-black w-[64%]">
                                      Consultation Fees
                                    </td>
                                    <td className="py-1 px-2 text-right font-bold text-black w-[36%] min-w-[65px]">
                                      {isBlankFeeTable ? '' : consultationFees ? `₹${consultationFees}` : ''}
                                    </td>
                                  </tr>
                                )}

                                {(xrayFees || isBlankFeeTable) && (
                                  <tr className="border-b border-black">
                                    <td className="py-1 px-2 border-r border-black font-semibold text-black">
                                      {xrayRequiredType === 'required' ? 'Digital X-ray (Required)' : 'Digital X-ray (If required)'}
                                    </td>
                                    <td className="py-1 px-2 text-right font-bold text-black">
                                      {isBlankFeeTable ? '' : xrayFees ? `₹${xrayFees}` : ''}
                                    </td>
                                  </tr>
                                )}

                                {(procedureFees || procedureName || isBlankFeeTable) && (
                                  <tr className="border-b border-black">
                                    <td className="py-1 px-2 border-r border-black font-semibold text-black">
                                      <div>Procedures Fees</div>
                                      {procedureName && !isBlankFeeTable && (
                                        <div className="text-[9px] font-medium text-black truncate max-w-[150px]">
                                          ({procedureName})
                                        </div>
                                      )}
                                    </td>
                                    <td className="py-1 px-2 text-right font-bold text-black">
                                      {isBlankFeeTable ? '' : procedureFees ? `₹${procedureFees}` : ''}
                                    </td>
                                  </tr>
                                )}

                                {discount && parseFloat(discount) > 0 && !isBlankFeeTable && (
                                  <tr className="border-b border-black bg-emerald-50">
                                    <td className="py-1 px-2 border-r border-black font-semibold text-black">
                                      {discountType === 'percentage' ? `Discount (${discount}%)` : 'Discount'}
                                    </td>
                                    <td className="py-1 px-2 text-right font-bold text-black">
                                      {(() => {
                                        const sub = (parseFloat(consultationFees) || 0) + (parseFloat(xrayFees) || 0) + (parseFloat(procedureFees) || 0);
                                        const amt = discountType === 'percentage' ? (sub * parseFloat(discount)) / 100 : parseFloat(discount);
                                        return `- ₹${Number.isInteger(amt) ? amt : amt.toFixed(2)}`;
                                      })()}
                                    </td>
                                  </tr>
                                )}

                                {(totalAmount || consultationFees || xrayFees || procedureFees || isBlankFeeTable) && (
                                  <tr className="border-b border-black bg-slate-100">
                                    <td className="py-1 px-2 border-r border-black font-bold text-black">
                                      Total Amount
                                    </td>
                                    <td className="py-1 px-2 text-right font-black text-black">
                                      {isBlankFeeTable ? '' : totalAmount ? `₹${totalAmount}` : ''}
                                    </td>
                                  </tr>
                                )}

                                {(amountPaid || isBlankFeeTable) && (
                                  <tr className="border-b border-black">
                                    <td className="py-1 px-2 border-r border-black font-semibold text-black">
                                      Amount Paid
                                    </td>
                                    <td className="py-1 px-2 text-right font-bold text-black">
                                      {isBlankFeeTable ? '' : amountPaid ? `₹${amountPaid}` : ''}
                                    </td>
                                  </tr>
                                )}

                                {(amountDue || totalAmount || amountPaid || isBlankFeeTable) && (
                                  <tr>
                                    <td className="py-1 px-2 border-r border-black font-bold text-black">
                                      Amount Due
                                    </td>
                                    <td className="py-1 px-2 text-right font-black text-black">
                                      {isBlankFeeTable ? '' : amountDue ? `₹${amountDue}` : ''}
                                    </td>
                                  </tr>
                                )}
                              </tbody>
                            </table>

                            <p className="text-[10px] text-black font-medium italic pt-1 text-center">
                              Only sections with entered values appear on prescription print.
                            </p>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Bottom Action Footer Bar */}
          <div className="px-6 py-4 sm:px-8 sm:py-4 border-t border-slate-300 bg-white flex flex-col sm:flex-row items-center justify-between gap-3 sticky bottom-0 z-30 shrink-0">
            <div className="text-xs text-black font-bold flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-black"></span>
              Dental Form calibrated for letterhead prescription printing
            </div>

            <div className="flex items-center gap-3 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => handleSaveRecord(false)}
                disabled={isSaving}
                className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-white hover:bg-slate-100 border border-black text-black text-xs font-black uppercase tracking-wider transition-all disabled:opacity-50 cursor-pointer shadow"
              >
                <Save size={16} />
                <span>Save Record</span>
              </button>

              <button
                type="button"
                onClick={() => handleSaveRecord(true)}
                disabled={isSaving}
                className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-black hover:bg-neutral-800 text-white font-black text-xs uppercase tracking-wider transition-all shadow-lg disabled:opacity-50 cursor-pointer"
              >
                <Printer size={16} />
                <span>Print / PDF</span>
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default DentalPrescriptionModal;
