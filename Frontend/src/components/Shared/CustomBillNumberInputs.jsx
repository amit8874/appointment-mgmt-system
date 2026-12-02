import React, { useState, useEffect } from 'react';
import { billingApi } from '../../services/api';
import { Hash } from 'lucide-react';

/**
 * Fetches live organization permission for editing Bill No., Invoice No., and Receipt No.
 * Always queries the backend so Super Admin grant/revoke takes effect immediately.
 */
export const useCustomBillNumbersPermission = (enabled = true) => {
  const [allowCustomBillNumbers, setAllowCustomBillNumbers] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    billingApi.getPermissions()
      .then((res) => {
        if (active) {
          setAllowCustomBillNumbers(Boolean(res?.allowCustomBillNumbers));
        }
      })
      .catch(() => {
        if (active) setAllowCustomBillNumbers(false);
      });
    return () => {
      active = false;
    };
  }, [enabled]);

  return allowCustomBillNumbers;
};

/**
 * Returns only trimmed non-empty custom bill identifiers to include in create payloads.
 */
export const buildCustomBillNumbersPayload = ({ billId, invoiceNumber, receiptNumber } = {}) => {
  const out = {};
  if (typeof billId === 'string' && billId.trim()) out.billId = billId.trim();
  if (typeof invoiceNumber === 'string' && invoiceNumber.trim()) out.invoiceNumber = invoiceNumber.trim();
  if (typeof receiptNumber === 'string' && receiptNumber.trim()) out.receiptNumber = receiptNumber.trim();
  return out;
};

/**
 * Shared form section shown only when Super Admin has enabled custom Bill/Invoice/Receipt numbers for this clinic.
 */
const CustomBillNumberInputs = ({
  billId = '',
  invoiceNumber = '',
  receiptNumber = '',
  onChange,
  isEdit = false,
  className = ''
}) => {
  return (
    <div className={`bg-teal-50/70 border border-teal-200 rounded-2xl p-3.5 sm:p-4 space-y-2.5 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-teal-900">
          <Hash className="w-3.5 h-3.5 text-teal-700" />
          Custom Bill / Invoice / Receipt Numbers (Super Admin Enabled)
        </span>
        <span className="text-[10px] font-semibold text-teal-700">
          {isEdit
            ? 'Edit and save to update bill & print numbers'
            : 'Leave blank to auto-generate, or enter old IDs to restore'}
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="text-[10px] font-black text-slate-700 uppercase tracking-wider block mb-1">
            Bill No. {isEdit && <span className="text-rose-500">*</span>}
          </label>
          <input
            type="text"
            value={billId}
            onChange={(e) => onChange('billId', e.target.value)}
            required={isEdit}
            placeholder="e.g. BIL000125"
            className="w-full px-3 py-2 bg-white border border-teal-200 rounded-xl text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>
        <div>
          <label className="text-[10px] font-black text-slate-700 uppercase tracking-wider block mb-1">
            Invoice No.
          </label>
          <input
            type="text"
            value={invoiceNumber}
            onChange={(e) => onChange('invoiceNumber', e.target.value)}
            placeholder="e.g. BIL000125"
            className="w-full px-3 py-2 bg-white border border-teal-200 rounded-xl text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>
        <div>
          <label className="text-[10px] font-black text-slate-700 uppercase tracking-wider block mb-1">
            Receipt No. {isEdit && <span className="text-rose-500">*</span>}
          </label>
          <input
            type="text"
            value={receiptNumber}
            onChange={(e) => onChange('receiptNumber', e.target.value)}
            required={isEdit}
            placeholder="e.g. RCPT-000125"
            className="w-full px-3 py-2 bg-white border border-teal-200 rounded-xl text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>
      </div>
    </div>
  );
};

export default CustomBillNumberInputs;
