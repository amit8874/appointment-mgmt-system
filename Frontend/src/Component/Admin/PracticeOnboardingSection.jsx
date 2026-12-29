import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { getLocalTodayYMD } from '../../utils/dateUtils';
import {
  Check,
  Plus,
  MapPin,
  Phone,
  Video,
  ChevronDown,
  Headphones,
  MessageSquare,
  BookOpen,
  Trash2,
  Loader2,
  Upload,
  Download,
  X,
  Stethoscope,
  Users,
  Send,
  CheckCircle2,
  ExternalLink,
  Calendar as CalendarIcon,
  Sparkles,
  FileSpreadsheet,
  MoreVertical,
  Pencil,
  Share2,
  Copy,
  Mail,
  Crown,
  Lock,
  ArrowRight,
  Eye,
} from 'lucide-react';
import { toast } from 'react-toastify';
import * as xlsx from 'xlsx';
import TeamOnboardingSection from './TeamOnboardingSection';
import ServiceColorPicker from './ServiceColorPicker';
import { pickNextUnusedServiceColor, getDeterministicServiceColor } from './Patient/dentalUtils';
import { STANDARD_DERMATOLOGY_PROCEDURES } from './Patient/dermatologyUtils';
import api, {
  organizationApi,
  dentistApi,
  centralDoctorApi,
  receptionistApi,
  contactApi,
} from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import DateInput from '../../components/common/DateInput';

const LocationPlatformIcon = ({ type, className = 'w-6 h-6' }) => {
  switch (type) {
    case 'physical':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <path
            d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"
            fill="#6B7280"
          />
        </svg>
      );
    case 'phone':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <path
            d="M6.62 10.79a15.05 15.05 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.01-.24c1.12.37 2.33.57 3.58.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1C10.61 21 3 13.39 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.46.57 3.58a1 1 0 0 1-.25 1.01l-2.2 2.2z"
            fill="#6B7280"
          />
        </svg>
      );
    case 'google_meet':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <path
            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z"
            fill="#4285F4"
          />
          <path
            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            fill="#34A853"
          />
          <path
            d="M5.84 14.09A6.97 6.97 0 0 1 5.48 12c0-.72.13-1.43.36-2.09V7.07H2.18A11.97 11.97 0 0 0 1 12c0 1.93.46 3.75 1.18 5.36l3.66-3.27z"
            fill="#FBBC05"
          />
          <path
            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            fill="#EA4335"
          />
        </svg>
      );
    case 'zoom':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="10.5" fill="#2D8CFF" />
          <path
            d="M7 9.4A1.4 1.4 0 0 1 8.4 8h4.2A1.4 1.4 0 0 1 14 9.4v5.2a1.4 1.4 0 0 1-1.4 1.4H8.4A1.4 1.4 0 0 1 7 14.6V9.4zm8 1.5l2.7-2a.5.5 0 0 1 .8.4v5.4a.5.5 0 0 1-.8.4l-2.7-2v-2.2z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'doxy':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <path d="M9 5a2 2 0 0 1 4 0v14a2 2 0 0 1-4 0V5z" fill="#32B9A9" />
          <path d="M5 10.5a1.5 1.5 0 0 1 1.5-1.5H13v6H6.5A1.5 1.5 0 0 1 5 13.5v-3z" fill="#5ED1C3" />
          <circle cx="17.5" cy="12" r="2.2" fill="#32B9A9" />
        </svg>
      );
    case 'teams':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <circle cx="16.5" cy="7.5" r="2.2" fill="#7B83EB" />
          <circle cx="11.5" cy="6.8" r="2.6" fill="#5059C9" />
          <path d="M14.5 11.2h4.2c1.1 0 2 .9 2 2v3.6a2.2 2.2 0 0 1-2.2 2.2h-4v-7.8z" fill="#7B83EB" />
          <rect x="3" y="8" width="10.5" height="10.5" rx="1.8" fill="#4B53BC" />
          <path d="M10.5 11.4H8.95V16h-1.4v-4.6H6v-1.2h4.5v1.2z" fill="#FFFFFF" />
        </svg>
      );
    case 'other_video':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <rect x="2.5" y="5.5" width="14" height="13" rx="2.5" fill="#6B7280" />
          <circle cx="9.5" cy="10.2" r="1.8" fill="#FFFFFF" />
          <path d="M6.4 15.3c.4-1.5 1.7-2.3 3.1-2.3s2.7.8 3.1 2.3H6.4z" fill="#FFFFFF" />
          <path d="M17.5 10.2l3.6-2.4c.5-.3.9 0 .9.5v7.4c0 .5-.4.8-.9.5l-3.6-2.4v-3.6z" fill="#6B7280" />
        </svg>
      );
    case 'oviaan_video':
    default:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <circle cx="14.5" cy="11.5" r="5.5" fill="#C4B5FD" />
          <path
            d="M4 9.5A4.5 4.5 0 0 1 8.5 5h2A4.5 4.5 0 0 1 15 9.5v2.2a4.5 4.5 0 0 1-4.5 4.5H6a2 2 0 0 1-2-2V9.5z"
            fill="#5B21B6"
          />
        </svg>
      );
  }
};

const LOCATION_TYPE_OPTIONS = [
  {
    value: 'physical',
    label: 'Physical location',
    description: 'Set a physical address',
  },
  {
    value: 'phone',
    label: 'Phone call',
    description: 'Inbound or outbound calls',
  },
  {
    value: 'google_meet',
    label: 'Google Meet',
    description: 'Web conference',
  },
  {
    value: 'zoom',
    label: 'Zoom',
    description: 'Web conference / virtual location',
  },
  {
    value: 'doxy',
    label: 'Doxy.me',
    description: 'Web conference / virtual location',
  },
  {
    value: 'teams',
    label: 'Microsoft Teams',
    description: 'Web conference / virtual location',
  },
  {
    value: 'other_video',
    label: 'Other video call',
    description: 'Any meeting link',
  },
];

const renderLocationBadge = (type) => (
  <div className="w-10 h-10 rounded-lg bg-slate-100/90 dark:bg-gray-700/70 border border-slate-200/70 dark:border-gray-600 flex items-center justify-center shrink-0">
    <LocationPlatformIcon type={type} className="w-6 h-6" />
  </div>
);

const STEPS_META = [
  { key: 'locations', label: 'Add your locations' },
  { key: 'services', label: 'Add your services' },
  { key: 'team', label: 'Invite your team' },
  { key: 'patients', label: 'Import your patients' },
];

const PracticeOnboardingSection = ({ onDoctorsChanged }) => {
  const { user, refreshSession, isDermatologyClinic } = useAuth();
  const navigate = useNavigate();
  const firstName =
    String(user?.name || 'Admin')
      .trim()
      .split(/\s+/)[0] || 'Admin';

  const [loading, setLoading] = useState(true);
  const [activeStep, setActiveStep] = useState('locations');
  const [stepTab, setStepTab] = useState('list'); // 'add' | 'list'
  const [saving, setSaving] = useState(false);

  const [locations, setLocations] = useState([]);
  const [completedSteps, setCompletedSteps] = useState({
    locations: false,
    services: false,
    team: false,
    patients: false,
  });
  const [counts, setCounts] = useState({
    locations: 0,
    services: 0,
    team: 0,
    doctors: 0,
    receptionists: 0,
    patients: 0,
  });

  // Step 1: Location form & action state
  const [locationDropdownOpen, setLocationDropdownOpen] = useState(false);
  const [editingLocationId, setEditingLocationId] = useState(null);
  const [openRowMenuId, setOpenRowMenuId] = useState(null);
  const [rowMenuCoords, setRowMenuCoords] = useState({ top: 0, left: 0 });
  const [shareLocation, setShareLocation] = useState(null);
  const [locationType, setLocationType] = useState('');
  const [locationName, setLocationName] = useState('');
  const [locationAddress, setLocationAddress] = useState('');
  const [locationPhone, setLocationPhone] = useState('');
  const [locationLink, setLocationLink] = useState('');
  const [dropdownCoords, setDropdownCoords] = useState({ top: 0, left: 0, width: 360, maxHeight: 520 });
  const dropdownRef = useRef(null);
  const dropdownTriggerRef = useRef(null);
  const dropdownMenuRef = useRef(null);
  const rowMenuPortalRef = useRef(null);

  // Step 2: Services state
  const [servicesList, setServicesList] = useState([]);
  const [serviceName, setServiceName] = useState('');
  const [servicePrice, setServicePrice] = useState('');
  const [serviceDescription, setServiceDescription] = useState('');
  const [serviceColor, setServiceColor] = useState('');
  const [showCustomizeMore, setShowCustomizeMore] = useState(false);
  const [editingServiceId, setEditingServiceId] = useState(null);
  const [editingServicePrevName, setEditingServicePrevName] = useState('');
  const [viewingService, setViewingService] = useState(null);
  const [openServiceMenuKey, setOpenServiceMenuKey] = useState(null);
  const [serviceMenuCoords, setServiceMenuCoords] = useState({ top: 0, left: 0 });
  const serviceMenuPortalRef = useRef(null);

  // Step 3: Team & Plan state
  const [teamDoctors, setTeamDoctors] = useState([]);
  const [teamReceptionists, setTeamReceptionists] = useState([]);
  const [ownerProfile, setOwnerProfile] = useState(null);
  const [teamSettings, setTeamSettings] = useState({});
  const [teamPlan, setTeamPlan] = useState({
    hasPlan: false,
    planKey: 'free',
    planLabel: 'No Active Plan',
    limit: 0,
    used: 0,
    canAddMember: false,
    reason: 'NO_PLAN',
    upgradeMessage: '',
  });
  const [showTeamUpgradeModal, setShowTeamUpgradeModal] = useState(false);

  // Step 4: Patient Bulk Import state
  const [importFile, setImportFile] = useState(null);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);
  const fileInputRef = useRef(null);

  // Right-side "Need a hand?" Quick Support / Contact Modal state
  const [supportModalMode, setSupportModalMode] = useState(null); // null | 'call' | 'chat' | 'basics'
  const [supportName, setSupportName] = useState(() => user?.name || '');
  const [supportEmail, setSupportEmail] = useState(() => user?.email || '');
  const [supportPhone, setSupportPhone] = useState(() => user?.mobile || user?.phone || '');
  const [supportPreferredDate, setSupportPreferredDate] = useState(() =>
    getLocalTodayYMD()
  );
  const [supportPreferredSlot, setSupportPreferredSlot] = useState('Morning (10 AM - 1 PM)');
  const [supportMessage, setSupportMessage] = useState('');
  const [supportSending, setSupportSending] = useState(false);
  const [recentSupportRequests, setRecentSupportRequests] = useState([]);

  const initializedStepRef = useRef(false);

  const updateDropdownPosition = useCallback(() => {
    const triggerEl = dropdownTriggerRef.current || dropdownRef.current;
    if (!triggerEl) return;
    const rect = triggerEl.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const preferredHeight = 520;
    const openUpward = spaceBelow < 260 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(200, Math.min(preferredHeight, openUpward ? spaceAbove : spaceBelow));
    const top = openUpward
      ? Math.max(12, rect.top - Math.min(preferredHeight, spaceAbove) - 6)
      : rect.bottom + 6;
    const width = Math.min(window.innerWidth - 24, Math.max(rect.width, 330));
    const left = Math.min(Math.max(12, rect.left), window.innerWidth - width - 12);
    setDropdownCoords({
      top,
      left,
      width,
      maxHeight,
    });
  }, []);

  useEffect(() => {
    if (!locationDropdownOpen) return undefined;
    updateDropdownPosition();
    const handleOutside = (e) => {
      const clickedTrigger = dropdownRef.current && dropdownRef.current.contains(e.target);
      const clickedMenu = dropdownMenuRef.current && dropdownMenuRef.current.contains(e.target);
      if (!clickedTrigger && !clickedMenu) {
        setLocationDropdownOpen(false);
      }
    };
    const handleReposition = () => updateDropdownPosition();
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [locationDropdownOpen, updateDropdownPosition]);

  useEffect(() => {
    if (!openRowMenuId) return undefined;
    const handleOutsideRowMenu = (e) => {
      if (rowMenuPortalRef.current && rowMenuPortalRef.current.contains(e.target)) return;
      if (e.target.closest?.('[data-location-menu-trigger="true"]')) return;
      setOpenRowMenuId(null);
    };
    const handleScrollClose = () => setOpenRowMenuId(null);
    document.addEventListener('mousedown', handleOutsideRowMenu);
    window.addEventListener('scroll', handleScrollClose, true);
    return () => {
      document.removeEventListener('mousedown', handleOutsideRowMenu);
      window.removeEventListener('scroll', handleScrollClose, true);
    };
  }, [openRowMenuId]);

  useEffect(() => {
    if (!openServiceMenuKey) return undefined;
    const handleOutsideServiceMenu = (e) => {
      if (serviceMenuPortalRef.current && serviceMenuPortalRef.current.contains(e.target)) return;
      if (e.target.closest?.('[data-service-menu-trigger="true"]')) return;
      setOpenServiceMenuKey(null);
    };
    const handleScrollClose = () => setOpenServiceMenuKey(null);
    document.addEventListener('mousedown', handleOutsideServiceMenu);
    window.addEventListener('scroll', handleScrollClose, true);
    return () => {
      document.removeEventListener('mousedown', handleOutsideServiceMenu);
      window.removeEventListener('scroll', handleScrollClose, true);
    };
  }, [openServiceMenuKey]);

  const applyOnboardingSnapshot = useCallback((data) => {
    if (!data) return;
    setLocations(Array.isArray(data.locations) ? data.locations : []);
    if (data.completedSteps) setCompletedSteps(data.completedSteps);
    if (data.counts) setCounts(data.counts);
    if (data.teamPlan) setTeamPlan(data.teamPlan);
    if (data.teamSettings) setTeamSettings(data.teamSettings);
    if (data.owner !== undefined) setOwnerProfile(data.owner);

    if (!initializedStepRef.current && data.completedSteps) {
      initializedStepRef.current = true;
      const firstIncomplete = STEPS_META.find((s) => !data.completedSteps[s.key]);
      setActiveStep(firstIncomplete ? firstIncomplete.key : 'locations');
    }
  }, []);

  const fetchAllOnboardingData = useCallback(async () => {
    try {
      const [onboardingRes, servicesRes, docsRes, recepsRes, supportRes] = await Promise.all([
        organizationApi.getOnboardingStatus(),
        dentistApi.getCustomProcedures().catch(() => []),
        centralDoctorApi.getAll().catch(() => []),
        receptionistApi.getAll().catch(() => []),
        contactApi.getMyRequests().catch(() => []),
      ]);

      applyOnboardingSnapshot(onboardingRes);
      setServicesList(Array.isArray(servicesRes) ? servicesRes : []);
      const docsArr = Array.isArray(docsRes) ? docsRes : Array.isArray(docsRes?.doctors) ? docsRes.doctors : [];
      setTeamDoctors(docsArr);
      setTeamReceptionists(Array.isArray(recepsRes) ? recepsRes : []);
      setRecentSupportRequests(Array.isArray(supportRes) ? supportRes : []);
    } catch (err) {
      console.warn('Could not load practice onboarding status:', err);
    } finally {
      setLoading(false);
    }
  }, [applyOnboardingSnapshot]);

  useEffect(() => {
    fetchAllOnboardingData();
  }, [fetchAllOnboardingData]);

  const completedCount = STEPS_META.filter((s) => completedSteps[s.key]).length;

  const advanceToNextStep = (currentKey) => {
    const idx = STEPS_META.findIndex((s) => s.key === currentKey);
    if (idx !== -1 && idx < STEPS_META.length - 1) {
      setActiveStep(STEPS_META[idx + 1].key);
      setStepTab('list');
    }
  };

  const handleSelectStep = (key) => {
    setActiveStep(key);
    setStepTab('list');
    setLocationDropdownOpen(false);
  };

  const handleSkipStep = async () => {
    try {
      setSaving(true);
      const res = await organizationApi.updateOnboardingStep(activeStep, 'skipped');
      applyOnboardingSnapshot(res);
      advanceToNextStep(activeStep);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Could not skip step');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAndContinue = async () => {
    try {
      setSaving(true);
      const res = await organizationApi.updateOnboardingStep(activeStep, 'completed');
      applyOnboardingSnapshot(res);
      if (activeStep === 'patients') {
        toast.success('Practice setup complete! Everything is ready.');
      } else {
        advanceToNextStep(activeStep);
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Could not update step');
    } finally {
      setSaving(false);
    }
  };

  // --- STEP 1 HANDLERS ---
  const resetLocationForm = () => {
    setEditingLocationId(null);
    setLocationType('');
    setLocationName('');
    setLocationAddress('');
    setLocationPhone('');
    setLocationLink('');
    setLocationDropdownOpen(false);
  };

  const handleSelectLocationType = (opt) => {
    setLocationType(opt.value);
    setLocationDropdownOpen(false);
  };

  const handleStartEditLocation = (loc) => {
    setOpenRowMenuId(null);
    setEditingLocationId(loc._id);
    setLocationType(loc.type || 'physical');
    setLocationName(loc.displayName || '');
    setLocationAddress(loc.address || '');
    setLocationPhone(loc.phone || '');
    setLocationLink(loc.link || '');
    setLocationDropdownOpen(false);
    setStepTab('add');
  };

  const handleSaveLocation = async (e) => {
    e.preventDefault();
    if (!locationType) {
      toast.error('Please select a location type');
      return;
    }
    if (!locationName.trim()) {
      toast.error('Please enter a display name');
      return;
    }
    if (locationType === 'physical' && !locationAddress.trim()) {
      toast.error('Please enter the clinic physical address');
      return;
    }
    if (locationType === 'phone' && !locationPhone.trim()) {
      toast.error('Please enter a phone number');
      return;
    }

    try {
      setSaving(true);
      const payload = {
        type: locationType,
        displayName: locationName.trim(),
        address: locationAddress.trim(),
        phone: locationPhone.trim(),
        link: locationLink.trim(),
      };
      const res = editingLocationId
        ? await organizationApi.updateOnboardingLocation(editingLocationId, payload)
        : await organizationApi.addOnboardingLocation(payload);
      applyOnboardingSnapshot(res);
      const wasEditing = Boolean(editingLocationId);
      resetLocationForm();
      setStepTab('list');
      toast.success(wasEditing ? 'Location updated!' : 'Location saved!');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to save location');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLocation = async (locationId) => {
    setOpenRowMenuId(null);
    try {
      const res = await organizationApi.deleteOnboardingLocation(locationId);
      applyOnboardingSnapshot(res);
      if (editingLocationId === locationId) {
        resetLocationForm();
      }
      toast.info('Location permanently deleted.');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Could not remove location');
    }
  };

  const handleOpenRowMenu = (e, locId) => {
    e.stopPropagation();
    if (openRowMenuId === locId) {
      setOpenRowMenuId(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 170;
    const left = Math.min(window.innerWidth - menuWidth - 12, Math.max(12, rect.right - menuWidth));
    const top = Math.min(window.innerHeight - 150, rect.bottom + 6);
    setRowMenuCoords({ top, left });
    setOpenRowMenuId(locId);
  };

  const handleCopyLocationLink = async (text, label = 'Link') => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied to clipboard!`);
    } catch {
      toast.error('Could not copy to clipboard');
    }
  };

  // --- STEP 2 HANDLERS ---
  const isServiceProtected = (srv) => {
    if (!srv) return false;
    if (srv.isConsultationFee || srv.canDelete === false) return true;
    const norm = String(srv.name || '').trim().toLowerCase();
    return norm === 'consultation fee' || norm === 'consultant fee';
  };

  const resetServiceForm = (useUnusedColor = false) => {
    setEditingServiceId(null);
    setEditingServicePrevName('');
    setServiceName('');
    setServicePrice('');
    setServiceDescription('');
    setServiceColor(useUnusedColor ? pickNextUnusedServiceColor(servicesList) : '');
    setShowCustomizeMore(false);
  };

  const handleStartEditService = (srv) => {
    setOpenServiceMenuKey(null);
    setViewingService(null);
    setEditingServiceId(srv._id || null);
    setEditingServicePrevName(srv.name || '');
    setServiceName(srv.name || '');
    setServicePrice(srv.defaultCost !== undefined && srv.defaultCost !== null ? String(srv.defaultCost) : '');
    setServiceDescription(srv.description || '');
    setServiceColor(srv.color || getDeterministicServiceColor(srv.name));
    setShowCustomizeMore(true);
    setStepTab('add');
  };

  const handleOpenServiceMenu = (e, menuKey) => {
    e.stopPropagation();
    if (openServiceMenuKey === menuKey) {
      setOpenServiceMenuKey(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 170;
    const left = Math.min(window.innerWidth - menuWidth - 12, Math.max(12, rect.right - menuWidth));
    const top = Math.min(window.innerHeight - 150, rect.bottom + 6);
    setServiceMenuCoords({ top, left });
    setOpenServiceMenuKey(menuKey);
  };

  const handleDeleteService = async (srv) => {
    setOpenServiceMenuKey(null);
    setViewingService(null);
    if (!srv?._id && !srv?.name) return;
    try {
      setSaving(true);
      await dentistApi.deleteCustomProcedure(srv._id || 'by-name', srv.name || '');
      const refreshedServices = await dentistApi.getCustomProcedures().catch(() => []);
      const safeServices = Array.isArray(refreshedServices) ? refreshedServices : [];
      setServicesList(safeServices);
      window.dispatchEvent(new CustomEvent('clinicServicesUpdated', { detail: safeServices }));
      if (editingServicePrevName === srv.name) {
        resetServiceForm();
      }
      toast.info('Service removed from your clinic.');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Could not delete service');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveService = async (e) => {
    e.preventDefault();
    if (!serviceName.trim()) {
      toast.error('Please enter a service name');
      return;
    }
    try {
      setSaving(true);
      const resolvedColor = editingServiceId
        ? (serviceColor || '')
        : (serviceColor || pickNextUnusedServiceColor(servicesList, serviceName));
      const payload = {
        name: serviceName.trim(),
        defaultCost: Number(servicePrice) || 0,
        color: resolvedColor,
        description: serviceDescription.trim(),
        previousName: editingServicePrevName || undefined,
      };
      if (editingServiceId) {
        await dentistApi.updateCustomProcedure(editingServiceId, payload);
      } else {
        await dentistApi.createCustomProcedure(payload);
      }
      const stepRes = await organizationApi.updateOnboardingStep('services', 'completed');
      applyOnboardingSnapshot(stepRes);
      const refreshedServices = await dentistApi.getCustomProcedures().catch(() => []);
      const safeServices = Array.isArray(refreshedServices) ? refreshedServices : [];
      setServicesList(safeServices);
      window.dispatchEvent(new CustomEvent('clinicServicesUpdated', { detail: safeServices }));
      const wasEditingConsult =
        editingServicePrevName.trim().toLowerCase() === 'consultation fee' ||
        serviceName.trim().toLowerCase() === 'consultation fee';
      if (wasEditingConsult && typeof refreshSession === 'function') {
        refreshSession().catch(() => {});
      }
      const wasEditing = Boolean(editingServiceId);
      resetServiceForm();
      setStepTab('list');
      toast.success(
        wasEditing
          ? 'Service updated for your organization!'
          : 'Service saved to your clinic rate card & shared catalog!'
      );
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to save service');
    } finally {
      setSaving(false);
    }
  };

  // --- STEP 4 HANDLERS ---
  const handleDownloadImportTemplate = () => {
    const headers = [['firstName', 'lastName', 'mobile', 'gender', 'age', 'bloodGroup', 'email', 'address']];
    const ws = xlsx.utils.aoa_to_sheet(headers);
    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, ws, 'Template');
    xlsx.writeFile(wb, 'patient_import_template.xlsx');
  };

  const handleImportPatientsUpload = async () => {
    if (!importFile) {
      toast.error('Please select an Excel or CSV file first');
      return;
    }
    const formData = new FormData();
    formData.append('file', importFile);

    try {
      setImporting(true);
      const res = await api.post('/patients/bulk-import', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setImportResult(res.data?.results || { imported: 1 });
      const stepRes = await organizationApi.updateOnboardingStep('patients', 'completed');
      applyOnboardingSnapshot(stepRes);
      setImportFile(null);
      if (fileInputRef.current) fileInputRef.current.value = null;
      toast.success('Patients imported successfully!');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Error importing patients');
    } finally {
      setImporting(false);
    }
  };

  // --- SUPPORT MODAL HANDLER ---
  const handleOpenSupportModal = (mode) => {
    setSupportName(user?.name || '');
    setSupportEmail(user?.email || '');
    setSupportPhone(user?.mobile || user?.phone || '');
    setSupportPreferredDate(getLocalTodayYMD());
    setSupportMessage(
      mode === 'call'
        ? 'Please schedule a quick clinic onboarding setup call.'
        : mode === 'chat'
        ? ''
        : ''
    );
    setSupportModalMode(mode);
  };

  const handleSubmitSupport = async (e) => {
    e.preventDefault();
    if (!supportName.trim() || !supportEmail.trim() || !supportMessage.trim()) {
      toast.error('Please fill name, email, and message');
      return;
    }
    try {
      setSupportSending(true);
      const clinicName =
        user?.organization?.branding?.clinicName ||
        user?.organization?.name ||
        user?.organizationName ||
        user?.clinicName ||
        'Oviaan Clinic';
      const isCallMode = supportModalMode === 'call';
      const subject = isCallMode
        ? `Setup Call Request${supportPreferredDate ? ` (${supportPreferredDate}` : ' ('}${
            supportPreferredDate ? `, ${supportPreferredSlot}` : supportPreferredSlot
          })`
        : 'Get Started Team Chat / Support Request';

      const detailLines = [supportMessage.trim()];
      if (supportPhone.trim()) {
        detailLines.push(`Contact Phone: ${supportPhone.trim()}`);
      }
      if (isCallMode) {
        if (supportPreferredDate) detailLines.push(`Preferred Date: ${supportPreferredDate}`);
        if (supportPreferredSlot) detailLines.push(`Preferred Slot: ${supportPreferredSlot}`);
      }

      await contactApi.submit({
        fullName: supportName.trim(),
        email: supportEmail.trim(),
        phone: supportPhone.trim(),
        subject,
        organization: clinicName,
        organizationId: user?.organizationId || undefined,
        submittedById: user?.id || user?._id || undefined,
        submittedByRole: user?.role || 'admin',
        requestType: isCallMode ? 'setup_call' : 'team_chat',
        source: 'get_started',
        preferredDate: isCallMode ? supportPreferredDate : '',
        preferredSlot: isCallMode ? supportPreferredSlot : '',
        message: detailLines.join('\n'),
      });

      const updatedRequests = await contactApi.getMyRequests().catch(() => null);
      if (Array.isArray(updatedRequests)) {
        setRecentSupportRequests(updatedRequests);
      }

      toast.success(
        isCallMode
          ? 'Setup call request sent to Super Admin team!'
          : 'Message sent to Super Admin team! We will reply shortly.'
      );
      setSupportModalMode(null);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Could not send request. Please try again.');
    } finally {
      setSupportSending(false);
    }
  };

  const selectedLocationMeta = LOCATION_TYPE_OPTIONS.find((o) => o.value === locationType);
  const totalTeamCount = teamDoctors.length + teamReceptionists.length;

  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left/Main Setup Wizard Card */}
        <div className="lg:col-span-9 rounded-2xl border border-slate-200/90 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-sm overflow-hidden flex flex-col md:flex-row min-h-[290px]">
          {/* Step Sidebar */}
          <div className="md:w-64 border-b md:border-b-0 md:border-r border-slate-200/80 dark:border-gray-700 p-4 sm:p-5 shrink-0">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Set up your practice
              </h2>
              <span className="text-xs font-bold text-slate-500 dark:text-gray-400 bg-slate-100 dark:bg-gray-700 px-2 py-0.5 rounded-full">
                {completedCount}/4
              </span>
            </div>

            <div className="space-y-1.5">
              {STEPS_META.map((step) => {
                const isActive = activeStep === step.key;
                const isDone = Boolean(completedSteps[step.key]);
                return (
                  <button
                    key={step.key}
                    type="button"
                    onClick={() => handleSelectStep(step.key)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left text-xs sm:text-sm transition-all cursor-pointer ${
                      isActive
                        ? 'bg-[#ebe5fc]/80 dark:bg-indigo-950/50 text-[#5B21B6] dark:text-indigo-300 font-semibold'
                        : 'text-slate-700 dark:text-gray-300 hover:bg-slate-50 dark:hover:bg-gray-700/60 font-medium'
                    }`}
                  >
                    {isDone ? (
                      <span className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </span>
                    ) : (
                      <span
                        className={`w-5 h-5 rounded-full border-2 shrink-0 ${
                          isActive
                            ? 'border-[#5B21B6] dark:border-indigo-400'
                            : 'border-slate-300 dark:border-gray-600'
                        }`}
                      />
                    )}
                    <span className="truncate">{step.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step Detail Area */}
          <div className="flex-1 p-5 sm:p-6 flex flex-col justify-between">
            {loading ? (
              <div className="flex items-center gap-2.5 text-sm text-slate-500 py-10">
                <Loader2 className="w-4 h-4 animate-spin text-[#5B21B6]" />
                <span>Loading practice setup...</span>
              </div>
            ) : (
              <>
                {/* STEP 1: LOCATIONS */}
                {activeStep === 'locations' && (
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                        Where do you see your patients, {firstName}?
                      </h3>
                      <button
                        type="button"
                        onClick={handleSkipStep}
                        disabled={saving}
                        className="text-xs font-semibold text-slate-400 hover:text-slate-700 dark:hover:text-gray-200 cursor-pointer shrink-0"
                      >
                        Skip
                      </button>
                    </div>

                    {/* Inner Tabs: Add location | Your locations */}
                    <div className="flex items-center gap-5 border-b border-slate-200 dark:border-gray-700">
                      <button
                        type="button"
                        onClick={() => {
                          resetLocationForm();
                          setStepTab('add');
                        }}
                        className={`pb-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                          stepTab === 'add'
                            ? 'border-[#5B21B6] text-[#5B21B6] dark:border-indigo-400 dark:text-indigo-300'
                            : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-gray-400'
                        }`}
                      >
                        {editingLocationId ? 'Edit location' : 'Add location'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenRowMenuId(null);
                          setStepTab('list');
                        }}
                        className={`pb-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
                          stepTab === 'list'
                            ? 'border-[#5B21B6] text-[#5B21B6] dark:border-indigo-400 dark:text-indigo-300'
                            : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-gray-400'
                        }`}
                      >
                        <span>Your locations</span>
                        <span className="px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-gray-700 text-slate-700 dark:text-gray-200 text-[11px] font-bold">
                          {locations.length}
                        </span>
                      </button>
                    </div>

                    {stepTab === 'list' ? (
                      <div className="space-y-4">
                        <div className="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-800/70 divide-y divide-slate-200 dark:divide-gray-700 max-h-[240px] overflow-y-auto">
                          {locations.map((loc) => {
                            const displaySubtitle =
                              loc.link || loc.address || loc.phone || loc.subtitle || 'Location';
                            const canManage = Boolean(loc._id && loc.type !== 'oviaan_video');
                            const canShare = Boolean(loc.link || loc.address || loc.phone);
                            return (
                              <div
                                key={loc._id || `${loc.type}_${loc.displayName}`}
                                className="group flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50/80 dark:hover:bg-gray-800 transition-colors"
                              >
                                <div className="flex items-center gap-3.5 min-w-0">
                                  {renderLocationBadge(loc.type)}
                                  <div className="min-w-0">
                                    <p className="text-sm font-semibold text-[#5B21B6] dark:text-indigo-300 truncate">
                                      {loc.displayName}
                                    </p>
                                    <p className="text-xs text-slate-500 dark:text-gray-400 truncate mt-0.5">
                                      {displaySubtitle}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  {canShare && (
                                    <button
                                      type="button"
                                      onClick={() => setShareLocation(loc)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-[#5B21B6] bg-[#ebe5fc]/60 hover:bg-[#ebe5fc] dark:bg-indigo-950/50 dark:text-indigo-300 transition-colors cursor-pointer mr-1"
                                      title="Share with receptionist or patients"
                                    >
                                      <Share2 className="w-3.5 h-3.5" />
                                      <span className="hidden sm:inline">Share</span>
                                    </button>
                                  )}

                                  {canManage && (
                                    <div className="hidden sm:flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                                      <button
                                        type="button"
                                        onClick={() => handleStartEditLocation(loc)}
                                        className="p-1.5 rounded-lg text-slate-500 hover:text-[#5B21B6] hover:bg-slate-100 dark:hover:bg-gray-700 cursor-pointer"
                                        title="Edit location"
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteLocation(loc._id)}
                                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                                        title="Delete location"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  )}

                                  {canManage && (
                                    <button
                                      type="button"
                                      data-location-menu-trigger="true"
                                      onClick={(e) => handleOpenRowMenu(e, loc._id)}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-gray-700 cursor-pointer"
                                      title="Location actions"
                                    >
                                      <MoreVertical className="w-4 h-4" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {openRowMenuId &&
                          createPortal(
                            (() => {
                              const activeLoc = locations.find((l) => String(l._id) === String(openRowMenuId));
                              if (!activeLoc) return null;
                              return (
                                <div
                                  ref={rowMenuPortalRef}
                                  style={{
                                    position: 'fixed',
                                    top: `${rowMenuCoords.top}px`,
                                    left: `${rowMenuCoords.left}px`,
                                    width: '170px',
                                  }}
                                  className="bg-white dark:bg-gray-800 rounded-xl shadow-xl border border-slate-200 dark:border-gray-700 py-1.5 z-[10000]"
                                >
                                  {activeLoc.link && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenRowMenuId(null);
                                        setShareLocation(activeLoc);
                                      }}
                                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-gray-200 hover:bg-slate-50 dark:hover:bg-gray-700/60 cursor-pointer"
                                    >
                                      <Share2 className="w-3.5 h-3.5 text-[#5B21B6]" />
                                      <span>Share link</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditLocation(activeLoc)}
                                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-gray-200 hover:bg-slate-50 dark:hover:bg-gray-700/60 cursor-pointer"
                                  >
                                    <Pencil className="w-3.5 h-3.5 text-slate-500" />
                                    <span>Edit</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteLocation(activeLoc._id)}
                                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>Delete</span>
                                  </button>
                                </div>
                              );
                            })(),
                            document.body
                          )}

                        <div className="flex items-center gap-4 pt-1 flex-wrap">
                          <button
                            type="button"
                            onClick={() => {
                              resetLocationForm();
                              setStepTab('add');
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                            <span>Add location</span>
                          </button>

                          <button
                            type="button"
                            onClick={handleSaveAndContinue}
                            disabled={saving}
                            className="text-xs sm:text-sm font-semibold text-[#5B21B6] hover:text-[#4C1D95] dark:text-indigo-300 cursor-pointer"
                          >
                            {saving ? 'Saving...' : 'Save and continue'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <form onSubmit={handleSaveLocation} className="space-y-3.5 max-w-md">
                        {/* Location Type Dropdown */}
                        <div className="relative" ref={dropdownRef}>
                          <label className="block text-xs font-medium text-slate-500 dark:text-gray-400 mb-1">
                            Location type
                          </label>
                          <button
                            ref={dropdownTriggerRef}
                            type="button"
                            onClick={() => {
                              if (!locationDropdownOpen) {
                                updateDropdownPosition();
                              }
                              setLocationDropdownOpen((prev) => !prev);
                            }}
                            className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-left text-sm bg-white dark:bg-gray-900 transition-colors cursor-pointer ${
                              locationDropdownOpen
                                ? 'border-[#5B21B6] ring-2 ring-[#ebe5fc]'
                                : 'border-slate-300 dark:border-gray-600 hover:border-slate-400'
                            }`}
                          >
                            {selectedLocationMeta ? (
                              <span className="flex items-center gap-2.5 font-semibold text-slate-900 dark:text-white truncate">
                                <LocationPlatformIcon type={selectedLocationMeta.value} className="w-5 h-5 shrink-0" />
                                <span className="truncate">{selectedLocationMeta.label}</span>
                              </span>
                            ) : (
                              <span className="text-slate-400">Add physical or virtual location...</span>
                            )}
                            <ChevronDown
                              className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                                locationDropdownOpen ? 'rotate-180' : ''
                              }`}
                            />
                          </button>

                          {locationDropdownOpen &&
                            createPortal(
                              <div
                                ref={dropdownMenuRef}
                                style={{
                                  position: 'fixed',
                                  top: `${dropdownCoords.top}px`,
                                  left: `${dropdownCoords.left}px`,
                                  width: `${dropdownCoords.width}px`,
                                  maxHeight: `${dropdownCoords.maxHeight}px`,
                                }}
                                className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl border border-slate-200 dark:border-gray-700 py-2 z-[10000] overflow-y-auto"
                              >
                                {LOCATION_TYPE_OPTIONS.map((opt) => (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() => handleSelectLocationType(opt)}
                                    className="w-full flex items-center gap-3.5 px-4 py-2.5 text-left hover:bg-[#ebe5fc]/45 dark:hover:bg-indigo-950/40 transition-colors cursor-pointer"
                                  >
                                    <div className="w-7 h-7 flex items-center justify-center shrink-0">
                                      <LocationPlatformIcon type={opt.value} className="w-6 h-6" />
                                    </div>
                                    <div className="min-w-0">
                                      <p className="text-sm font-semibold text-slate-900 dark:text-white leading-tight">
                                        {opt.label}
                                      </p>
                                      <p className="text-xs text-slate-500 dark:text-gray-400 truncate mt-0.5">
                                        {opt.description}
                                      </p>
                                    </div>
                                  </button>
                                ))}
                              </div>,
                              document.body
                            )}
                        </div>

                        {/* Display Name */}
                        <div>
                          <label className="block text-xs font-medium text-slate-600 dark:text-gray-300 mb-1">
                            Display name *
                          </label>
                          <input
                            type="text"
                            value={locationName}
                            onChange={(e) => setLocationName(e.target.value)}
                            placeholder={
                              locationType === 'physical'
                                ? 'e.g. Main Clinic Branch'
                                : locationType === 'phone'
                                ? 'e.g. Clinic Reception Line'
                                : 'e.g. Google Meet Consultation'
                            }
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:border-[#5B21B6] focus:ring-2 focus:ring-[#ebe5fc]"
                          />
                        </div>

                        {/* Conditional field based on locationType */}
                        {locationType === 'physical' && (
                          <div>
                            <label className="block text-xs font-medium text-slate-600 dark:text-gray-300 mb-1">
                              Physical address *
                            </label>
                            <input
                              type="text"
                              value={locationAddress}
                              onChange={(e) => setLocationAddress(e.target.value)}
                              placeholder="Street, area, city, pin code"
                              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:border-[#5B21B6] focus:ring-2 focus:ring-[#ebe5fc]"
                            />
                          </div>
                        )}

                        {locationType === 'phone' && (
                          <div>
                            <label className="block text-xs font-medium text-slate-600 dark:text-gray-300 mb-1">
                              Phone number *
                            </label>
                            <input
                              type="tel"
                              value={locationPhone}
                              onChange={(e) => setLocationPhone(e.target.value)}
                              placeholder="e.g. +91 98765 43210"
                              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:border-[#5B21B6] focus:ring-2 focus:ring-[#ebe5fc]"
                            />
                          </div>
                        )}

                        {['google_meet', 'zoom', 'doxy', 'teams', 'other_video'].includes(locationType) && (
                          <div>
                            <label className="block text-xs font-medium text-slate-600 dark:text-gray-300 mb-1">
                              Link
                            </label>
                            <input
                              type="text"
                              value={locationLink}
                              onChange={(e) => setLocationLink(e.target.value)}
                              placeholder="https://meet.google.com/..."
                              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:border-[#5B21B6] focus:ring-2 focus:ring-[#ebe5fc]"
                            />
                            <p className="text-[11px] text-slate-400 mt-1">
                              Saved links can be shared with your receptionists and patients from Your locations.
                            </p>
                          </div>
                        )}

                        <div className="flex items-center gap-3 pt-1">
                          <button
                            type="submit"
                            disabled={saving}
                            className="px-4 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {saving ? 'Saving...' : editingLocationId ? 'Update' : 'Save'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              resetLocationForm();
                              setStepTab('list');
                            }}
                            className="text-xs sm:text-sm font-medium text-slate-500 hover:text-slate-800 dark:text-gray-400 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}

                {/* STEP 2: ADD YOUR SERVICES */}
                {activeStep === 'services' && (
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                        Add your clinic services, {firstName}
                      </h3>
                      <button
                        type="button"
                        onClick={handleSkipStep}
                        disabled={saving}
                        className="text-xs font-semibold text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
                      >
                        Skip
                      </button>
                    </div>

                    <div className="flex items-center gap-5 border-b border-slate-200 dark:border-gray-700">
                      <button
                        type="button"
                        onClick={() => {
                          resetServiceForm(true);
                          setStepTab('add');
                        }}
                        className={`pb-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                          stepTab === 'add'
                            ? 'border-[#5B21B6] text-[#5B21B6] dark:border-indigo-400 dark:text-indigo-300'
                            : 'border-transparent text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        {editingServiceId ? 'Edit service' : 'Add service'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenServiceMenuKey(null);
                          setStepTab('list');
                        }}
                        className={`pb-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
                          stepTab === 'list'
                            ? 'border-[#5B21B6] text-[#5B21B6] dark:border-indigo-400 dark:text-indigo-300'
                            : 'border-transparent text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        <span>Your services</span>
                        <span className="px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-gray-700 text-slate-700 dark:text-gray-200 text-[11px] font-bold">
                          {servicesList.length}
                        </span>
                      </button>
                    </div>

                    {stepTab === 'list' ? (
                      <div className="space-y-4">
                        {servicesList.length === 0 ? (
                          <div className="p-4 rounded-xl border border-dashed border-slate-300 text-xs text-slate-500">
                            No clinic services added yet. Click <b>+ Add service</b> to set your services, colors, and prices.
                          </div>
                        ) : (
                          <div className="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-800/70 divide-y divide-slate-200 dark:divide-gray-700 max-h-[290px] overflow-y-auto">
                            {servicesList.map((srv, idx) => {
                              const srvKey = srv._id || `${srv.name}_${idx}`;
                              const displayColor = srv.color || getDeterministicServiceColor(srv.name);
                              const boxStyle = {
                                backgroundColor: displayColor,
                                borderColor:
                                  displayColor.toUpperCase() === '#FFFFFF' ? '#CBD5E1' : 'rgba(0,0,0,0.08)',
                              };
                              return (
                                <div
                                  key={srvKey}
                                  className="group flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50/80 dark:hover:bg-gray-800 transition-colors"
                                >
                                  <div className="flex items-center gap-3.5 min-w-0">
                                    {/* Color box in front of service name (click to customize color) */}
                                    <button
                                      type="button"
                                      onClick={() => handleStartEditService(srv)}
                                      className="w-8 h-8 rounded-lg border shrink-0 flex items-center justify-center cursor-pointer hover:scale-105 transition-transform shadow-2xs"
                                      style={boxStyle}
                                      title={`Color: ${displayColor} — Click to change color`}
                                    />

                                    <div className="min-w-0">
                                      <p className="text-sm font-semibold text-[#5B21B6] dark:text-indigo-300 truncate">
                                        {srv.name}
                                      </p>
                                      <div className="flex items-center gap-2 flex-wrap mt-0.5 text-xs text-slate-500 dark:text-gray-400">
                                        <span className="font-medium text-slate-600 dark:text-gray-300">
                                          ₹{Number(srv.defaultCost || 0).toLocaleString('en-IN', {
                                            minimumFractionDigits: 2,
                                            maximumFractionDigits: 2,
                                          })}
                                        </span>
                                        {srv.description && (
                                          <>
                                            <span>•</span>
                                            <span className="truncate max-w-[180px] sm:max-w-[240px]">
                                              {srv.description}
                                            </span>
                                          </>
                                        )}
                                        <span className="px-2 py-0.5 rounded bg-emerald-100/80 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 text-[11px] font-medium">
                                          {isServiceProtected(srv)
                                            ? 'Default service'
                                            : srv.isDefaultColor
                                            ? 'Assigned color'
                                            : 'Custom color'}
                                        </span>
                                      </div>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-1 shrink-0">
                                    {/* Hover quick actions: View, Edit, Delete (Delete hidden for protected Consultation Fee) */}
                                    <div className="flex items-center gap-0.5 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                                      <button
                                        type="button"
                                        onClick={() => setViewingService(srv)}
                                        className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-gray-700 cursor-pointer"
                                        title="View service details"
                                      >
                                        <Eye className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleStartEditService(srv)}
                                        className="p-1.5 rounded-lg text-slate-500 hover:text-[#5B21B6] hover:bg-slate-100 dark:hover:bg-gray-700 cursor-pointer"
                                        title="Edit service"
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                      {!isServiceProtected(srv) && (
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteService(srv)}
                                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                                          title="Delete service"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>

                                    <button
                                      type="button"
                                      data-service-menu-trigger="true"
                                      onClick={(e) => handleOpenServiceMenu(e, srvKey)}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-gray-700 cursor-pointer"
                                      title="Service actions"
                                    >
                                      <MoreVertical className="w-4 h-4" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {openServiceMenuKey &&
                          createPortal(
                            (() => {
                              const activeSrv = servicesList.find(
                                (s, i) => (s._id || `${s.name}_${i}`) === openServiceMenuKey
                              );
                              if (!activeSrv) return null;
                              return (
                                <div
                                  ref={serviceMenuPortalRef}
                                  style={{
                                    position: 'fixed',
                                    top: `${serviceMenuCoords.top}px`,
                                    left: `${serviceMenuCoords.left}px`,
                                    width: '170px',
                                  }}
                                  className="bg-white dark:bg-gray-800 rounded-xl shadow-xl border border-slate-200 dark:border-gray-700 py-1.5 z-[10000]"
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenServiceMenuKey(null);
                                      setViewingService(activeSrv);
                                    }}
                                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-gray-200 hover:bg-slate-50 dark:hover:bg-gray-700/60 cursor-pointer"
                                  >
                                    <Eye className="w-3.5 h-3.5 text-slate-500" />
                                    <span>View</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditService(activeSrv)}
                                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-gray-200 hover:bg-slate-50 dark:hover:bg-gray-700/60 cursor-pointer"
                                  >
                                    <Pencil className="w-3.5 h-3.5 text-slate-500" />
                                    <span>Edit</span>
                                  </button>
                                  {!isServiceProtected(activeSrv) && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteService(activeSrv)}
                                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      <span>Delete</span>
                                    </button>
                                  )}
                                </div>
                              );
                            })(),
                            document.body
                          )}

                        <div className="flex items-center gap-4 pt-1 flex-wrap">
                          <button
                            type="button"
                            onClick={() => {
                              resetServiceForm(true);
                              setStepTab('add');
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                            <span>Add service</span>
                          </button>

                          <button
                            type="button"
                            onClick={handleSaveAndContinue}
                            disabled={saving}
                            className="text-xs sm:text-sm font-semibold text-[#5B21B6] hover:text-[#4C1D95] dark:text-indigo-300 cursor-pointer"
                          >
                            {saving ? 'Saving...' : 'Save and continue'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <form onSubmit={handleSaveService} className="space-y-3.5 max-w-md">
                        {isDermatologyClinic && !editingServiceId && (
                          <div className="p-3 rounded-xl bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200/70 dark:border-rose-900/40 space-y-2">
                            <p className="text-[11px] font-bold text-rose-800 dark:text-rose-300 uppercase tracking-wider">
                              Quick-Fill Standard Skin &amp; Aesthetic Services
                            </p>
                            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                              {STANDARD_DERMATOLOGY_PROCEDURES.filter(
                                (p) => !servicesList.some((s) => String(s?.name || '').trim().toLowerCase() === p.name.toLowerCase())
                              ).map((preset) => (
                                <button
                                  key={preset.name}
                                  type="button"
                                  onClick={() => {
                                    setServiceName(preset.name);
                                    setServicePrice(String(preset.defaultCost || 0));
                                    setServiceColor(preset.color || '');
                                  }}
                                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white dark:bg-gray-800 border border-rose-200 dark:border-rose-800 text-slate-700 dark:text-slate-200 hover:bg-rose-600 hover:text-white hover:border-rose-600 transition-colors cursor-pointer"
                                >
                                  + {preset.name} (₹{preset.defaultCost})
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        <div>
                          <label className="block text-xs font-medium text-slate-600 dark:text-gray-300 mb-1">
                            Service / Procedure name *
                          </label>
                          <input
                            type="text"
                            value={serviceName}
                            disabled={
                              editingServicePrevName.trim().toLowerCase() === 'consultation fee'
                            }
                            onChange={(e) => setServiceName(e.target.value)}
                            placeholder={
                              isDermatologyClinic
                                ? 'e.g. Dermatology Consultation, Chemical Peel, Laser...'
                                : 'e.g. Consultation, Procedure...'
                            }
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:border-[#5B21B6] focus:ring-2 focus:ring-[#ebe5fc] disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed"
                          />
                          {editingServicePrevName.trim().toLowerCase() === 'consultation fee' && (
                            <p className="text-[11px] text-[#5B21B6] mt-1">
                              Default service — updating price here also updates your clinic&apos;s Consultation Fee.
                            </p>
                          )}
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-600 dark:text-gray-300 mb-1">
                            Clinic Price (₹)
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={servicePrice}
                            onChange={(e) => setServicePrice(e.target.value)}
                            placeholder="e.g. 500"
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:border-[#5B21B6] focus:ring-2 focus:ring-[#ebe5fc]"
                          />
                        </div>

                        <div>
                          <button
                            type="button"
                            onClick={() => setShowCustomizeMore((prev) => !prev)}
                            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#5B21B6] hover:text-[#4C1D95] dark:text-indigo-300 cursor-pointer"
                          >
                            <span>{showCustomizeMore ? '− Customize less' : '+ Customize more'}</span>
                          </button>
                        </div>

                        {showCustomizeMore && (
                          <div className="space-y-3.5 pt-1">
                            <div>
                              <label className="block text-xs font-medium text-slate-600 dark:text-gray-300 mb-1">
                                Description
                              </label>
                              <textarea
                                rows={3}
                                value={serviceDescription}
                                onChange={(e) => setServiceDescription(e.target.value)}
                                placeholder="Write a description for this service..."
                                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:border-[#5B21B6] focus:ring-2 focus:ring-[#ebe5fc] resize-none"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-medium text-slate-600 dark:text-gray-300 mb-1.5">
                                Service Color
                              </label>
                              <ServiceColorPicker
                                value={serviceColor}
                                onChange={setServiceColor}
                              />
                              <p className="text-[11px] text-slate-400 mt-1">
                                Applied to this service only inside your organization.
                              </p>
                            </div>
                          </div>
                        )}

                        <div className="flex items-center gap-3 pt-1">
                          <button
                            type="submit"
                            disabled={saving}
                            className="px-4 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {saving ? 'Saving...' : editingServiceId ? 'Update' : 'Save'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              resetServiceForm();
                              setStepTab('list');
                            }}
                            className="text-xs sm:text-sm font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}

                {/* STEP 3: INVITE YOUR TEAM */}
                {activeStep === 'team' && (
                  <TeamOnboardingSection
                    user={user}
                    teamDoctors={teamDoctors}
                    teamReceptionists={teamReceptionists}
                    servicesList={servicesList}
                    ownerProfile={ownerProfile}
                    teamSettings={teamSettings}
                    teamPlan={teamPlan}
                    saving={saving}
                    onSkipStep={handleSkipStep}
                    onSaveAndContinue={handleSaveAndContinue}
                    onSnapshotUpdate={applyOnboardingSnapshot}
                    onRefreshTeamLists={async () => {
                      await fetchAllOnboardingData();
                      if (onDoctorsChanged) onDoctorsChanged();
                    }}
                    onOpenUpgradeModal={() => setShowTeamUpgradeModal(true)}
                  />
                )}

                {/* STEP 4: IMPORT YOUR PATIENTS */}
                {activeStep === 'patients' && (
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                        Import your patients, {firstName}
                      </h3>
                      <button
                        type="button"
                        onClick={handleSkipStep}
                        disabled={saving}
                        className="text-xs font-semibold text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
                      >
                        Skip
                      </button>
                    </div>

                    <div className="p-4 rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50/70 dark:bg-gray-900/40 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-800 dark:text-gray-200">
                          <FileSpreadsheet className="w-4 h-4 text-[#5B21B6]" />
                          <span>
                            Existing patients in clinic:{' '}
                            <b className="text-[#5B21B6] dark:text-indigo-300">{counts.patients}</b>
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={handleDownloadImportTemplate}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 text-[#5B21B6]" />
                          <span>Download Excel Template</span>
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept=".xlsx,.xls,.csv"
                          onChange={(e) => setImportFile(e.target.files?.[0] || null)}
                          className="text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-300 file:text-xs file:font-semibold file:bg-white file:text-slate-700 hover:file:bg-slate-50 cursor-pointer"
                        />
                        {importFile && (
                          <button
                            type="button"
                            onClick={handleImportPatientsUpload}
                            disabled={importing}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                          >
                            {importing ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Upload className="w-3.5 h-3.5" />
                            )}
                            <span>{importing ? 'Importing...' : 'Upload & Import'}</span>
                          </button>
                        )}
                      </div>

                      {importResult && (
                        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>
                            Imported: {importResult.imported ?? importResult.successCount ?? 0}
                            {importResult.skipped !== undefined ? ` • Skipped: ${importResult.skipped}` : ''}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-4 pt-1 flex-wrap">
                      <button
                        type="button"
                        onClick={handleSaveAndContinue}
                        disabled={saving}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors cursor-pointer"
                      >
                        <Check className="w-4 h-4" />
                        <span>{saving ? 'Saving...' : 'Save and continue'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Right Column: Need a hand? */}
        <div className="lg:col-span-3 space-y-2.5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white px-0.5">
            Need a hand?
          </h3>

          <button
            type="button"
            onClick={() => handleOpenSupportModal('call')}
            className="w-full flex items-center gap-3 p-3.5 rounded-2xl border border-slate-200/90 dark:border-gray-700 bg-white dark:bg-gray-800 hover:border-[#5B21B6]/50 hover:shadow-sm transition-all text-left cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-[#ebe5fc] text-[#5B21B6] flex items-center justify-center shrink-0">
              <Headphones className="w-4 h-4" />
            </div>
            <span className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-white">
              Schedule setup call
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenSupportModal('chat')}
            className="w-full flex items-center gap-3 p-3.5 rounded-2xl border border-slate-200/90 dark:border-gray-700 bg-white dark:bg-gray-800 hover:border-[#5B21B6]/50 hover:shadow-sm transition-all text-left cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <MessageSquare className="w-4 h-4" />
            </div>
            <span className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-white">
              Chat with our team
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenSupportModal('basics')}
            className="w-full flex items-center gap-3 p-3.5 rounded-2xl border border-slate-200/90 dark:border-gray-700 bg-white dark:bg-gray-800 hover:border-[#5B21B6]/50 hover:shadow-sm transition-all text-left cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-[#ebe5fc] text-[#5B21B6] flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4" />
            </div>
            <span className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-white">
              Learn the basics
            </span>
          </button>

          {recentSupportRequests.length > 0 && (
            <div className="mt-2 p-3 rounded-2xl border border-slate-200/90 dark:border-gray-700 bg-white dark:bg-gray-800 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-gray-400">
                Recent Requests ({recentSupportRequests.length})
              </p>
              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-0.5">
                {recentSupportRequests.slice(0, 3).map((reqItem) => {
                  const statusColor =
                    reqItem.status === 'resolved' || reqItem.status === 'replied'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : reqItem.status === 'scheduled'
                      ? 'bg-[#ebe5fc] text-[#5B21B6] border-purple-200'
                      : reqItem.status === 'read'
                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                      : 'bg-blue-50 text-blue-700 border-blue-200';
                  return (
                    <div
                      key={reqItem._id}
                      className="p-2 rounded-xl bg-slate-50 dark:bg-gray-900/50 border border-slate-100 dark:border-gray-700 text-[11px] space-y-1"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-semibold text-slate-700 dark:text-gray-200 truncate">
                          {reqItem.requestType === 'setup_call' ? 'Setup Call' : 'Team Chat'}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase border ${statusColor}`}
                        >
                          {reqItem.status}
                        </span>
                      </div>
                      {reqItem.repliedMessage && (
                        <p className="text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30 rounded-lg px-2 py-1 leading-snug">
                          Reply: {reqItem.repliedMessage}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Quick Support / Contact / Basics Modal */}
      {supportModalMode && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-gray-800 border border-slate-200 dark:border-gray-700 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-gray-700 bg-[#ebe5fc]/45 dark:bg-indigo-950/30">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-[#5B21B6] text-white flex items-center justify-center">
                  {supportModalMode === 'call' ? (
                    <Headphones className="w-4 h-4" />
                  ) : supportModalMode === 'chat' ? (
                    <MessageSquare className="w-4 h-4" />
                  ) : (
                    <BookOpen className="w-4 h-4" />
                  )}
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    {supportModalMode === 'call'
                      ? 'Schedule a Setup Call'
                      : supportModalMode === 'chat'
                      ? 'Chat with Our Team'
                      : 'Learn the Oviaan Basics'}
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-gray-400">
                    {supportModalMode === 'basics'
                      ? 'Quick overview to run your clinic smoothly'
                      : 'We usually respond quickly during business hours'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSupportModalMode(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-white/70 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {supportModalMode === 'basics' ? (
              <div className="p-5 space-y-3 text-xs sm:text-sm text-slate-600 dark:text-gray-300">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-gray-900/50 border border-slate-200 dark:border-gray-700 flex items-start gap-2.5">
                  <CalendarIcon className="w-4 h-4 text-[#5B21B6] mt-0.5 shrink-0" />
                  <div>
                    <p className="font-bold text-slate-800 dark:text-white">1. Appointments & Calendar</p>
                    <p className="text-xs mt-0.5">Book appointments, manage OPD queue, and sync with Google Calendar.</p>
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-gray-900/50 border border-slate-200 dark:border-gray-700 flex items-start gap-2.5">
                  <Sparkles className="w-4 h-4 text-[#5B21B6] mt-0.5 shrink-0" />
                  <div>
                    <p className="font-bold text-slate-800 dark:text-white">2. Dental Chart, Quotations & Billing</p>
                    <p className="text-xs mt-0.5">Plan tooth treatments, create estimates with units, and generate bills or prescriptions.</p>
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-gray-900/50 border border-slate-200 dark:border-gray-700 flex items-start gap-2.5">
                  <Users className="w-4 h-4 text-[#5B21B6] mt-0.5 shrink-0" />
                  <div>
                    <p className="font-bold text-slate-800 dark:text-white">3. Team & Patient Engagement</p>
                    <p className="text-xs mt-0.5">Share doctor booking links, add staff, and send WhatsApp reminders.</p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => handleOpenSupportModal('chat')}
                    className="text-xs font-semibold text-[#5B21B6] hover:underline cursor-pointer"
                  >
                    Still have questions? Chat with our team
                  </button>
                  <button
                    type="button"
                    onClick={() => setSupportModalMode(null)}
                    className="px-4 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold cursor-pointer"
                  >
                    Got it
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitSupport} className="p-5 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-gray-300 mb-1">
                      Your name *
                    </label>
                    <input
                      type="text"
                      value={supportName}
                      onChange={(e) => setSupportName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs sm:text-sm outline-none focus:border-[#5B21B6]"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-gray-300 mb-1">
                      Phone / WhatsApp
                    </label>
                    <input
                      type="tel"
                      value={supportPhone}
                      onChange={(e) => setSupportPhone(e.target.value)}
                      placeholder="10-digit number"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs sm:text-sm outline-none focus:border-[#5B21B6]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-gray-300 mb-1">
                    Email *
                  </label>
                  <input
                    type="email"
                    value={supportEmail}
                    onChange={(e) => setSupportEmail(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs sm:text-sm outline-none focus:border-[#5B21B6]"
                    required
                  />
                </div>

                {supportModalMode === 'call' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-gray-300 mb-1">
                        Preferred date
                      </label>
                      <DateInput
                        value={supportPreferredDate}
                        onChange={(e) => setSupportPreferredDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs sm:text-sm outline-none focus:border-[#5B21B6]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-gray-300 mb-1">
                        Preferred time slot
                      </label>
                      <select
                        value={supportPreferredSlot}
                        onChange={(e) => setSupportPreferredSlot(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs sm:text-sm outline-none focus:border-[#5B21B6]"
                      >
                        <option value="Morning (10 AM - 1 PM)">Morning (10 AM - 1 PM)</option>
                        <option value="Afternoon (1 PM - 4 PM)">Afternoon (1 PM - 4 PM)</option>
                        <option value="Evening (4 PM - 7 PM)">Evening (4 PM - 7 PM)</option>
                      </select>
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-gray-300 mb-1">
                    Message *
                  </label>
                  <textarea
                    rows={3}
                    value={supportMessage}
                    onChange={(e) => setSupportMessage(e.target.value)}
                    placeholder="Tell us how we can help set up your clinic..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-xs sm:text-sm outline-none focus:border-[#5B21B6] resize-none"
                    required
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setSupportModalMode(null)}
                    className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={supportSending}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    {supportSending ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>{supportSending ? 'Sending...' : 'Send Request'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* View Service Details Modal */}
      {viewingService && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setViewingService(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-gray-800 border border-slate-200 dark:border-gray-700 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-gray-700">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-9 h-9 rounded-xl border shrink-0 flex items-center justify-center ${
                    viewingService.color
                      ? ''
                      : 'bg-slate-100 dark:bg-gray-700 border-slate-200 dark:border-gray-600'
                  }`}
                  style={
                    viewingService.color
                      ? {
                          backgroundColor: viewingService.color,
                          borderColor:
                            viewingService.color.toUpperCase() === '#FFFFFF'
                              ? '#CBD5E1'
                              : 'rgba(0,0,0,0.1)',
                        }
                      : undefined
                  }
                />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-[#5B21B6] dark:text-indigo-300 truncate">
                    {viewingService.name}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-gray-400">
                    ₹{Number(viewingService.defaultCost || 0).toLocaleString('en-IN', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingService(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-gray-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <p className="text-xs font-semibold text-slate-500 dark:text-gray-400 mb-1">
                  Description
                </p>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-gray-900/50 border border-slate-200 dark:border-gray-700 text-xs sm:text-sm text-slate-700 dark:text-gray-200 whitespace-pre-wrap">
                  {viewingService.description || 'No description added for this service.'}
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-gray-300">
                <span className="font-medium">Organization Service Color:</span>
                {viewingService.color ? (
                  <span className="inline-flex items-center gap-2 font-mono font-semibold">
                    <span
                      className="w-4 h-4 rounded border border-black/15"
                      style={{ backgroundColor: viewingService.color }}
                    />
                    {viewingService.color.toUpperCase()}
                  </span>
                ) : (
                  <span className="text-slate-400">Default (Normal)</span>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-gray-700">
                {!isServiceProtected(viewingService) && (
                  <button
                    type="button"
                    onClick={() => handleDeleteService(viewingService)}
                    className="px-3 py-2 rounded-xl bg-rose-50 text-rose-600 hover:bg-rose-100 text-xs font-semibold cursor-pointer"
                  >
                    Delete
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleStartEditService(viewingService)}
                  className="px-4 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold cursor-pointer"
                >
                  Edit Service
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Share Location / Meeting Link Modal */}
      {shareLocation && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setShareLocation(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-gray-800 border border-slate-200 dark:border-gray-700 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-gray-700">
              <div className="flex items-center gap-3 min-w-0">
                {renderLocationBadge(shareLocation.type)}
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    Share {shareLocation.displayName}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-gray-400">
                    Share with your receptionists or patients
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShareLocation(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-gray-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(() => {
              const shareTargetValue = shareLocation.link || shareLocation.address || shareLocation.phone || '';
              const normalizedUrl =
                shareLocation.link && !shareLocation.link.startsWith('http')
                  ? `https://${shareLocation.link}`
                  : shareTargetValue;
              const clinicTitle = user?.organizationName || user?.clinicName || 'our clinic';
              const shareMessage = shareLocation.link
                ? `Join ${shareLocation.displayName} (${clinicTitle}): ${normalizedUrl}`
                : `${shareLocation.displayName} (${clinicTitle}): ${shareTargetValue}`;
              const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareMessage)}`;
              const mailtoUrl = `mailto:?subject=${encodeURIComponent(
                `${shareLocation.displayName} - ${clinicTitle}`
              )}&body=${encodeURIComponent(shareMessage)}`;

              return (
                <div className="p-5 space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-500 dark:text-gray-400 mb-1.5">
                      {shareLocation.link ? 'Meeting link' : 'Location details'}
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={shareTargetValue}
                        className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-slate-50 dark:bg-gray-900 text-xs text-slate-700 dark:text-gray-200 outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleCopyLocationLink(shareTargetValue, shareLocation.link ? 'Meeting link' : 'Location')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold cursor-pointer shrink-0"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </button>
                    </div>
                  </div>

                  {/* Quick Share with Patients / General */}
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-slate-700 dark:text-gray-200">
                      Share with patients or anyone
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      <a
                        href={whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold transition-colors"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>WhatsApp</span>
                      </a>
                      <a
                        href={mailtoUrl}
                        className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors"
                      >
                        <Mail className="w-3.5 h-3.5 text-[#5B21B6]" />
                        <span>Email</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => handleCopyLocationLink(shareMessage, 'Invite message')}
                        className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#ebe5fc] bg-[#ebe5fc]/60 hover:bg-[#ebe5fc] text-[#5B21B6] text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Invite</span>
                      </button>
                    </div>
                  </div>

                  {/* Share with Clinic Receptionists */}
                  <div className="space-y-2 pt-1 border-t border-slate-100 dark:border-gray-700">
                    <p className="text-xs font-semibold text-slate-700 dark:text-gray-200">
                      Share with receptionist
                    </p>
                    {teamReceptionists.length > 0 ? (
                      <div className="space-y-1.5 max-h-36 overflow-y-auto">
                        {teamReceptionists.map((rec) => {
                          const rawPhone = String(rec.phone || rec.mobile || '').replace(/\D/g, '');
                          const waPhone = rawPhone.length === 10 ? `91${rawPhone}` : rawPhone;
                          const recWaUrl = waPhone
                            ? `https://wa.me/${waPhone}?text=${encodeURIComponent(
                                `Hi ${rec.name || 'Team'}, please share this consultation link with patients when scheduling:\n${shareMessage}`
                              )}`
                            : null;
                          const recMailUrl = rec.email
                            ? `mailto:${rec.email}?subject=${encodeURIComponent(
                                `${shareLocation.displayName} Link - ${clinicTitle}`
                              )}&body=${encodeURIComponent(
                                `Hi ${rec.name || 'Team'},\n\nPlease use this consultation link for patient bookings:\n${shareMessage}`
                              )}`
                            : null;
                          return (
                            <div
                              key={rec._id || rec.email || rec.name}
                              className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50/70 dark:bg-gray-900/40"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-slate-800 dark:text-white truncate">
                                  {rec.name || 'Receptionist'}
                                </p>
                                <p className="text-[11px] text-slate-400 truncate">
                                  {rec.phone || rec.mobile || rec.email || 'Receptionist'}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {recWaUrl && (
                                  <a
                                    href={recWaUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-[11px] font-semibold"
                                  >
                                    WhatsApp
                                  </a>
                                )}
                                {recMailUrl && (
                                  <a
                                    href={recMailUrl}
                                    className="px-2 py-1 rounded-lg bg-[#ebe5fc]/70 text-[#5B21B6] hover:bg-[#ebe5fc] text-[11px] font-semibold"
                                  >
                                    Email
                                  </a>
                                )}
                                {!recWaUrl && !recMailUrl && (
                                  <button
                                    type="button"
                                    onClick={() => handleCopyLocationLink(shareMessage, 'Link')}
                                    className="px-2 py-1 rounded-lg bg-slate-200/80 text-slate-700 text-[11px] font-semibold cursor-pointer"
                                  >
                                    Copy
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-gray-900/40 border border-slate-200 dark:border-gray-700">
                        <span className="text-xs text-slate-500 dark:text-gray-400">
                          No receptionist added yet — copy link to share anytime.
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyLocationLink(shareMessage, 'Message')}
                          className="text-xs font-semibold text-[#5B21B6] hover:underline cursor-pointer shrink-0"
                        >
                          Copy
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Upgrade Plan Modal for Adding Team Members */}
      {showTeamUpgradeModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setShowTeamUpgradeModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-gray-800 border border-slate-200 dark:border-gray-700 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-gray-700 bg-gradient-to-r from-[#ebe5fc]/70 to-white dark:from-indigo-950/40 dark:to-gray-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#5B21B6] text-white flex items-center justify-center shrink-0 shadow-sm">
                  <Crown className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {teamPlan?.hasPlan ? 'Team Limit Reached — Upgrade Plan' : 'Upgrade Plan Required'}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-gray-400">
                    {teamPlan?.hasPlan
                      ? `Current: ${teamPlan.planLabel} (${teamPlan.doctorsCount ?? 0}/${
                          teamPlan.doctorLimit === -1 ? '∞' : teamPlan.doctorLimit
                        } Doctors • ${teamPlan.receptionistsCount ?? 0}/${
                          teamPlan.receptionistLimit === -1 ? '∞' : teamPlan.receptionistLimit
                        } Receptionists)`
                      : 'Trial expired or no active plan'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowTeamUpgradeModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-gray-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs sm:text-sm text-slate-600 dark:text-gray-300 leading-relaxed">
                {teamPlan?.hasPlan
                  ? teamPlan.upgradeMessage ||
                    `Your clinic has used all Doctor and Receptionist slots included in your ${teamPlan.planLabel}. Upgrade your plan to add more staff.`
                  : 'Your organization does not have an active subscription plan or your trial has ended. Choose a plan to continue adding doctors and receptionists to your team.'}
              </p>

              <div className="grid grid-cols-3 gap-2">
                <div
                  className={`p-2.5 rounded-xl border text-center ${
                    teamPlan?.hasPlan && teamPlan.planKey === 'basic'
                      ? 'border-[#5B21B6] bg-[#ebe5fc]/40'
                      : 'border-slate-200 dark:border-gray-700 bg-slate-50/70 dark:bg-gray-900/40'
                  }`}
                >
                  <p className="text-xs font-bold text-slate-900 dark:text-white">Basic</p>
                  <p className="text-[11px] font-semibold text-[#5B21B6] dark:text-indigo-300 mt-0.5">
                    1 Dr + 1 Rec
                  </p>
                </div>
                <div
                  className={`p-2.5 rounded-xl border text-center ${
                    teamPlan?.hasPlan && teamPlan.planKey === 'pro'
                      ? 'border-[#5B21B6] bg-[#ebe5fc]/40'
                      : 'border-slate-200 dark:border-gray-700 bg-slate-50/70 dark:bg-gray-900/40'
                  }`}
                >
                  <p className="text-xs font-bold text-slate-900 dark:text-white">Standard</p>
                  <p className="text-[11px] font-semibold text-[#5B21B6] dark:text-indigo-300 mt-0.5">
                    3 Dr + 3 Rec
                  </p>
                </div>
                <div className="p-2.5 rounded-xl border border-amber-200 dark:border-amber-800/50 bg-amber-50/60 dark:bg-amber-950/20 text-center">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">Premium</p>
                  <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 mt-0.5">
                    Unlimited
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setShowTeamUpgradeModal(false)}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-gray-600 text-xs font-semibold text-slate-600 dark:text-gray-300 hover:bg-slate-50 dark:hover:bg-gray-700 cursor-pointer"
                >
                  Maybe later
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowTeamUpgradeModal(false);
                    navigate('/organization/subscription');
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors cursor-pointer"
                >
                  <Crown className="w-4 h-4" />
                  <span>Upgrade Plan</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default PracticeOnboardingSection;
