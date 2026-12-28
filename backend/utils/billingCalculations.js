/**
 * Centralized billing calculation logic for the backend.
 * Replicates the frontend logic exactly to ensure data integrity.
 */

export const calculateInvoiceTotals = (invoice) => {
  if (!invoice) return {
    grossAmount: 0,
    discountAmount: 0,
    taxableAmount: 0,
    taxAmount: 0,
    grandTotal: 0,
    paidAmount: 0,
    dueAmount: 0
  };

  const r = (num) => Math.round((num + Number.EPSILON) * 100) / 100;

  // If the invoice is already saved in the database, respect and use the saved totals directly
  if (invoice._id || invoice.billId) {
    const gross = parseFloat(invoice.grossAmount !== undefined ? invoice.grossAmount : (invoice.subtotal !== undefined ? invoice.subtotal : (invoice.amount || 0)));
    const discountAmt = parseFloat(invoice.discountAmount !== undefined ? invoice.discountAmount : (invoice.discount || 0));
    const taxAmt = parseFloat(invoice.taxAmount || 0);
    const grand = parseFloat(invoice.amount || invoice.grandTotal || 0);
    let paidAmt = parseFloat(invoice.paidAmount !== undefined ? invoice.paidAmount : (invoice.paid || 0));
    
    if (invoice.status === 'Paid') {
      paidAmt = grand;
    } else if (invoice.installments && invoice.installments.length > 0) {
      paidAmt = invoice.installments.reduce((sum, inst) => sum + parseFloat(inst.amount || 0), 0);
    } else if (invoice.status === 'Pending' && !invoice.paidAmount) {
      paidAmt = 0;
    }
    const dueAmt = invoice.status === 'Paid' ? 0 : Math.max(0, grand - paidAmt);
    const taxable = Math.max(0, gross - discountAmt);

    return {
      grossAmount: r(gross),
      discountAmount: r(discountAmt),
      taxableAmount: r(taxable),
      taxAmount: r(taxAmt),
      grandTotal: r(grand),
      paidAmount: r(paidAmt),
      dueAmount: r(dueAmt),
      discountValue: invoice.discountValue || invoice.discount || 0,
      taxValue: invoice.taxValue || (taxAmt > 0 && taxable > 0 ? (taxAmt / taxable) * 100 : 0)
    };
  }

  const items = invoice.items || invoice.services || [];
  let grossAmount = 0;
  let itemWiseDiscountSum = 0;
  let itemWiseTaxSum = 0;

  if (items.length > 0) {
    items.forEach(item => {
      const price = Math.max(0, parseFloat(item.unitPrice || item.sellingPrice || item.price || item.rate || 0) || 0);
      const qty = Math.max(0, parseFloat(item.qty || item.quantity || 1) || 0);
      const itemGross = price * qty;
      grossAmount += itemGross;

      // Item-wise discount (clamped to itemGross)
      let itemDisc = 0;
      if (item.discountAmount) {
        itemDisc = Math.min(itemGross, Math.max(0, parseFloat(item.discountAmount) || 0));
      } else if (item.discountPercentage) {
        const dp = Math.min(100, Math.max(0, parseFloat(item.discountPercentage) || 0));
        itemDisc = (itemGross * dp) / 100;
      }
      itemWiseDiscountSum += itemDisc;

      // Item-wise tax
      const itemAfterDisc = Math.max(0, itemGross - itemDisc);
      if (item.taxAmount) {
        itemWiseTaxSum += Math.max(0, parseFloat(item.taxAmount) || 0);
      } else if (item.gstPercentage || item.taxPercentage || item.taxRate) {
        const tr = Math.min(100, Math.max(0, parseFloat(item.gstPercentage || item.taxPercentage || item.taxRate || 0) || 0));
        itemWiseTaxSum += (itemAfterDisc * tr) / 100;
      }
    });
  } else {
    grossAmount = Math.max(0, parseFloat(invoice.amount || invoice.subtotal || invoice.grossAmount || 0) || 0);
  }

  // Combine item-wise and global discounts without allowing global overrides to drop item discounts or go negative
  const discountType = invoice.discountType || 'percentage';
  const discountValue = Math.max(0, parseFloat(invoice.discountValue !== undefined ? invoice.discountValue : (invoice.discount || 0)) || 0);
  const afterItemDiscount = Math.max(0, grossAmount - itemWiseDiscountSum);
  const globalDiscount = discountValue > 0
    ? (discountType === 'percentage'
        ? (afterItemDiscount * Math.min(100, discountValue)) / 100
        : discountValue)
    : 0;
  const discountAmount = Math.min(grossAmount, Math.max(0, itemWiseDiscountSum + globalDiscount));

  const taxableAmount = Math.max(0, grossAmount - discountAmount);

  // Calculate Global Tax (preserve item-wise tax unless overridden)
  let taxAmount = 0;
  const taxType = invoice.taxType || 'percentage';
  const taxValue = Math.max(0, parseFloat(invoice.taxValue || invoice.taxRate || invoice.tax || 0) || 0);

  if (itemWiseTaxSum > 0 && taxValue === 0) {
    taxAmount = itemWiseTaxSum;
  } else if (itemWiseTaxSum > 0 && taxValue > 0) {
    const globalTax = taxType === 'percentage' ? (taxableAmount * Math.min(100, taxValue)) / 100 : taxValue;
    taxAmount = itemWiseTaxSum + globalTax;
  } else if (taxType === 'percentage') {
    taxAmount = (taxableAmount * Math.min(100, taxValue)) / 100;
  } else {
    taxAmount = taxValue;
  }

  const grandTotal = Math.max(0, taxableAmount + taxAmount);
  let paidAmount = Math.max(0, parseFloat(invoice.paidAmount || invoice.paid || 0) || 0);
  
  if (invoice.installments && invoice.installments.length > 0) {
    paidAmount = invoice.installments.reduce((sum, inst) => sum + parseFloat(inst.amount || 0), 0);
  } else if (invoice.status === 'Paid' && paidAmount === 0 && grandTotal > 0) {
    paidAmount = grandTotal;
  }
  
  const dueAmount = Math.max(0, grandTotal - paidAmount);

  return {
    grossAmount: r(grossAmount),
    discountAmount: r(discountAmount),
    taxableAmount: r(taxableAmount),
    taxAmount: r(taxAmount),
    grandTotal: r(grandTotal),
    paidAmount: r(paidAmount),
    dueAmount: r(dueAmount),
    discountValue,
    taxValue: taxValue || (taxableAmount > 0 ? (taxAmount / taxableAmount) * 100 : 0)
  };
};

const GENERIC_GENERAL_BILL_BUCKET_NAMES = new Set([
  'Tests/Lab Fees',
  'Medicines/Pharmacy',
  'Additional Charges',
]);

/**
 * Parses a single or comma-separated `billType` query filter into a MongoDB match condition.
 */
export const parseBillTypeFilter = (rawBillType) => {
  if (!rawBillType) return null;
  const types = String(rawBillType)
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
  if (types.length === 0) return null;
  return types.length === 1 ? types[0] : { $in: types };
};

/**
 * Extracts service catalog items to persist when creating/updating service or dental bills,
 * while ignoring generic lump-sum buckets from consultation forms.
 */
export const extractServiceCatalogCandidates = (billType, items = [], syncServiceCatalog = false) => {
  if (!Array.isArray(items) || items.length === 0) return [];

  const isExplicitServiceBill = billType === 'Dental' || billType === 'DoctorVisit';
  const hasServiceItems =
    isExplicitServiceBill ||
    syncServiceCatalog === true ||
    items.some((it) => Boolean(it?.procedureName));
  if (!hasServiceItems) return [];

  return (billType === 'General'
    ? items.filter((it) => {
        const name = String(it?.procedureName || it?.description || '').trim();
        return Boolean(name) && (Boolean(it?.procedureName) || !GENERIC_GENERAL_BILL_BUCKET_NAMES.has(name));
      })
    : items
  )
    .map((item) => ({
      name: item?.procedureName || item?.description || '',
      defaultCost: Number(item?.unitPrice ?? item?.price ?? item?.cost ?? 0),
    }))
    .filter((entry) => String(entry.name).trim().length > 0);
};
