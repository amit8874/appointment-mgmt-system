import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Rocket,
  RefreshCw,
  Power,
  Loader2,
  Calendar as CalendarIcon,
  ShieldCheck,
  ArrowRight,
  Copy,
  Check,
  ExternalLink,
  X,
  Link2,
  Share2,
  Sparkles,
  Video,
  Mic,
  Smile,
  Monitor,
  Settings,
  Bell,
  Camera,
  Trash2,
  Upload,
  Image as ImageIcon,
  UserCircle,
  AlertCircle,
} from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'react-toastify';
import { googleCalendarApi, centralDoctorApi, commonApi, blogApi, getServerUrl } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import {
  isOviaanAiActivated,
  setOviaanAiActivated,
  OVIAAN_ACTIVATION_EVENT,
} from '../../utils/oviaanAssistantState';
import { isNativePlatform } from '../../utils/mobileExport';
import PracticeOnboardingSection from './PracticeOnboardingSection.jsx';

const getImageUrl = (path) => {
  if (!path) return '';
  if (path.startsWith('data:') || path.startsWith('http://') || path.startsWith('https://')) return path;
  const serverUrl = getServerUrl();
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${serverUrl}${cleanPath}`;
};

const isCustomDoctorPhoto = (doctor) => {
  const raw = (doctor?.photo || doctor?.profilePhoto || '').trim();
  if (!raw) return false;
  if (
    raw.includes('photo-1612349317150-e413f6a5b16d') ||
    raw.includes('photo-1559839734-2b71ea197ec2') ||
    raw.includes('male_doctor') ||
    raw.includes('female_doctor')
  ) {
    return false;
  }
  return true;
};

const buildDoctorSlug = (doctor) => {
  if (!doctor) return '';
  if (doctor.name) {
    const slug = doctor.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)+/g, '');
    if (slug) return slug;
  }
  return doctor.doctorId || doctor._id || '';
};

const COMING_SOON_FEATURES = {
  video: {
    Icon: Video,
    title: 'Start video calls',
    subtitle: 'Telehealth Consultations',
    heading: 'Launching This Feature Soon!',
    highlight: 'Tighten your seat belt — we will notify you when we update this feature.',
    description:
      'We are putting the finishing touches on secure HD telehealth video sessions inside Oviaan. Stay tuned!',
    buttonLabel: 'Got it, Keep Me Posted',
  },
};

const ComingSoonFeatureModal = ({ feature, onClose }) => {
  if (!feature) return null;
  const HeaderIcon = feature.Icon;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="coming-soon-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-gray-800 w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 dark:border-gray-700 overflow-hidden"
      >
        <div className="px-6 py-4 bg-[#110a3b] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center">
              <HeaderIcon className="w-4 h-4 text-purple-200" />
            </div>
            <div>
              <h3 id="coming-soon-modal-title" className="text-base font-bold">
                {feature.title}
              </h3>
              <p className="text-[11px] text-slate-300">{feature.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 text-center space-y-3">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#ebe5fc] dark:bg-indigo-950/50 text-[#5B21B6] dark:text-indigo-300 flex items-center justify-center shadow-xs">
            <Rocket className="w-7 h-7" />
          </div>
          <h4 className="text-lg font-extrabold text-slate-900 dark:text-white">
            {feature.heading}
          </h4>
          <p className="text-sm font-semibold text-[#5B21B6] dark:text-indigo-300">
            {feature.highlight}
          </p>
          <p className="text-xs text-slate-500 dark:text-gray-400 leading-relaxed">
            {feature.description}
          </p>
        </div>

        <div className="px-6 py-3.5 bg-slate-50 dark:bg-gray-900/50 border-t border-slate-200 dark:border-gray-700 flex items-center justify-center">
          <button
            type="button"
            onClick={onClose}
            className="px-6 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs sm:text-sm font-bold shadow-sm transition-colors cursor-pointer inline-flex items-center gap-1.5"
          >
            <Bell className="w-4 h-4" />
            <span>{feature.buttonLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

const GetStartedPanel = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [gcalStatus, setGcalStatus] = useState({
    loading: true,
    configured: true,
    canManage: false,
    connected: false,
    googleEmail: '',
    syncEnabled: true,
    lastSyncedAt: null,
    lastSyncCount: 0,
    lastSyncError: '',
  });
  const [actionLoading, setActionLoading] = useState(false);
  const [getStartedStories, setGetStartedStories] = useState([]);

  const fetchGetStartedStories = useCallback(async () => {
    try {
      const data = await blogApi.getPublic({ getStarted: 'true', limit: 12 });
      if (Array.isArray(data?.blogs)) {
        setGetStartedStories(data.blogs);
      }
    } catch {
      // Non-blocking story card fetch
    }
  }, []);

  // Share Your Booking Link state
  const [clinicDoctors, setClinicDoctors] = useState([]);
  const [doctorsLoading, setDoctorsLoading] = useState(false);
  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [showBookingLinkModal, setShowBookingLinkModal] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Oviaan AI & Coming Soon modal states
  const [oviaanAiActivated, setOviaanAiActivatedState] = useState(() => isOviaanAiActivated(user));
  const [showOviaanAiModal, setShowOviaanAiModal] = useState(false);
  const [comingSoonFeature, setComingSoonFeature] = useState(null);

  useEffect(() => {
    const syncAiState = () => {
      setOviaanAiActivatedState(isOviaanAiActivated(user));
    };
    syncAiState();
    window.addEventListener(OVIAAN_ACTIVATION_EVENT, syncAiState);
    window.addEventListener('storage', syncAiState);
    return () => {
      window.removeEventListener(OVIAAN_ACTIVATION_EVENT, syncAiState);
      window.removeEventListener('storage', syncAiState);
    };
  }, [user]);

  // Doctor Public Profile Image state
  const [showDoctorPhotoModal, setShowDoctorPhotoModal] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoDeleting, setPhotoDeleting] = useState(false);
  const [photoError, setPhotoError] = useState('');

  const handleToggleOviaanAi = (enable) => {
    const next = setOviaanAiActivated(user, enable);
    setOviaanAiActivatedState(next);
    setShowOviaanAiModal(false);
    if (next) {
      toast.success('Oviaan AI activated! Your draggable assistant is now live.');
    } else {
      toast.info('Oviaan AI deactivated. You can reactivate it anytime from Get Started.');
    }
  };

  const fetchDoctors = useCallback(async () => {
    try {
      setDoctorsLoading(true);
      const res = await centralDoctorApi.getAll();
      const list = Array.isArray(res) ? res : Array.isArray(res?.doctors) ? res.doctors : [];
      setClinicDoctors(list);

      if (list.length > 0) {
        setSelectedDoctorId((prev) => {
          if (prev && list.some((d) => String(d._id) === String(prev))) return prev;
          const userEmail = (user?.email || '').toLowerCase();
          const userName = (user?.name || '').toLowerCase();
          const matched = list.find(
            (d) =>
              (user?._id && String(d.userId) === String(user._id)) ||
              (userEmail && d.email && d.email.toLowerCase() === userEmail) ||
              (userName && d.name && d.name.toLowerCase() === userName)
          );
          return (matched || list[0])._id;
        });
      }
    } catch {
      // Keep current list on transient failure
    } finally {
      setDoctorsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    const onDoctorsUpdated = (e) => {
      if (e?.detail?.source === 'getStarted') return;
      fetchDoctors();
    };
    window.addEventListener('doctors-updated', onDoctorsUpdated);
    return () => window.removeEventListener('doctors-updated', onDoctorsUpdated);
  }, [fetchDoctors]);

  const fetchStatus = useCallback(async () => {
    try {
      const data = await googleCalendarApi.getStatus();
      setGcalStatus({
        loading: false,
        configured: data.configured !== false,
        canManage: Boolean(data.canManage),
        connected: Boolean(data.connected),
        googleEmail: data.googleEmail || '',
        syncEnabled: data.syncEnabled !== false,
        lastSyncedAt: data.lastSyncedAt || null,
        lastSyncCount: data.lastSyncCount || 0,
        lastSyncError: data.lastSyncError || '',
      });
    } catch {
      setGcalStatus((prev) => ({ ...prev, loading: false, canManage: false }));
    }
  }, []);

  useEffect(() => {
    fetchStatus();
    fetchDoctors();
    fetchGetStartedStories();

    const params = new URLSearchParams(window.location.search);
    const gcalResult = params.get('gcal');
    if (gcalResult) {
      const synced = Number(params.get('synced') || 0);
      if (gcalResult === 'connected') {
        toast.success(
          synced > 0
            ? `Google Calendar connected! Synced ${synced} upcoming appointment${synced === 1 ? '' : 's'}.`
            : 'Google Calendar connected successfully!'
        );
      } else if (gcalResult === 'denied') {
        toast.info('Google Calendar authorization was cancelled.');
      } else {
        toast.error('Failed to connect Google Calendar. Please try again.');
      }

      params.delete('gcal');
      params.delete('synced');
      const remaining = params.toString();
      const nextUrl = `${window.location.pathname}${remaining ? `?${remaining}` : ''}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, [fetchStatus, fetchDoctors, fetchGetStartedStories]);

  useEffect(() => {
    const onGcalUpdated = () => fetchStatus();
    window.addEventListener('oviaan:gcal-updated', onGcalUpdated);
    return () => window.removeEventListener('oviaan:gcal-updated', onGcalUpdated);
  }, [fetchStatus]);

  const activeDoctor =
    clinicDoctors.find((d) => String(d._id) === String(selectedDoctorId)) || clinicDoctors[0] || null;
  const activeDoctorSlug = buildDoctorSlug(activeDoctor);
  const publicBookingUrl = activeDoctorSlug
    ? `${window.location.origin}/doctor/${activeDoctorSlug}`
    : '';
  const activeDoctorHasCustomPhoto = isCustomDoctorPhoto(activeDoctor);
  const activeDoctorPhotoUrl = activeDoctorHasCustomPhoto
    ? getImageUrl(activeDoctor.photo || activeDoctor.profilePhoto)
    : '';

  const handleOpenBookingModal = () => {
    setCopiedLink(false);
    setShowBookingLinkModal(true);
    fetchDoctors();
  };

  const handleOpenDoctorPhotoModal = () => {
    setPhotoError('');
    setShowDoctorPhotoModal(true);
    fetchDoctors();
  };

  const handleDoctorPhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = '';
    if (!file || !activeDoctor) return;

    setPhotoError('');
    const MAX_SIZE = 2 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
      setPhotoError('Image size must be less than 2MB. Please choose a smaller image.');
      return;
    }

    setPhotoUploading(true);
    try {
      const formDataUpload = new FormData();
      formDataUpload.append('image', file);
      const uploadRes = await commonApi.uploadImage(formDataUpload);
      if (!uploadRes?.imageUrl) {
        setPhotoError('Failed to upload image. Please try again.');
        return;
      }

      const targetId = activeDoctor._id || activeDoctor.id || activeDoctor.doctorId;
      const updatedDoctor = await centralDoctorApi.update(targetId, { photo: uploadRes.imageUrl });

      setClinicDoctors((prev) =>
        prev.map((doc) =>
          String(doc._id || doc.id) === String(activeDoctor._id || activeDoctor.id)
            ? { ...doc, ...(updatedDoctor || {}), photo: updatedDoctor?.photo || uploadRes.imageUrl }
            : doc
        )
      );
      window.dispatchEvent(new CustomEvent('doctors-updated', { detail: { source: 'getStarted' } }));
      toast.success('Doctor photo saved! It is now visible on Doctor Profile & Public Profile.');
    } catch (err) {
      setPhotoError(err?.response?.data?.message || 'Failed to save doctor photo. Please try again.');
    } finally {
      setPhotoUploading(false);
    }
  };

  const handleDeleteDoctorPhoto = async () => {
    if (!activeDoctor) return;
    setPhotoError('');
    setPhotoDeleting(true);
    try {
      const targetId = activeDoctor._id || activeDoctor.id || activeDoctor.doctorId;
      const updatedDoctor = await centralDoctorApi.update(targetId, { photo: '' });

      setClinicDoctors((prev) =>
        prev.map((doc) =>
          String(doc._id || doc.id) === String(activeDoctor._id || activeDoctor.id)
            ? { ...doc, ...(updatedDoctor || {}), photo: '', profilePhoto: '' }
            : doc
        )
      );
      window.dispatchEvent(new CustomEvent('doctors-updated', { detail: { source: 'getStarted' } }));
      toast.info('Doctor profile photo removed.');
    } catch (err) {
      setPhotoError(err?.response?.data?.message || 'Failed to remove doctor photo. Please try again.');
    } finally {
      setPhotoDeleting(false);
    }
  };

  const handleCopyBookingLink = async () => {
    if (!publicBookingUrl) return;
    try {
      await navigator.clipboard.writeText(publicBookingUrl);
      setCopiedLink(true);
      toast.success('Doctor public booking link copied!');
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      toast.error('Unable to copy link. Please copy it manually.');
    }
  };

  const handleConnect = async () => {
    try {
      setActionLoading(true);
      const data = await googleCalendarApi.getAuthUrl('Get Started');
      if (data?.url) {
        window.location.href = data.url;
      } else {
        toast.error('Could not generate Google authorization URL.');
      }
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Unable to connect Google Calendar.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleToggleSync = async () => {
    try {
      setActionLoading(true);
      const nextState = !gcalStatus.syncEnabled;
      await googleCalendarApi.toggleSync(nextState);
      setGcalStatus((prev) => ({ ...prev, syncEnabled: nextState }));
      toast.success(nextState ? 'Google Calendar auto-sync enabled.' : 'Google Calendar auto-sync paused.');
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Failed to update sync setting.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleSyncUpcoming = async () => {
    try {
      setActionLoading(true);
      const res = await googleCalendarApi.syncUpcoming();
      toast.success(res?.message || 'Upcoming appointments synced to Google Calendar.');
      await fetchStatus();
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Failed to sync upcoming appointments.');
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="min-h-full w-full bg-[#faf8f5] dark:bg-gray-900 p-4 sm:p-6 pb-24 md:pb-8">

      <div className="w-full space-y-6">
        {/* Page Header (matches Image 2 "Get Started With Oviaan") */}
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-100 dark:border-indigo-800 flex items-center justify-center shrink-0">
            <Rocket className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Get Started With Oviaan
          </h1>
        </div>

        {/* Top Setup Your Practice 4-Step Wizard + Need a hand? */}
        <PracticeOnboardingSection onDoctorsChanged={fetchDoctors} />

        {/* Section Heading + 3-column grid sizing (only Google Calendar card for now) */}
        <div className="pt-1">
          <h2 className="text-sm font-semibold text-slate-700 dark:text-gray-300 mb-3">
            Recommended for your practice
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {gcalStatus.loading ? (
              <div className="rounded-2xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-6 flex items-center gap-3 text-sm text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                <span>Loading calendar integration status...</span>
              </div>
            ) : gcalStatus.canManage ? (
              /* Sync your calendar Card (Google Calendar integration) */
              <div
                role={!gcalStatus.connected ? 'button' : undefined}
                tabIndex={!gcalStatus.connected ? 0 : undefined}
                onClick={!gcalStatus.connected && !actionLoading ? handleConnect : undefined}
                onKeyDown={
                  !gcalStatus.connected
                    ? (e) => {
                        if ((e.key === 'Enter' || e.key === ' ') && !actionLoading) {
                          e.preventDefault();
                          handleConnect();
                        }
                      }
                    : undefined
                }
                className={`rounded-2xl border border-slate-200/90 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-sm overflow-hidden flex flex-col sm:flex-row min-h-[168px] transition-all ${
                  !gcalStatus.connected
                    ? 'cursor-pointer hover:border-indigo-300 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-indigo-400'
                    : ''
                }`}
              >
                {/* Left Soft Purple Visual Panel */}
                <div className="sm:w-36 bg-[#ebe5fc] dark:bg-indigo-950/40 p-4 flex items-center justify-center shrink-0">
                <div className="bg-white dark:bg-gray-800 rounded-xl border border-indigo-100/80 dark:border-gray-700 shadow-sm px-4 py-3.5 flex items-center gap-2.5">
                  {/* Google G Icon */}
                  <svg className="w-6 h-6 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                    />
                  </svg>

                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />

                  {/* Calendar Icon Box */}
                  <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-gray-700 flex items-center justify-center shrink-0">
                    <CalendarIcon className="w-4 h-4 text-slate-600 dark:text-gray-300" />
                  </div>
                </div>
              </div>

              {/* Right Content Panel */}
              <div className="flex-1 p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Sync your calendar
                    </h3>
                    {gcalStatus.connected && (
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                          gcalStatus.syncEnabled
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            gcalStatus.syncEnabled ? 'bg-emerald-500' : 'bg-amber-500'
                          }`}
                        />
                        {gcalStatus.syncEnabled ? 'Connected' : 'Paused'}
                      </span>
                    )}
                  </div>

                  {!gcalStatus.connected ? (
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-gray-300 mt-1.5 leading-relaxed">
                      Connect Google Calendar so your clinic appointments stay synced automatically for faster updates.
                    </p>
                  ) : (
                    <div className="mt-1.5 space-y-1">
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-gray-300 leading-relaxed">
                        Connected to{' '}
                        <span className="font-semibold text-slate-800 dark:text-white">
                          {gcalStatus.googleEmail || 'your Google account'}
                        </span>
                        . Appointments sync with Google Calendar and your Google events appear in Calendar View.
                      </p>
                      {gcalStatus.lastSyncedAt && (
                        <p className="text-[11px] text-slate-400">
                          Last synced {format(new Date(gcalStatus.lastSyncedAt), 'dd/MM/yyyy • h:mm a')}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Action Row */}
                <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                  {!gcalStatus.connected ? (
                    <span className="inline-flex items-center gap-1.5 text-sm font-bold text-indigo-600 group-hover:text-indigo-700 dark:text-indigo-400 transition-colors">
                      {actionLoading ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Connecting...</span>
                        </>
                      ) : (
                        <span>Connect</span>
                      )}
                    </span>
                  ) : (
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={handleSyncUpcoming}
                        disabled={actionLoading}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-700 hover:bg-slate-50 text-slate-700 dark:text-gray-200 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${actionLoading ? 'animate-spin' : ''}`} />
                        <span>Sync Upcoming</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleToggleSync}
                        disabled={actionLoading}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                          gcalStatus.syncEnabled
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            : 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100'
                        }`}
                      >
                        <span>{gcalStatus.syncEnabled ? 'Auto-Sync: On' : 'Auto-Sync: Paused'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => navigate('/admin-profile-page?profileTab=connected-apps')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <span>Manage in Profile → Connected Apps</span>
                      </button>
                    </div>
                  )}

                  <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Admin Only</span>
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-5 text-xs text-slate-600 dark:text-gray-300">
              Google Calendar integration can only be connected and managed by the organization owner.
            </div>
          )}

            {/* Share your booking link Card (exact layout & size matching screenshot) */}
            <div
              role="button"
              tabIndex={0}
              onClick={handleOpenBookingModal}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleOpenBookingModal();
                }
              }}
              className="rounded-2xl border border-slate-200/90 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-sm overflow-hidden flex flex-col sm:flex-row min-h-[168px] cursor-pointer hover:border-indigo-300 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-indigo-400 transition-all group"
            >
              {/* Left Soft Purple Time Slots Visual Panel */}
              <div className="sm:w-36 bg-[#ebe5fc] dark:bg-indigo-950/40 p-4 flex flex-col items-center justify-center gap-1.5 shrink-0">
                <div className="w-24 text-center py-1 rounded-md bg-white/95 text-slate-300 text-xs font-semibold shadow-2xs select-none">
                  08:00 am
                </div>
                <div className="w-24 text-center py-1.5 rounded-md bg-[#5B21B6] text-white text-xs font-bold shadow-sm select-none">
                  08:30 am
                </div>
                <div className="w-24 text-center py-1 rounded-md bg-white/95 text-slate-300 text-xs font-semibold shadow-2xs select-none">
                  09:00 am
                </div>
              </div>

              {/* Right Content Panel */}
              <div className="flex-1 p-5 flex flex-col justify-between gap-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Share your booking link
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-gray-300 mt-1.5 leading-relaxed">
                    Your booking page is live. Put it where clients can find it.
                  </p>
                </div>

                <div className="pt-1">
                  <span className="text-sm font-bold text-[#5B21B6] group-hover:text-[#4C1D95] dark:text-indigo-400 transition-colors">
                    Share
                  </span>
                </div>
              </div>
            </div>

            {/* Oviaan AI Card (replaces AI Scribe, exact layout matching screenshot) */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => setShowOviaanAiModal(true)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setShowOviaanAiModal(true);
                }
              }}
              className="rounded-2xl border border-slate-200/90 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-sm overflow-hidden flex flex-col sm:flex-row min-h-[168px] cursor-pointer hover:border-indigo-300 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-indigo-400 transition-all group"
            >
              {/* Left Soft Purple Soundwave Visual Panel */}
              <div className="sm:w-36 bg-[#ebe5fc] dark:bg-indigo-950/40 p-4 flex items-center justify-center shrink-0">
                <div className="w-full max-w-[116px] bg-white dark:bg-gray-800 rounded-xl border border-indigo-100/80 dark:border-gray-700 shadow-sm px-2.5 py-3 flex flex-col items-center justify-center gap-1.5 text-center">
                  {/* Audio Waveform Bars */}
                  <div className="flex items-center justify-center gap-[2px] h-7" aria-hidden="true">
                    {[6, 11, 18, 13, 24, 16, 22, 10, 7].map((h, i) => (
                      <span
                        key={i}
                        style={{ height: `${h}px` }}
                        className="w-[2.5px] rounded-full bg-[#110a3b] dark:bg-indigo-300"
                      />
                    ))}
                  </div>
                  <p
                    className={`text-[9px] font-bold leading-tight ${
                      oviaanAiActivated ? 'text-emerald-600' : 'text-[#5B21B6] dark:text-indigo-300'
                    }`}
                  >
                    {oviaanAiActivated ? 'Oviaan is active' : 'Oviaan AI ready'}
                  </p>
                  <p className="text-[7.5px] text-slate-400 leading-tight">
                    Personal AI assistant
                  </p>
                </div>
              </div>

              {/* Right Content Panel */}
              <div className="flex-1 p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Save time with Oviaan AI
                    </h3>
                    {oviaanAiActivated && (
                      <span
                        title="Activated"
                        className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-xs"
                      >
                        <Check className="w-3 h-3 stroke-[3]" />
                      </span>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-gray-300 mt-1.5 leading-relaxed">
                    Start your personal AI voice assistant to register patients, create notes & manage bills hands-free.
                  </p>
                </div>

                <div className="pt-1 flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[#5B21B6] group-hover:text-[#4C1D95] dark:text-indigo-400 transition-colors">
                    {oviaanAiActivated ? 'Active • Manage' : 'Activate'}
                  </span>
                </div>
              </div>
            </div>

            {/* Start video calls Card (exact layout matching screenshot) */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => setComingSoonFeature('video')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setComingSoonFeature('video');
                }
              }}
              className="rounded-2xl border border-slate-200/90 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-sm overflow-hidden flex flex-col sm:flex-row min-h-[168px] cursor-pointer hover:border-indigo-300 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-indigo-400 transition-all group"
            >
              {/* Left Soft Purple Video Preview Panel */}
              <div className="sm:w-36 bg-[#ebe5fc] dark:bg-indigo-950/40 p-4 flex items-center justify-center shrink-0">
                <div className="w-24 h-24 rounded-xl bg-gradient-to-br from-slate-600 via-slate-700 to-indigo-950 border border-white/70 shadow-md overflow-hidden relative flex flex-col items-center justify-center">
                  <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-emerald-400/30" />
                  <div className="w-10 h-10 rounded-full bg-white/15 border border-white/25 flex items-center justify-center mb-3">
                    <Video className="w-5 h-5 text-white" />
                  </div>
                  {/* Mini Call Control Bar */}
                  <div className="absolute bottom-1.5 inset-x-1.5 flex items-center justify-center gap-1">
                    <span className="w-3.5 h-3.5 rounded-full bg-white flex items-center justify-center shadow-2xs">
                      <Mic className="w-2 h-2 text-rose-500" />
                    </span>
                    <span className="w-3.5 h-3.5 rounded-full bg-white flex items-center justify-center shadow-2xs">
                      <Video className="w-2 h-2 text-[#5B21B6]" />
                    </span>
                    <span className="w-3.5 h-3.5 rounded-full bg-white flex items-center justify-center shadow-2xs">
                      <Smile className="w-2 h-2 text-[#5B21B6]" />
                    </span>
                    <span className="w-3.5 h-3.5 rounded-full bg-white flex items-center justify-center shadow-2xs">
                      <Monitor className="w-2 h-2 text-[#5B21B6]" />
                    </span>
                    <span className="w-3.5 h-3.5 rounded-full bg-white flex items-center justify-center shadow-2xs">
                      <Settings className="w-2 h-2 text-[#5B21B6]" />
                    </span>
                  </div>
                </div>
              </div>

              {/* Right Content Panel */}
              <div className="flex-1 p-5 flex flex-col justify-between gap-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Start video calls
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-gray-300 mt-1.5 leading-relaxed">
                    Run secure telehealth sessions inside Oviaan.
                  </p>
                </div>

                <div className="pt-1">
                  <span className="text-sm font-bold text-[#5B21B6] group-hover:text-[#4C1D95] dark:text-indigo-400 transition-colors">
                    Try it
                  </span>
                </div>
              </div>
            </div>

            {/* Add your branding / Doctor Image Card (exact layout matching screenshot) */}
            <div
              role="button"
              tabIndex={0}
              onClick={handleOpenDoctorPhotoModal}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleOpenDoctorPhotoModal();
                }
              }}
              className="rounded-2xl border border-slate-200/90 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-sm overflow-hidden flex flex-col sm:flex-row min-h-[168px] cursor-pointer hover:border-indigo-300 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-indigo-400 transition-all group"
            >
              {/* Left Soft Purple Mini Profile Preview Panel */}
              <div className="sm:w-36 bg-[#ebe5fc] dark:bg-indigo-950/40 p-4 flex items-center justify-center shrink-0">
                <div className="w-28 h-24 bg-white dark:bg-gray-800 rounded-lg shadow-sm border border-indigo-100/80 dark:border-gray-700 overflow-hidden flex">
                  {/* Left Purple Profile Strip */}
                  <div className="w-11 bg-[#5B21B6] p-1.5 flex flex-col items-center justify-between text-white shrink-0">
                    <div className="w-6 h-6 rounded-sm overflow-hidden bg-purple-300/60 border border-white/25 flex items-center justify-center">
                      {activeDoctorPhotoUrl ? (
                        <img
                          src={activeDoctorPhotoUrl}
                          alt={activeDoctor?.name || 'Doctor'}
                          className="w-full h-full object-cover"
                        />
                      ) : null}
                    </div>
                    <span className="text-[6px] font-semibold text-purple-100 leading-tight text-center">
                      My Clinic
                    </span>
                    <div className="w-full space-y-1">
                      <div className="h-[2px] w-full rounded-full bg-purple-300/70" />
                      <div className="h-[2px] w-4/5 mx-auto rounded-full bg-purple-300/60" />
                      <div className="h-[2px] w-3/5 mx-auto rounded-full bg-purple-300/50" />
                    </div>
                  </div>
                  {/* Right Mock Profile Skeleton */}
                  <div className="flex-1 p-2 flex flex-col gap-1.5 bg-slate-50 dark:bg-gray-900/40">
                    <div className="flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-purple-200 dark:bg-indigo-800 shrink-0" />
                      <span className="h-1.5 flex-1 rounded-full bg-slate-200 dark:bg-gray-700" />
                    </div>
                    <div className="flex-1 rounded-md border border-slate-200/80 dark:border-gray-700 bg-white dark:bg-gray-800 p-1.5 flex flex-col gap-1">
                      <div className="flex-1 rounded bg-purple-100/70 dark:bg-indigo-950/50" />
                      <div className="h-2.5 rounded bg-slate-100 dark:bg-gray-700" />
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Content Panel */}
              <div className="flex-1 p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Add your branding
                    </h3>
                    {activeDoctorHasCustomPhoto && (
                      <span
                        title="Doctor Photo Uploaded"
                        className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-xs"
                      >
                        <Check className="w-3 h-3 stroke-[3]" />
                      </span>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-gray-300 mt-1.5 leading-relaxed">
                    Add your doctor image so your public profile feels like you.
                  </p>
                </div>

                <div className="pt-1">
                  <span className="text-sm font-bold text-[#5B21B6] group-hover:text-[#4C1D95] dark:text-indigo-400 transition-colors">
                    {activeDoctorHasCustomPhoto ? 'Change photo' : 'Add your photo'}
                  </span>
                </div>
              </div>
            </div>

            {/* Practitioner & Doctor Stories from SuperAdmin Blogs (exact same box grid & size) */}
            {getStartedStories.map((story) => {
              const shortAuthor =
                String(story.authorName || 'Doctor')
                  .replace(/^Dr\.?\s*/i, '')
                  .split(/\s+/)[0] || 'Doctor';
              const linkLabel = story.readMoreLabel || `Read ${shortAuthor}'s story`;

              return (
                <a
                  key={story._id || story.slug}
                  href={`/blog/${story.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    if (isNativePlatform()) {
                      e.preventDefault();
                      navigate(`/blog/${story.slug}`);
                    }
                  }}
                  className="rounded-2xl border border-slate-200/90 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-sm overflow-hidden flex items-center justify-between gap-4 p-5 min-h-[168px] hover:border-indigo-300 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-indigo-400 transition-all group"
                >
                  <div className="flex-1 min-w-0 h-full flex flex-col justify-between gap-3">
                    <p className="text-xs sm:text-sm font-medium text-slate-800 dark:text-gray-100 leading-relaxed line-clamp-3">
                      &ldquo;{story.quote || story.title}&rdquo;
                    </p>
                    <div>
                      <span className="text-sm font-bold text-[#5B21B6] group-hover:text-[#4C1D95] dark:text-indigo-400 transition-colors">
                        {linkLabel}
                      </span>
                    </div>
                  </div>

                  <div className="w-24 h-24 rounded-full overflow-hidden border border-slate-200 dark:border-gray-700 bg-slate-100 dark:bg-gray-900 shrink-0 flex items-center justify-center">
                    {story.image ? (
                      <img
                        src={story.image}
                        alt={story.authorName || story.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <span className="text-lg font-bold text-[#5B21B6]">
                        {(story.authorName || 'D').charAt(0).toUpperCase()}
                      </span>
                    )}
                  </div>
                </a>
              );
            })}
          </div>
        </div>
      </div>

      {/* Share Your Booking Link Pop-Up Modal */}
      {showBookingLinkModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs"
          onClick={() => setShowBookingLinkModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-gray-800 w-full max-w-lg rounded-2xl shadow-2xl border border-slate-200 dark:border-gray-700 overflow-hidden"
          >
            {/* Header */}
            <div className="px-6 py-4 bg-[#110a3b] text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center">
                  <Share2 className="w-4 h-4 text-purple-200" />
                </div>
                <div>
                  <h3 className="text-base font-bold">Share your booking link</h3>
                  <p className="text-[11px] text-slate-300">
                    Direct public profile link for clients to book appointments
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowBookingLinkModal(false)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-6 space-y-4">
              {doctorsLoading && clinicDoctors.length === 0 ? (
                <div className="py-8 flex items-center justify-center gap-2 text-sm text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-[#5B21B6]" />
                  <span>Loading doctor public profile link...</span>
                </div>
              ) : clinicDoctors.length === 0 ? (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-900 space-y-1">
                  <p className="font-bold">No doctor profile found yet</p>
                  <p className="text-amber-800">
                    Once a doctor profile is created after registration, your live public profile booking link will appear here automatically.
                  </p>
                </div>
              ) : (
                <>
                  {clinicDoctors.length > 1 ? (
                    <div>
                      <label className="block text-xs font-bold text-slate-600 dark:text-gray-300 mb-1.5">
                        Select Doctor Profile
                      </label>
                      <select
                        value={activeDoctor?._id || ''}
                        onChange={(e) => {
                          setSelectedDoctorId(e.target.value);
                          setCopiedLink(false);
                        }}
                        className="w-full px-3.5 py-2.5 text-sm font-semibold rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-slate-900 dark:text-white outline-none focus:border-[#5B21B6]"
                      >
                        {clinicDoctors.map((doc) => (
                          <option key={doc._id} value={doc._id}>
                            {doc.name} {doc.specialization ? `(${doc.specialization})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : activeDoctor ? (
                    <div className="flex items-center gap-3 p-3 rounded-xl bg-purple-50/70 dark:bg-indigo-950/30 border border-purple-200 dark:border-indigo-800">
                      <div className="w-9 h-9 rounded-full bg-[#5B21B6] text-white font-bold text-sm flex items-center justify-center shrink-0">
                        {(activeDoctor.name || 'D').charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {activeDoctor.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-gray-400 truncate">
                          {activeDoctor.specialization || 'Doctor Public Profile'}
                        </p>
                      </div>
                    </div>
                  ) : null}

                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-gray-300 mb-1.5">
                      Doctor Public Profile Link
                    </label>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-gray-600 bg-slate-50 dark:bg-gray-900 min-w-0">
                        <Link2 className="w-4 h-4 text-[#5B21B6] shrink-0" />
                        <input
                          type="text"
                          readOnly
                          value={publicBookingUrl}
                          onClick={(e) => e.target.select()}
                          className="w-full bg-transparent text-xs sm:text-sm font-semibold text-slate-800 dark:text-gray-100 outline-none truncate"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyBookingLink}
                        className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer ${
                          copiedLink
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'bg-[#5B21B6] hover:bg-[#4C1D95] text-white shadow-sm'
                        }`}
                      >
                        {copiedLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                        <span>{copiedLink ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-gray-400 mt-2">
                      Share this direct profile link on WhatsApp, Instagram, Google Business, or SMS so clients can view your profile and book directly.
                    </p>
                  </div>
                </>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-3.5 bg-slate-50 dark:bg-gray-900/50 border-t border-slate-200 dark:border-gray-700 flex items-center justify-between gap-3">
              {publicBookingUrl ? (
                <a
                  href={publicBookingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#5B21B6] hover:underline"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Open Public Profile</span>
                </a>
              ) : (
                <span />
              )}

              <button
                type="button"
                onClick={() => setShowBookingLinkModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-800 hover:bg-slate-100 text-xs sm:text-sm font-bold text-slate-700 dark:text-gray-200 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Oviaan AI Activation / Deactivation Pop-Up Modal */}
      {showOviaanAiModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs"
          onClick={() => setShowOviaanAiModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-gray-800 w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 dark:border-gray-700 overflow-hidden"
          >
            <div className="px-6 py-4 bg-[#110a3b] text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#7C3AED] to-[#5120C8] flex items-center justify-center font-black text-base text-white shadow">
                  O
                </div>
                <div>
                  <h3 className="text-base font-bold">Oviaan AI</h3>
                  <p className="text-[11px] text-slate-300">Personal AI Voice Assistant</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowOviaanAiModal(false)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {!oviaanAiActivated ? (
                <>
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-purple-100 dark:bg-indigo-950/60 text-[#5B21B6] dark:text-indigo-300 flex items-center justify-center shrink-0">
                      <Sparkles className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-base font-bold text-slate-900 dark:text-white">
                        Do you want to start your Personal AI Assistant journey?
                      </h4>
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-gray-300 mt-1.5 leading-relaxed">
                        Once activated, Oviaan AI will appear on your platform as a draggable circle. To deactivate anytime later, simply drag the circle onto the Delete trash icon at the bottom or come back here.
                      </p>
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                    <Check className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-base font-bold text-slate-900 dark:text-white">
                        Oviaan AI is Active
                      </h4>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
                        Active
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-gray-300 mt-1.5 leading-relaxed">
                      Your personal AI assistant circle is currently live on screen. You can deactivate it below or drag the floating circle to the Trash icon anytime.
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 py-3.5 bg-slate-50 dark:bg-gray-900/50 border-t border-slate-200 dark:border-gray-700 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowOviaanAiModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-800 hover:bg-slate-100 text-xs sm:text-sm font-bold text-slate-700 dark:text-gray-200 cursor-pointer"
              >
                {oviaanAiActivated ? 'Close' : 'Cancel'}
              </button>
              {!oviaanAiActivated ? (
                <button
                  type="button"
                  onClick={() => handleToggleOviaanAi(true)}
                  className="px-5 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs sm:text-sm font-bold shadow-sm transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Activate</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleToggleOviaanAi(false)}
                  className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-bold shadow-sm transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <Power className="w-4 h-4" />
                  <span>Deactivate</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Shared Coming Soon Pop-Up Modal (Sync Calendar & Video Calls) */}
      <ComingSoonFeatureModal
        feature={comingSoonFeature ? COMING_SOON_FEATURES[comingSoonFeature] : null}
        onClose={() => setComingSoonFeature(null)}
      />

      {/* Doctor Public Profile Image Upload / Change / Delete Modal */}
      {showDoctorPhotoModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs"
          onClick={() => setShowDoctorPhotoModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-gray-800 w-full max-w-lg rounded-2xl shadow-2xl border border-slate-200 dark:border-gray-700 overflow-hidden"
          >
            {/* Header */}
            <div className="px-6 py-4 bg-[#110a3b] text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center">
                  <Camera className="w-4 h-4 text-purple-200" />
                </div>
                <div>
                  <h3 className="text-base font-bold">Doctor Public Profile Image</h3>
                  <p className="text-[11px] text-slate-300">
                    Visible to patients on your Doctor Profile &amp; Public Profile
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDoctorPhotoModal(false)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-6 space-y-5">
              {doctorsLoading && clinicDoctors.length === 0 ? (
                <div className="py-8 flex items-center justify-center gap-2 text-sm text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-[#5B21B6]" />
                  <span>Loading doctor profile...</span>
                </div>
              ) : clinicDoctors.length === 0 ? (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-900 space-y-1">
                  <p className="font-bold">No doctor profile found yet</p>
                  <p className="text-amber-800">
                    Register a doctor profile first, then upload or update the doctor photo from either the Doctor Modal or here.
                  </p>
                </div>
              ) : (
                <>
                  {clinicDoctors.length > 1 && (
                    <div>
                      <label className="block text-xs font-bold text-slate-600 dark:text-gray-300 mb-1.5">
                        Select Doctor Profile
                      </label>
                      <select
                        value={activeDoctor?._id || ''}
                        onChange={(e) => {
                          setSelectedDoctorId(e.target.value);
                          setPhotoError('');
                        }}
                        className="w-full px-3.5 py-2.5 text-sm font-semibold rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-slate-900 dark:text-white outline-none focus:border-[#5B21B6]"
                      >
                        {clinicDoctors.map((doc) => (
                          <option key={doc._id} value={doc._id}>
                            {doc.name} {doc.specialization ? `(${doc.specialization})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Image Preview + Actions */}
                  <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-2xl border border-slate-200 dark:border-gray-700 bg-slate-50/70 dark:bg-gray-900/40">
                    <div className="w-28 h-28 rounded-2xl border-2 border-dashed border-purple-200 dark:border-indigo-800 bg-white dark:bg-gray-800 overflow-hidden flex items-center justify-center shrink-0 shadow-xs relative">
                      {photoUploading || photoDeleting ? (
                        <div className="flex flex-col items-center gap-1.5 text-[#5B21B6]">
                          <Loader2 className="w-6 h-6 animate-spin" />
                          <span className="text-[10px] font-bold uppercase">
                            {photoDeleting ? 'Removing...' : 'Uploading...'}
                          </span>
                        </div>
                      ) : activeDoctorPhotoUrl ? (
                        <img
                          src={activeDoctorPhotoUrl}
                          alt={activeDoctor?.name || 'Doctor'}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="text-center px-2">
                          <UserCircle className="w-10 h-10 text-slate-300 mx-auto mb-1" />
                          <span className="text-[10px] font-semibold text-slate-400 block leading-tight">
                            No custom image
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex-1 text-center sm:text-left space-y-2.5 min-w-0">
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {activeDoctor?.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-gray-400 truncate">
                          {activeDoctor?.specialization || 'Doctor Public Profile'}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                        <label
                          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold shadow-xs transition-all cursor-pointer ${
                            photoUploading || photoDeleting
                              ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                              : 'bg-[#5B21B6] hover:bg-[#4C1D95] text-white'
                          }`}
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>{activeDoctorHasCustomPhoto ? 'Change Image' : 'Upload Image'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={photoUploading || photoDeleting}
                            onChange={handleDoctorPhotoUpload}
                            className="hidden"
                          />
                        </label>

                        {activeDoctorHasCustomPhoto && (
                          <button
                            type="button"
                            onClick={handleDeleteDoctorPhoto}
                            disabled={photoUploading || photoDeleting}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete Image</span>
                          </button>
                        )}
                      </div>

                      <p className="text-[11px] text-slate-500 dark:text-gray-400">
                        Max size 2MB. Synced automatically with Register/Edit Doctor Modal, Doctor Profile, and Public Profile.
                      </p>
                    </div>
                  </div>

                  {photoError && (
                    <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{photoError}</span>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-3.5 bg-slate-50 dark:bg-gray-900/50 border-t border-slate-200 dark:border-gray-700 flex items-center justify-between gap-3">
              {publicBookingUrl ? (
                <a
                  href={publicBookingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#5B21B6] hover:underline"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>View Public Profile</span>
                </a>
              ) : (
                <span />
              )}

              <button
                type="button"
                onClick={() => setShowDoctorPhotoModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-800 hover:bg-slate-100 text-xs sm:text-sm font-bold text-slate-700 dark:text-gray-200 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default GetStartedPanel;
