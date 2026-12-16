import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Home, Users, Calendar, IndianRupee, User } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const MobileAppNavigation = () => {
  const { user, isAuthenticated } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  if (!isAuthenticated || !user) return null;

  const role = user.role?.toLowerCase();
  const isAdmin = ['admin', 'orgadmin', 'superadmin'].includes(role);
  const isStaff = ['doctor', 'receptionist'].includes(role);

  if (!isAdmin && !isStaff) return null;

  const pathname = location.pathname;
  const queryParams = new URLSearchParams(location.search);
  const currentTab = queryParams.get('tab');

  const isAdminRoute = pathname.startsWith('/admin') || pathname === '/whatsapp-credits';
  const isReceptionistRoute = pathname.startsWith('/receptionist');
  const useAdminPanel = isAdminRoute || (!isReceptionistRoute && isAdmin);

  const getActiveKey = () => {
    if (pathname === '/admin-profile-page' || pathname.startsWith('/receptionist/profile')) {
      return 'profile';
    }
    if (pathname.startsWith('/admin/patient/') || pathname.startsWith('/receptionist/patient')) {
      return 'patients';
    }
    if (
      pathname.startsWith('/receptionist/appointments') ||
      pathname.startsWith('/receptionist/track-appointments') ||
      pathname.startsWith('/receptionist/new-appointment')
    ) {
      return 'appointments';
    }
    if (pathname.startsWith('/receptionist/billing')) {
      return 'billing';
    }
    if (pathname === '/receptionist' || pathname === '/receptionist/') {
      return 'home';
    }

    if (useAdminPanel) {
      if (currentTab === 'Patients') return 'patients';
      if (
        currentTab === 'Today Appointment' ||
        currentTab === 'Appointment Mgmt' ||
        currentTab === 'New Appointment'
      ) {
        return 'appointments';
      }
      if (currentTab === 'Billing & Payments') return 'billing';
      if (currentTab === 'Dashboard' || !currentTab) return 'home';
      // Secondary tabs like Reports, Notes, TeleEmergency highlight Home as parent unless dedicated
      return 'home';
    }

    return 'home';
  };

  const activeKey = getActiveKey();

  const goAdminTab = (tabName) => {
    navigate(`/admin-dashboard?tab=${encodeURIComponent(tabName)}`);
    if (typeof window.handleTabChange === 'function') {
      window.handleTabChange(tabName);
    }
  };

  const navItems = [
    {
      key: 'home',
      label: 'Home',
      icon: Home,
      onClick: () => (useAdminPanel ? goAdminTab('Dashboard') : navigate('/receptionist')),
    },
    {
      key: 'patients',
      label: 'Patients',
      icon: Users,
      onClick: () => (useAdminPanel ? goAdminTab('Patients') : navigate('/receptionist/patients')),
    },
    {
      key: 'appointments',
      label: 'Appointments',
      icon: Calendar,
      onClick: () =>
        useAdminPanel ? goAdminTab('Today Appointment') : navigate('/receptionist/track-appointments'),
    },
    {
      key: 'billing',
      label: 'Billing',
      icon: IndianRupee,
      onClick: () => (useAdminPanel ? goAdminTab('Billing & Payments') : navigate('/receptionist/billing')),
    },
    {
      key: 'profile',
      label: 'Profile',
      icon: User,
      onClick: () =>
        useAdminPanel ? navigate('/admin-profile-page') : navigate('/receptionist/profile'),
    },
  ];

  return (
    <nav
      aria-label="Mobile Bottom Navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#ECE7FF] shadow-[0_-4px_20px_rgba(30,27,75,0.06)] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-5 h-[56px] items-center px-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeKey === item.key;

          return (
            <button
              key={item.key}
              type="button"
              onClick={item.onClick}
              className={`relative flex flex-col items-center justify-center h-full gap-0.5 transition-colors duration-150 ${
                isActive ? 'text-[#5120C8]' : 'text-slate-400 hover:text-slate-600'
              }`}
            >
              <div
                className={`flex items-center justify-center w-10 h-7 rounded-xl transition-colors duration-150 ${
                  isActive ? 'bg-[#EDE7FF]' : 'bg-transparent'
                }`}
              >
                <Icon className={`w-[18px] h-[18px] ${isActive ? 'stroke-[2.25]' : 'stroke-[1.75]'}`} />
              </div>
              <span
                className={`text-[10px] leading-none tracking-tight ${
                  isActive ? 'font-bold text-[#5120C8]' : 'font-medium text-slate-500'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

export default MobileAppNavigation;
