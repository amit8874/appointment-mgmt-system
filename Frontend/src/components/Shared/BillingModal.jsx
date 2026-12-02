import React, { useState, useEffect } from 'react';
import { X, Printer, CreditCard, Banknote, Smartphone, Phone, Download } from 'lucide-react';
import { toast } from 'react-toastify';
import InvoiceTemplate from './InvoiceTemplate';
import { useAuth } from '../../context/AuthContext';
import { createPortal } from 'react-dom';
import CustomBillNumberInputs, { useCustomBillNumbersPermission, buildCustomBillNumbersPayload } from './CustomBillNumberInputs';

const BillingModal = ({ initialData = {}, onClose, onComplete }) => {
  const { user } = useAuth();
  const clinicInfo = user?.organization || user?.organizationId || {};
  const [data, setData] = useState({
    patientId: '',
    patientName: '',
    age: '',
    gender: '',
    contactNumber: '',
    email: '',
    bloodGroup: '',
    doctorId: '',
    doctorName: '',
    total: 0,
    discount: 0,
    discountType: 'percentage', // 'percentage' or 'fixed'
    paid: 0,
    paymentMode: 'cash', // 'cash', 'upi', 'netbanking'
    transactionId: '',
    appointmentDate: '',
    appointmentTime: '',
    notes: '',
    billType: 'General',
    items: []
  });

  const [bill, setBill] = useState(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const allowCustomBillNumbers = useCustomBillNumbersPermission(true);
  const [customNumbers, setCustomNumbers] = useState({ billId: '', invoiceNumber: '', receiptNumber: '' });

  useEffect(() => {
    setData(prev => ({ ...prev, ...initialData }));
  }, [initialData]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setData(prev => ({
      ...prev,
      [name]: name === 'total' || name === 'discount' || name === 'paid'
        ? parseFloat(value) || 0
        : value
    }));
  };

  const handlePaymentModeChange = (mode) => {
    setData(prev => ({
      ...prev,
      paymentMode: mode,
      transactionId: mode === 'cash' ? '' : prev.transactionId
    }));
  };

  const calculatePayable = () => {
    const subtotal = data.total;
    let discountAmount = 0;
    
    if (data.discountType === 'percentage') {
      discountAmount = (subtotal * (data.discount || 0)) / 100;
    } else {
      discountAmount = data.discount || 0;
    }
    
    return Math.max(0, subtotal - discountAmount);
  };

  const calculateDue = () => {
    const payable = calculatePayable();
    const paid = data.paid || 0;
    return Math.max(0, payable - paid);
  };

  const handleSubmit = async (action) => {
    setError('');
    setSubmitting(true);

    const payable = calculatePayable();
    const paid = data.paid || 0;
    
    // Determine status based on payment:
    // - If paid >= payable: 'Paid'
    // - If paid > 0 but paid < payable: 'Due'  
    // - If paid = 0: 'Pending'
    let status;
    if (paid >= payable) {
      status = 'Paid';
    } else if (paid > 0) {
      status = 'Due';
    } else {
      status = 'Pending';
    }

    const discountAmount = data.discountType === 'percentage'
      ? (data.total * (data.discount || 0)) / 100
      : (data.discount || 0);

    const resolvedPaymentMethod = data.paymentMode === 'cash'
      ? 'Cash'
      : (data.paymentMode === 'upi'
        ? 'UPI'
        : (data.paymentMode === 'netbanking' ? 'Card' : 'Cash'));

    try {
      const { billingApi } = await import('../../services/api');
      const newBill = await billingApi.create({
        patientId: data.patientId,
        patientName: data.patientName,
        patientPhone: data.contactNumber || '',
        patientAddress: data.patientAddress || '',
        doctorId: data.doctorId || 'System',
        doctorName: data.doctorName || 'General Clinic',
        amount: data.total,
        discount: discountAmount,
        paidAmount: paid,
        dueAmount: calculateDue(),
        appointmentId: data.appointmentId || null,
        appointmentDate: data.appointmentDate || null,
        appointmentTime: data.appointmentTime || null,
        ...(allowCustomBillNumbers ? buildCustomBillNumbersPayload(customNumbers) : {}),
        items: data.items && data.items.length > 0 ? data.items.map(item => ({
          ...item,
          quantity: item.qty || item.quantity || 1,
          qty: item.qty || item.quantity || 1,
          price: item.price || item.cost || item.unitPrice || 0,
          cost: item.cost || item.price || item.unitPrice || 0,
          unitPrice: item.unitPrice || item.price || item.cost || 0,
          paymentMode: resolvedPaymentMethod,
          paymentMethod: resolvedPaymentMethod
        })) : [
          {
            description: 'Consultation Fee',
            cost: data.total,
            price: data.total,
            unitPrice: data.total,
            qty: 1,
            quantity: 1,
            paymentMode: resolvedPaymentMethod,
            paymentMethod: resolvedPaymentMethod
          }
        ],
        status,
        notes: data.notes,
        paymentMode: resolvedPaymentMethod,
        paymentMethod: paid > 0 ? resolvedPaymentMethod : 'N/A',
        transactionId: data.transactionId || null,
        billType: data.billType || 'General',
        installments: paid > 0 ? [{
          date: new Date(),
          amount: paid,
          paymentMethod: resolvedPaymentMethod,
          transactionId: data.transactionId || '',
          notes: 'Initial payment / Installment'
        }] : []
      });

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
      } else if (action === 'print') {
        setBill(newBill);
        setTimeout(() => {
          window.print();
          if (onComplete) onComplete(newBill);
        }, 2000);
      }

    } catch (err) {
      console.error('Billing error', err);
      setError(err.message || 'Failed to create bill');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendWhatsApp = async () => {
    if (!bill) return;
    try {
      const { billingApi } = await import('../../services/api');
      toast.info('Sending invoice via WhatsApp...');
      await billingApi.sendWhatsApp(bill._id);
      toast.success('Invoice sent via WhatsApp successfully!');
    } catch (err) {
      console.error('Error sending WhatsApp invoice:', err);
      toast.error(err.response?.data?.message || 'Failed to send WhatsApp invoice.');
    }
  };

  const handleDownload = async () => {
    if (!bill) return;
    try {
      const { billingApi } = await import('../../services/api');
      toast.info('Preparing invoice download...');
      const response = await billingApi.downloadPDF(bill._id || bill.id, true);
      if (response && response.url) {
        const link = document.createElement('a');
        link.href = response.url;
        link.target = "_blank";
        link.download = `Invoice-${bill.invoiceNumber || bill.billId || 'invoice'}.pdf`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast.success('Download started!');
      } else {
        toast.error('Could not retrieve download link.');
      }
    } catch (err) {
      console.error('Error downloading invoice:', err);
      toast.error('Failed to download invoice PDF.');
    }
  };

  const handlePrint = () => {
    if (!bill) return;
    window.print();
  };

  const handleClose = () => {
    if (bill && onComplete) {
      onComplete(bill);
    } else if (onClose) {
      onClose();
    }
  };

  // Format date for display
  const formatDate = (dateStr) => {
    if (!dateStr) return 'N/A';
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  // Format time for display
  const formatTime = (timeStr) => {
    if (!timeStr) return 'N/A';
    return timeStr;
  };

  return (
    <div className="fixed inset-0 bg-black/40 bg-opacity-50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-hidden relative">
        <button
          onClick={handleClose}
          className="absolute top-4 right-4 text-gray-500 hover:text-gray-700 z-10 no-print"
          title="Close"
        >
          <X className="w-6 h-6" />
        </button>

        {!bill ? (
          <>
            <div className="bg-gradient-to-r  px-6 py-4">
              <h2 className="text-2xl font-bold text-black">Billing Details</h2>
              <p className="text-gary-500 text-sm">Complete payment to register patient</p>
            </div>

            {error && (
              <div className="mx-6 mt-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg">{error}</div>
            )}

            <div className="p-6 overflow-y-auto max-h-[calc(90vh-180px)]">
              <div className="flex flex-col lg:flex-row gap-6">
                {/* Left Side - Patient Info */}
                <div className="flex-1">
                  <div className="bg-gray-50 rounded-xl p-5 border border-gray-200">
                    <h3 className="text-lg font-bold text-black mb-4 flex items-center">
                      <span className="w-2 h-6 bg-blue-600 rounded mr-2"></span>
                      Patient Information
                    </h3>
                    
                    <div className="grid grid-cols-2 gap-4">
                      <div className="col-span-2">
                        <label className="block text-xs font-bold text-black uppercase tracking-wide">Patient Name</label>
                        <p className="text-black font-bold text-lg">{data.patientName || '—'}</p>
                      </div>
                      
                      <div>
                        <label className="block text-xs font-bold text-black uppercase tracking-wide">Age</label>
                        <p className="text-black font-semibold">{data.age || '—'} years</p>
                      </div>
                      
                      <div>
                        <label className="block text-xs font-bold text-black uppercase tracking-wide">Gender</label>
                        <p className="text-black font-semibold">{data.gender || '—'}</p>
                      </div>
                      
                      <div>
                        <label className="block text-xs font-bold text-black uppercase tracking-wide">Contact</label>
                        <p className="text-black font-semibold">{data.contactNumber || '—'}</p>
                      </div>
                      
                      <div>
                        <label className="block text-xs font-bold text-black uppercase tracking-wide">Blood Group</label>
                        <p className="text-black font-semibold">{data.bloodGroup || '—'}</p>
                      </div>
                      
                      <div className="col-span-2">
                        <label className="block text-xs font-bold text-black uppercase tracking-wide">Email</label>
                        <p className="text-black font-semibold">{data.email || '—'}</p>
                      </div>
                      
                      <div className="col-span-2">
                        <label className="block text-xs font-bold text-black uppercase tracking-wide">Assigned Doctor</label>
                        <p className="text-black font-semibold">{data.doctorName || 'Unassigned'}</p>
                      </div>
                    </div>
                  </div>

                  {/* Appointment Details */}
                  <div className="bg-blue-50 rounded-xl p-5 border border-blue-200 mt-4">
                    <h3 className="text-md font-bold text-blue-900 mb-3">Appointment Details</h3>
                    <div className="flex gap-6">
                      <div>
                        <label className="block text-xs font-bold text-blue-900 uppercase tracking-wide">Date</label>
                        <p className="text-black font-bold">{formatDate(data.appointmentDate)}</p>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-blue-900 uppercase tracking-wide">Time</label>
                        <p className="text-black font-bold">{formatTime(data.appointmentTime)}</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Divider Line - Visible on larger screens */}
                <div className="hidden lg:block w-px bg-gradient-to-b from-transparent via-gray-300 to-transparent"></div>

                {/* Right Side - Billing Details */}
                <div className="flex-1">
                  <div className="bg-gray-50 rounded-xl p-5 border border-gray-200">
                    <h3 className="text-lg font-bold text-black mb-4 flex items-center">
                      <span className="w-2 h-6 bg-green-600 rounded mr-2"></span>
                      Payment Details
                    </h3>
                    
                    {/* Amount Section */}
                    <div className="mb-4">
                      <label className="block text-sm font-bold text-black mb-1">
                        Total Amount (₹)
                      </label>
                      <input
                        type="number"
                        name="total"
                        value={data.total}
                        onChange={handleChange}
                        className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition"
                        placeholder="Enter amount"
                      />
                    </div>

                    {/* Discount Section */}
                    <div className="mb-4">
                      <label className="block text-sm font-bold text-black mb-1">
                        Discount
                      </label>
                      <div className="flex gap-2">
                        <select
                          name="discountType"
                          value={data.discountType}
                          onChange={handleChange}
                          className="px-3 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white"
                        >
                          <option value="percentage">%</option>
                          <option value="fixed">₹ Fixed</option>
                        </select>
                        <input
                          type="number"
                          name="discount"
                          value={data.discount}
                          onChange={handleChange}
                          className="flex-1 px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                          placeholder={data.discountType === 'percentage' ? 'Enter %' : 'Enter amount'}
                        />
                      </div>
                    </div>

                    {/* Payable Amount Display */}
                    <div className="bg-green-50 border border-green-200 rounded-lg p-3 mb-4">
                      <div className="flex justify-between items-center">
                        <span className="text-sm font-medium text-green-700">Payable Amount</span>
                        <span className="text-2xl font-bold text-green-700">₹{calculatePayable().toFixed(2)}</span>
                      </div>
                    </div>

                    {/* Payment Mode Selection */}
                    <div className="mb-4">
                      <label className="block text-sm font-bold text-black mb-2">
                        Payment Mode
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => handlePaymentModeChange('cash')}
                          className={`flex flex-col items-center justify-center p-3 rounded-lg border-2 transition ${
                            data.paymentMode === 'cash'
                              ? 'border-green-500 bg-green-50 text-green-800 font-bold'
                              : 'border-gray-300 hover:border-gray-400 text-black font-bold'
                          }`}
                        >
                          <Banknote className="w-6 h-6 mb-1" />
                          <span className="text-sm font-bold">Cash</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePaymentModeChange('upi')}
                          className={`flex flex-col items-center justify-center p-3 rounded-lg border-2 transition ${
                            data.paymentMode === 'upi'
                              ? 'border-green-500 bg-green-50 text-green-800 font-bold'
                              : 'border-gray-300 hover:border-gray-400 text-black font-bold'
                          }`}
                        >
                          <Smartphone className="w-6 h-6 mb-1" />
                          <span className="text-sm font-bold">UPI</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePaymentModeChange('netbanking')}
                          className={`flex flex-col items-center justify-center p-3 rounded-lg border-2 transition ${
                            data.paymentMode === 'netbanking'
                              ? 'border-green-500 bg-green-50 text-green-800 font-bold'
                              : 'border-gray-300 hover:border-gray-400 text-black font-bold'
                          }`}
                        >
                          <CreditCard className="w-6 h-6 mb-1" />
                          <span className="text-sm font-bold">Net Banking</span>
                        </button>
                      </div>
                    </div>

                    {/* Transaction ID - Only for UPI/Netbanking */}
                    {(data.paymentMode === 'upi' || data.paymentMode === 'netbanking') && (
                      <div className="mb-4">
                        <label className="block text-sm font-bold text-black mb-1">
                          Transaction ID (Optional)
                        </label>
                        <input
                          type="text"
                          name="transactionId"
                          value={data.transactionId}
                          onChange={handleChange}
                          className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                          placeholder={`Enter ${data.paymentMode === 'upi' ? 'UPI' : 'Bank'} transaction ID`}
                        />
                      </div>
                    )}

                    {/* Amount Paid */}
                    <div className="mb-4">
                      <label className="block text-sm font-bold text-black mb-1">
                        Amount Paid (₹)
                      </label>
                      <input
                        type="number"
                        name="paid"
                        value={data.paid}
                        onChange={handleChange}
                        className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                        placeholder="Enter paid amount"
                      />
                      {calculateDue() > 0 && (
                        <p className="text-orange-600 text-sm mt-1">Due: ₹{calculateDue().toFixed(2)}</p>
                      )}
                    </div>

                    {allowCustomBillNumbers && (
                      <div className="mb-4">
                        <CustomBillNumberInputs
                          billId={customNumbers.billId}
                          invoiceNumber={customNumbers.invoiceNumber}
                          receiptNumber={customNumbers.receiptNumber}
                          onChange={(field, val) => setCustomNumbers(prev => ({ ...prev, [field]: val }))}
                        />
                      </div>
                    )}

                    {/* Notes */}
                    <div className="mb-4">
                      <label className="block text-sm font-bold text-black mb-1">
                        Notes (optional)
                      </label>
                      <textarea
                        name="notes"
                        value={data.notes}
                        onChange={handleChange}
                        rows={2}
                        className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                        placeholder="Any additional notes..."
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 bg-gray-50 border-t border-gray-200 flex justify-end gap-3">
              <button
                onClick={handleClose}
                className="px-6 py-2.5 border border-gray-400 text-black rounded-lg hover:bg-gray-100 font-bold transition"
              >
                Cancel
              </button>
              <button
                onClick={() => handleSubmit('print')}
                disabled={submitting || data.total <= 0}
                className="px-5 py-2.5 bg-slate-800 hover:bg-slate-900 text-white rounded-lg disabled:opacity-50 disabled:cursor-not-allowed font-medium transition shadow-md flex items-center gap-1.5 cursor-pointer"
              >
                <Printer size={16} /> Print
              </button>
              <button
                onClick={() => handleSubmit('download')}
                disabled={submitting || data.total <= 0}
                className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50 disabled:cursor-not-allowed font-medium transition shadow-md flex items-center gap-1.5 cursor-pointer"
              >
                <Download size={16} /> Download
              </button>
              <button
                onClick={() => handleSubmit('whatsapp')}
                disabled={submitting || data.total <= 0}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg disabled:opacity-50 disabled:cursor-not-allowed font-medium transition shadow-md flex items-center gap-1.5 cursor-pointer"
              >
                <Phone size={16} /> WhatsApp
              </button>
            </div>
          </>
        ) : (
          <div className="p-12 text-center flex flex-col items-center justify-center space-y-4">
            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-indigo-600"></div>
            <p className="text-slate-600 font-bold text-lg">Generating Invoice & Opening Print Dialog...</p>
            <p className="text-slate-400 text-sm">Please print or save the document when the system dialog appears.</p>
          </div>
        )}
      </div>

      {/* Hidden Professional Invoice for Printing */}
      {bill && createPortal(
        <div className="print-only">
          <InvoiceTemplate
            clinicInfo={clinicInfo}
            invoiceData={{
              billId: bill.billId || bill.id,
              receiptNumber: bill.receiptNumber || bill.transactionId,
              date: bill.date || new Date().toISOString(),
              patientName: bill.patientName,
              patientId: bill.patientId || 'N/A',
              patientPhone: bill.patientPhone || bill.patientMobile || bill.mobile || bill.phone,
              patientAddress: bill.patientAddress || bill.address,
              doctorName: bill.doctorName || bill.doctor || 'N/A',
              doctorId: bill.doctorId || bill.doctor,
              doctorStamp: bill.doctorStamp || bill.doctorDetails?.doctorStamp,
              doctorSignature: bill.doctorSignature || bill.doctorDetails?.doctorSignature,
              items: (bill.items || []).map(item => ({
                description: item.description || item.procedureName,
                quantity: item.quantity || item.qty || 1,
                price: item.unitPrice || item.price || item.cost || 0,
                subtotal: item.subtotal,
                toothNumber: item.toothNumber,
                paymentMode: item.paymentMode || item.paymentMethod,
                date: item.date || bill.date
              })),
              subtotal: bill.grossAmount || bill.subtotal || bill.amount,
              discount: bill.discount || bill.discountAmount || 0,
              total: bill.amount,
              notes: bill.notes,
              paymentMethod: bill.paymentMode || bill.status,
              status: bill.status || 'Paid',
              installments: bill.installments || [],
              paidAmount: bill.paidAmount,
              dueAmount: bill.dueAmount
            }}
          />
        </div>,
        document.body
      )}
    </div>
  );
};

export default BillingModal;
