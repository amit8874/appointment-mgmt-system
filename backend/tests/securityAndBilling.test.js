import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

import {
  escapeRegex,
  escapeHtml,
  sanitizeMongoOperators,
  safeTimingCompare,
  validateSafeImageOrPdfBuffer,
  isExactLocalhostOrigin,
  isSafePublicUrl,
  sanitizePdfHtml,
  sanitizeRichHtml,
  sanitizeSignatureUrl,
  pickAllowedFields,
  isAllowedSafeImageFile,
  isAllowedSpreadsheetFile,
  securityHeaders,
} from '../utils/securityHelpers.js';
import { verifyPayment } from '../utils/razorpay.js';
import { resolveSessionExpiresIn } from '../utils/jwtConfig.js';
import OTP from '../models/OTP.js';
import { hashOtp } from '../utils/otpHelper.js';
import { calculatePharmacyInvoice } from '../utils/pharmacyInvoiceCalculator.js';
import { calculateInvoiceTotals, parseBillTypeFilter, extractServiceCatalogCandidates } from '../utils/billingCalculations.js';
import { resolveDoctorScheduleForDate, syncDoctorSchedulePayload, normalizeShiftList } from '../utils/doctorScheduleHelper.js';
import { isDentistOrganization, isDermatologyOrganization, syncSpecialtyModulesOnOrg } from '../utils/clinicTypeHelper.js';
import { computePackageMetrics, applyConsumeSitting } from '../utils/dermatologyPackageHelper.js';
import { formatDateDDMMYYYY, getIstDateYMD } from '../utils/dateUtils.js';
import { WHATSAPP_CREDIT_PACKS, getPlanMonthlyCredits } from '../services/whatsappCreditService.js';
import { OVIAAN_AI_PLANS, OVIAAN_AI_TOPUPS } from '../services/oviaanPlanService.js';

test('securityHelpers: escapeRegex and escapeHtml sanitize special tokens', () => {
  assert.equal(escapeRegex('a+b*(c)?[d]'), 'a\\+b\\*\\(c\\)\\?\\[d\\]');
  assert.equal(
    escapeHtml('<script>alert("x" & \'y\')</script>'),
    '&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;'
  );
});

test('securityHelpers: sanitizeMongoOperators strips $ and dotted keys recursively', () => {
  const req = {
    body: {
      name: 'Alice',
      $where: '1==1',
      nested: { 'role.admin': true, $ne: 'bad', ok: 123 },
    },
    query: { '$or': [] },
    params: { id: '42' },
  };
  let nextCalled = false;
  sanitizeMongoOperators(req, {}, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
  assert.equal(req.body.$where, undefined);
  assert.equal(req.body.nested['role.admin'], undefined);
  assert.equal(req.body.nested.$ne, undefined);
  assert.equal(req.body.nested.ok, 123);
  assert.equal(req.query.$or, undefined);
  assert.equal(req.params.id, '42');
});

test('securityHelpers: safeTimingCompare works with fixed and differing lengths', () => {
  assert.equal(safeTimingCompare('abc123', 'abc123'), true);
  assert.equal(safeTimingCompare('abc123', 'abc124'), false);
  assert.equal(safeTimingCompare('abc', 'abcd'), false);
  assert.equal(safeTimingCompare('', ''), false);
});

test('securityHelpers: isSafePublicUrl blocks SSRF vectors and allows HTTPS hosts', () => {
  const blocked = [
    'http://localhost:5000/test',
    'http://127.0.0.1/admin',
    'http://169.254.169.254/latest/meta-data',
    'http://10.0.0.5/internal',
    'http://192.168.1.10/router',
    'http://172.16.5.4/svc',
    'http://2130706433/decimal',
    'http://0x7f000001/hex',
    'http://[::1]/ipv6',
    'http://service.internal/secret',
    'file:///etc/passwd',
    'javascript:alert(1)',
  ];
  for (const url of blocked) {
    assert.equal(isSafePublicUrl(url), false, `Expected blocked SSRF URL: ${url}`);
  }
  assert.equal(isSafePublicUrl('https://cdn.example.com/uploads/logo.png'), true);
  assert.equal(isExactLocalhostOrigin('http://localhost:5173'), true);
  assert.equal(isExactLocalhostOrigin('http://localhost.attacker.com'), false);
});

test('securityHelpers: sanitizePdfHtml removes script/svg/handlers while keeping safe HTML', () => {
  const dirty = '<p onclick="evil()"><b>Note</b></p><script>fetch("http://evil")</script><svg onload="alert(1)"><circle/></svg><a href="javascript:alert(1)">Link</a>';
  const clean = sanitizePdfHtml(dirty);
  assert.ok(!clean.includes('<script'));
  assert.ok(!clean.includes('<svg'));
  assert.ok(!clean.includes('onclick='));
  assert.ok(!clean.includes('javascript:alert'));
  assert.ok(clean.includes('<b>Note</b>'));
});

test('securityHelpers: validateSafeImageOrPdfBuffer validates real magic bytes', () => {
  const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);
  const pdfBuf = Buffer.from('%PDF-1.7\n...');
  const svgBuf = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');

  assert.equal(validateSafeImageOrPdfBuffer(pngBuf, 'image/png').valid, true);
  assert.equal(validateSafeImageOrPdfBuffer(pdfBuf, 'application/pdf').valid, true);
  assert.equal(validateSafeImageOrPdfBuffer(pngBuf, 'application/pdf').valid, false);
  assert.equal(validateSafeImageOrPdfBuffer(svgBuf, 'image/svg+xml').valid, false);
});

test('razorpay: verifyPayment validates HMAC-SHA256 fails closed without secret', () => {
  const prevSecret = process.env.RAZORPAY_KEY_SECRET;
  try {
    delete process.env.RAZORPAY_KEY_SECRET;
    assert.equal(verifyPayment('order_1', 'pay_1', 'abc'), false);

    process.env.RAZORPAY_KEY_SECRET = 'test_razorpay_secret_123';
    const sig = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update('order_1|pay_1')
      .digest('hex');

    assert.equal(verifyPayment('order_1', 'pay_1', sig), true);
    assert.equal(verifyPayment('order_1', 'pay_2', sig), false);
    assert.equal(verifyPayment('order_1', 'pay_1', sig.slice(0, -1) + 'x'), false);
  } finally {
    if (prevSecret !== undefined) process.env.RAZORPAY_KEY_SECRET = prevSecret;
    else delete process.env.RAZORPAY_KEY_SECRET;
  }
});

test('pharmacyInvoiceCalculator: clamps bad numbers and supports partial Cash payments', () => {
  const res = calculatePharmacyInvoice(
    [
      { sellingPrice: 100, quantity: 2, discountPercentage: 150, gstPercentage: 12 },
      { sellingPrice: 50, quantity: -3, discountPercentage: -10, gstPercentage: 5 },
    ],
    { paymentMode: 'Cash', paidAmount: 50 }
  );
  // First item clamped to 100% discount => 0; second clamped to 0 qty => 0
  assert.equal(res.grandTotal, 0);
  assert.equal(res.paidAmount, 0);

  const partial = calculatePharmacyInvoice(
    [{ sellingPrice: 100, quantity: 2, discountPercentage: 10, gstPercentage: 10 }],
    { paymentMode: 'UPI', paidAmount: 100 }
  );
  // 200 - 10% = 180; + 10% GST = 198
  assert.equal(partial.grossAmount, 200);
  assert.equal(partial.discountAmount, 20);
  assert.equal(partial.taxAmount, 18);
  assert.equal(partial.grandTotal, 198);
  assert.equal(partial.paidAmount, 100);
  assert.equal(partial.dueAmount, 98);
});

test('billingCalculations: keeps item discounts intact and clamps totals >= 0', () => {
  const totals = calculateInvoiceTotals({
    items: [
      { unitPrice: 500, qty: 2, discountPercentage: 10, taxPercentage: 10 },
    ],
    discountType: 'fixed',
    discountValue: 50,
    paidAmount: 500,
  });
  // gross=1000, itemDisc=100, globalDisc=50 -> totalDisc=150, taxable=850, itemTax=90, grand=940, paid=500, due=440
  assert.equal(totals.grossAmount, 1000);
  assert.equal(totals.discountAmount, 150);
  assert.equal(totals.grandTotal, 940);
  assert.equal(totals.dueAmount, 440);
});

test('dateUtils: handles IST rollover and DD/MM/YYYY formatting consistently', () => {
  assert.equal(formatDateDDMMYYYY('2026-04-05'), '05/04/2026');
  // 2026-05-01T19:00:00Z is 2026-05-02 00:30 IST
  assert.equal(getIstDateYMD('2026-05-01T19:00:00.000Z'), '2026-05-02');
  assert.equal(getIstDateYMD('2026-05-01'), '2026-05-01');
});

test('credit and AI pack constants maintain positive single-source pricing', () => {
  assert.ok(WHATSAPP_CREDIT_PACKS.length >= 3);
  for (const p of WHATSAPP_CREDIT_PACKS) {
    assert.ok(p.price > 0 && p.credits > 0 && p.id);
  }
  assert.equal(getPlanMonthlyCredits('Basic Plan'), 500);
  assert.equal(getPlanMonthlyCredits('Premium Plan'), 2500);
  assert.ok(OVIAAN_AI_PLANS.ai_standard.monthlyMinutes > OVIAAN_AI_PLANS.ai_basic.monthlyMinutes);
  assert.ok(OVIAAN_AI_TOPUPS.topup_100.price > 0 && OVIAAN_AI_TOPUPS.topup_100.minutes === 100);
});

test('securityHelpers: sanitizeRichHtml, sanitizeSignatureUrl, and pickAllowedFields enforce strict sanitization', () => {
  const maliciousNote =
    '<p style="color:#111;behavior:url(xss);expression(alert(1))">Visit</p>' +
    '<img src="x" onerror="alert(1)" />' +
    '<img src="data:image/svg+xml;base64,PHN2Zz4=" />' +
    '<img src="data:image/png;base64,iVBORw0KGgo=" />' +
    '<style>body{background:red}</style>';
  const cleaned = sanitizeRichHtml(maliciousNote);
  assert.ok(!cleaned.includes('<style'));
  assert.ok(!cleaned.includes('onerror='));
  assert.ok(!cleaned.includes('expression('));
  assert.ok(!cleaned.includes('data:image/svg+xml'));
  assert.ok(cleaned.includes('data:image/png;base64,iVBORw0KGgo='));
  assert.ok(cleaned.includes('Visit'));

  assert.equal(sanitizeSignatureUrl('data:image/png;base64,abc123=='), 'data:image/png;base64,abc123==');
  assert.equal(sanitizeSignatureUrl('https://cdn.example.com/sig.png'), 'https://cdn.example.com/sig.png');
  assert.equal(sanitizeSignatureUrl('data:image/svg+xml;base64,PHN2Zz4='), '');
  assert.equal(sanitizeSignatureUrl('javascript:alert(1)'), '');

  const picked = pickAllowedFields(
    { name: 'Paracetamol', organizationId: 'evil-tenant', isGlobal: true, dose: '500mg' },
    ['name', 'dose']
  );
  assert.deepEqual(picked, { name: 'Paracetamol', dose: '500mg' });
  assert.equal(picked.organizationId, undefined);
  assert.equal(picked.isGlobal, undefined);
});

test('securityHelpers: file upload filters and securityHeaders enforce safe policies', () => {
  assert.equal(isAllowedSafeImageFile({ mimetype: 'image/png' }), true);
  assert.equal(isAllowedSafeImageFile({ mimetype: 'image/svg+xml' }), false);
  assert.equal(isAllowedSafeImageFile({ mimetype: 'application/pdf' }), false);
  assert.equal(isAllowedSafeImageFile({ mimetype: 'application/pdf' }, { allowPdf: true }), true);

  assert.equal(isAllowedSpreadsheetFile({ originalname: 'patients.xlsx', mimetype: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), true);
  assert.equal(isAllowedSpreadsheetFile({ originalname: 'patients.csv', mimetype: 'text/csv' }), true);
  assert.equal(isAllowedSpreadsheetFile({ originalname: 'payload.html', mimetype: 'text/html' }), false);
  assert.equal(isAllowedSpreadsheetFile({ originalname: 'malware.exe', mimetype: 'application/octet-stream' }), false);

  const headers = {};
  securityHeaders({}, { setHeader: (k, v) => { headers[k] = v; } }, () => {});
  assert.equal(headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(headers['X-Frame-Options'], 'SAMEORIGIN');
  assert.ok(String(headers['Content-Security-Policy']).includes("frame-ancestors 'self'"));
});

test('jwtConfig: resolveSessionExpiresIn toggles 30d vs 24h cleanly for Remember Me', () => {
  assert.equal(resolveSessionExpiresIn(true), '30d');
  assert.equal(resolveSessionExpiresIn(false), '24h');
  assert.equal(resolveSessionExpiresIn(), '24h');
  assert.equal(resolveSessionExpiresIn('true'), '24h');
});

test('OTP & otpHelper: supports password_reset purpose and binds OTP hashes to reset target key', () => {
  const enumValues = OTP.schema.path('purpose').enumValues;
  assert.ok(enumValues.includes('password_reset'));

  const prevSecret = process.env.JWT_SECRET;
  try {
    process.env.JWT_SECRET = 'test_otp_jwt_secret_value_12345';
    const h1 = hashOtp('reset:user1', 'password_reset', '482910');
    const h2 = hashOtp('reset:user1', 'password_reset', '482910');
    const hOtherUser = hashOtp('reset:user2', 'password_reset', '482910');
    const hOtherPurpose = hashOtp('reset:user1', 'login', '482910');
    assert.equal(h1, h2);
    assert.notEqual(h1, hOtherUser);
    assert.notEqual(h1, hOtherPurpose);
  } finally {
    if (prevSecret !== undefined) process.env.JWT_SECRET = prevSecret;
    else delete process.env.JWT_SECRET;
  }
});

test('billingCalculations: parseBillTypeFilter supports single and comma-separated bill types', () => {
  assert.equal(parseBillTypeFilter(''), null);
  assert.equal(parseBillTypeFilter(undefined), null);
  assert.equal(parseBillTypeFilter('General'), 'General');
  assert.deepEqual(parseBillTypeFilter('General, Dental'), { $in: ['General', 'Dental'] });
  assert.deepEqual(parseBillTypeFilter('General,Dental,'), { $in: ['General', 'Dental'] });
});

test('billingCalculations: extractServiceCatalogCandidates syncs non-dental procedure bills cleanly', () => {
  // Consultation summary bucket form without procedureName or sync flag should not auto-create catalog entries
  assert.deepEqual(
    extractServiceCatalogCandidates('General', [
      { description: 'Consultation Fee', unitPrice: 500 },
      { description: 'Tests/Lab Fees', unitPrice: 300 },
      { description: 'Additional Charges', unitPrice: 100 },
    ]),
    []
  );

  // Non-dental procedure bill saved with billType General + procedureName/syncServiceCatalog syncs procedures
  assert.deepEqual(
    extractServiceCatalogCandidates(
      'General',
      [
        { description: 'Chemical Peel', procedureName: 'Chemical Peel', unitPrice: 2500 },
        { description: 'Laser Toning', price: 4000 },
        { description: 'Additional Charges', unitPrice: 100 },
      ],
      true
    ),
    [
      { name: 'Chemical Peel', defaultCost: 2500 },
      { name: 'Laser Toning', defaultCost: 4000 },
    ]
  );

  // Dental bills continue syncing all procedure items
  assert.deepEqual(
    extractServiceCatalogCandidates('Dental', [
      { description: 'Root Canal Treatment', unitPrice: 4500 },
    ]),
    [{ name: 'Root Canal Treatment', defaultCost: 4500 }]
  );
});

test('doctorScheduleHelper: resolves day-wise weeklySchedule with override priority and legacy fallback', () => {
  const doctorWithWeekly = {
    availability: { monday: true, saturday: true, sunday: false },
    workingHours: [{ start: '09:00', end: '13:00' }],
    weeklySchedule: {
      monday: { isAvailable: true, shifts: [{ start: '08:00', end: '16:00' }] },
      tuesday: { isAvailable: true, shifts: [{ start: '08:00', end: '16:00' }] },
      wednesday: { isAvailable: true, shifts: [{ start: '08:00', end: '16:00' }] },
      thursday: { isAvailable: true, shifts: [{ start: '08:00', end: '16:00' }] },
      friday: { isAvailable: true, shifts: [{ start: '08:00', end: '16:00' }] },
      saturday: { isAvailable: true, shifts: [{ start: '12:00', end: '14:00' }] },
      sunday: { isAvailable: false, shifts: [] },
    },
    availabilityOverrides: [
      { date: '2026-12-26', isAvailable: false, workingHours: [] },
      { date: '2026-12-27', isAvailable: true, workingHours: [{ start: '10:00', end: '12:00' }] },
    ],
  };

  // Monday uses weekday custom hours (2026-12-28 is Monday)
  const mon = resolveDoctorScheduleForDate(doctorWithWeekly, '2026-12-28');
  assert.equal(mon.isAvailable, true);
  assert.equal(mon.source, 'weeklySchedule');
  assert.deepEqual(mon.workingHours, [{ start: '08:00', end: '16:00' }]);

  // Saturday with override unavailable wins over weeklySchedule (2026-12-26 is Saturday)
  const satOverrideOff = resolveDoctorScheduleForDate(doctorWithWeekly, '2026-12-26');
  assert.equal(satOverrideOff.isAvailable, false);
  assert.equal(satOverrideOff.isOverride, true);

  // Regular Saturday without override uses Saturday custom 12:00-14:00 (2027-01-02 is Saturday)
  const satRegular = resolveDoctorScheduleForDate(doctorWithWeekly, '2027-01-02');
  assert.equal(satRegular.isAvailable, true);
  assert.equal(satRegular.source, 'weeklySchedule');
  assert.deepEqual(satRegular.workingHours, [{ start: '12:00', end: '14:00' }]);

  // Sunday with override available wins (2026-12-27 is Sunday)
  const sunOverrideOn = resolveDoctorScheduleForDate(doctorWithWeekly, '2026-12-27');
  assert.equal(sunOverrideOn.isAvailable, true);
  assert.deepEqual(sunOverrideOn.workingHours, [{ start: '10:00', end: '12:00' }]);

  // Regular Sunday without override is closed (2027-01-03 is Sunday)
  const sunClosed = resolveDoctorScheduleForDate(doctorWithWeekly, '2027-01-03');
  assert.equal(sunClosed.isAvailable, false);

  // Staff allowPast still unlocks closed non-override day with fallback shift
  const sunAllowPast = resolveDoctorScheduleForDate(doctorWithWeekly, '2027-01-03', { allowPast: true });
  assert.equal(sunAllowPast.isAvailable, true);
  assert.ok(sunAllowPast.workingHours.length > 0);

  // Legacy doctor without weeklySchedule falls back to availability + workingHours
  const legacyDoctor = {
    availability: { monday: true, sunday: false },
    workingHours: [{ start: '09:30', end: '12:30' }],
  };
  const legacyMon = resolveDoctorScheduleForDate(legacyDoctor, '2026-12-28');
  assert.equal(legacyMon.isAvailable, true);
  assert.equal(legacyMon.source, 'legacy');
  assert.deepEqual(legacyMon.workingHours, [{ start: '09:30', end: '12:30' }]);
});

test('doctorScheduleHelper: syncDoctorSchedulePayload syncs legacy fields and rejects reversed shifts', () => {
  assert.deepEqual(
    normalizeShiftList([
      { start: '8:00', end: '16:00' },
      { start: '14:00', end: '12:00' }, // invalid reversed order
    ]),
    [{ start: '08:00', end: '16:00' }]
  );

  const payload = syncDoctorSchedulePayload({
    weeklySchedule: {
      monday: { isAvailable: true, shifts: [{ start: '08:00', end: '16:00' }] },
      saturday: { isAvailable: true, shifts: [{ start: '12:00', end: '14:00' }] },
      sunday: { isAvailable: false, shifts: [] },
    },
  });
  assert.equal(payload.availability.monday, true);
  assert.equal(payload.availability.saturday, true);
  assert.equal(payload.availability.sunday, false);
  assert.deepEqual(payload.workingHours, [{ start: '08:00', end: '16:00' }]);
});

test('clinicTypeHelper: isolates Dental vs Skin organizations and syncs specialty flags cleanly', () => {
  const skinOrg = { clinicType: 'Skin', enabledModules: {} };
  syncSpecialtyModulesOnOrg(skinOrg);
  assert.equal(isDermatologyOrganization(skinOrg), true);
  assert.equal(isDentistOrganization(skinOrg), false);
  assert.equal(skinOrg.enabledModules.dermatologist, true);

  const dentalOrg = { clinicType: 'Dental', enabledModules: {} };
  syncSpecialtyModulesOnOrg(dentalOrg);
  assert.equal(isDentistOrganization(dentalOrg), true);
  assert.equal(isDermatologyOrganization(dentalOrg), false);
  assert.equal(dentalOrg.enabledModules.dentist, true);

  // Switching an existing clinic from Dental to Skin clears stale dentist flag and activates dermatologist
  const migratedOrg = { clinicType: 'Skin', enabledModules: { dentist: true } };
  syncSpecialtyModulesOnOrg(migratedOrg, { previousClinicType: 'Dental' });
  assert.equal(migratedOrg.enabledModules.dentist, false);
  assert.equal(migratedOrg.enabledModules.dermatologist, true);
  assert.equal(isDentistOrganization(migratedOrg), false);
  assert.equal(isDermatologyOrganization(migratedOrg), true);
});

test('dermatologyPackageHelper: computes metrics and deducts multi-sitting sessions safely', () => {
  const initial = computePackageMetrics({
    totalSessions: 4,
    usedSessions: 0,
    packagePrice: 12000,
    paidAmount: 4000,
  });
  assert.equal(initial.remainingSessions, 4);
  assert.equal(initial.balanceDue, 8000);
  assert.equal(initial.status, 'Active');

  const step1 = applyConsumeSitting(initial, { additionalPayment: 3000, parametersSummary: '14 J/cm²' });
  assert.equal(step1.updatedMetrics.usedSessions, 1);
  assert.equal(step1.updatedMetrics.remainingSessions, 3);
  assert.equal(step1.updatedMetrics.balanceDue, 5000);
  assert.equal(step1.newSessionEntry.sessionNumber, 1);

  const exhausted = { ...initial, usedSessions: 4, remainingSessions: 0 };
  assert.throws(() => applyConsumeSitting(exhausted), /No remaining sessions/);
});
