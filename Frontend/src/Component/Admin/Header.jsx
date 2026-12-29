import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { LogOut, UserCircle, Bell, Plus, Sun, Moon, Menu, ShieldCheck, MoreVertical, ChevronDown, User, CreditCard, Pill, CalendarCheck, Users, Stethoscope, Calendar, Activity, Wallet, Search, Calculator, SlidersHorizontal, Eye, EyeOff, GripVertical, PanelLeft, RotateCcw, Check } from 'lucide-react';
import { getNotifications, markAllAsRead, markAsRead } from '../../api/notificationApi';
import { organizationApi } from '../../services/api';
import ClinicSwitcher from '../../components/common/ClinicSwitcher';
import NotificationDropdownPanel from '../../components/common/NotificationDropdownPanel';
import { ADMIN_NAV_BY_ID, DEFAULT_HEADER_ORDER } from './adminNavConfig';

const Header = ({ 
  toggleSidebar, 
  isSidebarOpen, 
  onLogout, 
  isTrialExpired, 
  dashboardMode, 
  onModeSwitch,
  activeTab,
  setActiveTab,
  onDoctorAdd,
  limits,
  totalDoctors,
  onOpenQuickSearch,
  onOpenEodSummary,
  headerIds = DEFAULT_HEADER_ORDER,
  headerHidden = [],
  customizingTarget = null,
  onStartCustomize,
  onReorderHeader,
  onToggleHeaderHidden,
  onMoveToSidebar,
  onFinishCustomize,
  onCancelCustomize,
  onResetCustomize,
  allowCustomize = true,
  allowModeSwitch = true,
  allowCommunity = true,
  onProfileClick,
  onNewAppointmentMobile,
  onNotificationNavigate,
}) => {
  const navigate = useNavigate();
  const { user, isDentistClinic } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [notificationsLoading, setNotificationsLoading] = useState(true);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showDoctorDropdown, setShowDoctorDropdown] = useState(false);
  const [showExpensesDropdown, setShowExpensesDropdown] = useState(false);
  const [theme, setTheme] = useState(localStorage.getItem('theme') || 'light');
  const [planInfo, setPlanInfo] = useState({
    plan: user?.organization?.plan || 'free',
    planName: user?.organization?.planName || 'Free Trial',
    status: user?.organization?.status || 'trial'
  });
  const [planLoading, setPlanLoading] = useState(false);
  const notificationRef = useRef(null);
  const profileMenuRef = useRef(null);
  const doctorDropdownRef = useRef(null);
  const doctorMenuPortalRef = useRef(null);
  const expensesDropdownRef = useRef(null);
  const expensesMenuPortalRef = useRef(null);
  const [doctorDropdownPos, setDoctorDropdownPos] = useState({ top: 72, left: 16 });
  const [expensesDropdownPos, setExpensesDropdownPos] = useState({ top: 72, left: 16 });
  const [headerMenuPopup, setHeaderMenuPopup] = useState(null);
  const headerMenuPopupRef = useRef(null);
  const headerChipRefs = useRef({});
  const headerIdsRef = useRef(headerIds);
  headerIdsRef.current = headerIds;
  const [draggingHeaderId, setDraggingHeaderId] = useState(null);
  const [dragOffsetX, setDragOffsetX] = useState(0);

  const isCustomizingHeader = allowCustomize && customizingTarget === 'header';

  const visibleHeaderItems = useMemo(() => {
    const hiddenSet = new Set(headerHidden || []);
    return (headerIds || [])
      .filter((id) => !hiddenSet.has(id))
      .map((id) => ADMIN_NAV_BY_ID.get(id))
      .filter(Boolean);
  }, [headerIds, headerHidden]);

  const customizeHeaderItems = useMemo(
    () => (headerIds || []).map((id) => ADMIN_NAV_BY_ID.get(id)).filter(Boolean),
    [headerIds]
  );

  useEffect(() => {
    if (!headerMenuPopup) return;
    const handleOutside = (event) => {
      if (event.target.closest('[data-header-more-trigger="true"]')) return;
      if (headerMenuPopupRef.current && !headerMenuPopupRef.current.contains(event.target)) {
        setHeaderMenuPopup(null);
      }
    };
    const handleEsc = (event) => {
      if (event.key === 'Escape') setHeaderMenuPopup(null);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [headerMenuPopup]);

  const handleHeaderMoreClick = useCallback((e, itemId) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const popupWidth = 176;
    const popupHeight = 52;
    const fitsBelow = rect.bottom + 4 + popupHeight <= window.innerHeight - 8;
    const top = fitsBelow
      ? rect.bottom + 4
      : Math.max(8, rect.top - popupHeight - 4);
    const left = Math.max(8, Math.min(rect.right - popupWidth, window.innerWidth - popupWidth - 8));

    setHeaderMenuPopup((prev) => {
      if (prev && prev.itemId === itemId) return null;
      return { itemId, top, left };
    });
  }, []);

  const startHeaderDrag = (e, itemId) => {
    if (
      e.target.closest('[data-header-eye]') ||
      e.target.closest('[data-header-move]')
    ) {
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!onReorderHeader) return;

    e.preventDefault();
    const pointerId = e.pointerId;
    const startX = e.clientX;
    const initOrder = headerIdsRef.current;
    const startIndex = initOrder.indexOf(itemId);
    if (startIndex === -1) return;

    let slotStep = 140;
    if (initOrder.length >= 2) {
      const el0 = headerChipRefs.current[initOrder[0]];
      const el1 = headerChipRefs.current[initOrder[1]];
      if (el0 && el1) {
        const diff = el1.getBoundingClientRect().left - el0.getBoundingClientRect().left;
        if (diff > 30) slotStep = diff;
      }
    } else {
      const el = headerChipRefs.current[itemId];
      if (el) slotStep = el.offsetWidth + 8;
    }

    let currentIndex = startIndex;
    let started = false;

    const handleMove = (moveEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      const dx = moveEvent.clientX - startX;
      if (!started) {
        if (Math.abs(dx) < 3) return;
        started = true;
        setDraggingHeaderId(itemId);
      }

      const workingOrder = [...headerIdsRef.current];
      let relX = dx - (currentIndex - startIndex) * slotStep;

      while (relX > slotStep * 0.5 && currentIndex < workingOrder.length - 1) {
        const nextIdx = currentIndex + 1;
        const [moved] = workingOrder.splice(currentIndex, 1);
        workingOrder.splice(nextIdx, 0, moved);
        currentIndex = nextIdx;
        relX = dx - (currentIndex - startIndex) * slotStep;
      }

      while (relX < -slotStep * 0.5 && currentIndex > 0) {
        const prevIdx = currentIndex - 1;
        const [moved] = workingOrder.splice(currentIndex, 1);
        workingOrder.splice(prevIdx, 0, moved);
        currentIndex = prevIdx;
        relX = dx - (currentIndex - startIndex) * slotStep;
      }

      if (workingOrder.join('|') !== headerIdsRef.current.join('|')) {
        onReorderHeader(workingOrder);
      }
      setDragOffsetX(dx - (currentIndex - startIndex) * slotStep);
    };

    const handleEnd = (endEvent) => {
      if (endEvent.pointerId !== pointerId) return;
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleEnd);
      window.removeEventListener('pointercancel', handleEnd);
      setDraggingHeaderId(null);
      setDragOffsetX(0);
    };

    window.addEventListener('pointermove', handleMove, { passive: true });
    window.addEventListener('pointerup', handleEnd);
    window.addEventListener('pointercancel', handleEnd);
  };

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (notificationRef.current && !notificationRef.current.contains(event.target)) {
        setShowNotifications(false);
      }
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target)) {
        setShowProfileMenu(false);
      }
      if (
        doctorDropdownRef.current &&
        !doctorDropdownRef.current.contains(event.target) &&
        !(doctorMenuPortalRef.current && doctorMenuPortalRef.current.contains(event.target))
      ) {
        setShowDoctorDropdown(false);
      }
      if (
        expensesDropdownRef.current &&
        !expensesDropdownRef.current.contains(event.target) &&
        !(expensesMenuPortalRef.current && expensesMenuPortalRef.current.contains(event.target))
      ) {
        setShowExpensesDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Theme toggle logic (yield to ThemeContext when organization theme engine is active)
  useEffect(() => {
    const root = window.document.documentElement;
    if (root.hasAttribute('data-oviaan-themed')) return;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme(theme === 'light' ? 'dark' : 'light');
  };

  // Fetch notifications
  const fetchNotificationsData = async () => {
    try {
      setNotificationsLoading(true);
      const data = await getNotifications(50);
      const transformedNotifications = data.map(notification => ({
        id: notification._id,
        message: notification.message,
        time: formatTimeAgo(notification.createdAt),
        type: notification.type,
        isRead: notification.isRead,
        category: notification.category,
      }));
      setNotifications(transformedNotifications);
    } catch (error) {
      setNotifications([]);
    } finally {
      setNotificationsLoading(false);
    }
  };

  useEffect(() => {
    fetchNotificationsData();
    fetchPlanStatus();
    const notificationInterval = setInterval(fetchNotificationsData, 30000);
    return () => clearInterval(notificationInterval);
  }, []);

  const fetchPlanStatus = async () => {
    const rawOrgId = user?.organizationId || user?.organization?._id || user?.organization;
    const orgId = typeof rawOrgId === 'object' ? (rawOrgId?._id || rawOrgId?.id) : rawOrgId;

    if (!orgId || typeof orgId !== 'string' || orgId.includes('[object')) return;

    try {
      setPlanLoading(true);
      const data = await organizationApi.getTrialStatus(orgId);
      if (data) {
        setPlanInfo({
          plan: data.plan,
          planName: data.planName,
          status: data.status
        });
      }
    } catch (err) {
      console.error('Failed to fetch plan status:', err);
    } finally {
      setPlanLoading(false);
    }
  };

  const formatTimeAgo = (dateString) => {
    const now = new Date();
    const date = new Date(dateString);
    const diffInMinutes = Math.floor((now - date) / (1000 * 60));

    if (diffInMinutes < 1) return 'Just now';
    if (diffInMinutes < 60) return `${diffInMinutes}m ago`;

    const diffInHours = Math.floor(diffInMinutes / 60);
    if (diffInHours < 24) return `${diffInHours}h ago`;

    const diffInDays = Math.floor(diffInHours / 24);
    return `${diffInDays}d ago`;
  };

  const handleNotificationClick = async (notification) => {
    try {
      if (!notification.isRead) {
        await markAsRead(notification.id);
        setNotifications(prev =>
          prev.map(n =>
            n.id === notification.id ? { ...n, isRead: true } : n
          )
        );
      }

      let targetTab = 'Dashboard';
      if (notification.category === 'user_registration') {
        targetTab = 'Patients';
      } else if (notification.category === 'appointment_booking') {
        targetTab = 'Calendar View';
      } else if (notification.category === 'community_question') {
        targetTab = allowCommunity ? 'Community Q&A' : 'New Appointment';
      }

      setShowNotifications(false);
      if (typeof onNotificationNavigate === 'function') {
        onNotificationNavigate(targetTab);
      } else if (window.handleTabChange) {
        window.handleTabChange(targetTab);
      }
    } catch (error) {
      // Error handled silently
    }
  };

  const handleProfileClick = () => {
    if (isTrialExpired) return;
    if (typeof onProfileClick === 'function') {
      onProfileClick();
    } else if (setActiveTab) {
      setActiveTab('Admin Profile');
    } else {
      navigate('/admin-profile-page');
    }
    setShowProfileMenu(false);
  };

  // Plan badge color helpers
  const planBadgeClasses = planInfo.plan === 'enterprise'
    ? 'bg-purple-50 border-purple-200 text-purple-700'
    : planInfo.plan === 'pro'
    ? 'bg-blue-50 border-blue-200 text-blue-700'
    : planInfo.plan === 'basic'
    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
    : (planInfo.status === 'trial' || planInfo.plan === 'free')
    ? 'bg-amber-50 border-amber-200 text-amber-700'
    : 'bg-rose-50 border-rose-200 text-rose-700';

  const planDotClass = planInfo.plan === 'enterprise' ? 'bg-purple-500'
    : planInfo.plan === 'pro' ? 'bg-blue-500'
    : planInfo.plan === 'basic' ? 'bg-emerald-500'
    : (planInfo.status === 'trial' || planInfo.plan === 'free') ? 'bg-amber-500'
    : 'bg-rose-500';

  const planLabel = planInfo.status === 'inactive' || planInfo.status === 'suspended'
    ? 'EXPIRED'
    : planInfo.planName.replace(' Plan', '').toUpperCase();

  return (
    <header className="flex flex-nowrap md:flex-wrap xl:flex-nowrap items-center justify-between md:gap-y-2 xl:gap-y-0 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pb-4 pl-1 pr-3 sm:pl-2 sm:pr-6 md:pt-2.5 md:pb-2.5 md:px-4 xl:pt-[max(1rem,env(safe-area-inset-top))] xl:pb-4 xl:pl-2 xl:pr-6 min-h-[50px] md:min-h-[76px] bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 shadow-sm md:shadow-md sticky top-0 z-20 transition-all duration-300">
      {/* Left: Hamburger + Logo */}
      <div className="flex items-center gap-1 sm:gap-2 min-w-0 flex-1 md:contents xl:flex xl:items-center xl:gap-2 xl:min-w-0 xl:flex-1">
        <button
          onClick={toggleSidebar}
          className="p-1 sm:p-2 rounded-lg text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700 transition-colors md:hidden shrink-0"
          aria-label="Open Menu"
        >
          <Menu className="w-5 h-5 sm:w-6 sm:h-6" />
        </button>

        <div className="flex items-center justify-center select-none shrink-0 md:order-1 xl:order-none">
          <img src="/logo.png" alt="Oviaan Logo" className="h-9 sm:h-11 md:h-10 xl:h-14 w-auto object-contain" />
        </div>

        {/* Middle: Header Navigation Tabs (Customizable) */}
        {dashboardMode === 'admin' && (
          isCustomizingHeader ? (
            <div className="hidden md:flex empty:hidden md:order-3 md:basis-full md:w-full md:flex-wrap md:border-l-0 md:border-t md:border-gray-100 dark:md:border-gray-700 md:pt-2 md:pl-0 md:overflow-visible xl:order-none xl:basis-auto xl:w-auto xl:flex-1 xl:flex-nowrap xl:border-t-0 xl:border-l xl:border-gray-200 dark:xl:border-gray-700 xl:pl-2.5 xl:pt-1 xl:overflow-x-auto items-center gap-2 min-w-0 py-1">
              <div className="flex items-center gap-1.5 shrink-0 pr-2 border-r border-gray-200 dark:border-gray-700">
                <span className="text-[11px] font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300 whitespace-nowrap">
                  Customize Header
                </span>
                {onResetCustomize && (
                  <button
                    type="button"
                    onClick={onResetCustomize}
                    title="Reset Header & Sidebar to default"
                    className="px-2 py-1 rounded-lg border border-gray-300 dark:border-gray-600 text-[11px] font-bold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                )}
                {onCancelCustomize && (
                  <button
                    type="button"
                    onClick={onCancelCustomize}
                    className="px-2.5 py-1 rounded-lg border border-gray-300 dark:border-gray-600 text-[11px] font-bold text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="button"
                  onClick={onFinishCustomize}
                  className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-black uppercase tracking-wider flex items-center gap-1 shadow-sm cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Done</span>
                </button>
              </div>

              {customizeHeaderItems.length === 0 ? (
                <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 italic px-2 whitespace-nowrap">
                  No buttons in Header — move items from Sidebar or click Reset
                </span>
              ) : (
                <div className="flex items-center gap-2 min-w-0">
                  {customizeHeaderItems.map((item) => {
                    const Icon = item.icon;
                    const isHidden = (headerHidden || []).includes(item.id);
                    const isDragging = draggingHeaderId === item.id;
                    const displayLabel = item.label || item.name;

                    return (
                      <div
                        key={item.id}
                        ref={(el) => {
                          if (el) headerChipRefs.current[item.id] = el;
                          else delete headerChipRefs.current[item.id];
                        }}
                        onPointerDown={(e) => startHeaderDrag(e, item.id)}
                        style={
                          isDragging
                            ? {
                                transform: `translate3d(${dragOffsetX}px, 0, 0) scale(1.03)`,
                                willChange: 'transform',
                              }
                            : undefined
                        }
                        className={`group/hchip relative flex items-center gap-1.5 px-2.5 py-2 rounded-xl border select-none touch-none shrink-0 ${
                          isDragging
                            ? 'z-30 bg-indigo-900 border-indigo-400 text-white shadow-xl cursor-grabbing transition-none'
                            : 'bg-slate-900 dark:bg-gray-700 border-slate-700 text-white hover:border-indigo-400 cursor-grab transition-transform duration-150'
                        }`}
                      >
                        <GripVertical className="w-3.5 h-3.5 text-white/60 shrink-0" />
                        <div className={`flex items-center gap-1.5 ${isHidden ? 'opacity-40' : ''}`}>
                          <Icon className="w-3.5 h-3.5 shrink-0 text-white" />
                          <span className="text-xs font-bold whitespace-nowrap">{displayLabel}</span>
                        </div>

                        {onMoveToSidebar && (
                          <button
                            type="button"
                            data-header-move="true"
                            onClick={(e) => {
                              e.stopPropagation();
                              onMoveToSidebar(item.id);
                            }}
                            title="Move to Sidebar"
                            className="ml-1 flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white/15 hover:bg-indigo-500 text-white text-[10px] font-bold opacity-100 md:opacity-0 md:group-hover/hchip:opacity-100 md:focus:opacity-100 transition-opacity cursor-pointer whitespace-nowrap"
                          >
                            <PanelLeft className="w-3 h-3 shrink-0" />
                            <span>Move to Sidebar</span>
                          </button>
                        )}

                        {onToggleHeaderHidden && (
                          <button
                            type="button"
                            data-header-eye="true"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleHeaderHidden(item.id);
                            }}
                            title={isHidden ? `Show ${displayLabel}` : `Hide ${displayLabel}`}
                            aria-label={isHidden ? `Show ${displayLabel}` : `Hide ${displayLabel}`}
                            className="p-1 rounded-md text-white/80 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
                          >
                            {isHidden ? (
                              <EyeOff className="w-3.5 h-3.5 text-white/45" />
                            ) : (
                              <Eye className="w-3.5 h-3.5 text-white" />
                            )}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="hidden md:flex empty:hidden md:order-3 md:basis-full md:w-full md:flex-wrap md:border-l-0 md:border-t md:border-gray-100 dark:md:border-gray-700 md:pt-2 md:pl-0 md:overflow-visible xl:order-none xl:basis-auto xl:w-auto xl:flex-1 xl:flex-nowrap xl:border-t-0 xl:border-l xl:border-gray-200 dark:xl:border-gray-700 xl:pl-2.5 xl:pt-0.5 xl:overflow-x-auto items-center gap-2 min-w-0 py-0.5">
              {visibleHeaderItems.map((item) => {
                const Icon = item.icon;
                const displayLabel = item.label || item.name;
                const colorClasses = item.headerClasses || {
                  active: 'bg-indigo-900 border-indigo-700 text-white ring-2 ring-indigo-400 shadow-md scale-[1.02]',
                  idle: 'bg-indigo-900/90 border-indigo-800 text-white hover:bg-indigo-900 hover:scale-[1.02]',
                };

                if (item.kind === 'doctor_dropdown') {
                  const isDocActive = ['Doctor', 'Doctor Schedule'].includes(activeTab);
                  return (
                    <div key={item.id} className="relative group/headerbtn shrink-0" ref={doctorDropdownRef}>
                      <button
                        type="button"
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          setDoctorDropdownPos({
                            top: rect.bottom + 8,
                            left: Math.max(8, Math.min(rect.left, window.innerWidth - 220)),
                          });
                          setShowDoctorDropdown(!showDoctorDropdown);
                          setShowExpensesDropdown(false);
                        }}
                        className={`${allowCustomize ? 'pl-4 pr-7' : 'px-4'} py-2.5 rounded-xl text-xs sm:text-sm font-black uppercase tracking-wider transition-all duration-300 flex items-center gap-2 border shadow-sm cursor-pointer ${
                          isDocActive ? colorClasses.active : colorClasses.idle
                        }`}
                      >
                        <Icon className="w-4 h-4 text-white shrink-0" />
                        <span className="whitespace-nowrap">{displayLabel}</span>
                        <ChevronDown className={`w-4 h-4 text-white transition-transform duration-300 ${showDoctorDropdown ? 'rotate-180' : ''}`} />
                      </button>

                      {allowCustomize && (
                        <button
                          type="button"
                          data-header-more-trigger="true"
                          onClick={(e) => handleHeaderMoreClick(e, item.id)}
                          title="Menu options"
                          aria-label={`Menu options for ${displayLabel}`}
                          className={`absolute right-1 top-1/2 -translate-y-1/2 p-1 rounded-lg text-white/80 hover:text-white hover:bg-black/25 transition-opacity cursor-pointer ${
                            headerMenuPopup?.itemId === item.id
                              ? 'opacity-100 bg-black/25 text-white'
                              : 'opacity-0 group-hover/headerbtn:opacity-100 focus:opacity-100'
                          }`}
                        >
                          <MoreVertical className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {showDoctorDropdown && createPortal(
                        <div
                          ref={doctorMenuPortalRef}
                          style={{ top: doctorDropdownPos.top, left: doctorDropdownPos.left }}
                          className="fixed w-52 bg-white dark:bg-gray-800 rounded-xl shadow-2xl ring-1 ring-black/5 border border-gray-100 dark:border-gray-700 z-[9998] py-1.5"
                        >
                          <button
                            onClick={() => {
                              setActiveTab('Doctor');
                              setShowDoctorDropdown(false);
                            }}
                            className={`flex items-center gap-2.5 w-full px-4 py-2.5 text-xs font-black text-left uppercase tracking-wider ${
                              activeTab === 'Doctor' ? 'text-amber-600 bg-amber-50 dark:bg-amber-950/30' : 'text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'
                            }`}
                          >
                            <Stethoscope className="w-4 h-4 text-amber-600" />
                            List Doctors
                          </button>
                          <button
                            onClick={() => {
                              if (limits?.doctors !== -1 && totalDoctors >= limits?.doctors) return;
                              onDoctorAdd();
                              setShowDoctorDropdown(false);
                            }}
                            disabled={limits?.doctors !== -1 && totalDoctors >= limits?.doctors}
                            className={`flex items-center gap-2.5 w-full px-4 py-2.5 text-xs font-black text-left uppercase tracking-wider ${
                              limits?.doctors !== -1 && totalDoctors >= limits?.doctors
                                ? 'text-gray-400 cursor-not-allowed opacity-50'
                                : 'text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'
                            }`}
                            title={limits?.doctors !== -1 && totalDoctors >= limits?.doctors ? 'UPGRADE TO ADD MORE DOCTORS' : ''}
                          >
                            <User className="w-4 h-4 text-gray-400" />
                            Add Doctor
                          </button>
                          <button
                            onClick={() => {
                              setActiveTab('Doctor Schedule');
                              setShowDoctorDropdown(false);
                            }}
                            className={`flex items-center gap-2.5 w-full px-4 py-2.5 text-xs font-black text-left uppercase tracking-wider ${
                              activeTab === 'Doctor Schedule' ? 'text-amber-600 bg-amber-50 dark:bg-amber-950/30' : 'text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'
                            }`}
                          >
                            <Calendar className="w-4 h-4 text-amber-600" />
                            Schedule
                          </button>
                        </div>,
                        document.body
                      )}
                    </div>
                  );
                }

                if (item.kind === 'expenses_dropdown') {
                  const isExpActive = (item.activeChildTabs || []).includes(activeTab);
                  return (
                    <div key={item.id} className="relative group/headerbtn shrink-0" ref={expensesDropdownRef}>
                      <button
                        type="button"
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          setExpensesDropdownPos({
                            top: rect.bottom + 8,
                            left: Math.max(8, Math.min(rect.left, window.innerWidth - 252)),
                          });
                          setShowExpensesDropdown(!showExpensesDropdown);
                          setShowDoctorDropdown(false);
                        }}
                        className={`${allowCustomize ? 'pl-4 pr-7' : 'px-4'} py-2.5 rounded-xl text-xs sm:text-sm font-black uppercase tracking-wider transition-all duration-300 flex items-center gap-2 border shadow-sm cursor-pointer ${
                          isExpActive ? colorClasses.active : colorClasses.idle
                        }`}
                      >
                        <Icon className="w-4 h-4 text-white shrink-0" />
                        <span className="whitespace-nowrap">{displayLabel}</span>
                        <ChevronDown className={`w-4 h-4 text-white transition-transform duration-300 ${showExpensesDropdown ? 'rotate-180' : ''}`} />
                      </button>

                      {allowCustomize && (
                        <button
                          type="button"
                          data-header-more-trigger="true"
                          onClick={(e) => handleHeaderMoreClick(e, item.id)}
                          title="Menu options"
                          aria-label={`Menu options for ${displayLabel}`}
                          className={`absolute right-1 top-1/2 -translate-y-1/2 p-1 rounded-lg text-white/80 hover:text-white hover:bg-black/25 transition-opacity cursor-pointer ${
                            headerMenuPopup?.itemId === item.id
                              ? 'opacity-100 bg-black/25 text-white'
                              : 'opacity-0 group-hover/headerbtn:opacity-100 focus:opacity-100'
                          }`}
                        >
                          <MoreVertical className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {showExpensesDropdown && createPortal(
                        <div
                          ref={expensesMenuPortalRef}
                          style={{ top: expensesDropdownPos.top, left: expensesDropdownPos.left }}
                          className="fixed w-60 bg-white dark:bg-gray-800 rounded-xl shadow-xl ring-1 ring-black/5 border border-gray-100 dark:border-gray-700 z-[9998] py-1"
                        >
                          {[
                            { tab: 'Expense Dashboard', emoji: '📊', label: 'Expense Dashboard' },
                            { tab: 'Expense Reports', emoji: '📂', label: 'Expense Reports' },
                            { tab: 'Expense Analytics', emoji: '📈', label: 'Expense Analytics' },
                            {
                              tab: isDentistClinic ? 'Dental Equipment' : 'Clinic Equipment & Machines',
                              emoji: '🛠️',
                              label: isDentistClinic ? 'Dental Equipment' : 'Clinic Equipment & Machines',
                            },
                            {
                              tab: isDentistClinic ? 'Dental Consumable Products' : 'Consumables & Products',
                              emoji: '📦',
                              label: isDentistClinic ? 'Dental Consumable Products' : 'Consumables & Products',
                            },
                            ...(isDentistClinic
                              ? [{ tab: 'Dental Lab Expenses', emoji: '🧪', label: 'Dental Lab Expenses' }]
                              : []),
                            { tab: 'More Expenses', emoji: '💸', label: 'More Expenses' },
                            { tab: 'Consultation Visit', emoji: '🩺', label: 'Consultation Visit', borderTop: true },
                          ].map((exp) => (
                            <button
                              key={exp.tab}
                              onClick={() => {
                                setActiveTab(exp.tab);
                                setShowExpensesDropdown(false);
                              }}
                              className={`flex items-center gap-2 w-full px-4 py-2 text-xs font-bold text-left uppercase tracking-wider ${
                                exp.borderTop ? 'border-t border-gray-100 dark:border-gray-700 ' : ''
                              }${
                                activeTab === exp.tab
                                  ? exp.tab === 'Consultation Visit'
                                    ? 'text-teal-600 bg-teal-50/60 dark:bg-teal-950/20 font-extrabold'
                                    : 'text-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/20 font-extrabold'
                                  : 'text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'
                              }`}
                            >
                              <span className={exp.tab === 'Consultation Visit' ? 'text-teal-500' : 'text-gray-400'}>{exp.emoji}</span>
                              {exp.label}
                            </button>
                          ))}
                        </div>,
                        document.body
                      )}
                    </div>
                  );
                }

                const isActive = activeTab === item.name;
                return (
                  <div key={item.id} className="relative group/headerbtn shrink-0">
                    <button
                      id={item.headerTourId || item.tourId}
                      type="button"
                      onClick={() => {
                        if (item.routePath) {
                          navigate(item.routePath);
                        } else {
                          setActiveTab(item.name);
                        }
                        setShowDoctorDropdown(false);
                        setShowExpensesDropdown(false);
                      }}
                      className={`${allowCustomize ? 'pl-4 pr-7' : 'px-4'} py-2.5 rounded-xl text-xs sm:text-sm font-black uppercase tracking-wider transition-all duration-300 flex items-center gap-2 border shadow-sm cursor-pointer ${
                        colorClasses.extra ? `${colorClasses.extra} ` : ''
                      }${isActive ? colorClasses.active : colorClasses.idle}`}
                    >
                      <Icon className="w-4 h-4 text-white shrink-0" />
                      <span className="whitespace-nowrap">{displayLabel}</span>
                    </button>

                    {allowCustomize && (
                      <button
                        type="button"
                        data-header-more-trigger="true"
                        onClick={(e) => handleHeaderMoreClick(e, item.id)}
                        title="Menu options"
                        aria-label={`Menu options for ${displayLabel}`}
                        className={`absolute right-1 top-1/2 -translate-y-1/2 p-1 rounded-lg text-white/80 hover:text-white hover:bg-black/25 transition-opacity cursor-pointer ${
                          headerMenuPopup?.itemId === item.id
                            ? 'opacity-100 bg-black/25 text-white'
                            : 'opacity-0 group-hover/headerbtn:opacity-100 focus:opacity-100'
                        }`}
                      >
                        <MoreVertical className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}

            </div>
          )
        )}

        {/* Header 3-Dots "Customize menu" Floating Popup */}
        {allowCustomize && headerMenuPopup && !isCustomizingHeader && createPortal(
          <div
            ref={headerMenuPopupRef}
            style={{ top: headerMenuPopup.top, left: headerMenuPopup.left }}
            className="fixed z-[10000] w-44 rounded-xl bg-white dark:bg-gray-800 text-slate-800 dark:text-white shadow-xl border border-slate-200 dark:border-gray-700 p-1.5"
          >
            <button
              type="button"
              onClick={() => {
                setHeaderMenuPopup(null);
                if (onStartCustomize) onStartCustomize();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold text-slate-800 dark:text-white hover:bg-[#ebe5fc]/70 hover:text-[#5B21B6] dark:hover:bg-indigo-950/60 transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4 text-[#5B21B6] dark:text-indigo-300 shrink-0" />
              <span>Customize menu</span>
            </button>
          </div>,
          document.body
        )}
      </div>

      {/* Right: Compact action icons + Profile avatar */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 md:order-2 xl:order-none">
        {/* Global Quick Search */}
        {onOpenQuickSearch && (
          <button
            onClick={onOpenQuickSearch}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-gray-600 bg-slate-50 hover:bg-slate-100 dark:bg-gray-700 dark:hover:bg-gray-600 text-slate-700 dark:text-gray-200 text-xs font-bold transition shadow-sm"
            title="Quick Patient Search"
          >
            <Search className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <span className="hidden lg:inline">Search</span>
          </button>
        )}

        {/* End-of-Day Summary Button */}
        {onOpenEodSummary && (
          <button
            onClick={onOpenEodSummary}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold transition shadow-sm"
            title="End-of-Day Summary"
          >
            <Calculator className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Day Summary</span>
          </button>
        )}

        {/* Clinic Switcher (Desktop view only, shown in sidebar on mobile) */}
        <div className="hidden md:block shrink-0">
          <ClinicSwitcher compactHeader maxChars={12} />
        </div>

        {/* Mobile/Android Header: New Appointment (+) replaces Bell */}
        <button
          onClick={() => {
            if (typeof onNewAppointmentMobile === 'function') {
              onNewAppointmentMobile();
            } else if (window.handleTabChange) {
              window.handleTabChange('New Appointment', 'admin');
            } else if (setActiveTab) {
              setActiveTab('New Appointment');
            } else {
              navigate('/admin-dashboard?tab=New Appointment');
            }
          }}
          className="md:hidden p-1.5 sm:p-2 rounded-xl border border-indigo-200 bg-indigo-600 text-white hover:bg-indigo-700 dark:border-indigo-500/40 relative transition-all shadow-sm active:scale-95"
          aria-label="New Appointment"
          title="New Appointment"
        >
          <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.5]" />
        </button>

        {/* Desktop Header: Notifications Bell */}
        <div className="hidden md:block relative" ref={notificationRef}>
          <button
            onClick={() => setShowNotifications(!showNotifications)}
            className="p-1.5 sm:p-2 rounded-xl border border-gray-200 bg-indigo-50 text-indigo-600 hover:bg-indigo-100 dark:bg-indigo-900/20 dark:text-indigo-400 relative transition-all shadow-sm"
            aria-label="Notifications"
          >
            <Bell className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            {notifications.some(n => !n.isRead) && (
              <span className="absolute top-1 right-1 block h-2 w-2 rounded-full ring-2 ring-white dark:ring-gray-800 bg-red-500"></span>
            )}
          </button>

          {showNotifications && (
            <NotificationDropdownPanel
              notifications={notifications}
              loading={notificationsLoading}
              onNotificationClick={handleNotificationClick}
              onMarkAllAsRead={async () => {
                try {
                  await markAllAsRead();
                  setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
                } catch (error) {
                  // Error handled silently
                }
              }}
              onClose={() => setShowNotifications(false)}
              className="absolute right-0 mt-3 w-[360px] z-50"
            />
          )}
        </div>

        {/* Profile Avatar — dropdown trigger */}
        <div className="relative" ref={profileMenuRef}>
          <button
            onClick={() => setShowProfileMenu(!showProfileMenu)}
            className="flex items-center gap-1.5 sm:gap-2 px-1.5 sm:px-2 py-1 sm:py-1.5 rounded-xl border border-gray-200 bg-slate-50 hover:bg-slate-100 dark:bg-gray-700 dark:hover:bg-gray-600 transition-all shadow-sm group"
            title="Profile & Settings"
          >
            {/* Avatar */}
            <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-indigo-600 flex items-center justify-center text-white font-bold text-xs overflow-hidden ring-2 ring-indigo-100 dark:ring-indigo-800">
              {user?.profilePicture ? (
                <img src={user.profilePicture} alt={user.name} className="w-full h-full object-cover" />
              ) : (
                <span>{user?.name ? user.name.charAt(0).toUpperCase() : 'A'}</span>
              )}
            </div>
            <ChevronDown className={`w-3 h-3 sm:w-3.5 sm:h-3.5 text-gray-500 transition-transform duration-200 ${showProfileMenu ? 'rotate-180' : ''}`} />
          </button>

          {/* Profile Dropdown */}
          {showProfileMenu && (
            <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-gray-800 rounded-2xl shadow-2xl ring-1 ring-black/5 border border-gray-100 dark:border-gray-700 z-50 overflow-hidden">
              
              {/* User info header */}
              <div className="px-4 py-3 bg-gradient-to-r from-indigo-50 to-slate-50 dark:from-indigo-900/20 dark:to-gray-800 border-b border-gray-100 dark:border-gray-700">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-indigo-600 flex items-center justify-center text-white font-bold text-sm overflow-hidden ring-2 ring-white shadow-sm">
                    {user?.profilePicture ? (
                      <img src={user.profilePicture} alt={user.name} className="w-full h-full object-cover" />
                    ) : (
                      <span>{user?.name ? user.name.charAt(0).toUpperCase() : 'A'}</span>
                    )}
                  </div>
                  <div className="overflow-hidden">
                    <p className="text-sm font-black text-gray-900 dark:text-white truncate uppercase tracking-tight">{user?.name || 'User'}</p>
                    <p className="text-[10px] font-bold text-indigo-500 uppercase tracking-widest">{user?.role || 'Admin'}</p>
                  </div>
                </div>

                {/* Plan badge */}
                {!planLoading && (
                  <div className={`flex items-center mt-2.5 px-2.5 py-1 rounded-full border w-fit ${planBadgeClasses}`}>
                    <span className={`w-1.5 h-1.5 rounded-full mr-1.5 animate-pulse ${planDotClass}`}></span>
                    <span className="text-[10px] font-black uppercase tracking-widest">{planLabel}</span>
                  </div>
                )}
              </div>

              {/* Mode Switcher */}
              {allowModeSwitch && onModeSwitch && (
                <div className="px-3 py-2.5 border-b border-gray-100 dark:border-gray-700">
                  <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2 px-1">Dashboard Mode</p>
                  <div className="flex items-center bg-gray-100 dark:bg-gray-700/50 p-1 rounded-xl border border-gray-200 dark:border-gray-600">
                    <button
                      onClick={() => { onModeSwitch('admin'); setShowProfileMenu(false); }}
                      className={`flex-1 px-3 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider transition-all duration-300 flex items-center justify-center gap-1.5 ${
                        dashboardMode === 'admin'
                          ? 'bg-white dark:bg-gray-800 text-indigo-600 shadow-md ring-1 ring-black/5'
                          : 'text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
                      }`}
                    >
                      <ShieldCheck className={`w-3 h-3 ${dashboardMode === 'admin' ? 'animate-pulse' : ''}`} />
                      Admin
                    </button>
                    <button
                      onClick={() => { onModeSwitch('pharmacy'); setShowProfileMenu(false); }}
                      className={`flex-1 px-3 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider transition-all duration-300 flex items-center justify-center gap-1.5 ${
                        dashboardMode === 'pharmacy'
                          ? 'bg-gradient-to-r from-purple-500 to-indigo-600 text-white shadow-lg'
                          : 'text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
                      }`}
                    >
                      <span>💊</span>
                      Pharmacy
                    </button>
                  </div>
                </div>
              )}

              {/* Menu Items */}
              <div className="py-1.5">
                <button
                  onClick={handleProfileClick}
                  className="flex items-center gap-3 w-full px-4 py-2.5 text-sm text-gray-700 dark:text-gray-300 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 hover:text-indigo-700 transition-colors"
                >
                  <User className="w-4 h-4 text-indigo-400" />
                  <span className="font-semibold">My Profile</span>
                </button>

                {user?.role === 'superadmin' && (
                  <button
                    onClick={() => { navigate('/superadmin/dashboard'); setShowProfileMenu(false); }}
                    className="flex items-center gap-3 w-full px-4 py-2.5 text-sm text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 transition-colors"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span className="font-semibold">Super Admin Panel</span>
                  </button>
                )}

                {user?.role === 'orgadmin' && (
                  <button
                    onClick={() => { navigate('/organization/subscription'); setShowProfileMenu(false); }}
                    className="flex items-center gap-3 w-full px-4 py-2.5 text-sm text-violet-600 hover:bg-violet-50 dark:hover:bg-violet-900/20 transition-colors"
                  >
                    <CreditCard className="w-4 h-4" />
                    <span className="font-semibold">Billing & Subscription</span>
                  </button>
                )}
              </div>

              {/* Logout */}
              <div className="border-t border-gray-100 dark:border-gray-700 py-1.5">
                <button
                  onClick={() => { onLogout(); setShowProfileMenu(false); }}
                  className="flex items-center gap-3 w-full px-4 py-2.5 text-sm text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/10 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  <span className="font-semibold">Logout</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

export default Header;
