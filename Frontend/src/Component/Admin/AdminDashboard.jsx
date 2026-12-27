import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { motion, AnimatePresence } from 'framer-motion';
import { CalendarCheck, X, User, Users, Stethoscope, HandHeart, Wallet, BarChart3, Lock, TrendingUp, MessageSquare, ChevronLeft, ChevronRight } from 'lucide-react';
import PatientForm from './Patient/PatientForm.jsx';
import AddDoctorForm from './Doctor/AddDoctorForm.jsx';
import ReceptionistForm from './Receptionist/ReceptionistForm.jsx';
import { fetchCounts, googleCalendarApi } from '../../services/api';
import api from '../../services/api';
import { billingApi, analyticsApi } from '../../services/api';
import { toast } from 'react-toastify';
import {
  DEFAULT_HEADER_ORDER,
  DEFAULT_SIDEBAR_ORDER,
  getDefaultAdminNavLayout,
  getEligibleAdminNavIds,
  loadAdminNavLayout,
  resolveBarItemIds,
  saveAdminNavLayout,
} from './adminNavConfig';
import ErrorBoundary from './ErrorBoundary';
import Header from './Header';
import AdminSidebar from './AdminSidebar';
import MainContent from './MainContent';
import AdminFormModal from './AdminFormModal';
import { usePatients } from '../../hooks/usePatients';
import { useDoctors } from '../../hooks/useDoctors';
import { useReceptionists } from '../../hooks/useReceptionists';
import { useNotifications } from '../../hooks/useNotifications';
import { useTheme } from '../../hooks/useTheme';
import { useUserManagement } from '../../hooks/useUserManagement';
import TrialNotification from '../Organization/TrialNotification';
import LogoutConfirmationModal from '../../components/common/LogoutConfirmationModal';
import OnboardingTour from '../../components/common/OnboardingTour';
import AddMedicine from './Pharmacy/AddMedicine.jsx';
import MobileAppNavigation from '../../components/common/MobileAppNavigation';
import QuickPatientSearchModal from './QuickPatientSearchModal.jsx';
import EndOfDaySummaryModal from './EndOfDaySummaryModal.jsx';

// Main App Component
const Admin = ({ initialTabOverride = null }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { logout, user, isAuthenticated, isDentistClinic } = useAuth();

  // Initialize tab and mode from URL or fallback (Doctors land directly on Today's OPD Queue)
  const queryParams = new URLSearchParams(location.search);
  const hasExplicitTab = Boolean(initialTabOverride || queryParams.get('tab'));
  const isMobile = window.innerWidth < 768;
  const isDoctorRole = user?.role?.toLowerCase() === 'doctor';
  const defaultTab = isMobile ? 'Dashboard' : (isDoctorRole ? 'Today Appointment' : 'New Appointment');
  const initialTab = initialTabOverride || queryParams.get('tab') || defaultTab;

  // List of tabs that belong to pharmacy mode to help with auto-detection if mode param is missing
  const pharmacyTabs = [
    'Pharmacy Dashboard', 'Inventory', 'Bulk Upload', 'Opening Stock',
    'Purchase Stock', 'Pharmacy Billing', 'Expiry & Low Stock', 'Suppliers', 'Reports'
  ];

  const initialMode = queryParams.get('mode') || (pharmacyTabs.includes(initialTab) ? 'pharmacy' : 'admin');

  const [activeTab, setActiveTab] = useState(initialTab);
  const [dashboardMode, setDashboardMode] = useState(initialMode);
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [eodModalOpen, setEodModalOpen] = useState(false);
  const doctorDefaultAppliedRef = React.useRef(false);
  useEffect(() => {
    if (!doctorDefaultAppliedRef.current && user?.role) {
      doctorDefaultAppliedRef.current = true;
      if (!hasExplicitTab && !isMobile && user.role.toLowerCase() === 'doctor') {
        setActiveTab('Today Appointment');
      }
    }
  }, [user?.role, hasExplicitTab, isMobile]);

  // Handle mode switching
  const handleModeSwitch = (mode) => {
    setDashboardMode(mode);
    if (mode === 'pharmacy') {
      setActiveTab('Pharmacy Dashboard');
    } else {
      setActiveTab('New Appointment');
    }
    setPreSelectedMedicine(null);
    setEditingMedicine(null);
  };

  const handleSelectTab = (tabName) => {
    if (patientsHook?.setSelectedPatient) patientsHook.setSelectedPatient(null);
    if (doctorsHook?.setSelectedDoctor) doctorsHook.setSelectedDoctor(null);
    setActiveTab(tabName);
  };

  // Shared Header + Sidebar Customizable Menu Layout (Admin mode)
  const navUserId = user?._id || user?.id || 'default';
  const [canManageGetStarted, setCanManageGetStarted] = useState(
    () => String(user?.role || '').toLowerCase() === 'orgadmin'
  );
  useEffect(() => {
    const role = String(user?.role || '').toLowerCase();
    if (['doctor', 'receptionist', 'patient', 'pharmacy'].includes(role)) {
      setCanManageGetStarted(false);
      return;
    }
    let cancelled = false;
    googleCalendarApi
      .getStatus()
      .then((data) => {
        if (!cancelled) setCanManageGetStarted(Boolean(data?.canManage));
      })
      .catch(() => {
        if (!cancelled) setCanManageGetStarted(role === 'orgadmin');
      });
    return () => {
      cancelled = true;
    };
  }, [user?.role, user?.organizationId]);

  const [navLayout, setNavLayout] = useState(() => loadAdminNavLayout(navUserId));
  const [draftNavLayout, setDraftNavLayout] = useState(null);
  const [customizingTarget, setCustomizingTarget] = useState(null); // null | 'sidebar' | 'header'

  useEffect(() => {
    setNavLayout(loadAdminNavLayout(navUserId));
    setDraftNavLayout(null);
    setCustomizingTarget(null);
  }, [navUserId]);

  const eligibleAdminNavIds = useMemo(
    () =>
      getEligibleAdminNavIds({
        role: user?.role,
        isDentistClinic,
        canManageGetStarted,
      }),
    [user?.role, isDentistClinic, canManageGetStarted]
  );

  const activeNavLayout = draftNavLayout || navLayout;

  const resolvedHeaderIds = useMemo(
    () =>
      resolveBarItemIds(
        activeNavLayout.headerOrder,
        activeNavLayout.sidebarOrder,
        eligibleAdminNavIds,
        DEFAULT_HEADER_ORDER
      ),
    [activeNavLayout.headerOrder, activeNavLayout.sidebarOrder, eligibleAdminNavIds]
  );

  const resolvedSidebarIds = useMemo(
    () =>
      resolveBarItemIds(
        activeNavLayout.sidebarOrder,
        activeNavLayout.headerOrder,
        eligibleAdminNavIds,
        DEFAULT_SIDEBAR_ORDER
      ),
    [activeNavLayout.sidebarOrder, activeNavLayout.headerOrder, eligibleAdminNavIds]
  );

  const handleStartCustomizeNav = useCallback(
    (target) => {
      setDraftNavLayout((prev) => {
        if (prev) return prev;
        const headerOrder = resolveBarItemIds(
          navLayout.headerOrder,
          navLayout.sidebarOrder,
          eligibleAdminNavIds,
          DEFAULT_HEADER_ORDER
        );
        const sidebarOrder = resolveBarItemIds(
          navLayout.sidebarOrder,
          navLayout.headerOrder,
          eligibleAdminNavIds,
          DEFAULT_SIDEBAR_ORDER
        );
        return {
          headerOrder,
          headerHidden: (navLayout.headerHidden || []).filter((id) => headerOrder.includes(id)),
          sidebarOrder,
          sidebarHidden: (navLayout.sidebarHidden || []).filter((id) => sidebarOrder.includes(id)),
        };
      });
      setCustomizingTarget(target);
    },
    [navLayout, eligibleAdminNavIds]
  );

  const handleMoveNavItem = useCallback((itemId, fromBar, toBar) => {
    setDraftNavLayout((prev) => {
      const base = prev || navLayout;
      const fromKey = fromBar === 'header' ? 'headerOrder' : 'sidebarOrder';
      const fromHiddenKey = fromBar === 'header' ? 'headerHidden' : 'sidebarHidden';
      const toKey = toBar === 'header' ? 'headerOrder' : 'sidebarOrder';
      const toHiddenKey = toBar === 'header' ? 'headerHidden' : 'sidebarHidden';

      const nextFromOrder = (base[fromKey] || []).filter((id) => id !== itemId);
      // Keep at least one item in sidebar if user tries to empty sidebar completely while hidden
      const nextToOrder = (base[toKey] || []).includes(itemId)
        ? [...base[toKey]]
        : [...(base[toKey] || []), itemId];

      return {
        ...base,
        [fromKey]: nextFromOrder,
        [fromHiddenKey]: (base[fromHiddenKey] || []).filter((id) => id !== itemId),
        [toKey]: nextToOrder,
        [toHiddenKey]: (base[toHiddenKey] || []).filter((id) => id !== itemId),
      };
    });
  }, [navLayout]);

  const handleToggleNavItemHidden = useCallback(
    (itemId, bar) => {
      setDraftNavLayout((prev) => {
        const base = prev || navLayout;
        const orderKey = bar === 'header' ? 'headerOrder' : 'sidebarOrder';
        const hiddenKey = bar === 'header' ? 'headerHidden' : 'sidebarHidden';
        const currentHidden = base[hiddenKey] || [];
        const isHidden = currentHidden.includes(itemId);

        if (!isHidden && bar === 'sidebar') {
          const visibleCount = (base[orderKey] || []).filter((id) => !currentHidden.includes(id)).length;
          if (visibleCount <= 1) {
            toast.info('At least one sidebar tab must stay visible.');
            return base;
          }
        }

        const nextHidden = isHidden
          ? currentHidden.filter((id) => id !== itemId)
          : [...currentHidden, itemId];

        return {
          ...base,
          [hiddenKey]: nextHidden,
        };
      });
    },
    [navLayout]
  );

  const handleReorderNavBar = useCallback(
    (bar, nextOrder) => {
      const orderKey = bar === 'header' ? 'headerOrder' : 'sidebarOrder';
      setDraftNavLayout((prev) => {
        const base = prev || navLayout;
        return {
          ...base,
          [orderKey]: nextOrder,
        };
      });
    },
    [navLayout]
  );

  const handleResetDefaultNav = useCallback(() => {
    setDraftNavLayout(getDefaultAdminNavLayout());
    toast.info('Default menu layout restored. Click Done to save.');
  }, []);

  const handleCancelCustomizeNav = useCallback(() => {
    setDraftNavLayout(null);
    setCustomizingTarget(null);
  }, []);

  const handleFinishCustomizeNav = useCallback(() => {
    if (!draftNavLayout) {
      setCustomizingTarget(null);
      return;
    }
    const finalLayout = {
      headerOrder: draftNavLayout.headerOrder || [],
      headerHidden: draftNavLayout.headerHidden || [],
      sidebarOrder: draftNavLayout.sidebarOrder || [],
      sidebarHidden: draftNavLayout.sidebarHidden || [],
    };
    setNavLayout(finalLayout);
    saveAdminNavLayout(navUserId, finalLayout);
    setDraftNavLayout(null);
    setCustomizingTarget(null);

    // If activeTab is now hidden from both bars, switch to first visible sidebar/header tab
    const visibleSidebar = finalLayout.sidebarOrder.filter(
      (id) => !(finalLayout.sidebarHidden || []).includes(id)
    );
    const visibleHeader = finalLayout.headerOrder.filter(
      (id) => !(finalLayout.headerHidden || []).includes(id)
    );
    const allVisible = new Set([...visibleSidebar, ...visibleHeader]);
    if (!allVisible.has(activeTab)) {
      const fallback = visibleSidebar.find((id) => id !== 'Super Admin Panel') || visibleHeader.find((id) => id !== 'Super Admin Panel');
      if (fallback) setActiveTab(fallback);
    }
    toast.success('Menu layout updated.');
  }, [draftNavLayout, navUserId, activeTab]);

  // Expose tab change and mobile sidebar toggle to window
  useEffect(() => {
    window.handleTabChange = (tabName) => {
      if (patientsHook?.setSelectedPatient) patientsHook.setSelectedPatient(null);
      if (doctorsHook?.setSelectedDoctor) doctorsHook.setSelectedDoctor(null);
      setActiveModal(null);
      setDashboardMode(pharmacyTabs.includes(tabName) ? 'pharmacy' : 'admin');
      setActiveTab(tabName);
    };
    const handleSidebarToggleEvent = () => setIsSidebarOpen((prev) => !prev);
    window.addEventListener('oviaan:toggle-sidebar', handleSidebarToggleEvent);
    return () => {
      delete window.handleTabChange;
      window.removeEventListener('oviaan:toggle-sidebar', handleSidebarToggleEvent);
    };
  }, []);

  // Update URL when activeTab or dashboardMode changes
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    let hasChanged = false;

    if (params.get('tab') !== activeTab) {
      params.set('tab', activeTab);
      hasChanged = true;
    }

    if (params.get('mode') !== dashboardMode) {
      params.set('mode', dashboardMode);
      hasChanged = true;
    }

    if (hasChanged) {
      navigate(`?${params.toString()}`, { replace: true });
    }
  }, [activeTab, dashboardMode, navigate]);

  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth >= 768 && window.innerWidth < 1024
  );

  // Shrink sidebar by default on Tab view (768px-1023px) when crossing viewport breakpoints
  useEffect(() => {
    const getViewportBand = () => {
      const w = window.innerWidth;
      if (w < 768) return 'mobile';
      if (w < 1024) return 'tablet';
      return 'desktop';
    };
    let lastBand = getViewportBand();
    const handleTabletCollapseResize = () => {
      const nextBand = getViewportBand();
      if (nextBand !== lastBand) {
        lastBand = nextBand;
        setIsSidebarCollapsed(nextBand === 'tablet');
      }
    };
    window.addEventListener('resize', handleTabletCollapseResize);
    return () => window.removeEventListener('resize', handleTabletCollapseResize);
  }, []);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [timeRange, setTimeRange] = useState('weekly');
  const [selectedDoctorFilter, setSelectedDoctorFilter] = useState('all');
  const [totalAppointments, setTotalAppointments] = useState(0);

  // Billing state
  const [totalRevenue, setTotalRevenue] = useState(0);
  const [todayRevenue, setTodayRevenue] = useState(0);
  const [pendingPayments, setPendingPayments] = useState(0);
  const [billingLoading, setBillingLoading] = useState(false);

  // Chart data state
  const [appointmentTrendsData, setAppointmentTrendsData] = useState([]);
  const [revenueByDoctorData, setRevenueByDoctorData] = useState([]);
  const [monthlyIncomeExpenseData, setMonthlyIncomeExpenseData] = useState([]);
  const [recentAppointments, setRecentAppointments] = useState([]);
  const [trialStatus, setTrialStatus] = useState(null);
  const [whatsappBalance, setWhatsappBalance] = useState(null);
  const [whatsappLoading, setWhatsappLoading] = useState(false);

  // For form
  const [activeModal, setActiveModal] = useState(null);
  const [rebookData, setRebookData] = useState(null);

  // Use custom hooks
  const patientsHook = usePatients();
  const doctorsHook = useDoctors();
  const receptionistsHook = useReceptionists();
  const notificationsHook = useNotifications();
  const themeHook = useTheme();
  const userManagementHook = useUserManagement();

  const openModal = (type) => setActiveModal(type);
  const closeModal = () => {
    setActiveModal(null);
    patientsHook.setSelectedPatient(null);
  };

  const openPatientForm = (patient = null) => {
    patientsHook.setSelectedPatient(patient);
    setActiveModal('patient');
  };

  const toggleSidebar = () => setIsSidebarOpen(!isSidebarOpen);

  // Fetch all data
  const fetchAllData = async () => {
    try {
      // Set all loading states to true
      patientsHook.setPatientsLoading(true);
      doctorsHook.setDoctorsLoading(true);
      receptionistsHook.setReceptionistsLoading(true);
      patientsHook.setPatientsCountLoading(true);
      doctorsHook.setDoctorsCountLoading(true);
      receptionistsHook.setReceptionistsCountLoading(true);
      setBillingLoading(true);

      // Clear any previous errors
      patientsHook.setPatientsError('');
      doctorsHook.setDoctorsError('');
      receptionistsHook.setReceptionistsError('');

      // Fetch all data in parallel
      const responses = await Promise.all([
        patientsHook.fetchPatients().catch(error => {
          patientsHook.setPatientsError('Error loading patients');
          return [];
        }),
        doctorsHook.fetchDoctors().catch(error => {
          doctorsHook.setDoctorsError('Error loading doctors');
          return [];
        }),
        receptionistsHook.fetchReceptionists().catch(error => {
          receptionistsHook.setReceptionistsError('Error loading receptionists');
          return [];
        }),
        fetchCounts().catch(error => {
          return { patients: 0, doctors: 0, receptionists: 0 };
        }),
        fetchTodayAppointmentsCount().catch(error => {
          return 0;
        }),
        billingApi.getStats().catch(error => {
          return { totalCollected: 0, pendingPayments: 0, todayRevenue: 0 };
        }),
        analyticsApi.getCharts().catch(error => {
          console.error("Error fetching admin charts", error);
          return null;
        }),
        analyticsApi.getDashboard().catch(error => {
          console.error("Error fetching admin dashboard data", error);
          return null;
        }),
        api.get('/whatsapp-credits/balance').catch(error => {
          console.error("Error fetching whatsapp balance", error);
          return { success: false };
        })
      ]);

      const [patientsData, doctorsData, receptionistsData, countsData, todayApptsCount, billingStats, chartsData, dashboardData, whatsappData] = responses;

      if (whatsappData?.success) {
        setWhatsappBalance(whatsappData.data);
      }


      // Update state with fetched data
      patientsHook.setPatients(patientsData);
      doctorsHook.setDoctors(doctorsData);
      receptionistsHook.setReceptionists(receptionistsData);
      patientsHook.setTotalPatients(countsData.patients);
      doctorsHook.setTotalDoctors(countsData.doctors);
      receptionistsHook.setTotalReceptionists(countsData.receptionists);
      setTotalAppointments(todayApptsCount);

      // Update billing state
      setTotalRevenue(billingStats.totalCollected || 0);
      setTodayRevenue(billingStats.todayRevenue || 0);
      setPendingPayments(billingStats.pendingPayments || 0);

      // Update charts data
      if (chartsData) {
        setAppointmentTrendsData(chartsData.appointmentTrends || []);
        setRevenueByDoctorData(chartsData.revenueByDoctor || []);
        setMonthlyIncomeExpenseData(chartsData.incomeExpense || []);
      }

      // Update dashboard specific data (recent appointments)
      if (dashboardData) {
        setRecentAppointments(dashboardData.recentAppointments || []);
      }

    } catch (error) {
    } finally {
      // Reset all loading states
      patientsHook.setPatientsLoading(false);
      doctorsHook.setDoctorsLoading(false);
      receptionistsHook.setReceptionistsLoading(false);
      patientsHook.setPatientsCountLoading(false);
      doctorsHook.setDoctorsCountLoading(false);
      receptionistsHook.setReceptionistsCountLoading(false);
      setBillingLoading(false);
    }
  };

  const fetchTrialStatus = useCallback(async () => {
    try {
      const rawOrgId = user?.organizationId || user?.organization?._id || user?.organization;
      const orgId = typeof rawOrgId === 'object' ? (rawOrgId?._id || rawOrgId?.id) : rawOrgId;

      if (!orgId || typeof orgId !== 'string' || orgId.includes('[object')) return;

      const data = await api.get(`/organizations/${orgId}/trial-status`);
      setTrialStatus(data.data || data); // Handle both wrapped and unwrapped responses safely
    } catch (error) {
      console.error('Error fetching trial status in dashboard:', error);
    }
  }, [user]);

  // On mount
  useEffect(() => {
    if (isAuthenticated && user) {
      fetchAllData();
      fetchTrialStatus();
      notificationsHook.fetchNotifications();

      // Check for rebookData in navigation state (React Router location.state)
      if (location.state?.rebookData) {
        setActiveTab('New Appointment');
        setRebookData(location.state.rebookData);
        // Clear state to avoid re-triggering on refresh
        window.history.replaceState({}, document.title);
      }

      // Fetch admins if super admin
      if (user.role === 'superadmin') {
        userManagementHook.fetchAdmins();
      }
    } else {
      console.log('AdminDashboard: User not authenticated, skipping data fetch');
    }

    // Set up polling for notifications every 2 minutes
    const notificationInterval = setInterval(notificationsHook.fetchNotifications, 120000);

    return () => clearInterval(notificationInterval);
  }, [user?.id || user?._id, isAuthenticated]);

  // Enforce adding a doctor if none exists
  useEffect(() => {
    if (!doctorsHook.doctorsCountLoading && doctorsHook.totalDoctors === 0) {
      if (!doctorsHook.showDoctorForm) {
        doctorsHook.openDoctorForm();
      }
    }
  }, [doctorsHook.doctorsCountLoading, doctorsHook.totalDoctors, doctorsHook.showDoctorForm, doctorsHook.openDoctorForm]);

  const fetchTodayAppointmentsCount = async () => {
    try {
      const today = new Date();
      const localDate = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
      const response = await api.get(`/appointments?date=${localDate}`);
      const appointments = response.data || [];
      return Array.isArray(appointments) ? appointments.length : 0;
    } catch (error) {
      return 0;
    }
  };

  // --- Stats Data (dynamic for patients and doctors) ---
  const stats = useMemo(() => [
    {
      name: "Total Patients",
      count: patientsHook.patientsCountLoading ? "Loading..." : patientsHook.totalPatients,
      icon: Users,
      color: "text-green-600",
      bg: "bg-green-100 dark:bg-green-900/30",
    },
    {
      name: "Total Doctors",
      count: doctorsHook.doctorsCountLoading ? "Loading..." : doctorsHook.totalDoctors,
      icon: Stethoscope,
      color: "text-blue-600",
      bg: "bg-blue-100 dark:bg-blue-900/30",
      link: "Doctor"
    },
    {
      name: "Total Receptionists",
      count: receptionistsHook.receptionistsCountLoading ? "Loading..." : receptionistsHook.totalReceptionists,
      icon: HandHeart,
      color: "text-purple-600",
      bg: "bg-purple-100 dark:bg-purple-900/30",
      link: "Receptionist"
    },
    {
      name: "Today’s Appointments",
      count: totalAppointments,
      icon: CalendarCheck,
      color: "text-blue-600",
      bg: "bg-blue-50 dark:bg-blue-900/50",
    },
    {
      name: "Today Revenue",
      count: billingLoading ? "Loading..." : todayRevenue,
      icon: TrendingUp,
      color: "text-emerald-600",
      bg: "bg-emerald-50 dark:bg-emerald-900/50",
      prefix: "₹",
    },
    {
      name: "Pending Payments",
      count: billingLoading ? "Loading..." : pendingPayments,
      icon: Wallet,
      color: "text-red-600",
      bg: "bg-red-50 dark:bg-red-900/50",
    },
    {
      name: "Total Revenue",
      count: billingLoading ? "Loading..." : totalRevenue,
      icon: BarChart3,
      color: "text-yellow-600",
      bg: "bg-yellow-50 dark:bg-yellow-900/50",
      prefix: "₹",
    },
    {
      name: "WhatsApp Credits",
      count: whatsappLoading ? "Loading..." : (whatsappBalance?.totalAvailable || 0),
      icon: MessageSquare,
      color: "text-indigo-600",
      bg: "bg-indigo-50 dark:bg-indigo-900/50",
      link: "WhatsApp Credits"
    },
  ], [patientsHook.patientsCountLoading, patientsHook.totalPatients, doctorsHook.doctorsCountLoading, doctorsHook.totalDoctors, receptionistsHook.receptionistsCountLoading, receptionistsHook.totalReceptionists, totalAppointments, totalRevenue, todayRevenue, pendingPayments, billingLoading, whatsappBalance, whatsappLoading]);

  // Charts data is now managed in state variables above

  const [showAddMedicineModal, setShowAddMedicineModal] = useState(false);
  const [editingMedicine, setEditingMedicine] = useState(null);
  const [preSelectedMedicine, setPreSelectedMedicine] = useState(null);

  const handleEditMedicine = (medicine) => {
    setEditingMedicine(medicine);
    setShowAddMedicineModal(true);
  };

  const handleAddStock = (medicine) => {
    setPreSelectedMedicine(medicine);
    setActiveTab('Opening Stock');
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen md:h-screen md:flex md:flex-col md:overflow-hidden xl:block xl:min-h-screen xl:h-auto xl:overflow-visible xl:overflow-x-hidden bg-gray-100 dark:bg-gray-900 font-sans antialiased transition-colors duration-500 overflow-x-hidden">
        <OnboardingTour 
          role="admin" 
          disabled={doctorsHook.doctorsCountLoading || doctorsHook.totalDoctors === 0 || doctorsHook.showDoctorForm} 
        />
        {(user?.organizationId || user?.organization?._id) && (
          <TrialNotification organizationId={user?.organizationId?._id || user?.organizationId || user?.organization?._id} />
        )}
        <AnimatePresence>
          {trialStatus?.isTrialExpired && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[9999] backdrop-blur-md bg-white/40 dark:bg-gray-900/60 flex items-center justify-center p-6 text-center"
            >
              <motion.div
                initial={{ scale: 0.9, y: 20 }}
                animate={{ scale: 1, y: 0 }}
                className="max-w-md bg-white dark:bg-gray-800 rounded-3xl shadow-2xl border border-slate-200 dark:border-gray-700 p-8"
              >
                <div className="w-16 h-16 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center mx-auto mb-6">
                  <Lock className="w-8 h-8 text-red-600 dark:text-red-400" />
                </div>
                <h2 className="text-2xl font-black text-slate-900 dark:text-white mb-4 italic uppercase tracking-tight">Access Restricted</h2>
                <p className="text-slate-600 dark:text-slate-400 mb-8 leading-relaxed font-medium">
                  Your 14-day free trial has officially ended. To continue managing your clinic and serving patients, please choose a subscription plan.
                </p>
                <div className="space-y-3">
                  <button
                    onClick={() => navigate('/organization/subscription')}
                    className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-black shadow-lg shadow-indigo-600/20 hover:bg-indigo-700 transition-all active:scale-95 text-sm uppercase tracking-widest"
                  >
                    Select Plan & Unlock
                  </button>
                  <button
                    onClick={() => logout()}
                    className="w-full py-3 bg-transparent text-slate-500 dark:text-slate-400 font-bold hover:text-slate-700 transition-all text-xs"
                  >
                    Log out
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className={`no-print ${['Dashboard', 'Patients', 'Today Appointment', 'Calendar View', 'New Appointment', 'Billing & Payments', 'Analysis', 'TeleEmergency', 'Oviaan Intelligence'].includes(activeTab) ? 'hidden md:block' : ''}`}>
          <Header
            isSidebarOpen={isSidebarOpen}
            toggleSidebar={toggleSidebar}
            notifications={notificationsHook.notifications}
            showNotifications={notificationsHook.showNotifications}
            setShowNotifications={notificationsHook.setShowNotifications}
            notificationsLoading={notificationsHook.notificationsLoading}
            handleNotificationClick={notificationsHook.handleNotificationClick}
            markAllAsRead={notificationsHook.markAllAsRead}
            setNotifications={notificationsHook.setNotifications}
            onLogout={() => setIsLogoutModalOpen(true)}
            navigate={navigate}
            user={user}
            isTrialExpired={trialStatus?.isTrialExpired}
            dashboardMode={dashboardMode}
            onModeSwitch={handleModeSwitch}
            activeTab={activeTab}
            setActiveTab={handleSelectTab}
            onDoctorAdd={doctorsHook.openDoctorForm}
            limits={trialStatus?.limits}
            totalDoctors={Math.max(doctorsHook.totalDoctors || 0, (doctorsHook.doctors || []).length)}
            onOpenQuickSearch={() => setQuickSearchOpen(true)}
            onOpenEodSummary={() => setEodModalOpen(true)}
            headerIds={resolvedHeaderIds}
            headerHidden={activeNavLayout.headerHidden || []}
            customizingTarget={customizingTarget}
            onStartCustomize={() => handleStartCustomizeNav('header')}
            onReorderHeader={(nextOrder) => handleReorderNavBar('header', nextOrder)}
            onToggleHeaderHidden={(id) => handleToggleNavItemHidden(id, 'header')}
            onMoveToSidebar={(id) => handleMoveNavItem(id, 'header', 'sidebar')}
            onFinishCustomize={handleFinishCustomizeNav}
            onCancelCustomize={handleCancelCustomizeNav}
            onResetCustomize={handleResetDefaultNav}
          />
        </div>
        <div
          className={`flex flex-grow overflow-hidden relative ${
            [
              'Dashboard',
              'Patients',
              'Today Appointment',
              'Calendar View',
              'Billing & Payments',
              'Analysis',
              'TeleEmergency',
              'Oviaan Intelligence',
            ].includes(activeTab)
              ? 'h-screen md:flex-1 md:min-h-0 md:h-auto xl:h-[calc(100vh-89px)]'
              : 'h-[calc(100vh-81px)] sm:h-[calc(100vh-89px)] md:flex-1 md:min-h-0 md:h-auto xl:h-[calc(100vh-89px)]'
          }`}
        >
          <div 
            className="no-print h-full"
          >
            <AdminSidebar
              isSidebarOpen={isSidebarOpen}
              toggleSidebar={toggleSidebar}
              isSidebarCollapsed={isSidebarCollapsed}
              setIsSidebarCollapsed={setIsSidebarCollapsed}
              activeTab={activeTab}
              setActiveTab={handleSelectTab}
              user={user}
              onDoctorAdd={doctorsHook.openDoctorForm}
              isTrialExpired={trialStatus?.isTrialExpired}
              trialStatus={trialStatus}
              onSubscriptionUpgraded={fetchTrialStatus}
              limits={trialStatus?.limits}
              totalDoctors={Math.max(doctorsHook.totalDoctors || 0, (doctorsHook.doctors || []).length)}
              dashboardMode={dashboardMode}
              sidebarIds={resolvedSidebarIds}
              sidebarHidden={activeNavLayout.sidebarHidden || []}
              customizingTarget={customizingTarget}
              onStartCustomize={() => handleStartCustomizeNav('sidebar')}
              onReorderSidebar={(nextOrder) => handleReorderNavBar('sidebar', nextOrder)}
              onToggleSidebarHidden={(id) => handleToggleNavItemHidden(id, 'sidebar')}
              onMoveToHeader={(id) => handleMoveNavItem(id, 'sidebar', 'header')}
              onFinishCustomize={handleFinishCustomizeNav}
              onCancelCustomize={handleCancelCustomizeNav}
              onResetCustomize={handleResetDefaultNav}
            />
          </div>

          {/* Mobile Overlay for Sidebar */}
          {isSidebarOpen && (
            <div
              onClick={toggleSidebar}
              className="fixed inset-0 backdrop-blur-sm z-40 md:hidden"
            ></div>
          )}

          <main className="flex-1 overflow-y-auto p-0 relative oviaan-themed-page bg-gray-50">
            <MainContent
              activeTab={activeTab}
              setActiveTab={setActiveTab}
              selectedPatient={patientsHook.selectedPatient}
              setSelectedPatient={patientsHook.setSelectedPatient}
              patients={patientsHook.patients}
              patientsLoading={patientsHook.patientsLoading}
              patientsError={patientsHook.patientsError}
              handleViewPatient={patientsHook.handleViewPatient}
              openPatientForm={openPatientForm}
              doctors={doctorsHook.doctors}
              doctorsLoading={doctorsHook.doctorsLoading}
              doctorsError={doctorsHook.doctorsError}
              handleViewDoctor={doctorsHook.handleViewDoctor}
              handleEditDoctor={doctorsHook.handleEditDoctor}
              handleDeleteDoctor={doctorsHook.handleDeleteDoctor}
              openDoctorForm={doctorsHook.openDoctorForm}
              onVerifyDoctor={doctorsHook.handleVerifyDoctor}
              onRejectDoctor={doctorsHook.handleRejectDoctor}
              receptionists={receptionistsHook.receptionists}
              receptionistsLoading={receptionistsHook.receptionistsLoading}
              receptionistsError={receptionistsHook.receptionistsError}
              openReceptionistForm={receptionistsHook.openReceptionistForm}
              handleDeleteReceptionist={receptionistsHook.handleDeleteReceptionist}
              stats={stats}
              timeRange={timeRange}
              setTimeRange={setTimeRange}
              selectedDoctorFilter={selectedDoctorFilter}
              setSelectedDoctorFilter={setSelectedDoctorFilter}
              openModal={openModal}
              appointmentTrendsData={appointmentTrendsData}
              revenueByDoctorData={revenueByDoctorData}
              monthlyIncomeExpenseData={monthlyIncomeExpenseData}
              recentAppointments={recentAppointments}
              rebookData={rebookData}
              setRebookData={setRebookData}
              setSelectedDoctor={doctorsHook.setSelectedDoctor}
              handleEditDoctorFromProfile={doctorsHook.handleEditDoctorFromProfile}
              handleDeleteDoctorFromProfile={doctorsHook.handleDeleteDoctorFromProfile}
              refreshDoctors={doctorsHook.fetchDoctors}
              // Pagination Props
              patientsCurrentPage={patientsHook.currentPage}
              patientsTotalPages={patientsHook.totalPages}
              patientsTotalItems={patientsHook.totalPatients}
              patientsLimit={patientsHook.limit}
              patientsIsSeeAll={patientsHook.isSeeAll}
              onPatientsPageChange={(page, limit) => patientsHook.fetchPatients(page, limit !== undefined ? limit : patientsHook.limit, patientsHook.searchTerm)}
              onPatientsRefresh={() => patientsHook.fetchPatients(patientsHook.currentPage, patientsHook.limit)}
              searchTerm={patientsHook.searchTerm}
              onPatientsSearch={(search) => {
                patientsHook.setSearchTerm(search);
                patientsHook.fetchPatients(1, patientsHook.limit, search);
              }}
              doctorsCurrentPage={doctorsHook.currentPage}
              doctorsTotalPages={doctorsHook.totalPages}
              doctorsTotalItems={doctorsHook.totalDoctors}
              onDoctorsPageChange={doctorsHook.fetchDoctors}
              limits={trialStatus?.limits}
              onAddMedicine={() => {
                setEditingMedicine(null);
                setShowAddMedicineModal(true);
              }}
              onEditMedicine={handleEditMedicine}
              onAddStock={handleAddStock}
              preSelectedMedicine={preSelectedMedicine}
              todayRevenue={todayRevenue}
              totalAppointments={totalAppointments}
              unreadNotificationsCount={(notificationsHook.notifications || []).filter((n) => !n.isRead && !n.read).length}
              notifications={notificationsHook.notifications}
              notificationsLoading={notificationsHook.notificationsLoading}
              onNotificationClick={notificationsHook.handleNotificationClick}
              onMarkAllNotificationsRead={async () => {
                await notificationsHook.markAllAsRead();
                notificationsHook.setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true, read: true })));
              }}
              onSubscriptionUpgraded={fetchTrialStatus}
              onSwitchToPharmacy={() => handleModeSwitch('pharmacy')}
            />
          </main>
        </div>

        {/* Modal Components */}

        {/* Add Medicine Modal */}
        <AnimatePresence>
          {showAddMedicineModal && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setShowAddMedicineModal(false)}
                className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 20 }}
                className="relative bg-white dark:bg-gray-900 rounded-[2rem] shadow-2xl border border-slate-200 dark:border-gray-700 w-full max-w-5xl max-h-[90vh] overflow-hidden"
              >
                <div className="overflow-y-auto max-h-[90vh]">
                  <AddMedicine
                    medicine={editingMedicine}
                    onSuccess={() => {
                      setShowAddMedicineModal(false);
                      setEditingMedicine(null);
                    }}
                    onCancel={() => {
                      setShowAddMedicineModal(false);
                      setEditingMedicine(null);
                    }}
                  />
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Patient Form Modal */}
        <AnimatePresence>
          {activeModal === "patient" && (
            <PatientForm
              isOpen={activeModal === 'patient'}
              onClose={closeModal}
              onSuccess={(newPatient) => {
                patientsHook.handlePatientSuccess(newPatient);
                closeModal();
              }}
              patient={patientsHook.selectedPatient}
            />
          )}
        </AnimatePresence>

        {/* Doctor Form Modal */}
        <AddDoctorForm
          key={doctorsHook.editingDoctor ? 'edit' : 'add'}
          isOpen={doctorsHook.showDoctorForm}
          onClose={doctorsHook.closeDoctorForm}
          onSave={doctorsHook.handleDoctorSuccess}
          doctor={doctorsHook.editingDoctor}
          isForced={!doctorsHook.doctorsCountLoading && doctorsHook.totalDoctors === 0}
        />

        {/* Receptionist Form Modal */}
        <ReceptionistForm
          isOpen={receptionistsHook.showReceptionistForm}
          onClose={() => {
            receptionistsHook.setShowReceptionistForm(false);
            receptionistsHook.setEditingReceptionist(null);
          }}
          onSave={receptionistsHook.handleReceptionistSuccess}
          receptionist={receptionistsHook.editingReceptionist}
        />

        {/* Admin Form Modal */}
        <AdminFormModal
          showAdminForm={userManagementHook.showAdminForm}
          setShowAdminForm={userManagementHook.setShowAdminForm}
          editingAdmin={userManagementHook.editingAdmin}
          handleCreateAdmin={userManagementHook.handleCreateAdmin}
        />

        <LogoutConfirmationModal
          isOpen={isLogoutModalOpen}
          onClose={() => setIsLogoutModalOpen(false)}
          onConfirm={() => {
            logout();
            navigate('/login');
          }}
        />
        <MobileAppNavigation />
        <QuickPatientSearchModal
          isOpen={quickSearchOpen}
          onClose={() => setQuickSearchOpen(false)}
          onSelectPatient={(p) => {
            navigate(`/admin/patient/${p._id}`);
          }}
          onRebook={(p) => {
            setDashboardMode('admin');
            if (patientsHook?.setSelectedPatient) patientsHook.setSelectedPatient(null);
            const fullNameVal = p.fullName || p.name || `${p.firstName || ''} ${p.lastName || ''}`.trim();
            setRebookData({
              fullName: fullNameVal,
              patientName: fullNameVal,
              firstName: p.firstName || '',
              lastName: p.lastName || '',
              phone: p.mobile || p.phone || '',
              patientPhone: p.mobile || p.phone || '',
              email: p.email || '',
              patientEmail: p.email || '',
              patientId: p.patientId,
              gender: p.gender,
              age: p.age,
              patientAge: p.age,
              ageType: p.ageType || 'Year',
              designation: p.designation || '',
            });
            setActiveTab('New Appointment');
          }}
          onOpenBilling={(p) => {
            navigate(`/admin/patient/${p._id}?tab=billing`);
          }}
        />
        <EndOfDaySummaryModal
          isOpen={eodModalOpen}
          onClose={() => setEodModalOpen(false)}
        />
      </div>
    </ErrorBoundary>
  );
};

export default Admin;

