export const YEARLY_ORIGINAL_PRICES = {
  basic: 7299,
  pro: 10999,
  enterprise: 15099,
};

export const SOFTWARE_PLANS = [
  {
    key: 'basic',
    name: 'Basic',
    subtitle: 'Solo Doctor / Small Clinic',
    monthlyPrice: 599,
    yearlyPrice: 5299,
    yearlyOriginalPrice: YEARLY_ORIGINAL_PRICES.basic,
    badge: null,
    accent: 'emerald',
  },
  {
    key: 'pro',
    name: 'Standard',
    subtitle: 'Growing Multi-Doctor Clinic',
    monthlyPrice: 799,
    yearlyPrice: 7999,
    yearlyOriginalPrice: YEARLY_ORIGINAL_PRICES.pro,
    badge: 'Most Popular',
    accent: 'blue',
  },
  {
    key: 'enterprise',
    name: 'Premium',
    subtitle: 'Full Practice & Multi-Clinic',
    monthlyPrice: 1099,
    yearlyPrice: 10999,
    yearlyOriginalPrice: YEARLY_ORIGINAL_PRICES.enterprise,
    badge: 'Best Value',
    accent: 'amber',
  },
];

// Discount percentage calculated from Basic plan (cut ₹7,299 -> pay ₹5,299 = 27% off)
export const YEARLY_DISCOUNT_PERCENT = Math.round(
  ((YEARLY_ORIGINAL_PRICES.basic - SOFTWARE_PLANS[0].yearlyPrice) / YEARLY_ORIGINAL_PRICES.basic) * 100
);

export const getYearlyOriginalPrice = (planKey, actualYearlyPrice) => {
  if (YEARLY_ORIGINAL_PRICES[planKey]) {
    return YEARLY_ORIGINAL_PRICES[planKey];
  }
  const actual = Number(actualYearlyPrice || 0);
  if (actual <= 0) return 0;
  return Math.round(actual / (1 - YEARLY_DISCOUNT_PERCENT / 100));
};

export const SOFTWARE_COMPARISON_ROWS = [
  { feature: 'Monthly Price (+ GST)', values: ['₹599 / mo', '₹799 / mo', '₹1,099 / mo'] },
  { feature: 'Yearly Price (Discounted)', values: ['₹5,299 / yr', '₹7,999 / yr', '₹10,999 / yr'] },
  { feature: 'Doctor Logins', values: ['1 Doctor', 'Up to 3 Doctors', 'Unlimited'] },
  { feature: 'Receptionist / Staff Logins', values: ['1 Staff', 'Up to 3 Staff', 'Unlimited'] },
  { feature: 'Patient Records Limit', values: ['1,000 Patients', '5,000 Patients', 'Unlimited'] },
  { feature: 'Monthly Appointments', values: ['500 / mo', '2,000 / mo', 'Unlimited'] },
  { feature: 'Secure Cloud Storage', values: ['Unlimited', 'Unlimited', 'Unlimited'] },
  { feature: 'Digital Prescriptions & Billing', values: [true, true, true] },
  { feature: 'Direct Patient Messaging & QR Booking', values: [false, true, true] },
  { feature: 'Advanced Analytics Dashboard', values: [false, true, true] },
  { feature: 'Multi-Clinic & Dental/Lab/Expenses', values: [false, false, true] },
  { feature: 'White-Label Branding & Full API Access', values: [false, false, true] },
  { feature: '14-Day Free Trial Included', values: [true, true, true] },
];

export const AI_ADDON_PLANS = [
  {
    key: 'ai_basic',
    name: 'Oviaan AI Basic',
    tagline: 'Hands-Free Patient Intake',
    monthlyPrice: 199,
    yearlyPrice: 1999,
    voiceMinutes: '45 mins / month',
    dailyCap: '5 mins / day',
    doctorsIncluded: '1 Doctor',
    comboExample: 'With Basic CMS: ₹599 + ₹199 = ₹798/mo',
    highlights: [
      'Voice Patient Registration & Slot Booking',
      'Basic Page Navigation (Patients, New Appt)',
      'Auto-sleep after 10s silence',
    ],
  },
  {
    key: 'ai_standard',
    name: 'Oviaan AI Standard',
    tagline: 'Complete OPD & Billing Voice Assistant',
    monthlyPrice: 499,
    yearlyPrice: 4999,
    voiceMinutes: '150 mins / month',
    dailyCap: '12 mins / day',
    doctorsIncluded: 'Up to 3 Doctors',
    badge: 'Recommended',
    comboExample: 'With Standard CMS: ₹799 + ₹499 = ₹1,298/mo',
    highlights: [
      'Everything in AI Basic + Full Page Navigation',
      'Read/Create/Edit Bills (incl. Backdated & Split Pay)',
      'Digital Prescriptions, Clinical Notes & Calendar View',
    ],
  },
  {
    key: 'ai_premium',
    name: 'Oviaan AI Premium',
    tagline: 'Full Clinic Co-Pilot & Business Advisor',
    monthlyPrice: 999,
    yearlyPrice: 9999,
    voiceMinutes: '450 mins / month',
    dailyCap: '30 mins / day',
    doctorsIncluded: 'Up to 5 Doctors (Pooled)',
    comboExample: 'With Premium CMS: ₹1,099 + ₹999 = ₹2,098/mo',
    highlights: [
      'Everything in AI Standard',
      'Add & Analyze All 4 Clinic Expense Categories',
      'Analysis Dashboard, Profit/Loss, Regular Patients & AI Advice',
    ],
  },
];

export const AI_COMPARISON_ROWS = [
  {
    feature: 'Add-On Price (+ GST)',
    values: [
      { badge: '₹199/mo (₹1,999/yr)' },
      { badge: '₹499/mo (₹4,999/yr)' },
      { badge: '₹999/mo (₹9,999/yr)' },
    ],
  },
  {
    feature: 'Included Live Voice Time & Daily Cap',
    values: [
      { text: '45 mins/mo (5 mins/day)' },
      { text: '150 mins/mo (12 mins/day)' },
      { text: '450 mins/mo (30 mins/day)' },
    ],
  },
  {
    feature: 'Doctors Enabled on AI',
    values: [{ text: '1 Doctor' }, { text: 'Up to 3 Doctors' }, { text: 'Up to 5 Doctors (Pooled)' }],
  },
  {
    feature: 'Voice Patient Registration & Appointment',
    values: [
      { ok: true, text: 'Yes', note: '(with confirmation)' },
      { ok: true, text: 'Yes' },
      { ok: true, text: 'Yes' },
    ],
  },
  {
    feature: 'Voice Screen Navigation (go to ..., go back)',
    values: [
      { ok: true, text: 'Basic', note: '(Patients / New Appt)' },
      { ok: true, text: 'All Pages' },
      { ok: true, text: 'All Pages' },
    ],
  },
  {
    feature: "Read Today's Appointments & Calendar View",
    values: [
      { ok: false, text: '"Please upgrade to Standard..."', italic: true },
      { ok: true, text: 'Yes' },
      { ok: true, text: 'Yes' },
    ],
  },
  {
    feature: 'Patient Billing Read + Create + Backdated/Edit Bills',
    values: [
      { ok: false, text: 'Locked' },
      { ok: true, text: 'Yes' },
      { ok: true, text: 'Yes' },
    ],
  },
  {
    feature: 'Clinical Notes & Digital Prescriptions by Voice',
    values: [
      { ok: false, text: 'Locked' },
      { ok: true, text: 'Yes' },
      { ok: true, text: 'Yes' },
    ],
  },
  {
    feature: 'Patient 360° Profile & Follow-Up Reminders',
    values: [
      { ok: false, text: 'Locked' },
      { ok: true, text: 'Yes' },
      { ok: true, text: 'Yes' },
    ],
  },
  {
    feature: 'Clinic Expenses (Read & Add across all 4 tabs)',
    values: [
      { ok: false, text: 'Locked' },
      { ok: false, text: 'Locked', note: '(or View only)' },
      { ok: true, text: 'Full Access' },
    ],
  },
  {
    feature: 'Analysis Dashboard, Profit/Loss, Regular Patients & AI Business Recommendations',
    values: [
      { ok: false, text: 'Locked' },
      { ok: false, text: 'Locked' },
      { ok: true, text: 'Full Access' },
    ],
  },
  {
    feature: 'Dental Treatments, Lab Work & Pharmacy Stock AI',
    values: [
      { ok: false, text: 'Locked' },
      { ok: false, text: 'Locked' },
      { ok: true, text: 'Full Access' },
    ],
  },
  {
    feature: 'Auto-sleep idle guard',
    values: [
      { text: '10s idle → auto off' },
      { text: '10s idle → auto off' },
      { text: '10s idle → auto off' },
    ],
  },
];

export const AI_TOPUP_PACKS = [
  { key: 'topup_100', label: '+100 Voice Mins', price: 299, note: 'Extra 100 mins anytime (~₹2.99/min)' },
  { key: 'topup_300', label: '+300 Voice Mins', price: 799, note: 'Extra 300 mins anytime (~₹2.66/min)' },
  { key: 'topup_600', label: '+600 Voice Mins', price: 1499, note: 'Best value extra pack (~₹2.50/min)' },
];
