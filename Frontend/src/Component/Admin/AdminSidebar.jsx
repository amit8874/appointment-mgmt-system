import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  LayoutDashboard,
  Users,
  Stethoscope,
  CalendarCheck,
  Wallet,
  BarChart3,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  User,
  Calendar,
  ShieldCheck,
  Grid,
  Activity,
  Upload,
  Package,
  ShoppingCart,
  AlertTriangle,
  Truck,
  FileText,
  Bell,
  FlaskConical,
  MessageSquare,
  Rocket,
  Eye,
  EyeOff,
  GripVertical,
  MoreVertical,
  SlidersHorizontal,
  Trash2,
  PanelTop,
  RotateCcw,
  UserPlus,
  HelpCircle,
  Tag,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { useNavigate } from 'react-router-dom';
import NavItem from './NavItem.jsx';
import { useAuth } from '../../context/AuthContext';
import ClinicSwitcher from '../../components/common/ClinicSwitcher';
import {
  ADMIN_NAV_BY_ID,
  DEFAULT_SIDEBAR_ORDER,
  getEligibleAdminNavIds,
  loadAdminNavLayout,
  resolveBarItemIds,
} from './adminNavConfig';
import {
  InviteSoftwareModal,
  AdminHelpSupportModal,
  SubscriptionPlansModal,
} from './SidebarModals';
import { YEARLY_DISCOUNT_PERCENT } from '../../constants/pricingPlans';

const resolveOrderedItems = (items, savedOrder = []) => {
  if (!Array.isArray(savedOrder) || savedOrder.length === 0) return items;
  const byId = new Map(items.map((it) => [it.id, it]));
  const ordered = [];
  const seen = new Set();

  savedOrder.forEach((id) => {
    const found = byId.get(id);
    if (found && !seen.has(id)) {
      ordered.push(found);
      seen.add(id);
    }
  });

  items.forEach((it) => {
    if (!seen.has(it.id)) {
      ordered.push(it);
      seen.add(it.id);
    }
  });

  return ordered;
};

const loadSidebarConfig = (storageKey) => {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return { order: [], hidden: [] };
    const parsed = JSON.parse(raw);
    return {
      order: Array.isArray(parsed?.order) ? parsed.order : [],
      hidden: Array.isArray(parsed?.hidden) ? parsed.hidden : [],
    };
  } catch {
    return { order: [], hidden: [] };
  }
};

const AdminSidebar = ({
  isSidebarOpen,
  toggleSidebar,
  isSidebarCollapsed,
  setIsSidebarCollapsed,
  activeTab,
  setActiveTab,
  user,
  onDoctorAdd,
  limits,
  totalDoctors,
  dashboardMode,
  sidebarIds = null,
  sidebarHidden = null,
  customizingTarget = null,
  onStartCustomize,
  onReorderSidebar,
  onToggleSidebarHidden,
  onMoveToHeader,
  onFinishCustomize,
  onCancelCustomize,
  onResetCustomize,
  allowCustomize = true,
  allowExpenses = true,
  onProfileClick,
  isTrialExpired = false,
  trialStatus = null,
  onSubscriptionUpgraded,
}) => {
  const navigate = useNavigate();
  const [expandedItems, setExpandedItems] = useState({});
  const { isDentistClinic } = useAuth();
  const isAdminMode = dashboardMode === 'admin';
  const userRole = String(user?.role || '').toLowerCase();
  const isActualAdmin = ['admin', 'orgadmin', 'superadmin'].includes(userRole);
  const navUserId = user?._id || user?.id || 'default';

  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [isHelpModalOpen, setIsHelpModalOpen] = useState(false);
  const [isPlansModalOpen, setIsPlansModalOpen] = useState(false);

  const totalTrialDays = Number(trialStatus?.trialDays || 14);
  const orgPlan = String(trialStatus?.plan || user?.organization?.plan || 'free').toLowerCase();
  const orgPlanType = String(trialStatus?.planType || '').toUpperCase();
  const orgStatus = String(trialStatus?.status || user?.organization?.status || '').toLowerCase();
  const isOnTrial =
    isActualAdmin &&
    isAdminMode &&
    !isTrialExpired &&
    !trialStatus?.isTrialExpired &&
    (orgPlan === 'free' || orgPlanType === 'FREE_TRIAL' || orgStatus === 'trial');
  const rawDaysLeft =
    trialStatus?.daysRemaining !== undefined
      ? Number(trialStatus.daysRemaining)
      : user?.organization?.trialDaysRemaining !== undefined
      ? Number(user.organization.trialDaysRemaining)
      : totalTrialDays;
  const trialDaysLeft = Math.max(0, Math.min(totalTrialDays, rawDaysLeft));
  const trialProgressPct = Math.min(
    100,
    Math.max(10, Math.round((Math.max(1, totalTrialDays - trialDaysLeft) / totalTrialDays) * 100))
  );

  const toggleExpand = (name) => {
    if (isSidebarCollapsed) {
      setIsSidebarCollapsed(false);
    }
    setExpandedItems((prev) => ({
      ...prev,
      [name]: !prev[name],
    }));
  };

  // Parent menu with children (expandable)
  const ExpandableNavItem = ({ id, name, icon: Icon, children, onCustomizeClick, isMoreMenuOpen = false }) => {
    const hasActiveChild = children.some((child) => activeTab === child.name);

    return (
      <div className="relative group/expandable group/navitem">
        <button
          id={id}
          type="button"
          onClick={() => toggleExpand(name)}
          title={isSidebarCollapsed ? name : undefined}
          className={`flex items-center w-full rounded-xl transition-all duration-200 cursor-pointer ${
            hasActiveChild
              ? 'bg-white/15 text-white font-semibold'
              : 'text-white/85 hover:bg-white/10 hover:text-white font-medium'
          } ${
            isSidebarCollapsed
              ? 'md:justify-center md:px-0 md:py-2.5 justify-between px-3 py-2.5'
              : onCustomizeClick
              ? 'justify-between pl-3 pr-8 py-2.5'
              : 'justify-between px-3 py-2.5'
          }`}
        >
          <div className={`flex items-center ${isSidebarCollapsed ? 'md:justify-center' : 'gap-3'}`}>
            <Icon className="w-5 h-5 shrink-0 text-white" />
            {isSidebarCollapsed ? (
              <span className="md:hidden text-sm ml-3">{name}</span>
            ) : (
              <span className="text-sm">{name}</span>
            )}
          </div>
          {(!isSidebarCollapsed || (typeof window !== 'undefined' && window.innerWidth < 768)) && (
            <span className={isSidebarCollapsed ? 'md:hidden' : ''}>
              {expandedItems[name] ? (
                <ChevronDown className="w-4 h-4 text-white/80" />
              ) : (
                <ChevronRight className="w-4 h-4 text-white/80" />
              )}
            </span>
          )}
        </button>

        {onCustomizeClick && (
          <button
            type="button"
            data-more-menu-trigger="true"
            onClick={(e) => {
              e.stopPropagation();
              onCustomizeClick(e, name);
            }}
            title="Menu options"
            aria-label={`Menu options for ${name}`}
            className={`absolute right-1.5 top-[22px] -translate-y-1/2 p-1 rounded-lg text-white/75 hover:text-white hover:bg-white/15 transition-opacity cursor-pointer ${
              isSidebarCollapsed
                ? 'md:hidden opacity-80'
                : isMoreMenuOpen
                ? 'opacity-100 bg-white/15 text-white'
                : 'opacity-100 md:opacity-0 md:group-hover/navitem:opacity-100 md:focus:opacity-100'
            }`}
          >
            <MoreVertical className="w-4 h-4" />
          </button>
        )}

        {expandedItems[name] && (!isSidebarCollapsed || (typeof window !== 'undefined' && window.innerWidth < 768)) && (
          <div className={`ml-4 mt-1 space-y-0.5 border-l border-white/15 pl-2 ${isSidebarCollapsed ? 'md:hidden' : ''}`}>
            {children.map((child) => (
              <button
                key={child.name}
                type="button"
                onClick={() => {
                  if (
                    child.name === 'Add Doctor' &&
                    limits &&
                    limits.doctors !== -1 &&
                    totalDoctors >= limits.doctors
                  ) {
                    return;
                  }
                  if (child.action) {
                    child.action();
                  } else {
                    setActiveTab(child.name);
                  }
                  if (window.innerWidth < 1024) {
                    toggleSidebar();
                  }
                }}
                disabled={
                  child.name === 'Add Doctor' &&
                  limits &&
                  limits.doctors !== -1 &&
                  totalDoctors >= limits.doctors
                }
                className={`flex items-center w-full px-3 py-2 rounded-lg transition-all duration-200 text-sm cursor-pointer ${
                  activeTab === child.name
                    ? 'bg-white/15 text-white font-semibold'
                    : child.name === 'Add Doctor' &&
                      limits &&
                      limits.doctors !== -1 &&
                      totalDoctors >= limits.doctors
                    ? 'text-white/40 cursor-not-allowed'
                    : 'text-white/80 hover:bg-white/10 hover:text-white'
                }`}
                title={
                  child.name === 'Add Doctor' &&
                  limits &&
                  limits.doctors !== -1 &&
                  totalDoctors >= limits.doctors
                    ? 'UPGRADE TO ADD MORE DOCTORS'
                    : ''
                }
              >
                <child.icon className="w-4 h-4 mr-2.5 text-white/90 shrink-0" />
                <span className="truncate">{child.name}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  const doctorChildren = [
    { name: 'Doctor', icon: Stethoscope },
    { name: 'Add Doctor', icon: User, action: onDoctorAdd },
    { name: 'Doctor Schedule', icon: Calendar },
  ];

  const expensesChildren = useMemo(() => [
    { name: 'Expense Dashboard', icon: LayoutDashboard },
    { name: 'Expense Reports', icon: BarChart3 },
    { name: 'Expense Analytics', icon: Activity },
    { name: isDentistClinic ? 'Dental Equipment' : 'Clinic Equipment & Machines', icon: Wallet },
    { name: isDentistClinic ? 'Dental Consumable Products' : 'Consumables & Products', icon: Package },
    ...(isDentistClinic ? [{ name: 'Dental Lab Expenses', icon: FileText }] : []),
    { name: 'More Expenses', icon: Wallet },
    { name: 'Consultation Visit', icon: Calendar },
  ], [isDentistClinic]);

  const storageKey = `admin_sidebar_menu_v1_${user?._id || user?.id || 'default'}_${dashboardMode || 'admin'}`;
  const [savedConfig, setSavedConfig] = useState(() => loadSidebarConfig(storageKey));
  const [isCustomizingLocal, setIsCustomizingLocal] = useState(false);
  const [draftOrder, setDraftOrder] = useState([]);
  const [draftHidden, setDraftHidden] = useState([]);
  const [draggingId, setDraggingId] = useState(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);

  const isCustomizing = allowCustomize && (isAdminMode ? customizingTarget === 'sidebar' : isCustomizingLocal);

  const fallbackLayout = useMemo(() => {
    if (!isAdminMode || sidebarIds != null) return null;
    const saved = loadAdminNavLayout(navUserId);
    const eligibleIds = getEligibleAdminNavIds({
      role: userRole,
      isDentistClinic,
      canManageGetStarted: isActualAdmin,
    });
    return {
      ids: resolveBarItemIds(
        saved.sidebarOrder,
        saved.headerOrder,
        eligibleIds,
        DEFAULT_SIDEBAR_ORDER
      ),
      hidden: saved.sidebarHidden || [],
    };
  }, [isAdminMode, sidebarIds, navUserId, userRole, isDentistClinic, isActualAdmin]);

  const effectiveSidebarIds = sidebarIds != null ? sidebarIds : (fallbackLayout?.ids || []);
  const effectiveSidebarHidden = sidebarHidden != null ? sidebarHidden : (fallbackLayout?.hidden || []);

  const scrollContainerRef = useRef(null);
  const rowRefs = useRef({});
  const draftOrderRef = useRef(draftOrder);
  draftOrderRef.current = isAdminMode ? effectiveSidebarIds : draftOrder;

  useEffect(() => {
    setSavedConfig(loadSidebarConfig(storageKey));
    setIsCustomizingLocal(false);
    setDraggingId(null);
    setDragOffsetY(0);
  }, [storageKey]);

  const baseItems = useMemo(() => {
    if (dashboardMode !== 'admin') {
      return [
        { id: 'Pharmacy Dashboard', tourId: 'pharmacy-dashboard', name: 'Pharmacy Dashboard', icon: LayoutDashboard },
        { id: 'Inventory', tourId: 'pharmacy-inventory', name: 'Inventory', icon: Grid },
        { id: 'Bulk Upload', tourId: 'pharmacy-bulk-upload', name: 'Bulk Upload', icon: Upload },
        { id: 'Opening Stock', tourId: 'pharmacy-opening-stock', name: 'Opening Stock', icon: Package },
        { id: 'Purchase Stock', tourId: 'pharmacy-purchase-stock', name: 'Purchase Stock', icon: ShoppingCart },
        { id: 'Pharmacy Billing', tourId: 'pharmacy-billing', name: 'Pharmacy Billing', icon: Wallet },
        { id: 'Expiry & Low Stock', tourId: 'pharmacy-expiry-low-stock', name: 'Expiry & Low Stock', icon: AlertTriangle },
        { id: 'Suppliers', tourId: 'pharmacy-suppliers', name: 'Suppliers', icon: Truck },
        { id: 'Reports', tourId: 'pharmacy-reports', name: 'Reports', icon: FileText },
      ];
    }

    return effectiveSidebarIds
      .map((id) => ADMIN_NAV_BY_ID.get(id))
      .filter((item) => {
        if (!item) return false;
        // Super Admin Panel must never render for non-superadmin users regardless of caller props
        if (item.id === 'Super Admin Panel' && userRole !== 'superadmin') return false;
        return true;
      })
      .map((item) =>
        item.routePath
          ? { ...item, onCustomClick: () => navigate(item.routePath) }
          : item
      );
  }, [dashboardMode, effectiveSidebarIds, userRole, navigate]);

  const orderedAllItems = useMemo(
    () => (isAdminMode ? baseItems : resolveOrderedItems(baseItems, savedConfig.order)),
    [isAdminMode, baseItems, savedConfig.order]
  );

  const visibleItems = useMemo(() => {
    const hiddenSet = new Set(isAdminMode ? effectiveSidebarHidden : (savedConfig.hidden || []));
    const filtered = orderedAllItems.filter((it) => !hiddenSet.has(it.id));
    return filtered.length > 0 ? filtered : orderedAllItems;
  }, [isAdminMode, orderedAllItems, effectiveSidebarHidden, savedConfig.hidden]);

  const customizeItems = useMemo(
    () => (isAdminMode ? baseItems : resolveOrderedItems(baseItems, draftOrder)),
    [isAdminMode, baseItems, draftOrder]
  );

  const activeHiddenList = isAdminMode ? effectiveSidebarHidden : draftHidden;

  const [menuPopup, setMenuPopup] = useState(null); // { itemName, top, left }
  const menuPopupRef = useRef(null);

  useEffect(() => {
    if (!menuPopup) return;
    const handleOutside = (event) => {
      if (event.target.closest('[data-more-menu-trigger="true"]')) return;
      if (menuPopupRef.current && !menuPopupRef.current.contains(event.target)) {
        setMenuPopup(null);
      }
    };
    const handleEscape = (event) => {
      if (event.key === 'Escape') setMenuPopup(null);
    };
    const handleScroll = () => setMenuPopup(null);

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    const scroller = scrollContainerRef.current;
    scroller?.addEventListener('scroll', handleScroll);

    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
      scroller?.removeEventListener('scroll', handleScroll);
    };
  }, [menuPopup]);

  const openCustomizeMenu = useCallback(() => {
    setMenuPopup(null);
    if (isSidebarCollapsed && setIsSidebarCollapsed) {
      setIsSidebarCollapsed(false);
    }
    if (isAdminMode && onStartCustomize) {
      onStartCustomize();
      return;
    }
    const currentOrder = resolveOrderedItems(baseItems, savedConfig.order).map((it) => it.id);
    setDraftOrder(currentOrder);
    setDraftHidden((savedConfig.hidden || []).filter((id) => currentOrder.includes(id)));
    setIsCustomizingLocal(true);
  }, [isAdminMode, onStartCustomize, baseItems, savedConfig, isSidebarCollapsed, setIsSidebarCollapsed]);

  const handleMoreButtonClick = useCallback((e, itemName) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const popupWidth = 176; // w-44
    const popupHeight = 52;
    const fitsBelow = rect.bottom + 4 + popupHeight <= window.innerHeight - 8;
    const top = fitsBelow
      ? rect.bottom + 4
      : Math.max(8, rect.top - popupHeight - 4);
    const left = Math.max(8, Math.min(rect.right - popupWidth, window.innerWidth - popupWidth - 8));

    setMenuPopup((prev) => {
      if (prev && prev.itemName === itemName) return null;
      return {
        itemName,
        top,
        left,
      };
    });
  }, []);

  const handleToggleDraftHidden = (itemId) => {
    if (isAdminMode && onToggleSidebarHidden) {
      onToggleSidebarHidden(itemId);
      return;
    }
    const isHidden = draftHidden.includes(itemId);
    if (!isHidden) {
      const visibleCount = draftOrder.filter((id) => !draftHidden.includes(id)).length;
      if (visibleCount <= 1) {
        toast.info('At least one sidebar tab must stay visible.');
        return;
      }
      setDraftHidden((prev) => [...prev, itemId]);
    } else {
      setDraftHidden((prev) => prev.filter((id) => id !== itemId));
    }
  };

  const handleCustomizeDone = () => {
    setDraggingId(null);
    setDragOffsetY(0);
    if (isAdminMode && onFinishCustomize) {
      onFinishCustomize();
      return;
    }
    const nextConfig = {
      order: draftOrder,
      hidden: draftHidden,
    };
    setSavedConfig(nextConfig);
    try {
      localStorage.setItem(storageKey, JSON.stringify(nextConfig));
    } catch {
      // Ignore storage quota errors
    }
    setIsCustomizingLocal(false);

    if (draftHidden.includes(activeTab)) {
      const nextVisible = resolveOrderedItems(baseItems, draftOrder).find(
        (it) => !draftHidden.includes(it.id) && !it.onCustomClick
      );
      if (nextVisible) {
        setActiveTab(nextVisible.name);
      }
    }
    toast.success('Sidebar menu updated.');
  };

  const startCustomizeDrag = (e, itemId) => {
    if (
      e.target.closest('[data-eye-toggle]') ||
      e.target.closest('[data-move-to-header]')
    ) {
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    e.preventDefault();
    const pointerId = e.pointerId;
    const startY = e.clientY;
    const startScrollTop = scrollContainerRef.current?.scrollTop || 0;
    const initOrder = draftOrderRef.current;
    const startIndex = initOrder.indexOf(itemId);
    if (startIndex === -1) return;

    let slotStep = 44;
    if (initOrder.length >= 2) {
      const el0 = rowRefs.current[initOrder[0]];
      const el1 = rowRefs.current[initOrder[1]];
      if (el0 && el1) {
        const diff = el1.getBoundingClientRect().top - el0.getBoundingClientRect().top;
        if (diff > 20) slotStep = diff;
      }
    } else {
      const el = rowRefs.current[itemId];
      if (el) slotStep = el.offsetHeight + 4;
    }

    let currentIndex = startIndex;
    let started = false;
    let lastClientY = startY;
    let autoScrollRaf = null;

    const updatePosition = (clientY) => {
      const currentScrollTop = scrollContainerRef.current?.scrollTop || 0;
      const scrollDelta = currentScrollTop - startScrollTop;
      const totalDy = clientY - startY + scrollDelta;

      let workingOrder = [...draftOrderRef.current];
      let relY = totalDy - (currentIndex - startIndex) * slotStep;

      while (relY > slotStep * 0.5 && currentIndex < workingOrder.length - 1) {
        const nextIdx = currentIndex + 1;
        const [moved] = workingOrder.splice(currentIndex, 1);
        workingOrder.splice(nextIdx, 0, moved);
        currentIndex = nextIdx;
        relY = totalDy - (currentIndex - startIndex) * slotStep;
      }

      while (relY < -slotStep * 0.5 && currentIndex > 0) {
        const prevIdx = currentIndex - 1;
        const [moved] = workingOrder.splice(currentIndex, 1);
        workingOrder.splice(prevIdx, 0, moved);
        currentIndex = prevIdx;
        relY = totalDy - (currentIndex - startIndex) * slotStep;
      }

      if (currentIndex === 0) relY = Math.max(-18, relY);
      if (currentIndex === workingOrder.length - 1) relY = Math.min(18, relY);

      if (workingOrder.some((id, idx) => id !== draftOrderRef.current[idx])) {
        draftOrderRef.current = workingOrder;
        if (isAdminMode && onReorderSidebar) {
          onReorderSidebar(workingOrder);
        } else {
          setDraftOrder(workingOrder);
        }
      }
      setDragOffsetY(relY);
    };

    const stopAutoScroll = () => {
      if (autoScrollRaf) {
        cancelAnimationFrame(autoScrollRaf);
        autoScrollRaf = null;
      }
    };

    const runAutoScroll = () => {
      const container = scrollContainerRef.current;
      if (!container || !started) {
        stopAutoScroll();
        return;
      }
      const rect = container.getBoundingClientRect();
      let speed = 0;
      if (lastClientY < rect.top + 38) {
        speed = -6;
      } else if (lastClientY > rect.bottom - 38) {
        speed = 6;
      }
      if (speed !== 0) {
        const prevScroll = container.scrollTop;
        container.scrollTop += speed;
        if (container.scrollTop !== prevScroll) {
          updatePosition(lastClientY);
        }
        autoScrollRaf = requestAnimationFrame(runAutoScroll);
      } else {
        autoScrollRaf = null;
      }
    };

    const handleMove = (moveEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      lastClientY = moveEvent.clientY;

      if (!started) {
        if (Math.abs(lastClientY - startY) < 2) return;
        started = true;
        setDraggingId(itemId);
      }

      updatePosition(lastClientY);

      if (!autoScrollRaf) {
        const container = scrollContainerRef.current;
        if (container) {
          const rect = container.getBoundingClientRect();
          if (lastClientY < rect.top + 38 || lastClientY > rect.bottom - 38) {
            autoScrollRaf = requestAnimationFrame(runAutoScroll);
          }
        }
      }
    };

    const handleEnd = (endEvent) => {
      if (endEvent.pointerId !== pointerId) return;
      stopAutoScroll();
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleEnd);
      window.removeEventListener('pointercancel', handleEnd);
      setDraggingId(null);
      setDragOffsetY(0);
    };

    window.addEventListener('pointermove', handleMove, { passive: true });
    window.addEventListener('pointerup', handleEnd);
    window.addEventListener('pointercancel', handleEnd);
  };

  return (
    <aside
      className={`w-72 max-w-[85vw] ${
        isSidebarCollapsed ? 'md:w-[70px]' : 'md:w-64'
      } fixed inset-y-0 left-0 transform ${
        isSidebarOpen ? 'translate-x-0' : '-translate-x-full'
      } md:relative md:translate-x-0 flex-shrink-0 bg-[#110a3b] oviaan-themed-sidebar text-white border-r border-indigo-950/60 h-full z-[9999] md:z-50 transition-all duration-300 ease-in-out flex flex-col overflow-visible`}
    >
      {/* Desktop Shrink / Stretch Toggle Handle (exact image style) */}
      {setIsSidebarCollapsed && (
        <button
          type="button"
          onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
          className="hidden md:flex absolute -right-4 top-5 z-50 w-4 h-9 rounded-r-md bg-[#110a3b] oviaan-themed-sidebar-toggle hover:bg-[#1c1359] text-white border border-l-0 border-white/25 shadow-lg items-center justify-center transition-colors cursor-pointer"
          aria-label={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={isSidebarCollapsed ? 'Expand sidebar' : 'Shrink sidebar'}
        >
          {isSidebarCollapsed ? (
            <ChevronRight className="w-3.5 h-3.5 text-white" />
          ) : (
            <ChevronLeft className="w-3.5 h-3.5 text-white" />
          )}
        </button>
      )}

      {/* Scrollable Inner Container */}
      <div
        ref={scrollContainerRef}
        className={`flex-1 overflow-y-auto overflow-x-hidden py-4 pb-24 md:pb-4 ${isSidebarCollapsed ? 'md:px-2 px-3' : 'px-3'}`}
      >
        {/* Mobile Drawer Top Bar */}
        <div className="flex justify-between items-center mb-2 px-2 md:hidden">
          <span className="text-xs font-bold text-white/70 uppercase tracking-wider">
            Clinic Branch
          </span>
          <button
            type="button"
            onClick={toggleSidebar}
            className="p-1.5 text-white/80 hover:bg-white/10 rounded-lg"
            aria-label="Close Menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mobile Clinic Branch Switcher */}
        <div className="md:hidden mb-3 px-1 pb-2 border-b border-white/15">
          <ClinicSwitcher />
        </div>

        {isCustomizing ? (
          <div className="space-y-2 select-none">
            {/* Customize Header ("Customize menu" + "Reset" + "Done") */}
            <div className="flex items-center justify-between gap-1.5 pb-3 mb-2 border-b border-white/15 px-1">
              <span className="text-sm font-bold text-white tracking-tight truncate">
                Customize menu
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                {isAdminMode && onResetCustomize && (
                  <button
                    type="button"
                    onClick={onResetCustomize}
                    title="Reset menu layout to default"
                    className="p-1.5 rounded-lg border border-white/25 hover:bg-white/15 text-white/85 hover:text-white transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
                {isAdminMode && onCancelCustomize && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraggingId(null);
                      setDragOffsetY(0);
                      onCancelCustomize();
                    }}
                    className="px-2 py-1 rounded-lg border border-white/25 hover:bg-white/15 text-[11px] font-bold text-white/85 hover:text-white transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCustomizeDone}
                  className="px-3 py-1 rounded-lg border border-white/40 bg-white/15 hover:bg-white/25 text-xs font-bold text-white transition-colors cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>

            <div className="space-y-1">
              {customizeItems.map((item) => {
                const Icon = item.icon;
                const isHidden = activeHiddenList.includes(item.id);
                const isRowDragging = draggingId === item.id;
                const displayLabel = item.label || item.name;

                return (
                  <div
                    key={item.id}
                    ref={(el) => {
                      if (el) rowRefs.current[item.id] = el;
                      else delete rowRefs.current[item.id];
                    }}
                    onPointerDown={(e) => startCustomizeDrag(e, item.id)}
                    style={
                      isRowDragging
                        ? {
                            transform: `translate3d(0, ${dragOffsetY}px, 0) scale(1.02)`,
                            willChange: 'transform',
                          }
                        : undefined
                    }
                    className={`group/custrow flex items-center justify-between gap-1.5 px-2.5 py-2.5 rounded-xl touch-none select-none ${
                      isRowDragging
                        ? 'relative z-30 bg-[#23196b] ring-1 ring-white/40 shadow-[0_12px_28px_rgba(0,0,0,0.45)] cursor-grabbing transition-none'
                        : 'transition-transform duration-150 hover:bg-white/10 cursor-grab'
                    }`}
                  >
                    <div className={`flex items-center gap-2.5 min-w-0 flex-1 ${isHidden ? 'opacity-40' : ''}`}>
                      <Icon className="w-4 h-4 shrink-0 text-white" />
                      <span className="text-xs sm:text-sm font-medium text-white truncate">
                        {displayLabel}
                      </span>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      {isAdminMode && onMoveToHeader && (
                        <button
                          type="button"
                          data-move-to-header="true"
                          onClick={(e) => {
                            e.stopPropagation();
                            onMoveToHeader(item.id);
                          }}
                          title="Move to Header"
                          aria-label={`Move ${displayLabel} to Header`}
                          className="flex items-center gap-1 px-1.5 py-1 rounded-md bg-white/15 hover:bg-indigo-500 text-white text-[10px] font-bold opacity-100 md:opacity-0 md:group-hover/custrow:opacity-100 md:focus:opacity-100 transition-opacity cursor-pointer whitespace-nowrap"
                        >
                          <PanelTop className="w-3 h-3 shrink-0" />
                          <span>Move to Header</span>
                        </button>
                      )}

                      <button
                        type="button"
                        data-eye-toggle="true"
                        onClick={() => handleToggleDraftHidden(item.id)}
                        title={isHidden ? `Show ${displayLabel}` : `Hide ${displayLabel}`}
                        aria-label={isHidden ? `Show ${displayLabel}` : `Hide ${displayLabel}`}
                        className="p-1.5 rounded-lg text-white/85 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
                      >
                        {isHidden ? (
                          <EyeOff className="w-4 h-4 text-white/45" />
                        ) : (
                          <Eye className="w-4 h-4 text-white" />
                        )}
                      </button>

                      <span
                        data-drag-handle="true"
                        title="Drag up or down to reorder"
                        className="p-1 -mr-1 rounded-lg text-white/75 hover:text-white cursor-grab active:cursor-grabbing touch-none flex items-center justify-center"
                      >
                        <GripVertical className="w-4 h-4" />
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <nav className="space-y-1">
            {dashboardMode !== 'admin' && !isSidebarCollapsed && (
              <h2 className="text-xs font-semibold uppercase text-white/60 mb-2 ml-3 tracking-wider">
                PHARMACY MODULE
              </h2>
            )}

            {visibleItems.map((item) => {
              const itemCustomizeHandler = allowCustomize ? handleMoreButtonClick : undefined;
              if (item.kind === 'doctor_dropdown') {
                return (
                  <ExpandableNavItem
                    key={item.id}
                    id={item.tourId}
                    name={item.name}
                    icon={item.icon}
                    children={doctorChildren}
                    onCustomizeClick={itemCustomizeHandler}
                    isMoreMenuOpen={allowCustomize && menuPopup?.itemName === item.name}
                  />
                );
              }
              if (item.kind === 'expenses_dropdown') {
                return (
                  <ExpandableNavItem
                    key={item.id}
                    id={item.tourId}
                    name={item.name}
                    icon={item.icon}
                    children={expensesChildren}
                    onCustomizeClick={itemCustomizeHandler}
                    isMoreMenuOpen={allowCustomize && menuPopup?.itemName === item.name}
                  />
                );
              }
              if (item.onCustomClick) {
                return (
                  <div key={item.id} className="relative group/navitem flex items-center">
                    <button
                      id={item.tourId}
                      type="button"
                      onClick={() => {
                        item.onCustomClick();
                        if (window.innerWidth < 1024) toggleSidebar();
                      }}
                      title={isSidebarCollapsed ? item.name : undefined}
                      className={`flex items-center w-full rounded-xl text-white/90 hover:bg-white/10 hover:text-white font-medium transition-all duration-200 cursor-pointer ${
                        isSidebarCollapsed
                          ? `md:justify-center md:px-0 md:py-2.5 px-3 py-2.5 gap-3 md:gap-0 ${allowCustomize ? 'pr-9 md:pr-0' : ''}`
                          : allowCustomize
                          ? 'pl-3 pr-8 py-2.5 gap-3'
                          : 'px-3 py-2.5 gap-3'
                      }`}
                    >
                      <item.icon className="w-5 h-5 shrink-0 text-white" />
                      {isSidebarCollapsed ? (
                        <span className="md:hidden text-sm truncate">{item.name}</span>
                      ) : (
                        <span className="text-sm truncate">{item.name}</span>
                      )}
                    </button>
                    {allowCustomize && (
                      <button
                        type="button"
                        data-more-menu-trigger="true"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMoreButtonClick(e, item.name);
                        }}
                        title="Menu options"
                        aria-label={`Menu options for ${item.name}`}
                        className={`absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-white/75 hover:text-white hover:bg-white/15 transition-opacity cursor-pointer ${
                          isSidebarCollapsed
                            ? 'md:hidden opacity-80'
                            : menuPopup?.itemName === item.name
                            ? 'opacity-100 bg-white/15 text-white'
                            : 'opacity-100 md:opacity-0 md:group-hover/navitem:opacity-100 md:focus:opacity-100'
                        }`}
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              }
              return (
                <NavItem
                  key={item.id}
                  id={item.tourId}
                  name={item.name}
                  label={item.label}
                  icon={item.icon}
                  currentTab={activeTab}
                  onClick={setActiveTab}
                  toggleSidebar={toggleSidebar}
                  isSidebarCollapsed={isSidebarCollapsed}
                  onCustomizeClick={itemCustomizeHandler}
                  isMoreMenuOpen={allowCustomize && menuPopup?.itemName === item.name}
                />
              );
            })}

            {/* Mobile-only navigation items (only render items not already present in sidebar) */}
            {dashboardMode === 'admin' && (() => {
              const inSidebar = new Set(visibleItems.map((it) => it.id));
              const showNewAppt = !inSidebar.has('New Appointment');
              const showDoctor = !inSidebar.has('Doctor');
              const showExpenses = allowExpenses && !inSidebar.has('Expenses');
              if (!showNewAppt && !showDoctor && !showExpenses) return null;
              return (
                <div className="md:hidden space-y-1 pt-2 border-t border-white/15 mt-2">
                  {showNewAppt && (
                    <NavItem
                      id="tour-admin-new-appointment"
                      name="New Appointment"
                      icon={CalendarCheck}
                      currentTab={activeTab}
                      onClick={setActiveTab}
                      toggleSidebar={toggleSidebar}
                      isSidebarCollapsed={isSidebarCollapsed}
                      onCustomizeClick={allowCustomize ? handleMoreButtonClick : undefined}
                      isMoreMenuOpen={allowCustomize && menuPopup?.itemName === 'New Appointment'}
                    />
                  )}
                  {showDoctor && (
                    <ExpandableNavItem
                      id="tour-admin-doctors"
                      name="Doctor"
                      icon={Stethoscope}
                      children={doctorChildren}
                    />
                  )}
                  {showExpenses && (
                    <ExpandableNavItem
                      id="tour-admin-expenses"
                      name="Expenses"
                      icon={Wallet}
                      children={expensesChildren}
                    />
                  )}
                </div>
              );
            })()}
          </nav>
        )}

        {/* Floating Dropdown Right Below Clicked 3-Dots (portaled to body so sidebar transform never offsets fixed coords) */}
        {allowCustomize && menuPopup && !isCustomizing && createPortal(
          <div
            ref={menuPopupRef}
            style={{ top: menuPopup.top, left: menuPopup.left }}
            className="fixed z-[10000] w-44 rounded-xl bg-white dark:bg-gray-800 text-slate-800 dark:text-white shadow-xl border border-slate-200 dark:border-gray-700 p-1.5"
          >
            <button
              type="button"
              onClick={openCustomizeMenu}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold text-slate-800 dark:text-white hover:bg-[#ebe5fc]/70 hover:text-[#5B21B6] dark:hover:bg-indigo-950/60 transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4 text-[#5B21B6] dark:text-indigo-300 shrink-0" />
              <span>Customize menu</span>
            </button>
          </div>,
          document.body
        )}

          {/* Profile Section */}
          <div className="mt-6 pt-4 border-t border-white/15">
            <button
              type="button"
              onClick={() => {
                if (typeof onProfileClick === 'function') {
                  onProfileClick();
                } else if (typeof setActiveTab === 'function') {
                  setActiveTab('Admin Profile');
                } else {
                  navigate('/admin-profile-page');
                }
                if (window.innerWidth < 1024) toggleSidebar();
              }}
              title={isSidebarCollapsed ? user?.name || 'My Profile' : undefined}
              className={`flex items-center w-full rounded-xl border transition-all group cursor-pointer ${
                activeTab === 'Admin Profile'
                  ? 'bg-white/20 border-white/25'
                  : 'bg-white/10 hover:bg-white/15 border-white/10'
              } ${
                isSidebarCollapsed
                  ? 'md:justify-center md:px-0 md:py-2 px-3 py-2.5'
                  : 'px-3 py-2.5'
              }`}
            >
              <div
                className={`w-8 h-8 rounded-full bg-indigo-500 flex items-center justify-center text-white font-bold text-xs overflow-hidden shrink-0 ${
                  isSidebarCollapsed ? 'md:mr-0 mr-3' : 'mr-3'
                }`}
              >
                {user?.profilePicture ? (
                  <img src={user.profilePicture} alt="" className="w-full h-full object-cover" />
                ) : (
                  user?.name?.charAt(0).toUpperCase() || 'A'
                )}
              </div>
              {isSidebarCollapsed ? (
                <div className="md:hidden text-left overflow-hidden flex-1">
                  <p className="text-sm font-semibold text-white truncate">
                    {user?.name || 'My Profile'}
                  </p>
                  <p className="text-[10px] text-white/70 uppercase tracking-wider">
                    View Account
                  </p>
                </div>
              ) : (
                <>
                  <div className="text-left overflow-hidden">
                    <p className="text-sm font-semibold text-white truncate">
                      {user?.name || 'My Profile'}
                    </p>
                    <p className="text-[10px] text-white/70 uppercase tracking-wider">
                      View Account
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 ml-auto text-white/60 group-hover:text-white transition-colors shrink-0" />
                </>
              )}
            </button>
          </div>

          {/* 14-Day Trial Discount Promo Card (Admin Panel only while on trial) */}
          {isOnTrial && (
            <div className="mt-3">
              {isSidebarCollapsed ? (
                <button
                  type="button"
                  onClick={() => setIsPlansModalOpen(true)}
                  title={`Get ${YEARLY_DISCOUNT_PERCENT}% off • Advance trial (${trialDaysLeft}d left)`}
                  className="w-full py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer"
                >
                  <Tag className="w-4 h-4 text-white" />
                  <span className="text-[9px] font-bold">{trialDaysLeft}d</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsPlansModalOpen(true)}
                  className="w-full text-left rounded-xl p-3 bg-gradient-to-r from-white/18 to-white/10 hover:from-white/25 hover:to-white/15 border border-white/20 shadow-sm transition-all cursor-pointer group"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white leading-tight">
                      Get {YEARLY_DISCOUNT_PERCENT}% off
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-white/20 text-[10px] font-semibold text-white whitespace-nowrap">
                      {trialDaysLeft}d left
                    </span>
                  </div>
                  <p className="text-[11px] text-white/85 mt-0.5 mb-2">
                    Advance trial
                  </p>
                  <div className="w-full h-1.5 rounded-full bg-white/25 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-white transition-all duration-300"
                      style={{ width: `${trialProgressPct}%` }}
                    />
                  </div>
                </button>
              )}
            </div>
          )}

          {/* Bottom Invite & Help Footer (Admin Panel only) */}
          {isActualAdmin && isAdminMode && (
            <div
              className={`mt-3 pt-3 border-t border-white/15 ${
                isSidebarCollapsed
                  ? 'flex flex-col items-center gap-1.5'
                  : 'grid grid-cols-2 gap-2'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setIsInviteModalOpen(true);
                  if (window.innerWidth < 1024) toggleSidebar();
                }}
                title="Invite clinic to software"
                className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold text-white/90 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <UserPlus className="w-4 h-4 shrink-0" />
                {!isSidebarCollapsed && <span>Invite</span>}
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsHelpModalOpen(true);
                  if (window.innerWidth < 1024) toggleSidebar();
                }}
                title="Help & Support"
                className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold text-white/90 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <HelpCircle className="w-4 h-4 shrink-0" />
                {!isSidebarCollapsed && <span>Help</span>}
              </button>
            </div>
          )}
      </div>

      {/* Sidebar Bottom Modals */}
      <InviteSoftwareModal
        isOpen={isInviteModalOpen}
        onClose={() => setIsInviteModalOpen(false)}
      />
      <AdminHelpSupportModal
        isOpen={isHelpModalOpen}
        onClose={() => setIsHelpModalOpen(false)}
        user={user}
      />
      <SubscriptionPlansModal
        isOpen={isPlansModalOpen}
        onClose={() => setIsPlansModalOpen(false)}
        user={user}
        onUpgraded={onSubscriptionUpgraded}
      />
    </aside>
  );
};

export default AdminSidebar;
