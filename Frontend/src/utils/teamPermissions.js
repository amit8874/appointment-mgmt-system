export const DEFAULT_TEAM_PERMISSIONS = {
  patients: { view: true, create: true, edit: true, delete: false },
  notes: { view: true, create: true, edit: true, delete: false },
  billing: { view: true, create: true, edit: true, delete: false },
  calendar: { view: true, create: true, edit: true, delete: false },
  followup: { view: true, create: true, edit: true, delete: false },
  doctors: { view: true, create: true, edit: true, delete: false },
  expenses: { view: false, create: false, edit: false, delete: false },
  analytics: { view: false },
  getStarted: { view: false },
  labWork: { view: false, create: false, edit: false, delete: false },
  trash: { view: false, restore: false, delete: false },
  workspace: { view: false, edit: false },
};

export const FULL_ADMIN_PERMISSIONS = {
  patients: { view: true, create: true, edit: true, delete: true },
  notes: { view: true, create: true, edit: true, delete: true },
  billing: { view: true, create: true, edit: true, delete: true },
  calendar: { view: true, create: true, edit: true, delete: true },
  followup: { view: true, create: true, edit: true, delete: true },
  doctors: { view: true, create: true, edit: true, delete: true },
  expenses: { view: true, create: true, edit: true, delete: true },
  analytics: { view: true },
  getStarted: { view: true },
  labWork: { view: true, create: true, edit: true, delete: true },
  trash: { view: true, restore: true, delete: true },
  workspace: { view: true, edit: true },
};

export const TEAM_PERMISSION_MODULES = [
  {
    key: 'patients',
    label: 'Patients & Profiles',
    description: 'Patient directory & clinical charts (Delete moves to Trash)',
    actions: ['view', 'create', 'edit', 'delete'],
  },
  {
    key: 'billing',
    label: 'Invoices, Bills & Payments',
    description: 'Billing creation, editing bills, and payment updates',
    actions: ['view', 'create', 'edit', 'delete'],
  },
  {
    key: 'notes',
    label: 'Clinical Notes & Notes Section',
    description: 'View-only or create, edit, and delete notes',
    actions: ['view', 'create', 'edit', 'delete'],
  },
  {
    key: 'calendar',
    label: 'Calendar & Appointments',
    description: 'Scheduling appointments, status updates & cancellations',
    actions: ['view', 'create', 'edit', 'delete'],
  },
  {
    key: 'followup',
    label: 'Follow-up & Reminders',
    description: 'Manage patient follow-ups and reminders',
    actions: ['view', 'create', 'edit', 'delete'],
  },
  {
    key: 'doctors',
    label: 'Doctors & Schedule',
    description: 'View doctors, add doctors, and manage schedules',
    actions: ['view', 'create', 'edit', 'delete'],
  },
  {
    key: 'expenses',
    label: 'Expenses Management',
    description: 'Grant Receptionist access to view, create, edit or delete expenses',
    actions: ['view', 'create', 'edit', 'delete'],
  },
  {
    key: 'analytics',
    label: 'Analytics & Reports',
    description: 'Grant access to Clinic Analysis & Reports dashboard',
    actions: ['view'],
  },
  {
    key: 'getStarted',
    label: 'Get Started Page',
    description: 'Grant access to view practice onboarding Get Started page',
    actions: ['view'],
  },
  {
    key: 'labWork',
    label: 'Lab Work',
    description: 'Dental laboratory cases and tracking',
    actions: ['view', 'create', 'edit', 'delete'],
  },
  {
    key: 'trash',
    label: 'Trash (Restore / Delete)',
    description: 'View or restore deleted patients, bills, and records',
    actions: ['view', 'restore', 'delete'],
  },
];

export const ACTION_LABEL_MAP = {
  view: 'View',
  create: 'Create',
  edit: 'Edit',
  delete: 'Delete',
  restore: 'Restore',
};

export const mergeTeamPermissions = (...layers) => {
  const result = {};
  for (const [modKey, defaultActions] of Object.entries(DEFAULT_TEAM_PERMISSIONS)) {
    result[modKey] = { ...defaultActions };
  }
  for (const layer of layers) {
    if (!layer || typeof layer !== 'object') continue;
    for (const [modKey, defaultActions] of Object.entries(DEFAULT_TEAM_PERMISSIONS)) {
      const incomingMod = layer[modKey];
      if (!incomingMod || typeof incomingMod !== 'object') continue;
      for (const actionKey of Object.keys(defaultActions)) {
        if (typeof incomingMod[actionKey] === 'boolean') {
          result[modKey][actionKey] = incomingMod[actionKey];
        }
      }
    }
  }
  return result;
};
