import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Calendar as CalendarIcon,
  CheckCircle2,
  ExternalLink,
  Link2,
  Loader2,
  Power,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Unlink,
  Video,
} from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'react-toastify';
import { googleCalendarApi, organizationApi } from '../../../services/api';
import {
  isOviaanAiActivated,
  setOviaanAiActivated,
  OVIAAN_ACTIVATION_EVENT,
} from '../../../utils/oviaanAssistantState';

const VIDEO_APP_TYPES = new Set(['google_meet', 'zoom', 'teams', 'doxy', 'other_video']);

const VIDEO_APP_LABELS = {
  google_meet: 'Google Meet',
  zoom: 'Zoom',
  teams: 'Microsoft Teams',
  doxy: 'Doxy.me',
  other_video: 'Video Conferencing',
};

const VideoAppIcon = ({ type, className = 'w-6 h-6' }) => {
  switch (type) {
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
    default:
      return <Video className={className} />;
  }
};

const ConnectedAppsTab = ({ user, organization, onOrganizationChange }) => {
  const navigate = useNavigate();

  const [gcalStatus, setGcalStatus] = useState({
    loading: true,
    configured: true,
    canManage: false,
    connected: false,
    googleEmail: '',
    syncEnabled: true,
    connectedAt: null,
    lastSyncedAt: null,
    lastSyncCount: 0,
    lastSyncError: '',
  });
  const [gcalBusy, setGcalBusy] = useState(false);

  const [locations, setLocations] = useState(() =>
    Array.isArray(organization?.practiceLocations) ? organization.practiceLocations : []
  );
  const [locationsLoading, setLocationsLoading] = useState(true);
  const [disconnectingLocId, setDisconnectingLocId] = useState(null);

  const [oviaanAiActive, setOviaanAiActive] = useState(() => isOviaanAiActivated(user));
  const [confirmDisconnectApp, setConfirmDisconnectApp] = useState(null);

  const fetchGoogleStatus = useCallback(async () => {
    try {
      const data = await googleCalendarApi.getStatus();
      setGcalStatus({
        loading: false,
        configured: data.configured !== false,
        canManage: Boolean(data.canManage),
        connected: Boolean(data.connected),
        googleEmail: data.googleEmail || '',
        syncEnabled: data.syncEnabled !== false,
        connectedAt: data.connectedAt || null,
        lastSyncedAt: data.lastSyncedAt || null,
        lastSyncCount: data.lastSyncCount || 0,
        lastSyncError: data.lastSyncError || '',
      });
    } catch {
      setGcalStatus((prev) => ({ ...prev, loading: false, canManage: false }));
    }
  }, []);

  const fetchLocations = useCallback(async () => {
    try {
      setLocationsLoading(true);
      const data = await organizationApi.getOnboardingStatus();
      if (Array.isArray(data?.practiceLocations)) {
        setLocations(data.practiceLocations);
      }
    } catch {
      // Fallback to existing organization prop
    } finally {
      setLocationsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchGoogleStatus();
    fetchLocations();
  }, [fetchGoogleStatus, fetchLocations]);

  useEffect(() => {
    const syncAi = () => setOviaanAiActive(isOviaanAiActivated(user));
    syncAi();
    window.addEventListener(OVIAAN_ACTIVATION_EVENT, syncAi);
    window.addEventListener('storage', syncAi);
    return () => {
      window.removeEventListener(OVIAAN_ACTIVATION_EVENT, syncAi);
      window.removeEventListener('storage', syncAi);
    };
  }, [user]);

  const videoApps = locations.filter((loc) => VIDEO_APP_TYPES.has(loc.type));
  const activeCount =
    (gcalStatus.connected ? 1 : 0) + videoApps.length + (oviaanAiActive ? 1 : 0);

  const handleConnectGoogleCalendar = async () => {
    try {
      setGcalBusy(true);
      const data = await googleCalendarApi.getAuthUrl('Connected Apps');
      if (data?.url) {
        window.location.href = data.url;
      } else {
        toast.error('Could not generate Google authorization URL.');
      }
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Unable to connect Google Calendar.');
    } finally {
      setGcalBusy(false);
    }
  };

  const handleToggleGoogleSync = async () => {
    try {
      setGcalBusy(true);
      const nextState = !gcalStatus.syncEnabled;
      await googleCalendarApi.toggleSync(nextState);
      setGcalStatus((prev) => ({ ...prev, syncEnabled: nextState }));
      window.dispatchEvent(
        new CustomEvent('oviaan:gcal-updated', {
          detail: { connected: gcalStatus.connected, syncEnabled: nextState },
        })
      );
      toast.success(
        nextState ? 'Google Calendar sync enabled.' : 'Google Calendar sync paused.'
      );
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Failed to update sync setting.');
    } finally {
      setGcalBusy(false);
    }
  };

  const handleSyncGoogleNow = async () => {
    try {
      setGcalBusy(true);
      const res = await googleCalendarApi.syncUpcoming();
      toast.success(res?.message || 'Appointments synced to Google Calendar.');
      await fetchGoogleStatus();
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Failed to sync upcoming appointments.');
    } finally {
      setGcalBusy(false);
    }
  };

  const executeDisconnectGoogleCalendar = async () => {
    try {
      setGcalBusy(true);
      await googleCalendarApi.disconnect();
      setGcalStatus((prev) => ({
        ...prev,
        connected: false,
        googleEmail: '',
        connectedAt: null,
        lastSyncedAt: null,
        lastSyncCount: 0,
        lastSyncError: '',
      }));
      setConfirmDisconnectApp(null);
      window.dispatchEvent(
        new CustomEvent('oviaan:gcal-updated', { detail: { connected: false } })
      );
      toast.info('Google Calendar disconnected. Calendar events removed from software.');
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Failed to disconnect Google Calendar.');
    } finally {
      setGcalBusy(false);
    }
  };

  const executeDisconnectVideoApp = async (loc) => {
    try {
      setDisconnectingLocId(loc._id);
      const res = await organizationApi.deleteOnboardingLocation(loc._id);
      const nextLocations = Array.isArray(res?.practiceLocations)
        ? res.practiceLocations
        : locations.filter((item) => item._id !== loc._id);
      setLocations(nextLocations);
      if (typeof onOrganizationChange === 'function') {
        onOrganizationChange((prev) => ({ ...prev, practiceLocations: nextLocations }));
      }
      setConfirmDisconnectApp(null);
      toast.info(`${loc.displayName || VIDEO_APP_LABELS[loc.type] || 'App'} disconnected.`);
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Could not disconnect app.');
    } finally {
      setDisconnectingLocId(null);
    }
  };

  const executeDisconnectOviaanAi = () => {
    setOviaanAiActivated(user, false);
    setOviaanAiActive(false);
    setConfirmDisconnectApp(null);
    toast.info('Oviaan AI Assistant disconnected.');
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header Summary Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-5 sm:p-6 bg-slate-50/70 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
              <Link2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  Connected Apps
                </h3>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-100">
                  {activeCount} Active
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                View all connected clinic integrations. Only clinic Admins can disconnect connected apps here.
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-full self-start sm:self-center shrink-0">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Admin Only Control</span>
          </div>
        </div>

        {/* Google Calendar Card */}
        <div className="p-5 sm:p-6 border-b border-slate-100">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 sm:p-5 rounded-2xl border border-slate-200 bg-white hover:border-slate-300 transition-colors">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-[#ebe5fc]/60 border border-indigo-100 flex items-center justify-center shrink-0">
                <svg className="w-6 h-6" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09A6.97 6.97 0 0 1 5.48 12c0-.72.13-1.43.36-2.09V7.07H2.18A11.97 11.97 0 0 0 1 12c0 1.93.46 3.75 1.18 5.36l3.66-3.27z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="text-sm sm:text-base font-bold text-slate-900">
                    Google Calendar
                  </h4>
                  {gcalStatus.loading ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Checking...
                    </span>
                  ) : gcalStatus.connected ? (
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                        gcalStatus.syncEnabled
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                      }`}
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      {gcalStatus.syncEnabled ? 'Connected & Syncing' : 'Connected (Sync Paused)'}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                      Not Connected
                    </span>
                  )}
                </div>

                {gcalStatus.connected ? (
                  <div className="text-xs text-slate-600 space-y-0.5">
                    <p>
                      Account:{' '}
                      <span className="font-semibold text-slate-900">
                        {gcalStatus.googleEmail || 'Connected Google Account'}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Your Google Calendar events appear inside Oviaan Calendar and clinic appointments stay synced.
                    </p>
                    {(gcalStatus.connectedAt || gcalStatus.lastSyncedAt) && (
                      <p className="text-[11px] text-slate-400">
                        {gcalStatus.lastSyncedAt
                          ? `Last synced ${format(new Date(gcalStatus.lastSyncedAt), 'dd/MM/yyyy • h:mm a')}`
                          : `Connected ${format(new Date(gcalStatus.connectedAt), 'dd/MM/yyyy • h:mm a')}`}
                      </p>
                    )}
                    {gcalStatus.lastSyncError && (
                      <p className="text-[11px] text-rose-600 font-medium">
                        Sync note: {gcalStatus.lastSyncError}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Connect Google Calendar so your Google Calendar events show inside Oviaan Calendar and clinic appointments sync automatically.
                  </p>
                )}
              </div>
            </div>

            {!gcalStatus.loading && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {!gcalStatus.canManage ? (
                  <span className="text-[11px] font-semibold text-slate-500 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-lg">
                    Owner Admin Only
                  </span>
                ) : gcalStatus.connected ? (
                  <>
                    <button
                      type="button"
                      onClick={handleSyncGoogleNow}
                      disabled={gcalBusy}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${gcalBusy ? 'animate-spin' : ''}`} />
                      <span>Sync Now</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleGoogleSync}
                      disabled={gcalBusy}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <span>{gcalStatus.syncEnabled ? 'Pause Sync' : 'Resume Sync'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDisconnectApp({
                          kind: 'google_calendar',
                          title: 'Disconnect Google Calendar?',
                          description:
                            'Existing clinic appointments already pushed remain on Google, but Google Calendar events will stop showing in Oviaan Calendar and new syncs will stop.',
                        })
                      }
                      disabled={gcalBusy}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Unlink className="w-3.5 h-3.5" />
                      <span>Disconnect</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={handleConnectGoogleCalendar}
                    disabled={gcalBusy}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {gcalBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CalendarIcon className="w-3.5 h-3.5" />
                    )}
                    <span>{gcalBusy ? 'Connecting...' : 'Connect'}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Connected Conferencing / Practice Video Apps */}
        <div className="p-5 sm:p-6 border-b border-slate-100 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                Video &amp; Telehealth Meeting Apps
              </h4>
              <p className="text-xs text-slate-500">
                Google Meet, Zoom, Microsoft Teams, or Doxy.me links connected from Get Started setup
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/admin-dashboard?tab=Get%20Started')}
              className="text-xs font-bold text-indigo-600 hover:underline shrink-0 cursor-pointer"
            >
              + Add in Get Started
            </button>
          </div>

          {locationsLoading ? (
            <div className="py-4 flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
              <span>Checking connected meeting apps...</span>
            </div>
          ) : videoApps.length === 0 ? (
            <div className="p-4 rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 text-xs text-slate-500 flex items-center justify-between gap-3">
              <span>No video meeting apps (Google Meet, Zoom, Teams, Doxy) connected yet.</span>
            </div>
          ) : (
            <div className="space-y-2.5">
              {videoApps.map((loc) => {
                const appLabel = VIDEO_APP_LABELS[loc.type] || 'Video App';
                const isBusy = disconnectingLocId === loc._id;
                return (
                  <div
                    key={loc._id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl border border-slate-200 bg-white"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-center shrink-0">
                        <VideoAppIcon type={loc.type} className="w-6 h-6" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-slate-900 truncate">
                            {loc.displayName || appLabel}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Connected • {appLabel}
                          </span>
                        </div>
                        {loc.link ? (
                          <a
                            href={loc.link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-indigo-600 hover:underline truncate max-w-full mt-0.5"
                          >
                            <span className="truncate">{loc.link}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        ) : (
                          <p className="text-xs text-slate-400 mt-0.5">No meeting URL added</p>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        setConfirmDisconnectApp({
                          kind: 'video_app',
                          location: loc,
                          title: `Disconnect ${loc.displayName || appLabel}?`,
                          description: `This removes the connected ${appLabel} entry from your clinic locations.`,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition-colors self-start sm:self-center shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {isBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Unlink className="w-3.5 h-3.5" />
                      )}
                      <span>Disconnect</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Oviaan AI Assistant Card */}
        <div className="p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl border border-slate-200 bg-white">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-[#EDE7FF] text-[#5120C8] flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="text-sm font-bold text-slate-900">Oviaan AI Voice Assistant</h4>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                      oviaanAiActive
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {oviaanAiActive ? 'Active' : 'Not Active'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Floating clinic voice &amp; registration assistant enabled for your profile.
                </p>
              </div>
            </div>

            {oviaanAiActive ? (
              <button
                type="button"
                onClick={() =>
                  setConfirmDisconnectApp({
                    kind: 'oviaan_ai',
                    title: 'Disconnect Oviaan AI Assistant?',
                    description:
                      'You can reactivate the floating AI assistant anytime from the Get Started page.',
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition-colors self-start sm:self-center shrink-0 cursor-pointer"
              >
                <Power className="w-3.5 h-3.5" />
                <span>Disconnect</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/admin-dashboard?tab=Get%20Started')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors self-start sm:self-center shrink-0 cursor-pointer"
              >
                <span>Manage in Get Started</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Disconnect Confirmation Modal */}
      {confirmDisconnectApp && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs"
          onClick={() => setConfirmDisconnectApp(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 overflow-hidden p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <Unlink className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">{confirmDisconnectApp.title}</h3>
                <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                  {confirmDisconnectApp.description}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDisconnectApp(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={gcalBusy || Boolean(disconnectingLocId)}
                onClick={() => {
                  if (confirmDisconnectApp.kind === 'google_calendar') {
                    executeDisconnectGoogleCalendar();
                  } else if (confirmDisconnectApp.kind === 'video_app') {
                    executeDisconnectVideoApp(confirmDisconnectApp.location);
                  } else if (confirmDisconnectApp.kind === 'oviaan_ai') {
                    executeDisconnectOviaanAi();
                  }
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {(gcalBusy || disconnectingLocId) && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Yes, Disconnect</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ConnectedAppsTab;
