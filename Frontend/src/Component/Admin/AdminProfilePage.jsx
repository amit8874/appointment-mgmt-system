import { DoctorScreenHeader, DoctorStatusBadge } from '../../components/doctor/OviaanDoctorUI';
import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { User as UserIcon, Building2, Settings, Activity, CreditCard, LayoutDashboard, ChevronRight, Upload, LogOut, CheckCircle, AlertCircle, Info, MapPin, MessageSquare, ArrowLeft, Lock, Bell, HelpCircle, User, Link2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useNavigate, useLocation } from 'react-router-dom';
import { getUserById, updateUser as updateUserData, updatePassword } from '../../api/userApi';
import organizationApi from '../../api/organizationApi';
import subscriptionApi from '../../api/subscriptionApi';
import { analyticsApi, commonApi, centralDoctorApi, getServerUrl } from '../../services/api';

// Sub-components
              
import StatsCard from './Profile/StatsCard';
import PersonalInfoTab from './Profile/PersonalInfoTab';
import ClinicInfoTab from './Profile/ClinicInfoTab';
import BillingSubscriptionTab from './Profile/BillingSubscriptionTab';
import ActivityLogsTab from './Profile/ActivityLogsTab';
import WhatsAppCreditsTab from './Profile/WhatsAppCreditsTab';
import PrescriptionTemplateTab from './Profile/PrescriptionTemplateTab';
import DoctorPublicProfileTab from './Profile/DoctorPublicProfileTab';
import ClinicProfileTab from './Profile/ClinicProfileTab';
import MyClinicsTab from './Profile/MyClinicsTab';
import ConnectedAppsTab from './Profile/ConnectedAppsTab';
import { Stethoscope, Sparkles, Palette } from 'lucide-react';

const ProfilePage = ({ embedded = false, onBackToDashboard = null }) => {
    const { user, logout, updateUser } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const [activeTab, setActiveTab] = useState('personal');
    const [mobileSectionOpen, setMobileSectionOpen] = useState(false);
    const [mobileNotifsEnabled, setMobileNotifsEnabled] = useState(() => localStorage.getItem('oviaan_notifs_enabled') !== 'false');
    const [showAboutModal, setShowAboutModal] = useState(false);
    const [showSupportModal, setShowSupportModal] = useState(false);
    const [profile, setProfile] = useState({});
    const [organization, setOrganization] = useState({});
    const [subscription, setSubscription] = useState({});
    const [stats, setStats] = useState({ patients: 0, appointments: 0, revenue: 0 });
    const [activityLogs, setActivityLogs] = useState([]);
    const [activeSessions, setActiveSessions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [actionLoading, setActionLoading] = useState(false);
    const [notification, setNotification] = useState({ message: '', type: '', visible: false });
    const [doctorProfile, setDoctorProfile] = useState({});

    const showNotification = (message, type = 'success') => {
        setNotification({ message, type, visible: true });
        setTimeout(() => setNotification({ message: '', type: '', visible: false }), 4000);
    };

    const getDashboardPath = () => {
        const role = user?.role;
        if (role === 'receptionist') return '/receptionist/appointments';
        if (role === 'pharmacy') return '/pharmacy/dashboard';
        if (role === 'patient') return '/patient-dashboard';
        return '/admin-dashboard';
    };

    // Helper to get full image URL
    const getImageUrl = (path) => {
        if (!path) return null;
        if (path.startsWith('data:') || path.startsWith('http')) return path; 
        const serverUrl = getServerUrl();
        const cleanPath = path.startsWith('/') ? path : `/${path}`;
        return `${serverUrl}${cleanPath}`;
    };

    const fetchData = async () => {
        const userId = user?.id || user?._id;
        
        // Safety timeout: If everything hangs, stop loading after 3 seconds anyway
        const safetyTimer = setTimeout(() => {
            setLoading(false);
        }, 3000);

        if (!userId) {
            // If no user ID, we might be waiting for AuthContext
            return;
        }
        
        try {
            const orgId = user?.organizationId?._id || user?.organizationId || user?.organization?._id;
            
            // Load user data first
            let userData;
            try {
                userData = await getUserById(userId);
            } catch (err) {
                console.warn("User fetch failed, using fallback", err);
                userData = user; // Fallback to context user
            }

            // Load organization data
            let orgData = {};
            if (orgId) {
                try {
                    orgData = await organizationApi.getById(orgId);
                } catch (err) {
                    console.warn("Org fetch failed, using fallback", err);
                    orgData = user?.organization || {};
                }
            }

            if (userData) {
                const nameParts = userData.name ? userData.name.split(' ') : ['', ''];
                setProfile({
                    ...userData,
                    firstName: nameParts[0],
                    lastName: nameParts.slice(1).join(' '),
                    phone: userData.mobile || userData.phone,
                });
            }

            if (orgData) setOrganization(orgData);
            
            if (user?.role === 'doctor') {
                try {
                    const docProfile = await centralDoctorApi.getProfileMe();
                    setDoctorProfile(docProfile || {});
                } catch (err) {
                    console.warn("Failed to fetch doctor profile:", err);
                }
            }

            // Clear timer and stop loading
            clearTimeout(safetyTimer);
            setLoading(false);

            // Fetch secondary data in background (non-blocking)
            if (user?.role !== 'doctor') {
                fetchBackgroundData(orgId);
            }
            
        } catch (error) {
            console.error('Profile fetch error:', error);
            clearTimeout(safetyTimer);
            setLoading(false);
        }
    };

    const fetchBackgroundData = async (orgId) => {
        try {
            const [subData, statsData, logsData, sessionsData] = await Promise.all([
                subscriptionApi.getMySubscription().catch(() => null),
                analyticsApi.getDashboard().catch(() => null),
                analyticsApi.getActivityLogs().catch(() => ({ logs: [] })),
                organizationApi.getMySessions().catch(() => [])
            ]);

            if (subData) setSubscription(subData);
            if (logsData) setActivityLogs(logsData.logs || []);
            if (sessionsData) setActiveSessions(sessionsData);
            if (statsData) {
                setStats({
                    patients: statsData.overview?.totalPatients || 0,
                    appointments: statsData.overview?.appointmentsThisMonth || 0,
                    revenue: statsData.overview?.revenueThisMonth || 0
                });
            }
        } catch (error) {
            console.warn('Background data fetch partially failed', error);
        }
    };

    useEffect(() => {
        fetchData();
        
        // Handle tab from URL (ignore dashboard outer ?tab=Admin%20Profile when embedded)
        const params = new URLSearchParams(location.search);
        const profileTab = params.get('profileTab');
        const tab = params.get('tab');
        if (profileTab) {
            setActiveTab(profileTab);
            if (typeof window !== 'undefined' && window.innerWidth < 768) {
                setMobileSectionOpen(true);
            }
        } else if (!embedded && tab && tab !== 'Admin Profile') {
            setActiveTab(tab);
        }

        const gcalResult = params.get('gcal');
        if (gcalResult) {
            const synced = Number(params.get('synced') || 0);
            if (gcalResult === 'connected') {
                setActiveTab('connected-apps');
                if (typeof window !== 'undefined' && window.innerWidth < 768) {
                    setMobileSectionOpen(true);
                }
                showNotification(
                    synced > 0
                        ? `Google Calendar connected! Synced ${synced} upcoming appointment${synced === 1 ? '' : 's'}.`
                        : 'Google Calendar connected successfully!',
                    'success'
                );
            } else if (gcalResult === 'denied') {
                showNotification('Google Calendar authorization was cancelled.', 'error');
            } else {
                showNotification('Failed to connect Google Calendar. Please try again.', 'error');
            }
            params.delete('gcal');
            params.delete('synced');
            const remaining = params.toString();
            const nextUrl = `${location.pathname}${remaining ? `?${remaining}` : ''}`;
            window.history.replaceState({}, '', nextUrl);
        }
    }, [user?.id, user?._id, location.search, embedded]);

    const handleUpdateProfile = async (formData) => {
        setActionLoading(true);
        try {
            const targetUserId = user?.id || user?._id;
            const updateData = {
                name: `${formData.firstName} ${formData.lastName}`,
                email: formData.email,
                mobile: formData.phone,
                street: formData.street,
                city: formData.city,
                state: formData.state,
                country: formData.country,
                postalCode: formData.postalCode,
            };
            await updateUserData(targetUserId, updateData);
            setProfile(prev => ({ ...prev, ...formData }));
            showNotification('Personal information updated successfully');
        } catch (error) {
            showNotification('Failed to update profile', 'error');
        } finally {
            setActionLoading(false);
        }
    };

    const handleUpdateDoctorProfile = async (formData) => {
        setActionLoading(true);
        try {
            const updated = await centralDoctorApi.updateProfileMe(formData);
            setDoctorProfile(updated || {});
            showNotification('Public profile updated successfully');
        } catch (error) {
            showNotification(error.response?.data?.message || 'Failed to update public profile', 'error');
        } finally {
            setActionLoading(false);
        }
    };

    const handleUpdateOrganization = async (orgData) => {
        setActionLoading(true);
        try {
            const orgId = organization._id;
            const updateRes = await organizationApi.update(orgId, orgData);
            const updatedOrg = updateRes?.organization || orgData;
            setOrganization(prev => ({ ...prev, ...updatedOrg }));
            
            // Sync with global AuthContext so other pages see the update immediately
            if (user) {
                updateUser({
                    organization: { ...user.organization, ...updatedOrg },
                    // Support both nested and flat structures
                    organizationId: typeof user.organizationId === 'object' 
                        ? { ...user.organizationId, ...updatedOrg }
                        : user.organizationId
                });
            }
            
            showNotification('Clinic information updated successfully');
        } catch (error) {
            showNotification('Failed to update clinic info', 'error');
        } finally {
            setActionLoading(false);
        }
    };

    const handleUpdatePassword = async (passwordData) => {
        if (passwordData.newPassword !== passwordData.confirmPassword) {
            showNotification('Passwords do not match', 'error');
            return;
        }
        setActionLoading(true);
        try {
            const targetUserId = user?._id || user?.id;
            await updatePassword(targetUserId, {
                currentPassword: passwordData.currentPassword,
                newPassword: passwordData.newPassword
            });
            showNotification('Password updated successfully');
        } catch (error) {
            showNotification(error.response?.data?.message || 'Failed to update password', 'error');
        } finally {
            setActionLoading(false);
        }
    };

    const handleRevokeSession = async (sessionId) => {
        try {
            setActionLoading(true);
            await organizationApi.revokeSession(sessionId);
            setActiveSessions(prev => prev.filter(s => s.id !== sessionId));
            showNotification('Session revoked successfully', 'success');
        } catch (error) {
            console.error('Revoke session error:', error);
            showNotification('Failed to revoke session', 'error');
        } finally {
            setActionLoading(false);
        }
    };

    const handleLogoUpload = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        setActionLoading(true);
        try {
            const formData = new FormData();
            formData.append('image', file);
            const { imageUrl } = await commonApi.uploadImage(formData);
            await organizationApi.update(organization._id, { branding: { ...organization.branding, logo: imageUrl } });
            setOrganization(prev => ({ ...prev, branding: { ...prev.branding, logo: imageUrl } }));
            showNotification('Logo updated successfully');
        } catch (error) {
            showNotification('Failed to upload logo', 'error');
        } finally {
            setActionLoading(false);
        }
    };

    const profileCompletion = useMemo(() => {
        const fields = [
            profile.firstName, profile.lastName, profile.email, profile.phone,
            organization.name, organization.clinicType, organization.registrationNumber, organization.consultationFee,
            organization.address?.street, organization.address?.city
        ];
        const completed = fields.filter(f => f && f !== '' && f !== 0).length;
        return Math.round((completed / fields.length) * 100);
    }, [profile, organization]);

    const tabs = useMemo(() => {
        const list = [
            { id: 'personal', label: 'Personal Info', icon: UserIcon }
        ];

        if (user?.role === 'doctor') {
            list.push({ id: 'public-profile', label: 'Public Profile', icon: Stethoscope });
            list.push({ id: 'prescription', label: 'Prescription Template', icon: Activity });
        }

        if (['admin', 'orgadmin', 'superadmin'].includes(user?.role)) {
            list.push({ id: 'clinic', label: 'Clinic Info', icon: Building2 });
            list.push({ id: 'my-clinics', label: 'My Clinics', icon: Building2 });
            list.push({ id: 'clinic-profile', label: 'Clinic Profile', icon: Sparkles });
            list.push({ id: 'connected-apps', label: 'Connected Apps', icon: Link2 });
            list.push({ id: 'prescription', label: 'Prescription Template', icon: Activity });
            list.push({ id: 'billing', label: 'Billing & Subscription', icon: CreditCard });
            list.push({ id: 'whatsapp', label: 'WhatsApp Credits', icon: MessageSquare });
            list.push({ id: 'activity', label: 'Activity Logs', icon: Activity });
        } else if (user?.role === 'receptionist') {
            list.push({ id: 'whatsapp', label: 'WhatsApp Credits', icon: MessageSquare });
        }

        return list;
    }, [user?.role]);

    if (loading) {
        return (
            <div className="min-h-screen bg-slate-50 flex items-center justify-center">
                <div className="flex flex-col items-center gap-4">
                    <div className="w-12 h-12 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
                    <p className="text-slate-500 font-bold uppercase tracking-widest text-xs">Loading Profile...</p>
                </div>
            </div>
        );
    }

    const openMobileTab = (tabId) => {
        setActiveTab(tabId);
        setMobileSectionOpen(true);
    };

    const doctorDisplayName = `${profile.firstName || ''} ${profile.lastName || ''}`.trim() || user?.name || organization.name || 'Doctor';

    const handleBackNavigation = () => {
        if (typeof onBackToDashboard === 'function') {
            onBackToDashboard();
            return;
        }
        navigate(getDashboardPath());
    };

    return (
        <div className={`${embedded ? 'min-h-full pb-12' : 'min-h-screen pb-24 md:pb-20'} oviaan-doctor-surface md:bg-slate-50 oviaan-themed-page w-full max-w-full overflow-x-hidden`}>
            {/* Mobile Purple-Theme Profile Header */}
            <div className="md:hidden">
              <DoctorScreenHeader
                title={mobileSectionOpen ? (tabs.find((t) => t.id === activeTab)?.label || 'Settings') : 'Profile'}
                onBack={() => {
                  if (mobileSectionOpen) setMobileSectionOpen(false);
                  else handleBackNavigation();
                }}
                rightSlot={
                  <button
                    type="button"
                    onClick={() => {
                      const clinicTab = tabs.find((t) => t.id === 'clinic')?.id || 'personal';
                      openMobileTab(clinicTab);
                    }}
                    className="w-9 h-9 rounded-xl bg-white border border-[#E9E3FF] text-[#1E1B4B] flex items-center justify-center shadow-2xs cursor-pointer"
                    aria-label="Settings"
                  >
                    <Settings size={17} />
                  </button>
                }
              />

              {!mobileSectionOpen && (
                <div className="px-4 pt-4 space-y-4">
                  {/* Centered Doctor Card */}
                  <div className="oviaan-card p-5 flex flex-col items-center text-center">
                    <div className="relative mb-3">
                      <div className="w-20 h-20 rounded-full bg-[#EDE7FF] border-4 border-white shadow-sm overflow-hidden flex items-center justify-center">
                        {organization.branding?.logo ? (
                          <img src={getImageUrl(organization.branding.logo)} alt="Profile" className="w-full h-full object-cover" />
                        ) : (
                          <span className="text-2xl font-bold text-[#5120C8]">{doctorDisplayName.charAt(0).toUpperCase()}</span>
                        )}
                      </div>
                      <label className="absolute bottom-0 right-0 p-1.5 bg-[#5120C8] text-white rounded-full shadow-sm cursor-pointer">
                        <Upload size={11} />
                        <input type="file" className="hidden" onChange={handleLogoUpload} accept="image/*" />
                      </label>
                    </div>
                    <h2 className="text-lg font-bold text-[#1E1B4B]">
                      {doctorDisplayName}
                    </h2>
                    <p className="text-xs font-medium text-slate-500 mt-0.5">
                      {organization.clinicType || (user?.role === 'admin' ? 'Clinic Doctor / Admin' : user?.role || 'Consultant Physician')} • {organization.name || 'Oviaan Clinic'}
                    </p>
                    <div className="mt-2.5 flex items-center gap-2">
                      <DoctorStatusBadge status="Active" />
                      <span className="text-[11px] font-semibold text-[#5120C8] bg-[#EDE7FF] px-2.5 py-0.5 rounded-full">
                        {profileCompletion}% Complete
                      </span>
                    </div>
                  </div>

                  {/* Grouped Settings Menu */}
                  <div className="oviaan-card divide-y divide-[#F1ECFF] overflow-hidden">
                    {tabs.some((t) => t.id === 'clinic') && (
                      <button type="button" onClick={() => openMobileTab('clinic')} className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-[#F7F5FF] cursor-pointer">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-[#EDE7FF] text-[#5120C8] flex items-center justify-center"><Settings size={17} /></div>
                          <span className="text-sm font-semibold text-[#1E1B4B]">Clinic Settings</span>
                        </div>
                        <ChevronRight size={17} className="text-slate-400" />
                      </button>
                    )}

                    <button type="button" onClick={() => openMobileTab('personal')} className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-[#F7F5FF] cursor-pointer">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-[#EEF4FF] text-[#2563EB] flex items-center justify-center"><User size={17} /></div>
                        <span className="text-sm font-semibold text-[#1E1B4B]">My Profile</span>
                      </div>
                      <ChevronRight size={17} className="text-slate-400" />
                    </button>

                    {['admin', 'orgadmin', 'superadmin'].includes(String(user?.role || '').toLowerCase()) && (
                      <button
                        type="button"
                        onClick={() => {
                          openMobileTab('personal');
                          setTimeout(() => {
                            window.dispatchEvent(new CustomEvent('oviaan:open-theme-editor'));
                          }, 80);
                        }}
                        className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-[#F7F5FF] cursor-pointer"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-[#EDE7FF] text-[#5120C8] flex items-center justify-center"><Palette size={17} /></div>
                          <span className="text-sm font-semibold text-[#1E1B4B]">Theme &amp; Appearance</span>
                        </div>
                        <ChevronRight size={17} className="text-slate-400" />
                      </button>
                    )}

                    {tabs.some((t) => t.id === 'my-clinics') && (
                      <button type="button" onClick={() => openMobileTab('my-clinics')} className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-[#F7F5FF] cursor-pointer">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-[#EDE7FF] text-[#5120C8] flex items-center justify-center"><Building2 size={17} /></div>
                          <span className="text-sm font-semibold text-[#1E1B4B]">My Clinics</span>
                        </div>
                        <ChevronRight size={17} className="text-slate-400" />
                      </button>
                    )}

                    {tabs.some((t) => t.id === 'clinic-profile') && (
                      <button type="button" onClick={() => openMobileTab('clinic-profile')} className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-[#F7F5FF] cursor-pointer">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-[#EDE7FF] text-[#5120C8] flex items-center justify-center"><Sparkles size={17} /></div>
                          <span className="text-sm font-semibold text-[#1E1B4B]">Clinic Profile</span>
                        </div>
                        <ChevronRight size={17} className="text-slate-400" />
                      </button>
                    )}

                    {tabs.some((t) => t.id === 'connected-apps') && (
                      <button type="button" onClick={() => openMobileTab('connected-apps')} className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-[#F7F5FF] cursor-pointer">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-[#EEF4FF] text-[#2563EB] flex items-center justify-center"><Link2 size={17} /></div>
                          <span className="text-sm font-semibold text-[#1E1B4B]">Connected Apps</span>
                        </div>
                        <ChevronRight size={17} className="text-slate-400" />
                      </button>
                    )}

                    {tabs.some((t) => t.id === 'public-profile') && (
                      <button type="button" onClick={() => openMobileTab('public-profile')} className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-[#F7F5FF] cursor-pointer">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-[#E9F9F0] text-[#059669] flex items-center justify-center"><Stethoscope size={17} /></div>
                          <span className="text-sm font-semibold text-[#1E1B4B]">Public Profile</span>
                        </div>
                        <ChevronRight size={17} className="text-slate-400" />
                      </button>
                    )}

                    <div className="w-full px-4 py-3.5 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-[#FFF5E8] text-[#D97706] flex items-center justify-center"><Bell size={17} /></div>
                        <span className="text-sm font-semibold text-[#1E1B4B]">Notifications</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const val = !mobileNotifsEnabled;
                          setMobileNotifsEnabled(val);
                          localStorage.setItem('oviaan_notifs_enabled', String(val));
                        }}
                        className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer ${mobileNotifsEnabled ? 'bg-[#5120C8]' : 'bg-slate-300'}`}
                        aria-label="Toggle Notifications"
                      >
                        <div className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${mobileNotifsEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
                      </button>
                    </div>

                    {tabs.some((t) => t.id === 'prescription') && (
                      <button type="button" onClick={() => openMobileTab('prescription')} className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-[#F7F5FF] cursor-pointer">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-[#E9F9F0] text-[#059669] flex items-center justify-center"><Activity size={17} /></div>
                          <span className="text-sm font-semibold text-[#1E1B4B]">Prescription Template</span>
                        </div>
                        <ChevronRight size={17} className="text-slate-400" />
                      </button>
                    )}

                    {tabs.some((t) => t.id === 'billing') && (
                      <button type="button" onClick={() => openMobileTab('billing')} className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-[#F7F5FF] cursor-pointer">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-[#EDE7FF] text-[#5120C8] flex items-center justify-center"><CreditCard size={17} /></div>
                          <span className="text-sm font-semibold text-[#1E1B4B]">Subscription & Plan</span>
                        </div>
                        <ChevronRight size={17} className="text-slate-400" />
                      </button>
                    )}

                    {tabs.some((t) => t.id === 'whatsapp') && (
                      <button type="button" onClick={() => openMobileTab('whatsapp')} className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-[#F7F5FF] cursor-pointer">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-[#E9F9F0] text-[#059669] flex items-center justify-center"><MessageSquare size={17} /></div>
                          <span className="text-sm font-semibold text-[#1E1B4B]">WhatsApp Credits</span>
                        </div>
                        <ChevronRight size={17} className="text-slate-400" />
                      </button>
                    )}

                    {tabs.some((t) => t.id === 'activity') && (
                      <button type="button" onClick={() => openMobileTab('activity')} className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-[#F7F5FF] cursor-pointer">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-[#EEF4FF] text-[#2563EB] flex items-center justify-center"><Activity size={17} /></div>
                          <span className="text-sm font-semibold text-[#1E1B4B]">Activity Logs</span>
                        </div>
                        <ChevronRight size={17} className="text-slate-400" />
                      </button>
                    )}

                    <button type="button" onClick={() => setShowAboutModal(true)} className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-[#F7F5FF] cursor-pointer">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-[#EEF4FF] text-[#2563EB] flex items-center justify-center"><Info size={17} /></div>
                        <span className="text-sm font-semibold text-[#1E1B4B]">About Oviaan</span>
                      </div>
                      <ChevronRight size={17} className="text-slate-400" />
                    </button>

                    <button type="button" onClick={() => setShowSupportModal(true)} className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-[#F7F5FF] cursor-pointer">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-[#EDE7FF] text-[#5120C8] flex items-center justify-center"><HelpCircle size={17} /></div>
                        <span className="text-sm font-semibold text-[#1E1B4B]">Help & Support</span>
                      </div>
                      <ChevronRight size={17} className="text-slate-400" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        logout();
                        navigate('/login');
                      }}
                      className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-rose-50 cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center"><LogOut size={17} /></div>
                        <span className="text-sm font-semibold text-rose-600">Logout</span>
                      </div>
                      <ChevronRight size={17} className="text-rose-400" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Desktop Header Section */}
            <div className="hidden md:block bg-white border-b border-slate-200 sticky top-0 z-30 shadow-sm w-full">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 sm:py-0 sm:h-24 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 md:gap-6">
                    <div className="flex items-center gap-3 sm:gap-6 w-full md:w-auto min-w-0">
                        {/* Back Navigation Button */}
                        <button
                            onClick={handleBackNavigation}
                            className="flex items-center gap-2 px-3 py-2 sm:px-4 sm:py-2.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-slate-600 hover:text-indigo-600 transition-all text-xs font-black uppercase tracking-wider active:scale-95 shadow-sm shrink-0 cursor-pointer"
                        >
                            <LayoutDashboard size={14} className="text-indigo-600" />
                            Back
                        </button>
                        
                        <div className="h-8 w-[1px] bg-slate-200 hidden sm:block shrink-0" />

                        <div className="relative group shrink-0">
                            <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-2xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center">
                                {organization.branding?.logo ? (
                                    <img src={getImageUrl(organization.branding.logo)} alt="Logo" className="w-full h-full object-contain p-2" />
                                ) : (
                                    <Building2 className="text-slate-400" size={24} />
                                )}
                            </div>
                            <label className="absolute -bottom-1 -right-1 p-1 sm:p-1.5 bg-white border border-slate-200 rounded-lg shadow-sm cursor-pointer hover:bg-slate-50 transition-all">
                                <Upload size={12} className="text-slate-600" />
                                <input type="file" className="hidden" onChange={handleLogoUpload} accept="image/*" />
                            </label>
                        </div>

                        <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                                <h1 className="text-base sm:text-2xl font-black text-slate-900 tracking-tight truncate max-w-[160px] sm:max-w-none">{organization.name}</h1>
                                <span className="px-2 py-0.5 sm:px-3 sm:py-1 bg-indigo-50 text-indigo-600 text-[9px] sm:text-[10px] font-black uppercase tracking-widest rounded-full border border-indigo-100 shrink-0">
                                    {user?.role === 'admin' ? 'Org Admin' : user?.role || 'Admin'}
                                </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 sm:gap-4 mt-0.5">
                                <p className="text-xs sm:text-sm font-bold text-slate-500 flex items-center gap-1.5 truncate">
                                    <UserIcon size={12} className="shrink-0" /> {profile.firstName} {profile.lastName}
                                </p>
                                <p className="text-xs sm:text-sm font-bold text-slate-400 hidden sm:flex items-center gap-1.5 truncate">
                                    <MapPin size={12} className="shrink-0" /> {organization.address?.city || 'Location not set'}{organization.address?.country ? `, ${organization.address.country}` : ''}
                                </p>
                            </div>
                        </div>
                    </div>
                    
                    <div className="flex items-center gap-4 w-full md:w-auto justify-between md:justify-end border-t md:border-t-0 pt-3 md:pt-0 border-slate-100 shrink-0">
                        <div className="text-left md:text-right w-full md:w-auto">
                            <div className="flex items-center justify-between md:justify-end gap-2 mb-1">
                                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Profile Completion</span>
                                <span className="text-xs font-black text-indigo-600">{profileCompletion}%</span>
                            </div>
                            <div className="w-full md:w-48 h-2 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                                <motion.div 
                                    initial={{ width: 0 }}
                                    animate={{ width: `${profileCompletion}%` }}
                                    className="h-full bg-indigo-600 rounded-full"
                                />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Tab Navigation */}
                <div className="max-w-7xl mx-auto px-4 sm:px-6 overflow-x-auto custom-scrollbar w-full">
                    <div className="flex items-center gap-4 sm:gap-8 min-w-max pb-1">
                        {tabs.map(tab => (
                            <button
                                key={tab.id}
                                onClick={() => setActiveTab(tab.id)}
                                className={`h-14 sm:h-16 flex items-center gap-2 px-1 border-b-2 transition-all relative ${
                                    activeTab === tab.id 
                                    ? 'border-indigo-600 text-indigo-600' 
                                    : 'border-transparent text-slate-500 hover:text-slate-800'
                                }`}
                            >
                                <tab.icon size={16} />
                                <span className="text-xs sm:text-sm font-bold whitespace-nowrap">{tab.label}</span>
                                {activeTab === tab.id && (
                                    <motion.div layoutId="activeTab" className="absolute bottom-[-1px] left-0 right-0 h-[2px] bg-indigo-600" />
                                )}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {/* Main Content Area */}
            <div className={`max-w-7xl mx-auto px-4 sm:px-6 mt-4 sm:mt-8 w-full overflow-hidden ${!mobileSectionOpen ? 'hidden md:block' : 'block'}`}>
                <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 sm:gap-10">
                    <div className="lg:col-span-3 min-w-0">
                        <AnimatePresence mode="wait">
                            <motion.div
                                key={activeTab}
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -10 }}
                                transition={{ duration: 0.2 }}
                            >
                                {activeTab === 'personal' && (
                                    <PersonalInfoTab 
                                        profile={profile} 
                                        onUpdate={handleUpdateProfile} 
                                        loading={actionLoading} 
                                    />
                                )}
                                {activeTab === 'public-profile' && (
                                    <DoctorPublicProfileTab 
                                        doctor={doctorProfile} 
                                        onUpdate={handleUpdateDoctorProfile} 
                                        loading={actionLoading} 
                                    />
                                )}
                                {activeTab === 'clinic' && (
                                    <ClinicInfoTab 
                                        organization={organization} 
                                        onUpdate={handleUpdateOrganization}
                                        onMorningReminderChange={(enabled) =>
                                            setOrganization((prev) => ({
                                                ...prev,
                                                settings: {
                                                    ...(prev?.settings || {}),
                                                    morningAppointmentReminderEnabled: enabled,
                                                },
                                            }))
                                        }
                                        loading={actionLoading} 
                                    />
                                )}
                                {activeTab === 'my-clinics' && (
                                    <MyClinicsTab 
                                        user={user} 
                                    />
                                )}
                                {activeTab === 'clinic-profile' && (
                                    <ClinicProfileTab 
                                        organization={organization} 
                                        onUpdate={handleUpdateOrganization} 
                                        loading={actionLoading} 
                                    />
                                )}
                                {activeTab === 'connected-apps' && (
                                    <ConnectedAppsTab
                                        user={user}
                                        organization={organization}
                                        onOrganizationChange={setOrganization}
                                    />
                                )}
                                {activeTab === 'prescription' && (
                                    <PrescriptionTemplateTab />
                                )}
                                { activeTab === 'billing' && (
                                    <BillingSubscriptionTab 
                                        subscription={subscription}
                                        onUpgrade={() => navigate('/billing/upgrade')}
                                    />
                                )}
                                {activeTab === 'whatsapp' && (
                                    <WhatsAppCreditsTab />
                                )}
                                {activeTab === 'activity' && (
                                    <ActivityLogsTab 
                                        logs={activityLogs} 
                                    />
                                )}
                            </motion.div>
                        </AnimatePresence>
                    </div>

                    <div className="hidden lg:block space-y-8">
                        <StatsCard 
                            patients={stats.patients}
                            appointments={stats.appointments}
                            revenue={stats.revenue}
                            loading={loading}
                        />
                        
                        <div className="bg-indigo-600 rounded-2xl p-6 text-white overflow-hidden relative group">
                            <div className="relative z-10">
                                <h4 className="font-black text-lg">Need Assistance?</h4>
                                <p className="text-indigo-100 text-xs mt-2 leading-relaxed">
                                    Our support team is available 24/7 to help you with clinic management.
                                </p>
                                <button 
                                    onClick={() => {
                                        alert("Support Details:\n\nPhone: 8874614138\nEmail: amitmaurya3276@gmail.com");
                                    }}
                                    className="mt-6 w-full py-2.5 bg-white text-indigo-600 rounded-xl text-xs font-black uppercase tracking-widest hover:bg-slate-50 transition-all shadow-xl"
                                >
                                    Contact Support
                                </button>
                            </div>
                            <LayoutDashboard className="absolute -bottom-6 -right-6 text-white/10 w-32 h-32 group-hover:scale-110 transition-transform" />
                        </div>
                    </div>
                </div>
            </div>

            {showAboutModal && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
                <div className="oviaan-card w-full max-w-sm p-6 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-[#EDE7FF] text-[#5120C8] flex items-center justify-center mx-auto"><Info size={24} /></div>
                  <h3 className="text-base font-bold text-[#1E1B4B]">Oviaan Clinic Management</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">Complete healthcare clinic management system with appointments, prescriptions, billing, analytics & AI voice assistant.</p>
                  <button type="button" onClick={() => setShowAboutModal(false)} className="w-full py-2.5 oviaan-btn-primary text-xs cursor-pointer">Close</button>
                </div>
              </div>
            )}

            {showSupportModal && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
                <div className="oviaan-card w-full max-w-sm p-6 space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#EDE7FF] text-[#5120C8] flex items-center justify-center"><HelpCircle size={20} /></div>
                    <div>
                      <h3 className="text-base font-bold text-[#1E1B4B]">Help & Support</h3>
                      <p className="text-[11px] text-slate-500">24/7 Doctor Support Desk</p>
                    </div>
                  </div>
                  <div className="bg-[#F7F5FF] rounded-2xl p-3.5 text-xs space-y-1.5 text-[#1E1B4B]">
                    <p><span className="font-semibold">Phone:</span> <a href="tel:8874614138" className="text-[#5120C8] font-bold">8874614138</a></p>
                    <p><span className="font-semibold">Email:</span> <a href="mailto:amitmaurya3276@gmail.com" className="text-[#5120C8] font-bold">amitmaurya3276@gmail.com</a></p>
                  </div>
                  <button type="button" onClick={() => setShowSupportModal(false)} className="w-full py-2.5 oviaan-btn-primary text-xs cursor-pointer">Done</button>
                </div>
              </div>
            )}

            {/* Notification Banner */}
            <AnimatePresence>
                {notification.visible && (
                    <motion.div
                        initial={{ opacity: 0, y: 20, x: -20 }}
                        animate={{ opacity: 1, y: 0, x: 0 }}
                        exit={{ opacity: 0, y: 20, x: -20 }}
                        className="fixed bottom-10 left-10 z-[100] min-w-[320px]"
                    >
                        <div className={`p-4 rounded-2xl shadow-2xl backdrop-blur-md border border-white/20 flex items-center space-x-4 ${
                            notification.type === 'success' ? 'bg-indigo-600 text-white' : 'bg-rose-500 text-white'
                        }`}>
                            {notification.type === 'success' ? <CheckCircle size={24} /> : <AlertCircle size={24} />}
                            <div>
                                <h5 className="font-black text-sm uppercase tracking-tight">{notification.type === 'success' ? 'Success' : 'Attention'}</h5>
                                <p className="text-xs opacity-90 font-bold">{notification.message}</p>
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default ProfilePage;
