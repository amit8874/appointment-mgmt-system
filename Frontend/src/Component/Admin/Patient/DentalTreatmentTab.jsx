import React, { useState, useEffect } from 'react';
import { dentistApi, billingApi } from '../../../services/api';
import { 
  ClipboardList, 
  Plus, 
  Trash2, 
  Edit3, 
  IndianRupee, 
  CheckCircle2, 
  AlertCircle,
  CreditCard,
  Smile,
  Eye,
  Layers,
  List,
  X,
  FileText,
  Printer,
  Download,
  Send,
  Calendar,
  ArrowRight,
  Check
} from 'lucide-react';
import DentalQuotationModal from './DentalQuotationModal';
import { format } from 'date-fns';
import { toast } from 'react-toastify';
import { motion, AnimatePresence } from 'framer-motion';
import {
  getToothLabel,
  getToothDisplayName,
  STANDARD_DENTAL_PROCEDURES,
  mergeServiceSuggestions,
  getDeterministicServiceColor,
} from './dentalUtils';
import { useAuth } from '../../../context/AuthContext';
import BillingModal from '../../../components/Shared/BillingModal';

const DentalTreatmentTab = ({ patientId, patientData, appointments = [], onOpenDentalChart = null }) => {
  const { user } = useAuth();
  const [treatments, setTreatments] = useState([]);
  const [loading, setLoading] = useState(true);
  
  // Custom persistent dental numbering system choice
  const [numberingSystem, setNumberingSystem] = useState(() => {
    return localStorage.getItem('dentalNumberingSystem') || 'FDI';
  });

  // Payment Logging Modal state
  const [activeTreatment, setActiveTreatment] = useState(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [loggingPayment, setLoggingPayment] = useState(false);

  // Edit status modal state
  const [editingStatusTreatment, setEditingStatusTreatment] = useState(null);
  const [newStatus, setNewStatus] = useState('Planned');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Billing Modal states
  const [billingOpen, setBillingOpen] = useState(false);
  const [billingInitData, setBillingInitData] = useState({});

  // Selected treatments for multi-procedure billing
  const [selectedTreatments, setSelectedTreatments] = useState([]);

  // Quotations & Estimates state
  const [mainTab, setMainTab] = useState('treatments'); // 'treatments' | 'quotations'
  const [quotations, setQuotations] = useState([]);
  const [quotationsLoading, setQuotationsLoading] = useState(false);
  const [quotationModalOpen, setQuotationModalOpen] = useState(false);
  const [selectedQuotationForEdit, setSelectedQuotationForEdit] = useState(null);

  // Convert to Plan Procedure modal state
  const [convertingQuotation, setConvertingQuotation] = useState(null);
  const [convertAdvance, setConvertAdvance] = useState('');
  const [isConverting, setIsConverting] = useState(false);

  // View Mode: 'grouped' (default) or 'detailed'
  const [viewMode, setViewMode] = useState('grouped');
  const [expandedGroupTeeth, setExpandedGroupTeeth] = useState(null);
  const [customProcedures, setCustomProcedures] = useState([]);

  const fetchCustomProcedures = async () => {
    try {
      const res = await dentistApi.getCustomProcedures(patientData?.assignedDoctorId);
      setCustomProcedures(Array.isArray(res) ? res : []);
    } catch {
      // ignore fallback to local preset colors
    }
  };

  useEffect(() => {
    fetchCustomProcedures();
    window.addEventListener('clinicServicesUpdated', fetchCustomProcedures);
    return () => window.removeEventListener('clinicServicesUpdated', fetchCustomProcedures);
  }, [patientData?.assignedDoctorId]);

  const serviceColorByName = React.useMemo(() => {
    const merged = mergeServiceSuggestions(STANDARD_DENTAL_PROCEDURES, customProcedures);
    const map = new Map();
    merged.forEach((s) => {
      if (s?.name) map.set(String(s.name).trim().toLowerCase(), s.color || getDeterministicServiceColor(s.name));
    });
    return map;
  }, [customProcedures]);

  const getServiceColor = (procName) => {
    const key = String(procName || '').trim().toLowerCase();
    return serviceColorByName.get(key) || getDeterministicServiceColor(procName);
  };

  // Group treatments by procedure name
  const groupedTreatments = React.useMemo(() => {
    const groups = {};
    (treatments || []).forEach(item => {
      const procName = item.procedure || 'General Procedure';
      if (!groups[procName]) {
        groups[procName] = {
          procedure: procName,
          items: [],
          teeth: [],
          totalEst: 0,
          totalDisc: 0,
          totalNet: 0,
          totalPaid: 0,
          totalDue: 0,
          statuses: new Set(),
          priorities: new Set()
        };
      }
      const g = groups[procName];
      g.items.push(item);
      if (item.toothNumber && !g.teeth.includes(item.toothNumber)) {
        g.teeth.push(item.toothNumber);
      }
      g.totalEst += (item.estimatedCost || 0);
      g.totalDisc += (item.discount || 0);
      g.totalNet += (item.netAmount || 0);
      g.totalPaid += (item.paidAmount || 0);
      g.totalDue += (item.dueAmount || 0);
      if (item.status) g.statuses.add(item.status);
      if (item.priority) g.priorities.add(item.priority);
    });
    return Object.values(groups);
  }, [treatments]);

  // Synchronize numbering system choice across other dental tabs dynamically
  useEffect(() => {
    const syncSystem = () => {
      setNumberingSystem(localStorage.getItem('dentalNumberingSystem') || 'FDI');
    };
    window.addEventListener('dentalNumberingSystemChanged', syncSystem);
    return () => {
      window.removeEventListener('dentalNumberingSystemChanged', syncSystem);
    };
  }, []);

  const fetchTreatments = async () => {
    try {
      setLoading(true);
      const res = await dentistApi.getPatientTreatments(patientId);
      setTreatments(res || []);
    } catch (err) {
      console.error('Error fetching patient treatments:', err);
      toast.error('Failed to load treatment plan.');
    } finally {
      setLoading(false);
    }
  };

  const fetchQuotations = async () => {
    try {
      setQuotationsLoading(true);
      const res = await dentistApi.getPatientQuotations(patientId);
      setQuotations(res?.quotations || []);
    } catch (err) {
      console.error('Error fetching quotations:', err);
    } finally {
      setQuotationsLoading(false);
    }
  };

  useEffect(() => {
    fetchTreatments();
    fetchQuotations();
    setSelectedTreatments([]);
  }, [patientId]);

  const handleDeleteQuotation = async (id) => {
    if (!window.confirm('Are you sure you want to delete this treatment quotation?')) return;
    try {
      await dentistApi.deleteQuotation(id);
      toast.success('Quotation deleted successfully.');
      fetchQuotations();
    } catch (err) {
      console.error('Error deleting quotation:', err);
      toast.error('Failed to delete quotation.');
    }
  };

  const handleConvertQuotationSubmit = async (e) => {
    e.preventDefault();
    if (!convertingQuotation) return;
    setIsConverting(true);
    try {
      await dentistApi.convertQuotationToPlan(convertingQuotation._id, {
        paidAmount: Number(convertAdvance) || 0,
      });
      toast.success('Quotation converted to active planned procedures!');
      setConvertingQuotation(null);
      setConvertAdvance('');
      fetchTreatments();
      fetchQuotations();
      setMainTab('treatments');
    } catch (err) {
      console.error('Error converting quotation:', err);
      toast.error('Failed to convert quotation.');
    } finally {
      setIsConverting(false);
    }
  };

  const handleDownloadQuotationPDF = async (q) => {
    try {
      const blob = await dentistApi.downloadQuotationPDF(q._id);
      const url = window.URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `Quotation-${q.quotationNumber}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
    } catch (err) {
      toast.error('Could not download PDF');
    }
  };

  const handleSendQuotationWhatsApp = async (q) => {
    const phone = q.patientPhone || patientData?.mobile || patientData?.phone;
    if (!phone) {
      toast.error('No phone number available for WhatsApp');
      return;
    }
    try {
      await dentistApi.sendQuotationWhatsApp(q._id, { phone });
      toast.success('Quotation sent via WhatsApp!');
    } catch (err) {
      const cleanPhone = phone.replace(/\D/g, '').slice(-10);
      const summaryText = `Hello ${q.patientName || 'Patient'},\n\nHere is your Treatment Estimate (${q.quotationNumber}):\n\n` +
        q.items.map(it => `• ${it.procedure} (${it.toothDisplay}): ₹${it.totalCost}`).join('\n') +
        `\n\nTotal Estimated Amount: ₹${q.totalAmount}\nValidity: 30 Days\n\nThank you!`;
      window.open(`https://wa.me/91${cleanPhone}?text=${encodeURIComponent(summaryText)}`, '_blank');
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this treatment plan item?')) return;
    try {
      await dentistApi.deleteTreatment(id);
      toast.success('Treatment plan item deleted.');
      fetchTreatments();
    } catch (err) {
      console.error('Error deleting treatment:', err);
      toast.error('Failed to delete item.');
    }
  };

  const handleLogPaymentSubmit = async (e) => {
    e.preventDefault();
    const pAmt = Number(paymentAmount);
    if (!pAmt || isNaN(pAmt) || pAmt <= 0) {
      toast.error('Please enter a valid payment amount');
      return;
    }

    const currentDue = activeTreatment.dueAmount;
    if (pAmt > currentDue + 0.01) {
      toast.error(`Payment amount cannot exceed remaining due (₹${currentDue})`);
      return;
    }

    setLoggingPayment(true);
    try {
      if (activeTreatment.isGroup) {
        let remainingToAllocate = pAmt;
        const itemsWithDue = [...activeTreatment.items].filter(i => (i.dueAmount || 0) > 0);
        const savePromises = [];

        for (const item of itemsWithDue) {
          if (remainingToAllocate <= 0) break;
          const payForItem = Math.min(item.dueAmount, Math.round(remainingToAllocate * 100) / 100);
          remainingToAllocate = Math.max(0, Math.round((remainingToAllocate - payForItem) * 100) / 100);
          const updatedPaidAmount = (item.paidAmount || 0) + payForItem;
          const isFull = updatedPaidAmount >= item.netAmount;

          savePromises.push(
            dentistApi.updateTreatment(item._id, {
              paidAmount: updatedPaidAmount,
              status: isFull ? 'Completed' : item.status
            })
          );
        }
        await Promise.all(savePromises);
        toast.success(`Payment of ₹${pAmt} logged successfully for ${activeTreatment.procedure}!`);
      } else {
        const updatedPaidAmount = (activeTreatment.paidAmount || 0) + pAmt;
        const isFull = updatedPaidAmount >= activeTreatment.netAmount;

        await dentistApi.updateTreatment(activeTreatment._id, {
          paidAmount: updatedPaidAmount,
          status: isFull ? 'Completed' : activeTreatment.status
        });
        toast.success(`Payment of ₹${pAmt} logged successfully!`);
      }

      setActiveTreatment(null);
      setPaymentAmount('');
      fetchTreatments();
    } catch (err) {
      console.error('Error logging payment:', err);
      toast.error('Failed to record payment log.');
    } finally {
      setLoggingPayment(false);
    }
  };

  const handleStatusUpdateSubmit = async (e) => {
    e.preventDefault();
    setUpdatingStatus(true);
    try {
      await dentistApi.updateTreatment(editingStatusTreatment._id, {
        status: newStatus
      });
      toast.success(`Status updated to ${newStatus}`);
      setEditingStatusTreatment(null);
      fetchTreatments();
    } catch (err) {
      console.error('Error updating status:', err);
      toast.error('Failed to update procedure status.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  // billing integration: generates invoice prefilled on billing panel
  const handleGenerateInvoice = (treatment) => {
    try {
      // Find the most relevant appointment for billing
      let appointmentId = null;
      let appointmentDate = null;
      let appointmentTime = null;

      if (appointments && appointments.length > 0) {
        // Sort appointments by date descending (most recent first)
        const sorted = [...appointments].sort((a, b) => new Date(b.date) - new Date(a.date));
        
        // 1. Try to find a scheduled/confirmed/pending appointment
        const active = sorted.find(a => ['confirmed', 'pending', 'scheduled'].includes(a.status?.toLowerCase()));
        const relevantAppt = active || sorted[0];

        if (relevantAppt) {
          appointmentId = relevantAppt._id || relevantAppt.id;
          appointmentDate = relevantAppt.date;
          appointmentTime = relevantAppt.time;
        }
      }

      const initData = {
        billType: 'Dental',
        patientId: patientData.patientId || patientData._id,
        patientName: patientData.fullName || `${patientData.firstName} ${patientData.lastName}`,
        contactNumber: patientData.mobile || patientData.contactNumber || '',
        patientAddress: patientData.address || '',
        age: patientData.age || '',
        gender: patientData.gender || '',
        bloodGroup: patientData.bloodGroup || '',
        email: patientData.email || '',
        doctorId: treatment.doctorId || patientData.assignedDoctorId || user?._id || 'System',
        doctorName: treatment.doctorName || patientData.assignedDoctor || user?.name || 'General Clinic',
        total: treatment.estimatedCost,
        discount: treatment.discount || 0,
        discountType: 'fixed',
        paid: treatment.paidAmount !== undefined ? treatment.paidAmount : treatment.netAmount,
        paymentMode: 'cash',
        notes: `Dental treatment plan invoice generated for ${getToothDisplayName(treatment.toothNumber, numberingSystem)}. Notes: ${treatment.notes || ''}`,
        appointmentId,
        appointmentDate,
        appointmentTime,
        items: [{
          description: `${getToothDisplayName(treatment.toothNumber, numberingSystem)} - ${treatment.procedure}`,
          qty: 1,
          quantity: 1,
          price: treatment.estimatedCost,
          unitPrice: treatment.estimatedCost,
          discount: treatment.discount || 0,
          total: treatment.netAmount,
          cost: treatment.netAmount
        }]
      };

      setBillingInitData(initData);
      setBillingOpen(true);
    } catch (err) {
      console.error('Error opening dental billing modal:', err);
      toast.error('Failed to open billing modal.');
    }
  };

  const handleToggleSelect = (id) => {
    setSelectedTreatments(prev => 
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAll = () => {
    if (selectedTreatments.length === treatments.length) {
      setSelectedTreatments([]);
    } else {
      setSelectedTreatments(treatments.map(t => t._id));
    }
  };

  const handleGenerateInvoiceForSelected = () => {
    const selectedList = treatments.filter(t => selectedTreatments.includes(t._id));
    if (selectedList.length === 0) {
      toast.error("Please select at least one procedure to generate a bill.");
      return;
    }

    try {
      // Find the most relevant appointment for billing
      let appointmentId = null;
      let appointmentDate = null;
      let appointmentTime = null;

      if (appointments && appointments.length > 0) {
        const sorted = [...appointments].sort((a, b) => new Date(b.date) - new Date(a.date));
        const active = sorted.find(a => ['confirmed', 'pending', 'scheduled'].includes(a.status?.toLowerCase()));
        const relevantAppt = active || sorted[0];

        if (relevantAppt) {
          appointmentId = relevantAppt._id || relevantAppt.id;
          appointmentDate = relevantAppt.date;
          appointmentTime = relevantAppt.time;
        }
      }

      // Sum values
      const totalEstimated = selectedList.reduce((acc, t) => acc + (t.estimatedCost || 0), 0);
      const totalDiscount = selectedList.reduce((acc, t) => acc + (t.discount || 0), 0);
      const totalPaid = selectedList.reduce((acc, t) => acc + (t.paidAmount || 0), 0);
      const totalNet = selectedList.reduce((acc, t) => acc + (t.netAmount || 0), 0);

      // Create aggregated notes
      const notesArray = selectedList.map(t => `${getToothDisplayName(t.toothNumber, numberingSystem)}: ${t.procedure}`).join(', ');

      const initData = {
        billType: 'Dental',
        patientId: patientData.patientId || patientData._id,
        patientName: patientData.fullName || `${patientData.firstName} ${patientData.lastName}`,
        contactNumber: patientData.mobile || patientData.contactNumber || '',
        patientAddress: patientData.address || '',
        age: patientData.age || '',
        gender: patientData.gender || '',
        bloodGroup: patientData.bloodGroup || '',
        email: patientData.email || '',
        doctorId: selectedList[0].doctorId || patientData.assignedDoctorId || user?._id || 'System',
        doctorName: selectedList[0].doctorName || patientData.assignedDoctor || user?.name || 'General Clinic',
        total: totalEstimated,
        discount: totalDiscount,
        discountType: 'fixed',
        paid: totalPaid,
        paymentMode: 'cash',
        notes: `Dental treatments invoice generated for: ${notesArray}`,
        appointmentId,
        appointmentDate,
        appointmentTime,
        items: selectedList.map(t => ({
          description: `${getToothDisplayName(t.toothNumber, numberingSystem)} - ${t.procedure}`,
          qty: 1,
          quantity: 1,
          price: t.estimatedCost,
          unitPrice: t.estimatedCost,
          discount: t.discount || 0,
          total: t.netAmount,
          cost: t.netAmount,
          treatmentId: t._id
        }))
      };

      setBillingInitData(initData);
      setBillingOpen(true);
    } catch (err) {
      console.error('Error opening dental billing modal:', err);
      toast.error('Failed to open billing modal.');
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-indigo-600"></div>
      </div>
    );
  }

  return (
    <div className="p-3 sm:p-5 bg-white border border-slate-100 rounded-xl mt-0 shadow-sm space-y-3 sm:space-y-4">
      {/* Primary Section Switcher */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 bg-slate-50 p-1.5 sm:p-2 rounded-xl border border-slate-200">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setMainTab('treatments')}
            className={`px-3 py-1.5 rounded-lg text-xs font-normal transition-all flex items-center gap-1.5 cursor-pointer ${
              mainTab === 'treatments'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-indigo-600 hover:bg-slate-200/50'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5" /> Active Plan ({treatments.length})
          </button>
          <button
            type="button"
            onClick={() => setMainTab('quotations')}
            className={`px-3 py-1.5 rounded-lg text-xs font-normal transition-all flex items-center gap-1.5 cursor-pointer ${
              mainTab === 'quotations'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-amber-600 hover:bg-slate-200/50'
            }`}
          >
            <FileText className="w-3.5 h-3.5" /> Estimates ({quotations.length})
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onOpenDentalChart?.()}
            className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-normal rounded-lg shadow-sm flex items-center gap-1 transition-all cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Create Treatment Plan
          </button>

          {mainTab === 'quotations' && (
            <button
              type="button"
              onClick={() => {
                setSelectedQuotationForEdit(null);
                setQuotationModalOpen(true);
              }}
              className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-normal rounded-lg shadow-sm flex items-center gap-1 transition-all cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> New Estimate
            </button>
          )}
        </div>
      </div>

      {mainTab === 'quotations' ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-xs sm:text-sm font-normal text-slate-800 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-amber-600" /> Patient Treatment Estimates
              </h4>
              <p className="text-[11px] text-slate-400 font-normal">
                Estimates given to patient prior to procedure commencement
              </p>
            </div>
            <span className="px-2 py-0.5 bg-amber-50 text-amber-800 text-[10px] font-normal rounded-md border border-amber-200">
              {quotations.length} {quotations.length === 1 ? 'Estimate' : 'Estimates'}
            </span>
          </div>

          {quotations.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-slate-400 bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
              <FileText className="w-8 h-8 mb-2 opacity-40 text-amber-500" />
              <p className="font-normal text-xs text-slate-600">No treatment estimates created for this patient yet.</p>
              <button
                type="button"
                onClick={() => {
                  setSelectedQuotationForEdit(null);
                  setQuotationModalOpen(true);
                }}
                className="mt-4 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-md shadow-amber-600/20 flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Create First Quotation
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {quotations.map((q) => {
                const isConverted = q.status === 'Converted';
                return (
                  <div
                    key={q._id}
                    className={`bg-white border rounded-2xl p-5 shadow-sm transition-all ${
                      isConverted ? 'border-emerald-200 bg-emerald-50/20' : 'border-slate-200 hover:border-amber-300'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                      <div className="flex items-center gap-3">
                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-xs ${
                          isConverted ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                        }`}>
                          <FileText className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-black text-sm text-slate-900">{q.quotationNumber}</span>
                            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                              isConverted
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                : 'bg-amber-100 text-amber-800 border border-amber-300'
                            }`}>
                              {isConverted ? '✓ Converted to Treatment' : q.status}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 font-bold">
                            Date: {format(new Date(q.date || q.createdAt), 'dd MMM, yyyy')} | Valid Until: {format(new Date(q.validUntil), 'dd MMM, yyyy')}
                          </p>
                        </div>
                      </div>

                      <div className="text-right">
                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Total Estimate</p>
                        <p className="text-xl font-black text-amber-700">₹{Number(q.totalAmount).toLocaleString('en-IN')}</p>
                      </div>
                    </div>

                    {/* Procedures List */}
                    <div className="py-3 space-y-1.5">
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Proposed Treatments:</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {q.items.map((it, idx) => (
                          <div key={idx} className="bg-slate-50 p-2.5 rounded-xl border border-slate-100 flex justify-between items-center text-xs">
                            <div>
                              <span className="font-black text-slate-800">{it.procedure}</span>
                              <span className="text-[11px] font-bold text-indigo-600 block">Teeth: {it.toothDisplay}</span>
                            </div>
                            <span className="font-black text-slate-900">₹{it.totalCost}</span>
                          </div>
                        ))}
                      </div>
                      {q.notes && (
                        <p className="text-[11px] text-slate-500 italic mt-2">
                          Note: {q.notes}
                        </p>
                      )}
                    </div>

                    {/* Card Actions */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedQuotationForEdit(q);
                            setQuotationModalOpen(true);
                          }}
                          className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1"
                          title="View / Edit quotation"
                        >
                          <Eye className="w-3.5 h-3.5" /> View
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadQuotationPDF(q)}
                          className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1"
                          title="Download PDF"
                        >
                          <Download className="w-3.5 h-3.5" /> PDF
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSendQuotationWhatsApp(q)}
                          className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1"
                          title="Send to patient via WhatsApp"
                        >
                          <Send className="w-3.5 h-3.5" /> WhatsApp
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteQuotation(q._id)}
                          className="p-1.5 hover:bg-rose-50 text-slate-400 hover:text-rose-600 rounded-lg transition-colors cursor-pointer"
                          title="Delete quotation"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Convert to Plan Button */}
                      {!isConverted ? (
                        <button
                          type="button"
                          onClick={() => {
                            setConvertingQuotation(q);
                            setConvertAdvance('');
                          }}
                          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
                        >
                          <Check className="w-4 h-4" /> Convert to Plan Procedure
                        </button>
                      ) : (
                        <span className="text-xs font-black text-emerald-700 flex items-center gap-1">
                          ✓ Treatment Planned & Executing
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-100 pb-4 gap-3">
        <div className="flex items-center gap-2">
          <ClipboardList className="w-5 h-5 text-indigo-600" />
          <h3 className="text-sm font-black text-indigo-900 uppercase tracking-wider">
            Patient Treatment Plan & procedure Ledger
          </h3>
        </div>

        <div className="flex items-center gap-3">
          {/* View Toggle */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setViewMode('grouped')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border-none ${
                viewMode === 'grouped'
                  ? 'bg-white text-indigo-600 shadow-sm font-black'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <Layers size={13} /> Grouped View
            </button>
            <button
              type="button"
              onClick={() => setViewMode('detailed')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border-none ${
                viewMode === 'detailed'
                  ? 'bg-white text-indigo-600 shadow-sm font-black'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <List size={13} /> Detailed View
            </button>
          </div>

          <span className="px-3 py-1 bg-indigo-50 text-indigo-600 text-xs font-black rounded-xl">
            {groupedTreatments.length} {groupedTreatments.length === 1 ? 'Procedure' : 'Procedures'} ({treatments.length} Teeth)
          </span>
        </div>
      </div>

      <AnimatePresence>
        {selectedTreatments.length > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0, y: -10 }}
            animate={{ opacity: 1, height: 'auto', y: 0 }}
            exit={{ opacity: 0, height: 0, y: -10 }}
            className="overflow-hidden"
          >
            <div className="flex flex-col sm:flex-row items-center justify-between bg-indigo-50/55 border border-indigo-100 p-4 rounded-2xl shadow-sm gap-4">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 bg-indigo-600 rounded-full animate-pulse"></span>
                <p className="text-xs font-black text-indigo-900 uppercase tracking-wider">
                  {selectedTreatments.length} {selectedTreatments.length === 1 ? 'Procedure' : 'Procedures'} Selected for Invoice
                </p>
              </div>
              <button
                onClick={handleGenerateInvoiceForSelected}
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black rounded-xl uppercase tracking-wider shadow-md shadow-indigo-600/10 flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <IndianRupee className="w-3.5 h-3.5" /> Generate Bill Invoice
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {treatments.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-slate-400">
          <Smile className="w-12 h-12 mb-3 opacity-40 text-indigo-400" />
          <p className="font-bold text-sm">No procedures planned yet. Go to Dental Chart to assign treatments.</p>
          {onOpenDentalChart && (
            <button
              type="button"
              onClick={onOpenDentalChart}
              className="mt-4 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-sm flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Create Treatment Plan
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/50">
                <th className="p-3 w-10">
                  <input
                    type="checkbox"
                    checked={treatments.length > 0 && selectedTreatments.length === treatments.length}
                    onChange={handleToggleSelectAll}
                    className="w-4 h-4 rounded text-indigo-600 border-slate-300 focus:ring-indigo-500 cursor-pointer accent-indigo-600"
                  />
                </th>
                <th className="p-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">
                  {viewMode === 'grouped' ? 'Teeth' : 'Tooth'}
                </th>
                <th className="p-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Procedure</th>
                <th className="p-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Pricing (₹)</th>
                <th className="p-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Status</th>
                <th className="p-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Priority</th>
                <th className="p-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {viewMode === 'grouped' ? (
                // --- GROUPED VIEW ---
                groupedTreatments.map((group, idx) => {
                  const groupItemIds = group.items.map(i => i._id);
                  const isAllSelected = groupItemIds.every(id => selectedTreatments.includes(id));
                  const isSomeSelected = groupItemIds.some(id => selectedTreatments.includes(id));
                  const isPopoverOpen = expandedGroupTeeth === group.procedure;
                  const statusList = Array.from(group.statuses).join(', ');
                  const priorityList = Array.from(group.priorities).join(', ');

                  return (
                    <tr key={idx} className="hover:bg-slate-50/40 transition-colors">
                      <td className="p-3 w-10">
                        <input
                          type="checkbox"
                          checked={isAllSelected}
                          ref={el => { if (el) el.indeterminate = !isAllSelected && isSomeSelected; }}
                          onChange={() => {
                            if (isAllSelected) {
                              setSelectedTreatments(prev => prev.filter(id => !groupItemIds.includes(id)));
                            } else {
                              setSelectedTreatments(prev => Array.from(new Set([...prev, ...groupItemIds])));
                            }
                          }}
                          className="w-4 h-4 rounded text-indigo-600 border-slate-300 focus:ring-indigo-500 cursor-pointer accent-indigo-600"
                        />
                      </td>
                      <td className="p-3 relative">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setExpandedGroupTeeth(isPopoverOpen ? null : group.procedure)}
                            className="inline-flex px-2.5 py-1 rounded-xl bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 transition-colors items-center gap-1.5 font-bold text-xs text-indigo-700 cursor-pointer shadow-sm"
                            title="Click to view teeth list"
                          >
                            <span>Teeth ({group.teeth.length})</span>
                            <Eye size={13} className="text-indigo-600" />
                          </button>
                        </div>

                        {/* Teeth List Popover */}
                        {isPopoverOpen && (
                          <div className="absolute top-full left-0 z-50 mt-1 bg-slate-900 text-white p-3 rounded-2xl shadow-2xl min-w-[200px] border border-slate-700 animate-in fade-in zoom-in-95">
                            <div className="font-bold text-[10px] text-teal-400 uppercase tracking-wider mb-2 flex items-center justify-between border-b border-slate-800 pb-1">
                              <span>Teeth ({group.teeth.length})</span>
                              <button onClick={() => setExpandedGroupTeeth(null)} className="text-slate-400 hover:text-white cursor-pointer">
                                <X size={12} />
                              </button>
                            </div>
                            <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto custom-scrollbar">
                              {group.teeth.map(tNum => (
                                <span key={tNum} className="px-2 py-0.5 bg-slate-800 text-white rounded-md font-semibold text-xs border border-slate-700">
                                  Tooth #{getToothLabel(tNum, numberingSystem)}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="p-3">
                        <p className="font-black text-slate-800 text-sm flex items-center gap-2">
                          <span
                            className="w-3 h-3 rounded-[3px] border border-black/15 shrink-0"
                            style={{ backgroundColor: getServiceColor(group.procedure) }}
                          />
                          <span>{group.procedure}</span>
                        </p>
                        <p className="text-[10px] text-slate-400 font-bold">
                          {group.items[0]?.notes || `${group.items.length} tooth procedure(s)`}
                        </p>
                      </td>
                      <td className="p-3">
                        <div className="text-xs space-y-0.5">
                          <p className="font-bold text-slate-400">Est: <span className="font-black text-slate-700">₹{group.totalEst}</span></p>
                          {group.totalDisc > 0 && <p className="font-bold text-emerald-500">Disc: <span className="font-black">-₹{group.totalDisc}</span></p>}
                          <p className="font-bold text-indigo-500">Net: <span className="font-black">₹{group.totalNet}</span></p>
                          <p className="font-bold text-slate-400">Paid: <span className="font-black text-emerald-600">₹{group.totalPaid}</span></p>
                          {group.totalDue > 0 && <p className="font-bold text-rose-500">Due: <span className="font-black">₹{group.totalDue}</span></p>}
                        </div>
                      </td>
                      <td className="p-3">
                        <span className={`inline-flex px-2.5 py-1 text-[10px] font-black rounded-lg uppercase tracking-wider ${
                          statusList.includes('Completed') ? 'bg-emerald-50 text-emerald-600 border border-emerald-100' :
                          statusList.includes('In Progress') ? 'bg-amber-50 text-amber-600 border border-amber-100' :
                          'bg-cyan-50 text-cyan-600 border border-cyan-100'
                        }`}>
                          {statusList || 'Planned'}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-widest ${
                          priorityList.includes('High') ? 'bg-rose-50 text-rose-600' : 'bg-slate-100 text-slate-600'
                        }`}>
                          {priorityList || 'Medium'}
                        </span>
                      </td>
                      <td className="p-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => {
                              setSelectedTreatments(groupItemIds);
                              handleGenerateInvoiceForSelected();
                            }}
                            className="p-2 bg-indigo-50 text-indigo-600 hover:bg-indigo-100 rounded-xl transition-all cursor-pointer"
                            title="Generate Bill for Procedure Group"
                          >
                            <IndianRupee className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => {
                              const totalGroupDue = Math.round(group.totalDue * 100) / 100;
                              setActiveTreatment({
                                isGroup: true,
                                procedure: group.procedure,
                                teeth: group.teeth,
                                dueAmount: totalGroupDue,
                                netAmount: Math.round(group.totalNet * 100) / 100,
                                paidAmount: Math.round(group.totalPaid * 100) / 100,
                                items: group.items
                              });
                              setPaymentAmount(totalGroupDue.toString());
                            }}
                            disabled={group.totalDue === 0}
                            className="p-2 bg-emerald-50 text-emerald-600 hover:bg-emerald-100 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl transition-all cursor-pointer"
                            title="Record Payment for Procedure"
                          >
                            <CreditCard className="w-4 h-4" />
                          </button>
                          <button
                            onClick={async () => {
                              if (!window.confirm(`Are you sure you want to delete "${group.procedure}" for all associated teeth?`)) return;
                              for (const item of group.items) {
                                await dentistApi.deleteTreatment(item._id);
                              }
                              toast.success(`Deleted procedure "${group.procedure}"`);
                              fetchTreatments();
                            }}
                            className="p-2 bg-red-50 text-red-600 hover:bg-red-100 rounded-xl transition-all cursor-pointer"
                            title="Delete Procedure Group"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                // --- DETAILED VIEW ---
                treatments.map((item) => (
                  <tr key={item._id} className="hover:bg-slate-50/40 transition-colors">
                    <td className="p-3 w-10">
                      <input
                        type="checkbox"
                        checked={selectedTreatments.includes(item._id)}
                        onChange={() => handleToggleSelect(item._id)}
                        className="w-4 h-4 rounded text-indigo-600 border-slate-300 focus:ring-indigo-500 cursor-pointer accent-indigo-600"
                      />
                    </td>
                    <td className="p-3">
                      <span 
                        className="inline-flex px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 items-center justify-center font-black text-xs text-slate-700 shadow-sm"
                        title={getToothDisplayName(item.toothNumber, numberingSystem)}
                      >
                        {getToothLabel(item.toothNumber, numberingSystem)}
                      </span>
                    </td>
                    <td className="p-3">
                      <p className="font-black text-slate-800 text-sm flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-[3px] border border-black/15 shrink-0"
                          style={{ backgroundColor: getServiceColor(item.procedure) }}
                        />
                        <span>{item.procedure}</span>
                      </p>
                      <p className="text-[10px] text-slate-400 font-bold">{item.notes || 'No description notes.'}</p>
                    </td>
                    <td className="p-3">
                      <div className="text-xs space-y-0.5">
                        <p className="font-bold text-slate-400">Est: <span className="font-black text-slate-700">₹{item.estimatedCost}</span></p>
                        {item.discount > 0 && <p className="font-bold text-emerald-500">Disc: <span className="font-black">-₹{item.discount}</span></p>}
                        <p className="font-bold text-indigo-500">Net: <span className="font-black">₹{item.netAmount}</span></p>
                        <p className="font-bold text-slate-400">Paid: <span className="font-black text-emerald-600">₹{item.paidAmount}</span></p>
                        {item.dueAmount > 0 && <p className="font-bold text-rose-500">Due: <span className="font-black">₹{item.dueAmount}</span></p>}
                      </div>
                    </td>
                    <td className="p-3">
                      <button
                        onClick={() => {
                          setEditingStatusTreatment(item);
                          setNewStatus(item.status);
                        }}
                        className={`inline-flex px-2.5 py-1 text-[10px] font-black rounded-lg uppercase tracking-wider transition-colors ${
                          item.status === 'Completed' ? 'bg-emerald-50 text-emerald-600 border border-emerald-100 hover:bg-emerald-100' :
                          item.status === 'In Progress' ? 'bg-amber-50 text-amber-600 border border-amber-100 hover:bg-amber-100' :
                          'bg-cyan-50 text-cyan-600 border border-cyan-100 hover:bg-cyan-100'
                        }`}
                      >
                        {item.status}
                      </button>
                    </td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-widest ${
                        item.priority === 'High' ? 'bg-rose-50 text-rose-600' : 'bg-slate-100 text-slate-600'
                      }`}>
                        {item.priority}
                      </span>
                    </td>
                    <td className="p-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => handleGenerateInvoice(item)}
                          className="p-2 bg-indigo-50 text-indigo-600 hover:bg-indigo-100 rounded-xl transition-all"
                          title="Generate Bill Invoice"
                        >
                          <IndianRupee className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => {
                            const itemDue = Math.round((item.dueAmount || 0) * 100) / 100;
                            setActiveTreatment({
                              ...item,
                              isGroup: false,
                              dueAmount: itemDue
                            });
                            setPaymentAmount(itemDue.toString());
                          }}
                          disabled={item.dueAmount === 0}
                          className="p-2 bg-emerald-50 text-emerald-600 hover:bg-emerald-100 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl transition-all cursor-pointer"
                          title="Record Local Payment"
                        >
                          <CreditCard className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(item._id)}
                          className="p-2 bg-red-50 text-red-600 hover:bg-red-100 rounded-xl transition-all"
                          title="Delete Procedure"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Record Payment Dialog */}
      <AnimatePresence>
        {activeTreatment && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl shadow-2xl w-full max-w-md border border-slate-200 overflow-hidden"
            >
              <div className="bg-emerald-600 p-6 text-white flex justify-between items-center">
                <div>
                  <h4 className="text-lg font-black uppercase tracking-tight">
                    {activeTreatment.isGroup ? 'Record Procedure Payment' : 'Record Tooth Payment'}
                  </h4>
                  <p className="text-xs opacity-80 font-semibold">
                    {activeTreatment.isGroup
                      ? `${activeTreatment.procedure} (${activeTreatment.teeth?.length || 0} ${activeTreatment.teeth?.length === 1 ? 'Tooth' : 'Teeth'})`
                      : `${getToothDisplayName(activeTreatment.toothNumber, numberingSystem)} • ${activeTreatment.procedure}`
                    }
                  </p>
                </div>
                <button 
                  onClick={() => setActiveTreatment(null)}
                  className="p-2 hover:bg-white/10 rounded-xl transition-all font-bold cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleLogPaymentSubmit} className="p-6 space-y-4">
                <div className="bg-emerald-50 rounded-2xl p-4 border border-emerald-100 flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-bold text-emerald-600 uppercase tracking-widest">Total Remaining Due</p>
                    <p className="text-2xl font-black text-emerald-800">₹{activeTreatment.dueAmount}</p>
                  </div>
                  <CheckCircle2 className="w-8 h-8 text-emerald-600 opacity-60 animate-pulse" />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Payment Amount (₹)</label>
                  <input
                    type="number"
                    required
                    placeholder="Enter amount to pay"
                    value={paymentAmount}
                    onChange={(e) => setPaymentAmount(e.target.value)}
                    className="border border-slate-200 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-700 outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Payment Method</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="border border-slate-200 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-700 outline-none focus:ring-2 focus:ring-emerald-500 bg-white"
                  >
                    <option value="Cash">Cash</option>
                    <option value="Card">Card</option>
                    <option value="UPI">UPI</option>
                  </select>
                </div>

                <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setActiveTreatment(null)}
                    className="px-5 py-2.5 border border-slate-200 text-slate-600 rounded-xl text-xs font-black uppercase tracking-wider hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={loggingPayment}
                    className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 disabled:opacity-60 shadow-lg shadow-emerald-600/10"
                  >
                    {loggingPayment ? 'Processing...' : 'Record Payment'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Edit Status Dialog */}
      <AnimatePresence>
        {editingStatusTreatment && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl shadow-2xl w-full max-w-sm border border-slate-200 overflow-hidden"
            >
              <div className="bg-indigo-600 p-6 text-white flex justify-between items-center">
                <div>
                  <h4 className="text-lg font-black uppercase tracking-tight">Update Status</h4>
                  <p className="text-xs opacity-80 font-semibold">{editingStatusTreatment.procedure}</p>
                </div>
                <button 
                  onClick={() => setEditingStatusTreatment(null)}
                  className="p-2 hover:bg-white/10 rounded-xl transition-all font-bold"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleStatusUpdateSubmit} className="p-6 space-y-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Select status</label>
                  <select
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value)}
                    className="border border-slate-200 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                  >
                    <option value="Planned">Planned</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Completed">Completed</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                </div>

                <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setEditingStatusTreatment(null)}
                    className="px-5 py-2.5 border border-slate-200 text-slate-600 rounded-xl text-xs font-black uppercase tracking-wider hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={updatingStatus}
                    className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 disabled:opacity-60 shadow-lg shadow-indigo-600/10"
                  >
                    {updatingStatus ? 'Updating...' : 'Update status'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

        </>
      )}

      {/* Dental Quotation Modal */}
      {quotationModalOpen && (
        <DentalQuotationModal
          patientId={patientId}
          patientData={patientData}
          existingQuotation={selectedQuotationForEdit}
          numberingSystem={numberingSystem}
          onClose={() => {
            setQuotationModalOpen(false);
            setSelectedQuotationForEdit(null);
          }}
          onSuccess={() => {
            setQuotationModalOpen(false);
            setSelectedQuotationForEdit(null);
            fetchQuotations();
          }}
        />
      )}

      {/* Convert to Plan Procedure Confirmation Modal */}
      {convertingQuotation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden"
          >
            <div className="bg-emerald-600 p-5 text-white flex justify-between items-center">
              <div>
                <h4 className="text-base font-black uppercase tracking-wide">Convert to Planned Treatment</h4>
                <p className="text-xs text-emerald-100 font-medium">Estimate #{convertingQuotation.quotationNumber}</p>
              </div>
              <button
                type="button"
                onClick={() => setConvertingQuotation(null)}
                className="w-8 h-8 rounded-xl bg-white/20 hover:bg-white/30 text-white flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleConvertQuotationSubmit} className="p-6 space-y-4">
              <div className="bg-emerald-50 p-3.5 rounded-2xl border border-emerald-200 text-xs text-slate-800">
                <p className="font-black text-emerald-950 mb-1">
                  Procedures ({convertingQuotation.items.length}):
                </p>
                <ul className="list-disc pl-4 space-y-0.5 font-bold text-slate-700">
                  {convertingQuotation.items.map((it, i) => (
                    <li key={i}>{it.procedure} ({it.toothDisplay}) — ₹{it.totalCost}</li>
                  ))}
                </ul>
                <div className="mt-2 pt-2 border-t border-emerald-200 flex justify-between font-black text-emerald-950">
                  <span>Total Amount:</span>
                  <span>₹{convertingQuotation.totalAmount}</span>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] font-black text-slate-700 uppercase tracking-widest">
                  Initial Advance Received Today (₹) — Optional
                </label>
                <input
                  type="number"
                  min="0"
                  max={convertingQuotation.totalAmount}
                  placeholder="0"
                  value={convertAdvance}
                  onChange={(e) => setConvertAdvance(e.target.value)}
                  className="border border-slate-300 rounded-xl px-3 py-2 text-sm font-black text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500 bg-white"
                />
                <span className="text-[10px] text-slate-500">
                  Leave 0 if payment will be collected after treatment.
                </span>
              </div>

              <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setConvertingQuotation(null)}
                  className="px-4 py-2 border border-slate-300 text-slate-700 rounded-xl text-xs font-black uppercase tracking-wider hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isConverting}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-md shadow-emerald-600/20 cursor-pointer disabled:opacity-50"
                >
                  {isConverting ? 'Converting...' : 'Confirm & Start Treatment'}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* billing modal overlay */}
      {billingOpen && (
        <BillingModal
          initialData={billingInitData}
          onClose={() => setBillingOpen(false)}
          onComplete={(newBill) => {
            setBillingOpen(false);
            setSelectedTreatments([]);
            fetchTreatments();
          }}
        />
      )}

    </div>
  );
};

export default DentalTreatmentTab;
