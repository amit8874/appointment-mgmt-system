import * as XLSX from 'xlsx';

const formatDateValue = (rawDate) => {
  if (!rawDate) return '-';
  const d = new Date(rawDate);
  return isNaN(d.getTime()) ? '-' : d.toLocaleDateString('en-GB');
};

const toNum = (val, fallback = 0) => {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
};

const computeColumnWidths = (rows = []) => {
  if (!rows || rows.length === 0) return [];
  const keys = Object.keys(rows[0]);
  return keys.map((key) => {
    let maxLen = String(key).length;
    for (const row of rows) {
      const cell = row[key];
      const len = cell === null || cell === undefined ? 0 : String(cell).length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(Math.max(maxLen + 3, 10), 42) };
  });
};

const createAutoSizedSheet = (rows) => {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet['!cols'] = computeColumnWidths(rows);
  return worksheet;
};

const downloadBlob = (blob, filename) => {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  link.parentNode.removeChild(link);
  setTimeout(() => window.URL.revokeObjectURL(url), 1000);
};

const saveWorkbook = (workbook, filename) => {
  const wbout = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([wbout], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  downloadBlob(blob, filename);
};

/**
 * Triggers download for a PDF Axios response (responseType: 'blob') and surfaces JSON errors cleanly.
 */
export const downloadExpensePdfResponse = async (response, filenamePrefix) => {
  const data = response?.data;
  const contentType = (response?.headers?.['content-type'] || data?.type || '').toLowerCase();

  if (contentType.includes('application/json') && data instanceof Blob) {
    const text = await data.text();
    try {
      const parsed = JSON.parse(text);
      throw new Error(parsed.message || 'Failed to generate PDF report.');
    } catch (err) {
      if (err instanceof SyntaxError) {
        throw new Error('Server returned an invalid PDF response.');
      }
      throw err;
    }
  }

  const blob = data instanceof Blob ? data : new Blob([data], { type: 'application/pdf' });
  if (!blob || blob.size === 0) {
    throw new Error('Generated PDF file was empty.');
  }
  downloadBlob(blob, `${filenamePrefix}_${Date.now()}.pdf`);
};

export const exportEquipmentExpensesExcel = (expenses = []) => {
  const rows = expenses.map((e, idx) => ({
    'S.No': idx + 1,
    'Equipment Name': e.equipmentName || '-',
    'Brand': e.brand || '-',
    'Model Number': e.modelNumber || '-',
    'Vendor/Supplier': e.vendor || '-',
    'Purchase Date': formatDateValue(e.purchaseDate || e.createdAt),
    'Invoice Number': e.invoiceNumber || '-',
    'Warranty Expiry': formatDateValue(e.warrantyExpiryDate),
    'Quantity': toNum(e.quantity, 1),
    'Unit Price (INR)': toNum(e.unitPrice, 0),
    'GST Amount (INR)': toNum(e.gstAmount, 0),
    'Total Amount (INR)': toNum(e.totalAmount, 0),
    'Payment Method': e.paymentMethod || '-',
    'Payment Status': e.paymentStatus || 'Paid',
    'Notes': e.notes || '-'
  }));

  rows.push({
    'S.No': '',
    'Equipment Name': 'TOTAL',
    'Brand': '',
    'Model Number': '',
    'Vendor/Supplier': `${expenses.length} item(s)`,
    'Purchase Date': '',
    'Invoice Number': '',
    'Warranty Expiry': '',
    'Quantity': rows.reduce((sum, r) => sum + toNum(r['Quantity'], 0), 0),
    'Unit Price (INR)': '',
    'GST Amount (INR)': rows.reduce((sum, r) => sum + toNum(r['GST Amount (INR)'], 0), 0),
    'Total Amount (INR)': rows.reduce((sum, r) => sum + toNum(r['Total Amount (INR)'], 0), 0),
    'Payment Method': '',
    'Payment Status': '',
    'Notes': ''
  });

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, createAutoSizedSheet(rows), 'Equipment Expenses');
  const dateStr = new Date().toISOString().split('T')[0];
  saveWorkbook(workbook, `Dental_Equipment_Expenses_${dateStr}.xlsx`);
};

export const exportConsumerProductExpensesExcel = (expenses = []) => {
  const rows = expenses.map((e, idx) => ({
    'S.No': idx + 1,
    'Product Name': e.productName || '-',
    'Category': e.category || '-',
    'Brand': e.brand || '-',
    'Supplier': e.supplier || e.vendor || '-',
    'Purchase Date': formatDateValue(e.purchaseDate || e.createdAt),
    'Batch Number': e.batchNumber || '-',
    'Expiry Date': formatDateValue(e.expiryDate),
    'Quantity Purchased': toNum(e.quantityPurchased ?? e.quantity, 1),
    'Unit': e.unit || '-',
    'Unit Price (INR)': toNum(e.unitPrice, 0),
    'GST Amount (INR)': toNum(e.gstAmount, 0),
    'Total Amount (INR)': toNum(e.totalAmount, 0),
    'Payment Method': e.paymentMethod || '-',
    'Payment Status': e.paymentStatus || 'Paid',
    'Notes': e.notes || '-'
  }));

  rows.push({
    'S.No': '',
    'Product Name': 'TOTAL',
    'Category': '',
    'Brand': '',
    'Supplier': `${expenses.length} item(s)`,
    'Purchase Date': '',
    'Batch Number': '',
    'Expiry Date': '',
    'Quantity Purchased': rows.reduce((sum, r) => sum + toNum(r['Quantity Purchased'], 0), 0),
    'Unit': '',
    'Unit Price (INR)': '',
    'GST Amount (INR)': rows.reduce((sum, r) => sum + toNum(r['GST Amount (INR)'], 0), 0),
    'Total Amount (INR)': rows.reduce((sum, r) => sum + toNum(r['Total Amount (INR)'], 0), 0),
    'Payment Method': '',
    'Payment Status': '',
    'Notes': ''
  });

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, createAutoSizedSheet(rows), 'Consumable Expenses');
  const dateStr = new Date().toISOString().split('T')[0];
  saveWorkbook(workbook, `Dental_Consumer_Product_Expenses_${dateStr}.xlsx`);
};

export const exportLabExpensesExcel = (expenses = []) => {
  const rows = expenses.map((e, idx) => ({
    'S.No': idx + 1,
    'Lab Name': e.labName || '-',
    'Patient Name': e.patientName || '-',
    'Patient ID': e.patientId || '-',
    'Lab Technician': e.labTechnician || '-',
    'Treatment Type': e.treatmentType || e.workType || '-',
    'Work Description': e.workDescription || '-',
    'Date Sent': formatDateValue(e.sentDate || e.createdAt),
    'Expected Delivery Date': formatDateValue(e.expectedDeliveryDate),
    'Received Date': formatDateValue(e.receivedDate),
    'Quantity': toNum(e.quantity, 1),
    'Lab Charges (INR)': toNum(e.labCharges ?? e.cost, 0),
    'GST Amount (INR)': toNum(e.gstAmount, 0),
    'Total Amount (INR)': toNum(e.totalAmount, 0),
    'Payment Status': e.paymentStatus || 'Paid',
    'Payment Date': formatDateValue(e.paymentDate),
    'Notes': e.notes || '-'
  }));

  rows.push({
    'S.No': '',
    'Lab Name': 'TOTAL',
    'Patient Name': `${expenses.length} case(s)`,
    'Patient ID': '',
    'Lab Technician': '',
    'Treatment Type': '',
    'Work Description': '',
    'Date Sent': '',
    'Expected Delivery Date': '',
    'Received Date': '',
    'Quantity': rows.reduce((sum, r) => sum + toNum(r['Quantity'], 0), 0),
    'Lab Charges (INR)': '',
    'GST Amount (INR)': rows.reduce((sum, r) => sum + toNum(r['GST Amount (INR)'], 0), 0),
    'Total Amount (INR)': rows.reduce((sum, r) => sum + toNum(r['Total Amount (INR)'], 0), 0),
    'Payment Status': '',
    'Payment Date': '',
    'Notes': ''
  });

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, createAutoSizedSheet(rows), 'Lab Expenses');
  const dateStr = new Date().toISOString().split('T')[0];
  saveWorkbook(workbook, `Dental_Lab_Expenses_${dateStr}.xlsx`);
};

export const exportOtherExpensesExcel = (expenses = []) => {
  const rows = expenses.map((e, idx) => ({
    'S.No': idx + 1,
    'Expense/Item Name': e.expenseName || '-',
    'Category': e.category || 'Other',
    'Paid To / Vendor': e.vendor || '-',
    'Expense Date': formatDateValue(e.purchaseDate || e.createdAt),
    'Invoice Number': e.invoiceNumber || '-',
    'Quantity': toNum(e.quantity, 1),
    'Unit Cost (INR)': toNum(e.unitPrice, 0),
    'GST Amount (INR)': toNum(e.gstAmount, 0),
    'Total Amount (INR)': toNum(e.totalAmount, 0),
    'Payment Method': e.paymentMethod || '-',
    'Payment Status': e.paymentStatus || 'Paid',
    'Notes': e.notes || '-'
  }));

  rows.push({
    'S.No': '',
    'Expense/Item Name': 'TOTAL',
    'Category': '',
    'Paid To / Vendor': `${expenses.length} item(s)`,
    'Expense Date': '',
    'Invoice Number': '',
    'Quantity': rows.reduce((sum, r) => sum + toNum(r['Quantity'], 0), 0),
    'Unit Cost (INR)': '',
    'GST Amount (INR)': rows.reduce((sum, r) => sum + toNum(r['GST Amount (INR)'], 0), 0),
    'Total Amount (INR)': rows.reduce((sum, r) => sum + toNum(r['Total Amount (INR)'], 0), 0),
    'Payment Method': '',
    'Payment Status': '',
    'Notes': ''
  });

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, createAutoSizedSheet(rows), 'More Expenses');
  const dateStr = new Date().toISOString().split('T')[0];
  saveWorkbook(workbook, `More_Clinic_Expenses_${dateStr}.xlsx`);
};

export const exportUnifiedExpensesExcel = ({ expenses = [], summary = {} }) => {
  const workbook = XLSX.utils.book_new();

  const paidTotal = expenses
    .filter((e) => e.paymentStatus === 'Paid')
    .reduce((sum, e) => sum + toNum(e.totalAmount, 0), 0);
  const pendingTotal = expenses
    .filter((e) => e.paymentStatus !== 'Paid')
    .reduce((sum, e) => sum + toNum(e.totalAmount, 0), 0);

  const summaryData = [
    { 'Expense Category': 'Dental Equipment Expenses', 'Total Amount (INR)': toNum(summary.equipmentTotal, 0) },
    { 'Expense Category': 'Dental Consumer Product Expenses', 'Total Amount (INR)': toNum(summary.consumerTotal, 0) },
    { 'Expense Category': 'Dental Lab Expenses', 'Total Amount (INR)': toNum(summary.labTotal, 0) },
    { 'Expense Category': 'More Expenses', 'Total Amount (INR)': toNum(summary.otherTotal, 0) },
    { 'Expense Category': 'Paid Total', 'Total Amount (INR)': paidTotal },
    { 'Expense Category': 'Pending / Partial Total', 'Total Amount (INR)': pendingTotal },
    { 'Expense Category': 'Grand Total', 'Total Amount (INR)': toNum(summary.grandTotal, 0) }
  ];
  XLSX.utils.book_append_sheet(workbook, createAutoSizedSheet(summaryData), 'Summary');

  const mapUnifiedRows = (list, includeType = true) => {
    const mapped = list.map((e, idx) => {
      const base = {
        'S.No': idx + 1,
        ...(includeType ? { 'Expense Type': e.expenseType || 'Expense' } : {}),
        'Item / Expense Name': e.expenseName || e.equipmentName || e.productName || e.labName || 'Expense',
        'Detail': e.brand
          ? `${e.brand} ${e.modelNumber || ''}`.trim()
          : (e.treatmentType || e.workType || e.category || '-'),
        'Vendor / Supplier / Lab': e.vendor || e.supplier || e.labName || '-',
        'Quantity': toNum(e.quantityPurchased ?? e.quantity, 1),
        'Unit Price (INR)': toNum(e.unitPrice ?? e.labCharges ?? e.cost, 0),
        'GST Amount (INR)': toNum(e.gstAmount, 0),
        'Total Amount (INR)': toNum(e.totalAmount, 0),
        'Payment Method': e.paymentMethod || '-',
        'Payment Status': e.paymentStatus || 'Paid',
        'Transaction Date': formatDateValue(e.purchaseDate || e.sentDate || e.createdAt)
      };
      return base;
    });

    mapped.push({
      'S.No': '',
      ...(includeType ? { 'Expense Type': '' } : {}),
      'Item / Expense Name': 'TOTAL',
      'Detail': `${list.length} item(s)`,
      'Vendor / Supplier / Lab': '',
      'Quantity': mapped.reduce((sum, r) => sum + toNum(r['Quantity'], 0), 0),
      'Unit Price (INR)': '',
      'GST Amount (INR)': mapped.reduce((sum, r) => sum + toNum(r['GST Amount (INR)'], 0), 0),
      'Total Amount (INR)': mapped.reduce((sum, r) => sum + toNum(r['Total Amount (INR)'], 0), 0),
      'Payment Method': '',
      'Payment Status': '',
      'Transaction Date': ''
    });

    return mapped;
  };

  if (expenses.length > 0) {
    XLSX.utils.book_append_sheet(workbook, createAutoSizedSheet(mapUnifiedRows(expenses, true)), 'All Expenses');
  }

  const eqList = expenses.filter((e) => e.expenseType === 'Equipment');
  if (eqList.length > 0) {
    XLSX.utils.book_append_sheet(workbook, createAutoSizedSheet(mapUnifiedRows(eqList, false)), 'Equipment');
  }

  const consList = expenses.filter((e) => e.expenseType === 'Consumer Products');
  if (consList.length > 0) {
    XLSX.utils.book_append_sheet(workbook, createAutoSizedSheet(mapUnifiedRows(consList, false)), 'Consumables');
  }

  const labList = expenses.filter((e) => e.expenseType === 'Lab Expenses');
  if (labList.length > 0) {
    XLSX.utils.book_append_sheet(workbook, createAutoSizedSheet(mapUnifiedRows(labList, false)), 'Lab Expenses');
  }

  const otherList = expenses.filter((e) => e.expenseType === 'More Expenses');
  if (otherList.length > 0) {
    XLSX.utils.book_append_sheet(workbook, createAutoSizedSheet(mapUnifiedRows(otherList, false)), 'More Expenses');
  }

  const dateStr = new Date().toISOString().split('T')[0];
  saveWorkbook(workbook, `Unified_Expense_Reports_${dateStr}.xlsx`);
};
