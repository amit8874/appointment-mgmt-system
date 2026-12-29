import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import Header from '../../Component/Admin/Header';
import AdminSidebar from '../../Component/Admin/AdminSidebar';
import { useAuth } from '../../context/AuthContext';
import LogoutConfirmationModal from '../../components/common/LogoutConfirmationModal';
import OnboardingTour from '../../components/common/OnboardingTour';
import api, { centralDoctorApi } from '../../services/api';
import MobileAppNavigation from '../common/MobileAppNavigation';

const RECEPTIONIST_ROUTE_MAP = {
  'New Appointment': '/receptionist',
  Dashboard: '/receptionist',
  Patients: '/receptionist/patients',
  'Calendar View': '/receptionist/appointments',
  'Today Appointment': '/receptionist/track-appointments',
  'Followup and Reminder': '/receptionist/followup',
  'Billing & Payments': '/receptionist/billing',
  Notes: '/receptionist/notes',
  Doctor: '/receptionist/doctor',
  'Add Doctor': '/receptionist/add-doctor',
  'Doctor Schedule': '/receptionist/doctor-schedule',
  'Admin Profile': '/receptionist/profile',
  // Permission-gated extra pages (shown when granted by Admin)
  'Get Started': '/receptionist/get-started',
  'Lab Work': '/receptionist/lab-work',
  Analysis: '/receptionist/reports',
  Trash: '/receptionist/trash',
  'Expense Dashboard': '/receptionist/expenses/dashboard',
  'Expense Reports': '/receptionist/expenses/reports',
  'Expense Analytics': '/receptionist/expenses/analytics',
  'Dental Equipment': '/receptionist/expenses/equipment',
  'Clinic Equipment & Machines': '/receptionist/expenses/equipment',
  'Dental Consumable Products': '/receptionist/expenses/consumables',
  'Consumables & Products': '/receptionist/expenses/consumables',
  'Dental Lab Expenses': '/receptionist/expenses/lab',
  'More Expenses': '/receptionist/expenses/other',
  'Consultation Visit': '/receptionist/expenses/consultation-visit',
};

const resolveReceptionistActiveTab = (pathname, isDentistClinic = false) => {
  if (pathname.startsWith('/receptionist/patients') || pathname.startsWith('/receptionist/patient/')) {
    return 'Patients';
  }
  if (pathname.startsWith('/receptionist/appointments')) return 'Calendar View';
  if (pathname.startsWith('/receptionist/track-appointments')) return 'Today Appointment';
  if (pathname.startsWith('/receptionist/followup')) return 'Followup and Reminder';
  if (pathname.startsWith('/receptionist/billing')) return 'Billing & Payments';
  if (pathname.startsWith('/receptionist/notes')) return 'Notes';
  if (pathname.startsWith('/receptionist/get-started')) return 'Get Started';
  if (pathname.startsWith('/receptionist/lab-work')) return 'Lab Work';
  if (pathname.startsWith('/receptionist/reports')) return 'Analysis';
  if (pathname.startsWith('/receptionist/trash')) return 'Trash';
  if (pathname.startsWith('/receptionist/expenses/reports')) return 'Expense Reports';
  if (pathname.startsWith('/receptionist/expenses/analytics')) return 'Expense Analytics';
  if (pathname.startsWith('/receptionist/expenses/equipment')) {
    return isDentistClinic ? 'Dental Equipment' : 'Clinic Equipment & Machines';
  }
  if (pathname.startsWith('/receptionist/expenses/consumables')) {
    return isDentistClinic ? 'Dental Consumable Products' : 'Consumables & Products';
  }
  if (pathname.startsWith('/receptionist/expenses/lab')) return 'Dental Lab Expenses';
  if (pathname.startsWith('/receptionist/expenses/other')) return 'More Expenses';
  if (pathname.startsWith('/receptionist/expenses/consultation-visit')) return 'Consultation Visit';
  if (pathname.startsWith('/receptionist/expenses')) return 'Expense Dashboard';
  if (pathname.startsWith('/receptionist/add-doctor')) return 'Add Doctor';
  if (pathname.startsWith('/receptionist/doctor-schedule')) return 'Doctor Schedule';
  if (pathname.startsWith('/receptionist/doctor')) return 'Doctor';
  if (pathname.startsWith('/receptionist/profile')) return 'Admin Profile';
  if (pathname.startsWith('/receptionist/new-appointment')) return 'New Appointment';
  return 'New Appointment';
};

const ReceptionistLayout = () => {
  const [sidebarOpen, setSidebarOpen] = useState(
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth >= 768 && window.innerWidth < 1024
  );
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [subscriptionLimits, setSubscriptionLimits] = useState(null);
  const [doctorCount, setDoctorCount] = useState(0);
  const [limitsLoading, setLimitsLoading] = useState(true);
  const { logout, user, hasPermission, isDentistClinic } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const activeTab = useMemo(() => resolveReceptionistActiveTab(location.pathname, isDentistClinic), [location.pathname, isDentistClinic]);

  const canViewPatients = hasPermission('patients', 'view');
  const canViewCalendar = hasPermission('calendar', 'view');
  const canCreateCalendar = hasPermission('calendar', 'create');
  const canViewDoctors = hasPermission('doctors', 'view');
  const canViewFollowup = hasPermission('followup', 'view');
  const canViewBilling = hasPermission('billing', 'view');
  const canViewNotes = hasPermission('notes', 'view');
  const canViewExpenses = hasPermission('expenses', 'view');
  const canViewAnalytics = hasPermission('analytics', 'view');
  const canViewGetStarted = hasPermission('getStarted', 'view');
  const canViewLabWork = hasPermission('labWork', 'view');
  const canViewTrash = hasPermission('trash', 'view');

  const headerIds = useMemo(() => {
    const list = [];
    if (canCreateCalendar) list.push('New Appointment');
    if (canViewPatients) list.push('Patients');
    if (canViewDoctors) list.push('Doctor');
    if (canViewCalendar) list.push('Calendar View');
    if (canViewExpenses) list.push('Expenses');
    return list;
  }, [canCreateCalendar, canViewPatients, canViewDoctors, canViewCalendar, canViewExpenses]);

  const sidebarIds = useMemo(() => {
    const list = [];
    if (canViewPatients) list.push('Patients');
    if (canViewCalendar) {
      list.push('Calendar View');
      list.push('Today Appointment');
    }
    if (canViewGetStarted) list.push('Get Started');
    if (canViewFollowup) list.push('Followup and Reminder');
    if (canViewBilling) list.push('Billing & Payments');
    if (canViewNotes) list.push('Notes');
    if (canViewLabWork) list.push('Lab Work');
    if (canViewAnalytics) list.push('Analysis');
    if (canViewTrash) list.push('Trash');
    return list;
  }, [
    canViewPatients,
    canViewCalendar,
    canViewGetStarted,
    canViewFollowup,
    canViewBilling,
    canViewNotes,
    canViewLabWork,
    canViewAnalytics,
    canViewTrash,
  ]);

  const toggleSidebar = useCallback(() => {
    setSidebarOpen((prev) => !prev);
  }, []);

  // Listen for sidebar toggle events from mobile DoctorScreenHeader
  useEffect(() => {
    const handleSidebarToggle = () => setSidebarOpen((prev) => !prev);
    window.addEventListener('oviaan:toggle-sidebar', handleSidebarToggle);
    return () => window.removeEventListener('oviaan:toggle-sidebar', handleSidebarToggle);
  }, []);

  // Handle window resize to auto-hide sidebar on mobile and default-collapse on tablet (768px-1023px)
  useEffect(() => {
    const getViewportBand = () => {
      const w = window.innerWidth;
      if (w < 768) return 'mobile';
      if (w < 1024) return 'tablet';
      return 'desktop';
    };
    let lastBand = getViewportBand();
    const handleResize = () => {
      const w = window.innerWidth;
      if (w < 768) {
        setSidebarOpen(false);
      } else {
        setSidebarOpen(true);
      }
      const nextBand = getViewportBand();
      if (nextBand !== lastBand) {
        lastBand = nextBand;
        setIsSidebarCollapsed(nextBand === 'tablet');
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const fetchSubscriptionLimits = async () => {
    try {
      setLimitsLoading(true);
      const rawOrgId = user?.organizationId || user?.organization?._id || user?.organization;
      const orgId = typeof rawOrgId === 'object' ? (rawOrgId?._id || rawOrgId?.id) : rawOrgId;

      if (!orgId || typeof orgId !== 'string' || orgId.includes('[object')) {
        setLimitsLoading(false);
        return;
      }

      const response = await api.get(`/organizations/${orgId}/trial-status`);
      const data = response.data || response;
      setSubscriptionLimits(data.limits);

      const count = await centralDoctorApi.getCount();
      setDoctorCount(count || 0);
    } catch (error) {
      console.error('Error fetching subscription limits:', error);
    } finally {
      setLimitsLoading(false);
    }
  };

  useEffect(() => {
    if (user) {
      fetchSubscriptionLimits();
    }
  }, [user?.id || user?._id]);

  const handleSelectTab = useCallback(
    (tabName) => {
      if (tabName === 'Community Q&A') {
        navigate('/receptionist');
        return;
      }
      const targetRoute = RECEPTIONIST_ROUTE_MAP[tabName];
      if (targetRoute) {
        navigate(targetRoute);
      }
    },
    [navigate]
  );

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const hideMobileHeader = [
    '/receptionist',
    '/receptionist/',
    '/receptionist/patients',
    '/receptionist/track-appointments',
    '/receptionist/appointments',
    '/receptionist/new-appointment',
    '/receptionist/billing',
    '/receptionist/reports',
    '/receptionist/tele-emergency',
    '/receptionist/intelligence',
    '/receptionist/profile',
  ].some((p) => location.pathname === p);

  return (
    <div className="flex flex-col h-screen bg-gray-100 dark:bg-gray-900 overflow-hidden">
      <OnboardingTour role="receptionist" />

      {/* Top Admin-Style Header (Customization Disabled for Receptionist) */}
      <div className={`no-print ${hideMobileHeader ? 'hidden md:block' : ''}`}>
        <Header
          isSidebarOpen={sidebarOpen}
          toggleSidebar={toggleSidebar}
          onLogout={() => setIsLogoutModalOpen(true)}
          user={user}
          dashboardMode="admin"
          activeTab={activeTab}
          setActiveTab={handleSelectTab}
          onDoctorAdd={() => navigate('/receptionist/add-doctor')}
          limits={subscriptionLimits}
          totalDoctors={doctorCount}
          headerIds={headerIds}
          headerHidden={[]}
          allowCustomize={false}
          allowModeSwitch={false}
          allowCommunity={false}
          onProfileClick={() => navigate('/receptionist/profile')}
          onNewAppointmentMobile={() => navigate('/receptionist/new-appointment')}
          onNotificationNavigate={(targetTab) => handleSelectTab(targetTab)}
        />
      </div>

      {/* Body: Left Admin-Style Sidebar + Main Content */}
      <div
        className={`flex flex-grow overflow-hidden relative ${
          hideMobileHeader ? 'h-screen md:flex-1 md:min-h-0 md:h-auto xl:h-[calc(100vh-89px)]' : 'h-[calc(100vh-81px)] sm:h-[calc(100vh-89px)] md:flex-1 md:min-h-0 md:h-auto xl:h-[calc(100vh-89px)]'
        }`}
      >
        <div className="no-print h-full">
          <AdminSidebar
            isSidebarOpen={sidebarOpen}
            toggleSidebar={toggleSidebar}
            isSidebarCollapsed={isSidebarCollapsed}
            setIsSidebarCollapsed={setIsSidebarCollapsed}
            activeTab={activeTab}
            setActiveTab={handleSelectTab}
            user={user}
            onDoctorAdd={() => navigate('/receptionist/add-doctor')}
            limits={subscriptionLimits}
            totalDoctors={doctorCount}
            dashboardMode="admin"
            sidebarIds={sidebarIds}
            sidebarHidden={[]}
            allowCustomize={false}
            allowExpenses={canViewExpenses}
            onProfileClick={() => navigate('/receptionist/profile')}
          />
        </div>

        {/* Mobile Overlay for Sidebar */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 bg-black bg-opacity-50 z-20 md:hidden"
            onClick={toggleSidebar}
          />
        )}

        {/* Main Content */}
        <main className="flex-1 overflow-y-auto oviaan-doctor-surface md:bg-gray-100 dark:md:bg-gray-900 focus:outline-none relative">
          <div className="oviaan-doctor-surface md:bg-gray-100 dark:md:bg-gray-900 min-h-full">
            <div className="w-full h-full px-0">
              <AnimatePresence mode="wait">
                <PageTransition>
                  <Outlet context={{ limits: subscriptionLimits, doctorCount, limitsLoading }} />
                </PageTransition>
              </AnimatePresence>
            </div>
          </div>
        </main>
      </div>

      <LogoutConfirmationModal
        isOpen={isLogoutModalOpen}
        onClose={() => setIsLogoutModalOpen(false)}
        onConfirm={handleLogout}
      />
      <MobileAppNavigation />
    </div>
  );
};

// Page transition component
const PageTransition = ({ children }) => {
  const location = useLocation();
  const transitionKey = location.pathname.split('/').slice(0, 3).join('/');

  return (
    <motion.div
      key={transitionKey}
      initial={{ x: 300, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ y: 60, opacity: 0 }}
      transition={{
        type: 'spring',
        stiffness: 260,
        damping: 20,
        duration: 1.0,
      }}
      className="w-full h-full"
    >
      {children}
    </motion.div>
  );
};

export default ReceptionistLayout;
