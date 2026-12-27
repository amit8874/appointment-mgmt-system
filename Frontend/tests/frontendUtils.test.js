import test from 'node:test';
import assert from 'node:assert/strict';

import { calculatePharmacyInvoice as frontendCalcPharmacy } from '../src/utils/pharmacyInvoiceCalculator.js';
import { calculatePharmacyInvoice as backendCalcPharmacy } from '../../backend/utils/pharmacyInvoiceCalculator.js';
import { calculateInvoiceTotals as frontendCalcBilling } from '../src/utils/billingCalculations.js';
import { calculateInvoiceTotals as backendCalcBilling } from '../../backend/utils/billingCalculations.js';
import {
  escapeHtml,
  sanitizeSafeUrl,
  sanitizeRichHtml,
  extractPlainTextFromHtml,
} from '../src/utils/htmlSanitizer.js';

test('Frontend and Backend pharmacy invoice calculators produce identical numbers', () => {
  const scenarios = [
    {
      items: [
        { sellingPrice: 120, quantity: 3, discountPercentage: 5, gstPercentage: 12 },
        { sellingPrice: 40, quantity: 1, discountPercentage: 0, gstPercentage: 18 },
      ],
      payment: { paymentMode: 'Cash' },
    },
    {
      items: [{ sellingPrice: 250, quantity: 2, discountPercentage: 10, gstPercentage: 5 }],
      payment: { paymentMode: 'UPI', paidAmount: 200 },
    },
    {
      items: [{ sellingPrice: -10, quantity: 2, discountPercentage: 200, gstPercentage: -5 }],
      payment: { paymentMode: 'Card', isManualPaid: true, manualPaidAmount: 999 },
    },
  ];

  for (const s of scenarios) {
    const fe = frontendCalcPharmacy(s.items, s.payment);
    const be = backendCalcPharmacy(s.items, s.payment);
    assert.equal(fe.grossAmount, be.grossAmount);
    assert.equal(fe.discountAmount, be.discountAmount);
    assert.equal(fe.taxableAmount, be.taxableAmount);
    assert.equal(fe.taxAmount, be.taxAmount);
    assert.equal(fe.grandTotal, be.grandTotal);
    assert.equal(fe.paidAmount, be.paidAmount);
    assert.equal(fe.dueAmount, be.dueAmount);
  }
});

test('Frontend and Backend billing calculators match on item + global discount + tax', () => {
  const invoice = {
    items: [
      { unitPrice: 800, qty: 1, discountAmount: 80, taxPercentage: 18 },
      { unitPrice: 200, qty: 2, discountPercentage: 10, taxPercentage: 0 },
    ],
    discountType: 'percentage',
    discountValue: 5,
    paidAmount: 400,
  };

  const fe = frontendCalcBilling(invoice);
  const be = backendCalcBilling(invoice);
  assert.equal(fe.grossAmount, be.grossAmount);
  assert.equal(fe.discountAmount, be.discountAmount);
  assert.equal(fe.taxableAmount, be.taxableAmount);
  assert.equal(fe.taxAmount, be.taxAmount);
  assert.equal(fe.grandTotal, be.grandTotal);
  assert.equal(fe.paidAmount, be.paidAmount);
  assert.equal(fe.dueAmount, be.dueAmount);
});

test('Frontend htmlSanitizer escapes text, validates safe URLs, and handles fallback safely', () => {
  assert.equal(escapeHtml('<img src=x onerror="alert(1)">'), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
  assert.equal(sanitizeSafeUrl('https://oviaan.com/note'), 'https://oviaan.com/note');
  assert.equal(sanitizeSafeUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeSafeUrl('data:image/svg+xml;base64,PHN2Zz4=', { allowDataImage: true }), '');
  assert.equal(sanitizeSafeUrl('data:image/png;base64,iVBORw0KGgo=', { allowDataImage: true }), 'data:image/png;base64,iVBORw0KGgo=');
  assert.equal(sanitizeRichHtml('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;');
  assert.equal(extractPlainTextFromHtml('<p>Hello <strong>World</strong></p>'), 'Hello World');
});
