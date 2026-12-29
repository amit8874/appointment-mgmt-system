import React, { useState, useEffect, useRef } from 'react';
import { X, Plus, Trash2, IndianRupee, Calendar, ChevronDown } from 'lucide-react';
import { toast } from 'react-toastify';
import { useAuth } from '../../../context/AuthContext';
import { billingApi, dentistApi } from '../../../services/api';
import InvoiceTemplate from '../../../components/Shared/InvoiceTemplate';
import CustomBillNumberInputs, { useCustomBillNumbersPermission, buildCustomBillNumbersPayload } from '../../../components/Shared/CustomBillNumberInputs';
import { createPortal } from 'react-dom';
import {
  STANDARD_DENTAL_PROCEDURES,
  sanitizeNumericInput,
  mergeServiceSuggestions,
  getDeterministicServiceColor,
} from './dentalUtils';
import { STANDARD_DERMATOLOGY_PROCEDURES } from './dermatologyUtils';
import ServiceSuggestionInput from '../../../components/Shared/ServiceSuggestionInput';
import DateInput from '../../../components/common/DateInput';
import { getLocalTodayYMD } from '../../../utils/dateUtils';

const BillingPresetDropdown = ({ presets = [], selectedName = '', onSelect, dropdownHeader = 'Dental & Clinic Services' }) => {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, bottom: undefined, left: 0, width: 540, maxHeight: 420 });
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const updatePos = () => {
      if (!triggerRef.current) return;
      const rect = triggerRef.current.getBoundingClientRect();
      const maxW = Math.max(260, window.innerWidth - 24);
      const width = Math.min(Math.max(rect.width, 540), maxW);
      const spaceBelow = window.innerHeight - rect.bottom - 12;
      const spaceAbove = rect.top - 12;
      const openUpward = spaceBelow < 260 && spaceAbove > spaceBelow;
      const availableSpace = openUpward ? spaceAbove : spaceBelow;
      const maxHeight = Math.min(440, Math.max(200, availableSpace - 44));
      const left = Math.min(Math.max(12, rect.right - width), window.innerWidth - width - 12);
      const top = openUpward ? undefined : Math.max(12, rect.bottom + 6);
      const bottom = openUpward ? Math.max(12, window.innerHeight - rect.top + 6) : undefined;
      setCoords({ top, bottom, left, width, maxHeight });
    };
    updatePos();
    const handleOutside = (e) => {
      if (triggerRef.current?.contains(e.target)) return;
      if (menuRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('resize', updatePos);
    window.addEventListener('scroll', updatePos, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
    };
  }, [open]);

  const currentMatch = presets.find(
    (p) => p.name.toLowerCase() === String(selectedName || '').trim().toLowerCase()
  );

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="border border-slate-300 hover:border-indigo-400 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-800 outline-none bg-white cursor-pointer shadow-2xs max-w-[230px] flex items-center justify-between gap-2"
      >
        <span className="flex items-center gap-2 min-w-0">
          {(currentMatch?.color || currentMatch?.name) && (
            <span
              className="w-3 h-3 rounded-[3px] border border-black/15 shrink-0"
              style={{ backgroundColor: currentMatch.color || getDeterministicServiceColor(currentMatch.name) }}
            />
          )}
          <span className="truncate">
            {currentMatch
              ? currentMatch.name.replace(/ Treatment| Placement| Surgery/g, '')
              : 'Select from Presets...'}
          </span>
        </span>
        <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: 'fixed',
              ...(coords.top !== undefined ? { top: `${coords.top}px` } : {}),
              ...(coords.bottom !== undefined ? { bottom: `${coords.bottom}px` } : {}),
              left: `${coords.left}px`,
              width: `${coords.width}px`,
            }}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 z-[10060] overflow-hidden"
          >
            <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-600">
                {dropdownHeader}
              </span>
              <span className="text-[11px] font-semibold text-slate-500">
                {presets.length} services
              </span>
            </div>
            <div
              style={{ maxHeight: `${coords.maxHeight}px` }}
              className={`overflow-y-auto p-1.5 ${
                coords.width >= 480 ? 'grid grid-cols-1 sm:grid-cols-2 gap-1.5' : 'space-y-1'
              }`}
            >
              {presets.map((proc) => (
                <button
                  key={proc.name}
                  type="button"
                  onClick={() => {
                    onSelect(proc.name);
                    setOpen(false);
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-slate-100 hover:border-indigo-200 bg-white hover:bg-indigo-50 text-left text-[13px] font-bold text-slate-800 cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-4 h-4 rounded-[4px] border border-black/15 shrink-0"
                      style={{ backgroundColor: proc.color || getDeterministicServiceColor(proc.name) }}
                    />
                    <span className="truncate">
                      {proc.name.replace(/ Treatment| Placement| Surgery/g, '')}
                    </span>
                  </span>
                  {proc.defaultCost > 0 && (
                    <span className="text-xs font-bold text-indigo-600 shrink-0 tabular-nums">
                      ₹{Number(proc.defaultCost).toLocaleString('en-IN')}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

const DentalBillingCreatorModal = ({ patientId, patientData = {}, appointments = [], onClose, onComplete }) => {
  const { user, isDentistClinic, isDermatologyClinic } = useAuth();
  const clinicInfo = user?.organization || user?.organizationId || {};

  const [items, setItems] = useState([
    { description: '', toothNumber: '', qty: 1, price: '', discount: '', subtotal: 0, paymentMode: 'UPI', status: 'Paid', paidAmount: '', dueAmount: '' }
  ]);
  const [customProcedures, setCustomProcedures] = useState([]);

  useEffect(() => {
    const fetchCustomProcedures = async () => {
      try {
        const res = await dentistApi.getCustomProcedures(patientData?.assignedDoctorId);
        setCustomProcedures(res || []);
      } catch (err) {
        console.error('Error fetching custom procedures in billing creator:', err);
      }
    };
    fetchCustomProcedures();
    window.addEventListener('clinicServicesUpdated', fetchCustomProcedures);
    return () => window.removeEventListener('clinicServicesUpdated', fetchCustomProcedures);
  }, [patientData?.assignedDoctorId]);

  // Merge custom procedures and standard presets, keeping dental & skin defaults isolated to their respective clinic types
  const mergedPresets = React.useMemo(
    () =>
      mergeServiceSuggestions(
        isDentistClinic ? STANDARD_DENTAL_PROCEDURES : isDermatologyClinic ? STANDARD_DERMATOLOGY_PROCEDURES : [],
        customProcedures
      ),
    [customProcedures, isDentistClinic, isDermatologyClinic]
  );
  const [billDate, setBillDate] = useState(() => getLocalTodayYMD());
  const allowCustomBillNumbers = useCustomBillNumbersPermission(true);
  const [customNumbers, setCustomNumbers] = useState({ billId: '', invoiceNumber: '', receiptNumber: '' });
  const [overallDiscount, setOverallDiscount] = useState('');
  const [discountType, setDiscountType] = useState('percentage'); // 'percentage' or 'fixed'
  const [taxRate, setTaxRate] = useState('');
  const [amountPaid, setAmountPaid] = useState('');
  const [paymentMode, setPaymentMode] = useState('UPI');
  const [transactionId, setTransactionId] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [generatedBill, setGeneratedBill] = useState(null);

  // Auto-fill patient name/phone from patientData
  const patientName = patientData.fullName || `${patientData.firstName || ''} ${patientData.lastName || ''}`.trim() || 'Valued Patient';
  const patientPhone = patientData.mobile || patientData.contactNumber || '';
  const patientAddress = patientData.address || '';
  const age = patientData.age || '';
  const gender = patientData.gender || '';

  // Get most relevant appointment
  const getRelevantAppointment = () => {
    if (!appointments || appointments.length === 0) return {};
    const sorted = [...appointments].sort((a, b) => new Date(b.date) - new Date(a.date));
    const active = sorted.find(a => ['confirmed', 'pending', 'scheduled'].includes(a.status?.toLowerCase()));
    return active || sorted[0] || {};
  };

  const relevantAppt = getRelevantAppointment();

  // Handle changes for a specific item row
  const handleItemChange = (index, field, value) => {
    setItems(prev => {
      const updated = [...prev];
      const cur = { ...updated[index] };

      if (field === 'status') {
        cur.status = value;
        const sub = cur.subtotal || 0;
        const isEmptyRow = sub === 0 && (cur.price === '' || cur.price === undefined);
        if (value === 'Paid') {
          cur.paidAmount = isEmptyRow ? '' : sub;
          cur.dueAmount = isEmptyRow ? '' : 0;
        } else if (value === 'Pending') {
          cur.paidAmount = isEmptyRow ? '' : 0;
          cur.dueAmount = isEmptyRow ? '' : sub;
        } else if (value === 'Partial') {
          const curPaid = parseFloat(cur.paidAmount) || 0;
          if (curPaid <= 0 || curPaid >= sub) {
            cur.paidAmount = isEmptyRow ? '' : Math.round((sub / 2) * 100) / 100;
          }
          cur.dueAmount = isEmptyRow ? '' : Math.max(0, Math.round((sub - (parseFloat(cur.paidAmount) || 0)) * 100) / 100);
        }
      } else if (field === 'paidAmount') {
        const sub = cur.subtotal || 0;
        const cleaned = sanitizeNumericInput(value, { max: sub });
        const p = cleaned === '' ? 0 : (parseFloat(cleaned) || 0);
        cur.paidAmount = cleaned;
        cur.dueAmount = (cleaned === '' && sub === 0) ? '' : Math.max(0, Math.round((sub - p) * 100) / 100);
        cur.status = (parseFloat(cur.dueAmount) || 0) === 0 && sub > 0 ? 'Paid' : (p > 0 ? 'Partial' : (sub > 0 ? 'Pending' : cur.status));
      } else if (field === 'dueAmount') {
        const sub = cur.subtotal || 0;
        const cleaned = sanitizeNumericInput(value, { max: sub });
        const d = cleaned === '' ? 0 : (parseFloat(cleaned) || 0);
        cur.dueAmount = cleaned;
        cur.paidAmount = (cleaned === '' && sub === 0) ? '' : Math.max(0, Math.round((sub - d) * 100) / 100);
        cur.status = d === 0 && sub > 0 ? 'Paid' : ((parseFloat(cur.paidAmount) || 0) > 0 ? 'Partial' : (sub > 0 ? 'Pending' : cur.status));
      } else {
        cur[field] = value;
        if (field === 'description' && (cur.price === '' || cur.price === undefined)) {
          const match = mergedPresets.find(
            (p) => p.name.toLowerCase() === String(value || '').trim().toLowerCase()
          );
          if (match && match.defaultCost > 0) {
            cur.price = match.defaultCost;
          }
        }
        // Calculate item subtotal
        const qty = parseFloat(field === 'qty' ? value : cur.qty) || 0;
        const price = parseFloat(field === 'price' ? value : cur.price) || 0;
        const discountPercent = parseFloat(field === 'discount' ? value : cur.discount) || 0;
        const basePrice = qty * price;
        const discountAmount = (basePrice * discountPercent) / 100;
        const sub = Math.max(0, parseFloat((basePrice - discountAmount).toFixed(2)));
        cur.subtotal = sub;

        const isEmptyRow = sub === 0 && (cur.price === '' || cur.price === undefined);
        if (cur.status === 'Paid') {
          cur.paidAmount = isEmptyRow ? '' : sub;
          cur.dueAmount = isEmptyRow ? '' : 0;
        } else if (cur.status === 'Pending') {
          cur.paidAmount = isEmptyRow ? '' : 0;
          cur.dueAmount = isEmptyRow ? '' : sub;
        } else {
          const prevPaid = parseFloat(cur.paidAmount) || 0;
          cur.paidAmount = isEmptyRow ? '' : Math.min(sub, prevPaid);
          cur.dueAmount = isEmptyRow ? '' : Math.max(0, Math.round((sub - cur.paidAmount) * 100) / 100);
        }
      }

      updated[index] = cur;
      return updated;
    });
  };

  const handleAddItem = () => {
    setItems(prev => [...prev, { 
      description: '', 
      toothNumber: '', 
      qty: 1, 
      price: '', 
      discount: '', 
      subtotal: 0, 
      paymentMode: paymentMode || 'UPI',
      status: 'Paid',
      paidAmount: '',
      dueAmount: ''
    }]);
  };

  const handleRemoveItem = (index) => {
    if (items.length === 1) {
      toast.warning('A bill must contain at least one item');
      return;
    }
    setItems(prev => prev.filter((_, i) => i !== index));
  };

  const handlePresetSelect = (index, presetName) => {
    const preset = mergedPresets.find(p => p.name === presetName);
    if (!preset) return;

    handleItemChange(index, 'description', preset.name);
    handleItemChange(index, 'price', preset.defaultCost);
  };

  // Calculations
  const calculateItemsSubtotal = () => {
    return items.reduce((sum, item) => sum + ((parseFloat(item.qty) || 0) * (parseFloat(item.price) || 0)), 0);
  };

  const calculateItemsDiscount = () => {
    return items.reduce((sum, item) => {
      const qty = parseFloat(item.qty) || 0;
      const price = parseFloat(item.price) || 0;
      const discountPercent = parseFloat(item.discount) || 0;
      return sum + ((qty * price * discountPercent) / 100);
    }, 0);
  };

  const calculateOverallDiscountValue = () => {
    const subtotal = calculateItemsSubtotal();
    const itemDiscounts = calculateItemsDiscount();
    const subtotalAfterItemDiscounts = Math.max(0, subtotal - itemDiscounts);
    const discVal = parseFloat(overallDiscount) || 0;

    if (discountType === 'percentage') {
      return parseFloat(((subtotalAfterItemDiscounts * discVal) / 100).toFixed(2));
    }
    return parseFloat(discVal.toFixed(2));
  };

  const calculateTotalDiscount = () => {
    return calculateItemsDiscount() + calculateOverallDiscountValue();
  };

  const calculateTaxableAmount = () => {
    const subtotal = calculateItemsSubtotal();
    const totalDiscount = calculateTotalDiscount();
    return Math.max(0, subtotal - totalDiscount);
  };

  const calculateTaxValue = () => {
    const taxable = calculateTaxableAmount();
    const taxVal = parseFloat(taxRate) || 0;
    return parseFloat(((taxable * taxVal) / 100).toFixed(2));
  };

  const calculateNetPayable = () => {
    const taxable = calculateTaxableAmount();
    const tax = calculateTaxValue();
    return parseFloat((taxable + tax).toFixed(2));
  };

  const calculateDue = () => {
    const payable = calculateNetPayable();
    const paid = parseFloat(amountPaid) || 0;
    return Math.max(0, parseFloat((payable - paid).toFixed(2)));
  };

  // Sync total paid amount and due from itemized treatment payments
  useEffect(() => {
    const totalItemPaid = items.reduce((sum, it) => sum + (parseFloat(it.paidAmount) || 0), 0);
    setAmountPaid(totalItemPaid > 0 ? totalItemPaid.toString() : '');
  }, [items]);

  const handleSubmit = async (action) => {
    setError('');

    // Validations
    if (items.some(item => !item.description.trim())) {
      setError('Please provide a description/procedure name for all items');
      return;
    }
    if (items.some(item => {
      const q = parseInt(item.qty);
      return isNaN(q) || q <= 0;
    })) {
      setError('Quantity must be at least 1 for all items');
      return;
    }
    if (items.some(item => (parseFloat(item.price) || 0) < 0)) {
      setError('Prices cannot be negative');
      return;
    }
    const payableCheck = calculateNetPayable();
    if (payableCheck <= 0) {
      setError('Total bill amount must be greater than ₹0. Please enter the procedure prices.');
      return;
    }

    setSubmitting(true);
    const payable = calculateNetPayable();
    const paid = parseFloat(amountPaid) || 0;
    
    let status = 'Pending';
    if (paid >= payable) {
      status = 'Paid';
    } else if (paid > 0) {
      status = 'Due';
    }

    const payload = {
      patientId: patientData.patientId || patientId || 'WALKIN',
      patientName,
      patientPhone,
      patientAddress,
      age,
      gender,
      doctorId: patientData.assignedDoctorId || user?._id || 'System',
      doctorName: patientData.assignedDoctor || user?.name || 'General Clinic',
      date: billDate ? new Date(billDate) : new Date(),
      billDate: billDate,
      amount: payable,
      subtotal: calculateItemsSubtotal(),
      discount: calculateTotalDiscount(),
      grossAmount: calculateItemsSubtotal(),
      discountAmount: calculateTotalDiscount(),
      taxableAmount: calculateTaxableAmount(),
      taxAmount: calculateTaxValue(),
      paidAmount: paid,
      dueAmount: calculateDue(),
      appointmentId: relevantAppt._id || relevantAppt.id || null,
      appointmentDate: relevantAppt.date || null,
      appointmentTime: relevantAppt.time || null,
      notes: notes.trim(),
      paymentMethod: (() => {
        const uniqueModes = [...new Set(items.map(it => it.paymentMode || paymentMode).filter(Boolean))];
        return uniqueModes.length > 1 ? 'Multiple' : (uniqueModes[0] || paymentMode || 'UPI');
      })(),
      transactionId: transactionId.trim() || null,
      billType: isDentistClinic ? 'Dental' : 'General',
      syncServiceCatalog: true,
      status,
      ...(allowCustomBillNumbers ? buildCustomBillNumbersPayload(customNumbers) : {}),
      installments: (() => {
        if (paid <= 0) return [];
        const instList = [];
        const baseRcpt = `RCPT-${String(Date.now()).slice(-4)}`;
        let remainingToAllocate = Math.round(paid * 100) / 100;
        items.forEach((it, idx) => {
          if (remainingToAllocate <= 0) return;
          const itPaid = parseFloat(it.paidAmount) || 0;
          if (itPaid > 0) {
            const alloc = Math.min(itPaid, remainingToAllocate);
            instList.push({
              date: billDate ? new Date(billDate) : new Date(),
              amount: Math.round(alloc * 100) / 100,
              paymentMethod: it.paymentMode || paymentMode || 'UPI',
              procedureName: it.description || 'Procedure',
              transactionId: transactionId.trim() || '',
              receiptNumber: items.length > 1 ? `${baseRcpt}-${idx + 1}` : baseRcpt,
              notes: (parseFloat(it.dueAmount) || 0) === 0 
                ? `Full payment for ${it.description || 'Procedure'}` 
                : `Part payment for ${it.description || 'Procedure'} (Pending: ₹${parseFloat(it.dueAmount) || 0})`
            });
            remainingToAllocate = Math.round((remainingToAllocate - alloc) * 100) / 100;
          }
        });
        if (remainingToAllocate > 0) {
          if (instList.length > 0) {
            instList[instList.length - 1].amount = Math.round((instList[instList.length - 1].amount + remainingToAllocate) * 100) / 100;
          } else {
            instList.push({
              date: billDate ? new Date(billDate) : new Date(),
              amount: remainingToAllocate,
              paymentMethod: paymentMode || 'UPI',
              procedureName: items[0]?.description || 'Procedure',
              transactionId: transactionId.trim() || '',
              receiptNumber: baseRcpt,
              notes: 'Payment'
            });
          }
        }
        return instList;
      })(),
      items: items.map(item => {
        const qtyVal = parseInt(item.qty) || 1;
        const priceVal = parseFloat(item.price) || 0;
        const discountPct = parseFloat(item.discount) || 0;
        const discountRupees = parseFloat(((qtyVal * priceVal * discountPct) / 100).toFixed(2));
        const itemPaymentMode = item.paymentMode || paymentMode || 'UPI';
        const itemPaid = parseFloat(item.paidAmount) || 0;
        const itemDue = Math.max(0, Math.round(((item.subtotal || 0) - itemPaid) * 100) / 100);
        const itemStatus = item.status || (itemDue === 0 ? 'Paid' : (itemPaid > 0 ? 'Partial' : 'Pending'));
        return {
          description: item.description,
          procedureName: item.description,
          toothNumber: item.toothNumber || '',
          paymentMode: itemPaymentMode,
          paymentMethod: itemPaymentMode,
          qty: qtyVal,
          quantity: qtyVal,
          unitPrice: priceVal,
          cost: priceVal,
          price: priceVal,
          discountPercent: discountPct,
          discount: discountRupees,
          discountAmount: discountRupees,
          subtotal: item.subtotal,
          total: item.subtotal,
          status: itemStatus,
          paidAmount: itemPaid,
          dueAmount: itemDue
        };
      })
    };

    try {
      const newBill = await billingApi.create(payload);
      
      if (action === 'download') {
        toast.info('Preparing invoice download...');
        try {
          const response = await billingApi.downloadPDF(newBill._id || newBill.id, true);
          if (response && response.url) {
            const link = document.createElement('a');
            link.href = response.url;
            link.target = "_blank";
            link.download = `Invoice-${newBill.invoiceNumber || newBill.billId || 'invoice'}.pdf`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            toast.success("Download started!");
          }
        } catch (pdfErr) {
          console.error("PDF download error:", pdfErr);
          toast.error("Failed to download PDF");
        }
        if (onComplete) onComplete(newBill);
        onClose();
      } else if (action === 'whatsapp') {
        toast.info('Sending invoice via WhatsApp...');
        try {
          await billingApi.sendWhatsApp(newBill._id || newBill.id);
          toast.success('Invoice sent via WhatsApp successfully!');
        } catch (waErr) {
          console.error("WhatsApp error:", waErr);
          toast.error(waErr.response?.data?.message || 'Failed to send WhatsApp invoice.');
        }
        if (onComplete) onComplete(newBill);
        onClose();
      } else if (action === 'print') {
        setGeneratedBill(newBill);
        setTimeout(() => {
          window.print();
          if (onComplete) onComplete(newBill);
          onClose();
        }, 500);
      } else {
        toast.success('Bill generated successfully!');
        if (onComplete) onComplete(newBill);
        onClose();
      }
    } catch (err) {
      console.error('Error creating Dental bill:', err);
      setError(err.response?.data?.message || err.message || 'Failed to save bill');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto no-print">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-4xl border border-slate-100 max-h-[95vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-indigo-600 p-6 text-white flex justify-between items-center shrink-0">
          <div>
            <h4 className="text-lg font-black uppercase tracking-tight flex items-center gap-2">
              <IndianRupee className="w-5 h-5 animate-pulse" /> {isDentistClinic ? 'Create Dental Invoice' : 'Create Services Invoice'}
            </h4>
            <p className="text-xs opacity-90 font-semibold mt-0.5">
              Generate custom bill for {patientName} (ID: {patientId || 'WALKIN'})
            </p>
          </div>
          <button 
            onClick={onClose}
            className="p-2 hover:bg-white/10 rounded-xl transition-all font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Form Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="p-3.5 bg-red-50 border border-red-200 text-red-700 rounded-2xl text-xs font-semibold">
              {error}
            </div>
          )}

          {/* Patient Details Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 bg-slate-50 border border-slate-100 p-4 rounded-2xl">
            <div>
              <p className="text-[10px] font-black text-black uppercase tracking-widest">Patient Details</p>
              <p className="text-sm font-black text-black mt-1">{patientName}</p>
              {age || gender ? (
                <p className="text-xs text-slate-950 font-bold mt-0.5">{age} Yrs • {gender}</p>
              ) : null}
            </div>
            <div>
              <p className="text-[10px] font-black text-black uppercase tracking-widest">Contact Number</p>
              <p className="text-sm font-black text-black mt-1">{patientPhone || '—'}</p>
            </div>
            <div>
              <p className="text-[10px] font-black text-black uppercase tracking-widest">
                {isDentistClinic ? 'Attending Dentist' : 'Attending Doctor'}
              </p>
              <p className="text-sm font-black text-black mt-1">
                {patientData.assignedDoctor || user?.name || 'General Clinic'}
              </p>
            </div>
            <div>
              <label className="text-[10px] font-black text-indigo-700 uppercase tracking-widest flex items-center gap-1">
                <Calendar className="w-3 h-3 text-indigo-600" /> Invoice / Bill Date
              </label>
              <DateInput 
                value={billDate}
                onChange={e => setBillDate(e.target.value)}
                className="mt-1 w-full bg-white border border-slate-300 rounded-xl px-2.5 py-1 text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500 shadow-2xs"
              />
            </div>
          </div>

          {allowCustomBillNumbers && (
            <CustomBillNumberInputs
              billId={customNumbers.billId}
              invoiceNumber={customNumbers.invoiceNumber}
              receiptNumber={customNumbers.receiptNumber}
              onChange={(field, val) => setCustomNumbers(prev => ({ ...prev, [field]: val }))}
            />
          )}

          {/* Items / Procedures List */}
          <div className="space-y-3">
            <div className="flex justify-between items-center">
              <h5 className="text-xs font-black text-black uppercase tracking-wider">Line Items / Clinical Services</h5>
              <button 
                type="button"
                onClick={handleAddItem}
                className="px-3.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-xs font-black uppercase tracking-wider flex items-center gap-1 transition-all"
              >
                <Plus className="w-3.5 h-3.5" /> Add Item
              </button>
            </div>

            <div className="space-y-3.5">
              {items.map((item, idx) => {
                const matchedProc = mergedPresets.find(
                  (p) => p.name.toLowerCase() === String(item.description || '').trim().toLowerCase()
                );
                const serviceColor = matchedProc?.color || '';
                return (
                <div key={idx} className="bg-slate-50/80 p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs space-y-3 relative hover:border-indigo-200 transition-colors">
                  {/* TOP ROW: Procedure Label + Presets Selector + Delete Button */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-[10px] font-black flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <label className="text-[10px] font-black text-slate-800 uppercase tracking-wider">
                        {isDentistClinic ? 'Procedure / Cap / Clinical Service' : 'Procedure / Consultation / Clinical Service'}
                      </label>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-auto">
                      {/* Preset selector */}
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-bold text-indigo-600 whitespace-nowrap hidden sm:inline">Presets:</span>
                        <BillingPresetDropdown
                          presets={mergedPresets}
                          selectedName={item.description}
                          onSelect={(val) => handlePresetSelect(idx, val)}
                          dropdownHeader={isDentistClinic ? 'Dental & Clinic Services' : 'Clinic Services & Procedures'}
                        />
                      </div>

                      {/* Remove Button */}
                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(idx)}
                          className="p-1.5 hover:bg-rose-50 text-slate-400 hover:text-rose-600 rounded-lg transition-colors cursor-pointer border border-transparent hover:border-rose-100"
                          title="Remove line item"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* FULL WIDTH BIG TEXT INPUT FOR PROCEDURE DESCRIPTION */}
                  <ServiceSuggestionInput
                    value={item.description}
                    services={mergedPresets}
                    required
                    minDropdownWidth={620}
                    placeholder={isDentistClinic
                      ? 'Type procedure name, cap specification, tooth #, or custom treatment description...'
                      : 'Type service, procedure, consultation, or treatment description...'}
                    onChange={(val) => handleItemChange(idx, 'description', val)}
                    onSelectService={(srv) => handlePresetSelect(idx, srv.name)}
                    dropdownHeader={isDentistClinic ? 'Dental & Clinic Services' : 'Clinic Services & Procedures'}
                    className="w-full border border-slate-300 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-500/20 rounded-xl px-4 py-3 text-sm font-bold text-slate-900 outline-none bg-white shadow-inner placeholder:text-slate-400 transition-all leading-normal"
                  />

                  {/* FINANCIALS & PER-TREATMENT PAYMENT DETAILS */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-8 gap-2.5 pt-2 border-t border-slate-200/80 items-end">
                    {/* Quantity */}
                    <div>
                      <label className="text-[9px] font-black text-slate-500 uppercase tracking-wider mb-1 block">Qty</label>
                      <input
                        type="number"
                        required
                        min="1"
                        value={item.qty ?? ''}
                        onChange={(e) => handleItemChange(idx, 'qty', sanitizeNumericInput(e.target.value))}
                        className="border border-slate-300 focus:border-indigo-600 rounded-xl px-3 py-2 text-xs font-black text-slate-900 outline-none text-center bg-white w-full shadow-2xs"
                      />
                    </div>

                    {/* Price */}
                    <div>
                      <label className="text-[9px] font-black text-slate-500 uppercase tracking-wider mb-1 block">Price (₹)</label>
                      <input
                        type="number"
                        required
                        min="0"
                        value={item.price === 0 ? '' : (item.price ?? '')}
                        placeholder=""
                        onChange={(e) => handleItemChange(idx, 'price', sanitizeNumericInput(e.target.value))}
                        className="border border-slate-300 focus:border-indigo-600 rounded-xl px-3.5 py-2 text-xs font-black text-slate-900 outline-none bg-white w-full placeholder:text-slate-400 shadow-2xs text-right"
                      />
                    </div>

                    {/* Discount (%) */}
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[9px] font-black text-slate-500 uppercase tracking-wider block">Disc (%)</label>
                      </div>
                      <div className="relative">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={item.discount === 0 ? '' : (item.discount ?? '')}
                          placeholder=""
                          onChange={(e) => handleItemChange(idx, 'discount', sanitizeNumericInput(e.target.value, { max: 100 }))}
                          className="border border-slate-300 focus:border-indigo-600 rounded-xl px-2.5 py-2 pr-6 text-xs font-black text-slate-900 outline-none bg-white w-full placeholder:text-slate-400 shadow-2xs text-right"
                        />
                        <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs font-black text-slate-400 pointer-events-none">%</span>
                      </div>
                    </div>

                    {/* Subtotal */}
                    <div>
                      <label className="text-[9px] font-black text-slate-500 uppercase tracking-wider mb-1 block text-right">Total (₹)</label>
                      <div className="px-2.5 py-2 bg-indigo-50/80 text-xs font-black text-indigo-950 border border-indigo-100 rounded-xl text-right shadow-2xs">
                        ₹{item.subtotal}
                      </div>
                    </div>

                    {/* Procedure Payment Mode */}
                    <div>
                      <label className="text-[9px] font-black text-indigo-700 uppercase tracking-wider mb-1 block">Mode</label>
                      <select
                        value={item.paymentMode || paymentMode || 'UPI'}
                        onChange={(e) => handleItemChange(idx, 'paymentMode', e.target.value)}
                        className="border border-indigo-200 hover:border-indigo-500 focus:border-indigo-600 rounded-xl px-2 py-2 text-xs font-black text-indigo-950 outline-none bg-indigo-50/60 w-full shadow-2xs cursor-pointer"
                        title="Payment mode for this procedure"
                      >
                        <option value="UPI">UPI</option>
                        <option value="Cash">Cash</option>
                        <option value="Card">Card</option>
                        <option value="Bank Transfer">Bank</option>
                        <option value="Insurance">Insurance</option>
                      </select>
                    </div>

                    {/* Treatment Payment Status */}
                    <div>
                      <label className="text-[9px] font-black text-indigo-700 uppercase tracking-wider mb-1 block">Status</label>
                      <select
                        value={item.status || ((parseFloat(item.dueAmount) || 0) === 0 ? 'Paid' : ((parseFloat(item.paidAmount) || 0) > 0 ? 'Partial' : 'Pending'))}
                        onChange={(e) => handleItemChange(idx, 'status', e.target.value)}
                        className={`border rounded-xl px-2 py-2 text-xs font-black outline-none w-full shadow-2xs cursor-pointer ${
                          (item.status === 'Paid' || (parseFloat(item.dueAmount) || 0) === 0)
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                            : (item.status === 'Partial' || (parseFloat(item.paidAmount) || 0) > 0 ? 'bg-amber-50 text-amber-800 border-amber-300' : 'bg-rose-50 text-rose-800 border-rose-300')
                        }`}
                      >
                        <option value="Paid">Paid</option>
                        <option value="Partial">Partial</option>
                        <option value="Pending">Pending</option>
                      </select>
                    </div>

                    {/* Paid / Advance for this treatment */}
                    <div>
                      <label className="text-[9px] font-black text-emerald-700 uppercase tracking-wider mb-1 block">Paid (₹)</label>
                      <input
                        type="number"
                        min="0"
                        max={item.subtotal || 0}
                        value={item.paidAmount !== undefined ? item.paidAmount : (item.status === 'Pending' ? '' : (item.subtotal || ''))}
                        onChange={(e) => handleItemChange(idx, 'paidAmount', e.target.value)}
                        className="border border-emerald-300 focus:border-emerald-600 rounded-xl px-2.5 py-2 text-xs font-black text-emerald-800 outline-none bg-white w-full text-right shadow-2xs"
                        title="Amount paid for this treatment"
                      />
                    </div>

                    {/* Pending Due for this treatment */}
                    <div>
                      <label className="text-[9px] font-black text-rose-700 uppercase tracking-wider mb-1 block">Pending (₹)</label>
                      <input
                        type="number"
                        min="0"
                        max={item.subtotal || 0}
                        value={item.dueAmount !== undefined ? item.dueAmount : ''}
                        onChange={(e) => handleItemChange(idx, 'dueAmount', e.target.value)}
                        className="border border-rose-300 focus:border-rose-600 rounded-xl px-2.5 py-2 text-xs font-black text-rose-800 outline-none bg-white w-full text-right shadow-2xs"
                        title="Amount pending for this treatment"
                      />
                    </div>
                  </div>
                </div>
                );
              })}
            </div>
          </div>

          {/* Pricing Adjustments & Payments Section */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
            {/* Left Side: Discounts, Notes, Payment Details */}
            <div className="space-y-4">
              <h5 className="text-xs font-black text-black uppercase tracking-wider">Invoice Adjustments & Payment</h5>
              
              <div className="bg-slate-50 border border-slate-100 p-5 rounded-3xl space-y-4">
                {/* Overall Discount */}
                <div className="flex gap-4">
                  <div className="flex-1">
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-[9px] font-bold text-black uppercase tracking-widest block">Overall Discount</label>
                      {discountType === 'percentage' && (parseFloat(overallDiscount) || 0) > 0 && (
                        <span className="text-[10px] font-bold text-emerald-600">
                          = -₹{calculateOverallDiscountValue()}
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        type="number"
                        min="0"
                        max={discountType === 'percentage' ? 100 : undefined}
                        value={overallDiscount === 0 ? '' : (overallDiscount ?? '')}
                        placeholder={discountType === 'percentage' ? "e.g. 10%" : "Enter discount (₹)"}
                        onChange={(e) => setOverallDiscount(sanitizeNumericInput(e.target.value, { max: discountType === 'percentage' ? 100 : undefined }))}
                        className="border border-slate-350 rounded-xl px-4 py-2 text-xs font-black text-black outline-none bg-white w-full placeholder:text-slate-400"
                      />
                      {discountType === 'percentage' && (
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-black text-slate-400 pointer-events-none">
                          %
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="w-28">
                    <label className="text-[9px] font-bold text-black uppercase tracking-widest mb-1.5 block">Disc. Type</label>
                    <select
                      value={discountType}
                      onChange={(e) => setDiscountType(e.target.value)}
                      className="border border-slate-350 rounded-xl px-3 py-2 text-xs font-black text-black outline-none bg-white w-full cursor-pointer"
                    >
                      <option value="percentage">Percent (%)</option>
                      <option value="fixed">Fixed (₹)</option>
                    </select>
                  </div>
                </div>

                {/* Tax rate */}
                <div>
                  <label className="text-[9px] font-bold text-black uppercase tracking-widest mb-1.5 block">Tax / GST Rate (%)</label>
                  <input
                    type="number"
                    min="0"
                    value={taxRate === 0 ? '' : (taxRate ?? '')}
                    placeholder="e.g. 5"
                    onChange={(e) => setTaxRate(sanitizeNumericInput(e.target.value))}
                    className="border border-slate-350 rounded-xl px-4 py-2 text-xs font-black text-black outline-none bg-white w-full placeholder:text-slate-400"
                  />
                </div>

                {/* Payment method */}
                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="text-[9px] font-bold text-black uppercase tracking-widest block">Primary Payment Method</label>
                    {items.some(i => i.paymentMode && i.paymentMode !== paymentMode) && (
                      <span className="text-[9px] font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-100">
                        Mixed / Per-Procedure Selected
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                    {['UPI', 'Cash', 'Card', 'Bank Transfer', 'Insurance'].map(mode => (
                      <button
                        type="button"
                        key={mode}
                        onClick={() => {
                          setPaymentMode(mode);
                          setItems(prev => prev.map(it => ({ ...it, paymentMode: mode })));
                        }}
                        className={`py-2 px-1 border-2 rounded-xl text-[11px] font-black tracking-tight uppercase transition-all text-center ${
                          paymentMode === mode
                            ? 'border-indigo-600 bg-indigo-50 text-indigo-700 font-black shadow-inner'
                            : 'border-slate-300 bg-white text-slate-800 font-bold hover:border-slate-450'
                        }`}
                      >
                        {mode === 'Bank Transfer' ? 'Bank' : mode}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Transaction ID */}
                {paymentMode !== 'Cash' && (
                  <div>
                    <label className="text-[9px] font-bold text-black uppercase tracking-widest mb-1.5 block">Transaction Reference ID (Optional)</label>
                    <input
                      type="text"
                      placeholder="e.g. UTR / Ref Number"
                      value={transactionId}
                      onChange={(e) => setTransactionId(e.target.value)}
                      className="border border-slate-350 rounded-xl px-4 py-2 text-xs font-black text-black outline-none bg-white w-full font-sans placeholder:text-slate-400"
                    />
                  </div>
                )}

                {/* Amount Paid */}
                <div className="grid grid-cols-2 gap-4 pt-2 border-t border-slate-200/60">
                  <div>
                    <label className="text-[9px] font-bold text-black uppercase tracking-widest mb-1.5 block">Amount Paid (₹)</label>
                    <input
                      type="number"
                      min="0"
                      value={amountPaid ?? ''}
                      onChange={(e) => setAmountPaid(sanitizeNumericInput(e.target.value))}
                      className="border border-slate-350 rounded-xl px-4 py-2.5 text-xs font-black text-emerald-800 outline-none bg-white w-full"
                    />
                  </div>
                  <div>
                    <label className="text-[9px] font-bold text-black uppercase tracking-widest mb-1.5 block">Outstanding Due</label>
                    <p className={`px-4 py-2.5 rounded-xl border text-xs font-black text-right ${
                      calculateDue() > 0 ? 'bg-rose-50 border-rose-100 text-rose-600' : 'bg-slate-100 border-slate-200 text-slate-700'
                    }`}>
                      ₹{calculateDue()}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Side: Total Summary Panel */}
            <div className="space-y-4">
              <h5 className="text-xs font-black text-black uppercase tracking-wider">Invoice Summary</h5>
              
              <div className="bg-indigo-950 text-white rounded-3xl p-6 shadow-xl space-y-4">
                <div className="space-y-3 text-xs border-b border-white/10 pb-4">
                  <div className="flex justify-between">
                    <span className="opacity-100 font-extrabold text-white">Subtotal (Gross)</span>
                    <span className="font-black text-white">₹{calculateItemsSubtotal()}</span>
                  </div>
                  {calculateItemsDiscount() > 0 && (
                    <div className="flex justify-between text-rose-300 font-bold">
                      <span className="opacity-100">Itemized Discounts</span>
                      <span className="font-black">-₹{calculateItemsDiscount()}</span>
                    </div>
                  )}
                  {calculateOverallDiscountValue() > 0 && (
                    <div className="flex justify-between text-rose-300 font-bold">
                      <span className="opacity-100">Overall Discount</span>
                      <span className="font-black">-₹{calculateOverallDiscountValue()}</span>
                    </div>
                  )}
                  {calculateTaxValue() > 0 && (
                    <div className="flex justify-between text-slate-300 font-bold">
                      <span className="opacity-100">Tax / GST ({taxRate}%)</span>
                      <span className="font-black">+₹{calculateTaxValue()}</span>
                    </div>
                  )}
                </div>

                <div className="flex justify-between items-center py-2">
                  <span className="text-sm font-black uppercase tracking-wider text-white">Net Payable</span>
                  <span className="text-3xl font-black text-indigo-300">₹{calculateNetPayable()}</span>
                </div>

                {/* Diagnosis Notes */}
                <div className="flex flex-col gap-1.5 pt-2 border-t border-white/10 text-indigo-900">
                  <label className="text-[9px] font-black text-white uppercase tracking-widest">Billing & Treatment Notes</label>
                  <textarea
                    rows={3}
                    placeholder={isDentistClinic
                      ? 'Enter custom clinical notes, details of dental materials used, or terms of service...'
                      : 'Enter custom clinical notes, procedure details, or terms of service...'}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="border-0 rounded-2xl px-4 py-2.5 text-xs font-black text-black outline-none resize-none bg-white/95 w-full font-sans shadow-inner placeholder:text-slate-400"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-between items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-6 py-2.5 border border-slate-300 text-slate-700 rounded-xl text-xs font-black uppercase tracking-wider hover:bg-slate-100 transition-colors cursor-pointer"
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={submitting}
            onClick={() => handleSubmit('save')}
            className="px-8 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 disabled:opacity-60 transition-colors shadow-lg cursor-pointer"
          >
            {submitting ? (
              <>
                <span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                Saving...
              </>
            ) : (
              'Save'
            )}
          </button>
        </div>
      </div>

      {/* Hidden Portal for Invoice Printing */}
      {generatedBill && createPortal(
        <div className="print-only">
          <InvoiceTemplate
            clinicInfo={clinicInfo}
            invoiceData={{
              billId: generatedBill.billId || generatedBill.id,
              receiptNumber: generatedBill.receiptNumber || generatedBill.transactionId,
              date: generatedBill.date || new Date().toISOString(),
              patientName: generatedBill.patientName,
              patientId: generatedBill.patientId || 'N/A',
              patientPhone: generatedBill.patientPhone || patientData?.mobile || patientData?.phone,
              patientAddress: generatedBill.patientAddress || patientData?.address,
              gender: patientData?.gender,
              age: patientData?.age,
              doctorName: generatedBill.doctorName || 'N/A',
              doctorId: generatedBill.doctorId,
              doctorStamp: generatedBill.doctorStamp,
              doctorSignature: generatedBill.doctorSignature,
              items: (generatedBill.items || []).map(item => ({
                description: item.description || item.procedureName,
                quantity: item.quantity || item.qty || 1,
                price: item.unitPrice || item.price || item.cost || 0,
                subtotal: item.subtotal,
                toothNumber: item.toothNumber,
                paymentMode: item.paymentMode || item.paymentMethod,
                date: item.date || generatedBill.date
              })),
              subtotal: generatedBill.grossAmount || generatedBill.subtotal || generatedBill.amount,
              discount: generatedBill.discount || generatedBill.discountAmount || 0,
              taxAmount: generatedBill.taxAmount || 0,
              total: generatedBill.amount,
              notes: generatedBill.notes,
              paymentMethod: generatedBill.paymentMode || generatedBill.status,
              status: generatedBill.status || 'Paid',
              installments: generatedBill.installments || [],
              paidAmount: generatedBill.paidAmount,
              dueAmount: generatedBill.dueAmount
            }}
          />
        </div>,
        document.body
      )}
    </div>
  );
};

export default DentalBillingCreatorModal;
