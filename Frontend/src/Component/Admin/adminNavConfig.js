import {
  LayoutDashboard,
  Users,
  Stethoscope,
  CalendarCheck,
  Wallet,
  BarChart3,
  Calendar,
  ShieldCheck,
  Activity,
  Bell,
  FlaskConical,
  MessageSquare,
  Rocket,
  Trash2,
  FileText,
} from 'lucide-react';

export const DEFAULT_HEADER_ORDER = [
  'New Appointment',
  'Patients',
  'Doctor',
  'Calendar View',
  'Expenses',
];

export const RECEPTIONIST_HEADER_ORDER = [
  'New Appointment',
  'Patients',
  'Doctor',
  'Calendar View',
];

export const RECEPTIONIST_SIDEBAR_ORDER = [
  'Patients',
  'Calendar View',
  'Today Appointment',
  'Followup and Reminder',
  'Billing & Payments',
  'Notes',
];

export const DEFAULT_SIDEBAR_ORDER = [
  'Patients',
  'Calendar View',
  'Get Started',
  'Today Appointment',
  'Followup and Reminder',
  'Lab Work',
  'Analysis',
  'Billing & Payments',
  'Community Q&A',
  'User Management',
  'Trash',
  'Super Admin Panel',
];

/**
 * Master registry of all customizable Admin navigation items that can live
 * in either the Header or the Sidebar (or move between them).
 */
export const ADMIN_NAV_ITEMS = [
  {
    id: 'New Appointment',
    name: 'New Appointment',
    label: 'New Appointment',
    tourId: 'tour-admin-new-appointment',
    icon: CalendarCheck,
    headerClasses: {
      active: 'bg-indigo-900 border-indigo-700 text-white ring-2 ring-indigo-400 shadow-md scale-[1.02]',
      idle: 'bg-indigo-900/90 border-indigo-800 text-white hover:bg-indigo-900 hover:scale-[1.02]',
      extra: 'oviaan-header-primary-btn',
    },
  },
  {
    id: 'Patients',
    name: 'Patients',
    label: 'Patients',
    tourId: 'tour-admin-patients',
    icon: Users,
    headerClasses: {
      active: 'bg-emerald-900 border-emerald-700 text-white ring-2 ring-emerald-400 shadow-md scale-[1.02]',
      idle: 'bg-emerald-900/90 border-emerald-800 text-white hover:bg-emerald-900 hover:scale-[1.02]',
    },
  },
  {
    id: 'Doctor',
    name: 'Doctor',
    label: 'Doctor',
    tourId: 'tour-admin-doctors',
    icon: Stethoscope,
    kind: 'doctor_dropdown',
    activeChildTabs: ['Doctor', 'Doctor Schedule'],
    headerClasses: {
      active: 'bg-amber-900 border-amber-700 text-white ring-2 ring-amber-400 shadow-md scale-[1.02]',
      idle: 'bg-amber-900/90 border-amber-800 text-white hover:bg-amber-900 hover:scale-[1.02]',
    },
  },
  {
    id: 'Calendar View',
    name: 'Calendar View',
    label: 'Calendar',
    tourId: 'tour-admin-calendar',
    headerTourId: 'tour-admin-appointments',
    icon: Calendar,
    headerClasses: {
      active: 'bg-purple-900 border-purple-700 text-white ring-2 ring-purple-400 shadow-md scale-[1.02]',
      idle: 'bg-purple-900/90 border-purple-800 text-white hover:bg-purple-900 hover:scale-[1.02]',
    },
  },
  {
    id: 'Expenses',
    name: 'Expenses',
    label: 'Expenses',
    tourId: 'tour-admin-expenses',
    icon: Wallet,
    kind: 'expenses_dropdown',
    activeChildTabs: [
      'Expense Dashboard',
      'Expense Reports',
      'Expense Analytics',
      'Dental Equipment',
      'Clinic Equipment & Machines',
      'Dental Consumable Products',
      'Consumables & Products',
      'Dental Lab Expenses',
      'More Expenses',
      'Consultation Visit',
    ],
    headerClasses: {
      active: 'bg-rose-900 border-rose-700 text-white ring-2 ring-rose-400 shadow-md scale-[1.02]',
      idle: 'bg-rose-900/90 border-rose-800 text-white hover:bg-rose-900 hover:scale-[1.02]',
    },
  },
  {
    id: 'Get Started',
    name: 'Get Started',
    label: 'Get Started',
    tourId: 'tour-admin-get-started',
    icon: Rocket,
    requiresCanManageGetStarted: true,
    headerClasses: {
      active: 'bg-violet-900 border-violet-700 text-white ring-2 ring-violet-400 shadow-md scale-[1.02]',
      idle: 'bg-violet-900/90 border-violet-800 text-white hover:bg-violet-900 hover:scale-[1.02]',
    },
  },
  {
    id: 'Today Appointment',
    name: 'Today Appointment',
    label: 'Today Appointment',
    tourId: 'tour-admin-today-appointment',
    icon: Activity,
    headerClasses: {
      active: 'bg-sky-900 border-sky-700 text-white ring-2 ring-sky-400 shadow-md scale-[1.02]',
      idle: 'bg-sky-900/90 border-sky-800 text-white hover:bg-sky-900 hover:scale-[1.02]',
    },
  },
  {
    id: 'Followup and Reminder',
    name: 'Followup and Reminder',
    label: 'Followup & Reminder',
    tourId: 'tour-admin-followup-reminder',
    icon: Bell,
    headerClasses: {
      active: 'bg-teal-900 border-teal-700 text-white ring-2 ring-teal-400 shadow-md scale-[1.02]',
      idle: 'bg-teal-900/90 border-teal-800 text-white hover:bg-teal-900 hover:scale-[1.02]',
    },
  },
  {
    id: 'Lab Work',
    name: 'Lab Work',
    label: 'Lab Work',
    tourId: 'tour-admin-lab-work',
    icon: FlaskConical,
    requiresDentistClinic: true,
    headerClasses: {
      active: 'bg-cyan-900 border-cyan-700 text-white ring-2 ring-cyan-400 shadow-md scale-[1.02]',
      idle: 'bg-cyan-900/90 border-cyan-800 text-white hover:bg-cyan-900 hover:scale-[1.02]',
    },
  },
  {
    id: 'Analysis',
    name: 'Analysis',
    label: 'Analysis',
    tourId: 'tour-admin-analysis',
    icon: BarChart3,
    headerClasses: {
      active: 'bg-blue-900 border-blue-700 text-white ring-2 ring-blue-400 shadow-md scale-[1.02]',
      idle: 'bg-blue-900/90 border-blue-800 text-white hover:bg-blue-900 hover:scale-[1.02]',
    },
  },
  {
    id: 'Billing & Payments',
    name: 'Billing & Payments',
    label: 'Billing & Payments',
    tourId: 'tour-admin-billing',
    icon: Wallet,
    headerClasses: {
      active: 'bg-emerald-800 border-emerald-600 text-white ring-2 ring-emerald-300 shadow-md scale-[1.02]',
      idle: 'bg-emerald-800/90 border-emerald-700 text-white hover:bg-emerald-800 hover:scale-[1.02]',
    },
  },
  {
    id: 'Community Q&A',
    name: 'Community Q&A',
    label: 'Community Q&A',
    tourId: 'tour-admin-community',
    icon: MessageSquare,
    headerClasses: {
      active: 'bg-indigo-800 border-indigo-600 text-white ring-2 ring-indigo-300 shadow-md scale-[1.02]',
      idle: 'bg-indigo-800/90 border-indigo-700 text-white hover:bg-indigo-800 hover:scale-[1.02]',
    },
  },
  {
    id: 'User Management',
    name: 'User Management',
    label: 'Your Team',
    tourId: 'tour-admin-users',
    icon: Users,
    roles: ['superadmin', 'orgadmin', 'admin'],
    headerClasses: {
      active: 'bg-slate-800 border-slate-600 text-white ring-2 ring-slate-300 shadow-md scale-[1.02]',
      idle: 'bg-slate-800/90 border-slate-700 text-white hover:bg-slate-800 hover:scale-[1.02]',
    },
  },
  {
    id: 'Trash',
    name: 'Trash',
    label: 'Trash',
    tourId: 'tour-admin-trash',
    icon: Trash2,
    roles: ['superadmin', 'orgadmin', 'admin'],
    headerClasses: {
      active: 'bg-rose-800 border-rose-600 text-white ring-2 ring-rose-300 shadow-md scale-[1.02]',
      idle: 'bg-rose-800/90 border-rose-700 text-white hover:bg-rose-800 hover:scale-[1.02]',
    },
  },
  {
    id: 'Notes',
    name: 'Notes',
    label: 'Notes',
    tourId: 'tour-receptionist-notes',
    icon: FileText,
    requiresReceptionistMode: true,
    headerClasses: {
      active: 'bg-amber-800 border-amber-600 text-white ring-2 ring-amber-300 shadow-md scale-[1.02]',
      idle: 'bg-amber-800/90 border-amber-700 text-white hover:bg-amber-800 hover:scale-[1.02]',
    },
  },
  {
    id: 'Super Admin Panel',
    name: 'Super Admin Panel',
    label: 'Super Admin Panel',
    tourId: 'tour-superadmin-panel',
    icon: ShieldCheck,
    roles: ['superadmin'],
    routePath: '/superadmin/dashboard',
    headerClasses: {
      active: 'bg-purple-800 border-purple-600 text-white ring-2 ring-purple-300 shadow-md scale-[1.02]',
      idle: 'bg-purple-800/90 border-purple-700 text-white hover:bg-purple-800 hover:scale-[1.02]',
    },
  },
];

export const ADMIN_NAV_BY_ID = new Map(ADMIN_NAV_ITEMS.map((item) => [item.id, item]));

export const getExpensesMenuItems = ({ isDentistClinic = false } = {}) => [
  { tab: 'Expense Dashboard', name: 'Expense Dashboard', label: 'Expense Dashboard', emoji: '📊', icon: LayoutDashboard },
  { tab: 'Expense Reports', name: 'Expense Reports', label: 'Expense Reports', emoji: '📂', icon: BarChart3 },
  { tab: 'Expense Analytics', name: 'Expense Analytics', label: 'Expense Analytics', emoji: '📈', icon: Activity },
  {
    tab: isDentistClinic ? 'Dental Equipment' : 'Clinic Equipment & Machines',
    name: isDentistClinic ? 'Dental Equipment' : 'Clinic Equipment & Machines',
    label: isDentistClinic ? 'Dental Equipment' : 'Clinic Equipment & Machines',
    emoji: '🛠️',
    icon: Wallet,
  },
  {
    tab: isDentistClinic ? 'Dental Consumable Products' : 'Consumables & Products',
    name: isDentistClinic ? 'Dental Consumable Products' : 'Consumables & Products',
    label: isDentistClinic ? 'Dental Consumable Products' : 'Consumables & Products',
    emoji: '📦',
    icon: ShieldCheck,
  },
  ...(isDentistClinic
    ? [{ tab: 'Dental Lab Expenses', name: 'Dental Lab Expenses', label: 'Dental Lab Expenses', emoji: '🧪', icon: FileText }]
    : []),
  { tab: 'More Expenses', name: 'More Expenses', label: 'More Expenses', emoji: '💸', icon: Wallet },
  { tab: 'Consultation Visit', name: 'Consultation Visit', label: 'Consultation Visit', emoji: '🩺', icon: Calendar, borderTop: true },
];

export const getEligibleAdminNavIds = ({ role = '', isDentistClinic = false, canManageGetStarted = false }) => {
  const normRole = String(role || '').toLowerCase();
  return ADMIN_NAV_ITEMS.filter((item) => {
    if (item.requiresReceptionistMode) return false;
    if (item.requiresDentistClinic && !isDentistClinic) return false;
    if (item.requiresCanManageGetStarted && !canManageGetStarted) return false;
    if (Array.isArray(item.roles) && !item.roles.includes(normRole)) return false;
    return true;
  }).map((item) => item.id);
};

export const getDefaultAdminNavLayout = () => ({
  headerOrder: [...DEFAULT_HEADER_ORDER],
  headerHidden: [],
  sidebarOrder: [...DEFAULT_SIDEBAR_ORDER],
  sidebarHidden: [],
});

export const getAdminNavStorageKey = (userId) =>
  `admin_nav_layout_v1_${userId || 'default'}`;

export const loadAdminNavLayout = (userId) => {
  const key = getAdminNavStorageKey(userId);
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        headerOrder: Array.isArray(parsed?.headerOrder) ? parsed.headerOrder : [...DEFAULT_HEADER_ORDER],
        headerHidden: Array.isArray(parsed?.headerHidden) ? parsed.headerHidden : [],
        sidebarOrder: Array.isArray(parsed?.sidebarOrder) ? parsed.sidebarOrder : [...DEFAULT_SIDEBAR_ORDER],
        sidebarHidden: Array.isArray(parsed?.sidebarHidden) ? parsed.sidebarHidden : [],
      };
    }

    // Migrate legacy sidebar-only config if present
    const legacyKey = `admin_sidebar_menu_v1_${userId || 'default'}_admin`;
    const legacyRaw = localStorage.getItem(legacyKey);
    if (legacyRaw) {
      const legacyParsed = JSON.parse(legacyRaw);
      const legacyOrder = Array.isArray(legacyParsed?.order) ? legacyParsed.order : [];
      const legacyHidden = Array.isArray(legacyParsed?.hidden) ? legacyParsed.hidden : [];
      const mergedSidebar = [...legacyOrder];
      DEFAULT_SIDEBAR_ORDER.forEach((id) => {
        if (!mergedSidebar.includes(id)) mergedSidebar.push(id);
      });
      return {
        headerOrder: [...DEFAULT_HEADER_ORDER],
        headerHidden: [],
        sidebarOrder: mergedSidebar,
        sidebarHidden: legacyHidden,
      };
    }
  } catch {
    // Ignore storage read errors
  }

  return getDefaultAdminNavLayout();
};

export const saveAdminNavLayout = (userId, layout) => {
  const key = getAdminNavStorageKey(userId);
  try {
    localStorage.setItem(key, JSON.stringify(layout));
  } catch {
    // Ignore storage quota errors
  }
};

/**
 * Given a saved order array + eligible IDs + fallback default order,
 * returns valid unique IDs belonging to that bar.
 * Note: items explicitly moved to the other bar won't be re-injected if `knownIds` tracks both bars!
 */
export const resolveBarItemIds = (barOrder = [], otherBarOrder = [], eligibleIds = [], defaultBarOrder = []) => {
  const eligibleSet = new Set(eligibleIds);
  const otherSet = new Set(otherBarOrder);
  const seen = new Set();
  const result = [];

  barOrder.forEach((id) => {
    if (eligibleSet.has(id) && !seen.has(id)) {
      result.push(id);
      seen.add(id);
    }
  });

  // Include newly eligible items (e.g. Lab Work / Super Admin / Get Started) not placed in either bar yet
  defaultBarOrder.forEach((id) => {
    if (eligibleSet.has(id) && !seen.has(id) && !otherSet.has(id)) {
      result.push(id);
      seen.add(id);
    }
  });

  return result;
};
