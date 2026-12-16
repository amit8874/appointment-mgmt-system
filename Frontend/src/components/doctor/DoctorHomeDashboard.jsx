import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, UserPlus, CalendarPlus, Receipt, FileText, Grid, Users, CalendarCheck, IndianRupee, ClipboardList, Mic, ArrowRight, ChevronRight, BarChart3, PhoneCall, Stethoscope, MessageSquare, Clock, Calendar, Sparkles, FlaskConical, Pill, Wallet, X, Search, Eye } from 'lucide-react';
import { format } from 'date-fns';
import { useAuth } from '../../context/AuthContext';
import api, { appointmentApi, billingApi, fetchCounts, centralDoctorApi, notificationApi } from '../../services/api';
import { DoctorStatTile, DoctorStatusBadge, DoctorEmptyState } from './OviaanDoctorUI';
import PrescriptionModal from '../../Component/Admin/Patient/PrescriptionModal';
import DentalPrescriptionModal from '../../Component/Admin/Patient/DentalPrescriptionModal';
import DentalBillingCreatorModal from '../../Component/Admin/Patient/DentalBillingCreatorModal';
import PatientPickerModal from './PatientPickerModal';
import { PatientClinicalNoteModal } from '../../Component/Admin/Patient/PatientProfile';
import PatientForm from '../../Component/Admin/Patient/PatientForm';

const getGreeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
};

const DoctorHomeDashboard = ({
  onNavigateTab,
  onOpenPatientForm,
  onOpenDoctorForm,
  patients: propPatients,
  totalPatients: propTotalPatients,
  todayRevenue: propTodayRevenue,
  totalAppointments: propTotalAppointments,
  doctors: propDoctors,
  unreadNotificationsCount = 0,
  onOpenNotifications,
  notifications: propNotifications,
  notificationsLoading: propNotificationsLoading = false,
  onNotificationClick: propOnNotificationClick,
  onMarkAllNotificationsRead: propOnMarkAllRead,
}) => {
  const { user, isDentistClinic } = useAuth();
  const navigate = useNavigate();

  const role = (user?.role || '').toLowerCase();
  const isAdminPanel = ['admin', 'orgadmin', 'superadmin'].includes(role) && window.location.pathname.includes('/admin-dashboard');

  const [loading, setLoading] = useState(true);
  const [todayAppts, setTodayAppts] = useState([]);
  const [patientsList, setPatientsList] = useState(propPatients || []);
  const [doctorsList, setDoctorsList] = useState(propDoctors || []);
  const [overview, setOverview] = useState({
    patientsCount: propTotalPatients || 0,
    todayApptsCount: propTotalAppointments || 0,
    todayEarnings: propTodayRevenue || 0,
    prescriptionsCount: 0,
  });

  const [showMoreSheet, setShowMoreSheet] = useState(false);
  const [showNotificationsDrawer, setShowNotificationsDrawer] = useState(false);
  const [localNotifications, setLocalNotifications] = useState([]);
  const [localNotifLoading, setLocalNotifLoading] = useState(false);
  const [showPatientPickerForRx, setShowPatientPickerForRx] = useState(false);
  const [rxPatientSearch, setRxPatientSearch] = useState('');
  const [selectedRxPatient, setSelectedRxPatient] = useState(null);
  const [rxChoicePatient, setRxChoicePatient] = useState(null);
  const [rxModalMode, setRxModalMode] = useState('general');
  const [showBillPatientPicker, setShowBillPatientPicker] = useState(false);
  const [selectedBillPatient, setSelectedBillPatient] = useState(null);
  const [billPatientAppointments, setBillPatientAppointments] = useState([]);
  const [showNotesPatientPicker, setShowNotesPatientPicker] = useState(false);
  const [selectedNotesPatient, setSelectedNotesPatient] = useState(null);
  const [showLocalPatientForm, setShowLocalPatientForm] = useState(false);

  const loadDashboardData = async () => {
    try {
      setLoading(true);
      const [countsRes, apptsRes, billingStatsRes, patientsRes, doctorsRes] = await Promise.all([
        fetchCounts().catch(() => ({ patients: 0, doctors: 0, receptionists: 0 })),
        appointmentApi.getTodayAppointments().catch(() => []),
        billingApi.getStats().catch(() => ({ todayRevenue: 0 })),
        api.get('/patients?limit=50').catch(() => ({ data: [] })),
        propDoctors?.length ? Promise.resolve(propDoctors) : centralDoctorApi.getAll().catch(() => []),
      ]);

      const appts = Array.isArray(apptsRes) ? apptsRes : apptsRes?.appointments || [];
      const pRaw = patientsRes?.data;
      const pArr = Array.isArray(pRaw) ? pRaw : pRaw?.patients || [];
      const dArr = Array.isArray(doctorsRes) ? doctorsRes : doctorsRes?.doctors || [];

      setTodayAppts(appts);
      if (!propPatients?.length) setPatientsList(pArr);
      if (!propDoctors?.length) setDoctorsList(dArr);

      const completedOrConsulted = appts.filter((a) =>
        ['completed', 'checkout', 'in-progress', 'with-doctor'].includes((a.status || '').toLowerCase())
      ).length;

      setOverview({
        patientsCount: countsRes?.patients ?? propTotalPatients ?? pArr.length,
        todayApptsCount: appts.length || propTotalAppointments || 0,
        todayEarnings: billingStatsRes?.todayRevenue ?? propTodayRevenue ?? 0,
        prescriptionsCount: completedOrConsulted,
      });
    } catch (err) {
      console.error('DoctorHomeDashboard load error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboardData();
  }, []);

  useEffect(() => {
    if (propPatients?.length) setPatientsList(propPatients);
  }, [propPatients]);

  useEffect(() => {
    if (propTotalPatients || propTodayRevenue || propTotalAppointments) {
      setOverview((prev) => ({
        ...prev,
        patientsCount: propTotalPatients || prev.patientsCount,
        todayEarnings: propTodayRevenue ?? prev.todayEarnings,
        todayApptsCount: propTotalAppointments || prev.todayApptsCount,
      }));
    }
  }, [propTotalPatients, propTodayRevenue, propTotalAppointments]);

  const goToSection = (adminTab, receptionistPath) => {
    if (isAdminPanel && onNavigateTab) {
      onNavigateTab(adminTab);
    } else if (window.handleTabChange && window.location.pathname.includes('/admin-dashboard')) {
      window.handleTabChange(adminTab);
    } else {
      navigate(receptionistPath);
    }
  };

  const rawName = user?.name || 'Doctor';
  const displayDoctorName = rawName.toLowerCase().startsWith('dr') ? rawName : `Dr. ${rawName}`;
  const clinicName =
    user?.organization?.name || user?.organizationId?.name || 'Oviaan Clinic Management';

  const upcomingList = useMemo(() => {
    return [...todayAppts]
      .filter((a) => (a.status || '').toLowerCase() !== 'cancelled')
      .slice(0, 5);
  }, [todayAppts]);

  const filteredRxPatients = useMemo(() => {
    const q = rxPatientSearch.trim().toLowerCase();
    if (!q) return patientsList.slice(0, 20);
    return patientsList
      .filter((p) => {
        const name = (p.fullName || `${p.firstName || ''} ${p.lastName || ''}`).toLowerCase();
        const pid = (p.patientId || '').toLowerCase();
        const phone = (p.phone || p.mobile || '').toLowerCase();
        return name.includes(q) || pid.includes(q) || phone.includes(q);
      })
      .slice(0, 20);
  }, [patientsList, rxPatientSearch]);

  const quickActions = [
    {
      label: 'Book Appointment',
      icon: CalendarPlus,
      tone: 'bg-[#E9F9F0] text-[#059669]',
      onClick: () => goToSection('New Appointment', '/receptionist/new-appointment'),
    },
    {
      label: 'Create Bill',
      icon: IndianRupee,
      tone: 'bg-[#EDE7FF] text-[#5120C8]',
      onClick: () => setShowBillPatientPicker(true),
    },
    {
      label: 'Prescription',
      icon: FileText,
      tone: 'bg-[#FFF5E8] text-[#D97706]',
      onClick: () => setShowPatientPickerForRx(true),
    },
  ];

  const moreModules = [
    {
      label: 'Calendar View',
      desc: 'Month, Week, Day & Year',
      icon: Calendar,
      tone: 'bg-[#EDE7FF] text-[#5120C8]',
      onClick: () => goToSection('Calendar View', '/receptionist/appointments'),
    },
    {
      label: 'Reports & Analytics',
      desc: 'Revenue & clinic trends',
      icon: BarChart3,
      tone: 'bg-[#E9F9F0] text-[#059669]',
      onClick: () => goToSection('Analysis', '/receptionist/reports'),
    },
    {
      label: 'Clinical Notes',
      desc: 'Add patient clinical note',
      icon: ClipboardList,
      tone: 'bg-[#EEF4FF] text-[#2563EB]',
      onClick: () => setShowNotesPatientPicker(true),
    },
    {
      label: 'Follow-Up Reminders',
      desc: 'Due patient follow-ups',
      icon: Clock,
      tone: 'bg-[#FFF5E8] text-[#D97706]',
      onClick: () => goToSection('Followup and Reminder', '/receptionist/followup'),
    },
    {
      label: 'Doctor Schedule',
      desc: 'Clinic slot timings',
      icon: Stethoscope,
      tone: 'bg-[#E9F9F0] text-[#059669]',
      onClick: () => goToSection('Doctor Schedule', '/receptionist/doctor-schedule'),
    },
    ...(isAdminPanel
      ? [
          {
            label: 'Internal Pharmacy',
            desc: 'Stock & billing',
            icon: Pill,
            tone: 'bg-[#EEF4FF] text-[#2563EB]',
            onClick: () => goToSection('Pharmacy Dashboard', '/admin-dashboard?tab=Pharmacy Dashboard&mode=pharmacy'),
          },
          ...(isDentistClinic
            ? [
                {
                  label: 'Clinic Expenses',
                  desc: 'Equipment & lab spend',
                  icon: Wallet,
                  tone: 'bg-[#FFF0F3] text-[#E11D48]',
                  onClick: () => goToSection('Expense Dashboard', '/admin-dashboard?tab=Expense Dashboard'),
                },
              ]
            : []),
        ]
      : []),
  ];

  const handleOpenNotifications = async () => {
    setShowNotificationsDrawer(true);
    if (!propNotifications) {
      try {
        setLocalNotifLoading(true);
        const data = await notificationApi.getAll();
        const arr = Array.isArray(data) ? data : data?.notifications || [];
        setLocalNotifications(arr);
      } catch (err) {
        console.error('Error loading notifications:', err);
      } finally {
        setLocalNotifLoading(false);
      }
    }
  };

  useEffect(() => {
    if (!propNotifications) {
      notificationApi.getAll()
        .then((data) => {
          const arr = Array.isArray(data) ? data : data?.notifications || [];
          setLocalNotifications(arr);
        })
        .catch(() => {});
    }
  }, [propNotifications]);

  const activeNotifications = propNotifications ?? localNotifications;
  const effectiveUnreadCount = propNotifications
    ? activeNotifications.filter((n) => !n.isRead && !n.read).length
    : (unreadNotificationsCount || activeNotifications.filter((n) => !n.isRead && !n.read).length);

  const handleOpenVoiceAssistant = () => {
    window.dispatchEvent(new CustomEvent('oviaan:open-voice'));
  };

  return (
    <div className="oviaan-doctor-surface min-h-full pb-20 md:pb-8">
      <div className="max-w-5xl mx-auto px-4 pt-3 sm:pt-5 space-y-5">
        {/* Top App Brand Header (Mobile-first, also clean on desktop) */}
        <div className="flex items-center justify-between gap-3 md:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#EDE7FF] border border-[#DFD5FF] flex items-center justify-center shrink-0 shadow-2xs">
              <img src="/logo.png" alt="Oviaan" className="w-7 h-7 object-contain" />
            </div>
            <div className="min-w-0">
              <div className="text-lg font-extrabold text-[#5120C8] leading-none tracking-tight">
                Oviaan
              </div>
              <div className="text-[11px] font-medium text-slate-500 truncate mt-0.5">
                {clinicName}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleOpenNotifications}
              className="relative w-10 h-10 rounded-full bg-white border border-[#E9E3FF] flex items-center justify-center text-[#1E1B4B] shadow-2xs cursor-pointer"
              aria-label="Notifications"
            >
              <Bell size={18} />
              {effectiveUnreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                  {effectiveUnreadCount > 9 ? '9+' : effectiveUnreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => navigate(isAdminPanel ? '/admin-profile-page' : '/receptionist/profile')}
              className="w-10 h-10 rounded-full bg-[#5120C8] text-white font-bold text-sm flex items-center justify-center shadow-sm border-2 border-[#EDE7FF] cursor-pointer"
              title="Doctor Profile"
            >
              {(user?.name || 'D').charAt(0).toUpperCase()}
            </button>
          </div>
        </div>

        {/* Deep Purple Welcome Hero Card */}
        <section className="oviaan-hero-purple rounded-3xl p-5 sm:p-6 relative overflow-hidden">
          <div className="relative z-10 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-medium text-purple-100/90 uppercase tracking-wider mb-1">
                {format(new Date(), 'EEEE, MMM d')}
              </p>
              <h2 className="text-xl sm:text-2xl font-bold leading-snug truncate">
                {getGreeting()}, {displayDoctorName}!
              </h2>
              <p className="text-xs sm:text-sm text-purple-100 mt-1">
                Have a great day at clinic!
              </p>
            </div>
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <Stethoscope size={30} className="text-white/90" />
            </div>
          </div>
          <div className="absolute -right-8 -bottom-10 w-36 h-36 rounded-full bg-white/10 pointer-events-none" />
          <div className="absolute right-12 -top-10 w-24 h-24 rounded-full bg-white/5 pointer-events-none" />
        </section>

        {/* Quick Actions Row */}
        <section>
          <div className="flex items-center justify-between mb-2.5">
            <h3 className="text-sm font-bold text-[#1E1B4B]">Quick Actions</h3>
            <button
              type="button"
              onClick={() => setShowMoreSheet(true)}
              className="text-xs font-semibold text-[#5120C8] flex items-center gap-1 hover:underline cursor-pointer"
            >
              <Grid size={13} />
              <span>More Options</span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
            {quickActions.map((action) => (
              <button
                key={action.label}
                type="button"
                onClick={action.onClick}
                className="oviaan-card p-2.5 sm:p-3.5 flex flex-col items-center text-center gap-2 hover:border-[#5120C8]/40 transition-all active:scale-95 cursor-pointer"
              >
                <div
                  className={`w-10 h-10 sm:w-11 sm:h-11 rounded-2xl flex items-center justify-center ${action.tone}`}
                >
                  <action.icon size={19} />
                </div>
                <span className="text-[11px] sm:text-xs font-semibold text-[#1E1B4B] leading-tight line-clamp-2">
                  {action.label}
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* Today's Overview */}
        <section>
          <div className="flex items-center justify-between mb-2.5">
            <h3 className="text-sm font-bold text-[#1E1B4B]">Today&apos;s Overview</h3>
            <button
              type="button"
              onClick={() => goToSection('Analysis', '/receptionist/reports')}
              className="text-xs font-semibold text-[#5120C8] flex items-center gap-1 hover:underline cursor-pointer"
            >
              <span>View Details</span>
              <ArrowRight size={13} />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
            <DoctorStatTile
              icon={Users}
              label="Total Patients"
              value={loading ? '...' : Number(overview.patientsCount || 0).toLocaleString()}
              tone="blue"
              onClick={() => goToSection('Patients', '/receptionist/patients')}
            />
            <DoctorStatTile
              icon={CalendarCheck}
              label="Today's Appts"
              value={loading ? '...' : overview.todayApptsCount}
              tone="green"
              onClick={() => goToSection('Today Appointment', '/receptionist/track-appointments')}
            />
            <DoctorStatTile
              icon={IndianRupee}
              label="Today's Earnings"
              value={loading ? '...' : `₹${Number(overview.todayEarnings || 0).toLocaleString()}`}
              tone="lavender"
              onClick={() => goToSection('Billing & Payments', '/receptionist/billing')}
            />
            <DoctorStatTile
              icon={ClipboardList}
              label="Consultations"
              value={loading ? '...' : overview.prescriptionsCount}
              tone="amber"
              onClick={() => setShowPatientPickerForRx(true)}
            />
          </div>
        </section>

        {/* Oviaan AI Assistant Shortcut */}
        <section
          onClick={handleOpenVoiceAssistant}
          className="oviaan-card p-3.5 sm:p-4 flex items-center justify-between gap-3 cursor-pointer hover:border-[#5120C8]/50 transition-all active:scale-[0.99]"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-[#EDE7FF] text-[#5120C8] flex items-center justify-center shrink-0">
              <Mic size={20} />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-[#1E1B4B]">Oviaan AI Assistant</div>
              <div className="text-xs text-slate-500 truncate">
                Say &ldquo;Register a new patient&rdquo; or tap to speak
              </div>
            </div>
          </div>
          <div className="w-9 h-9 rounded-full bg-[#5120C8] text-white flex items-center justify-center shrink-0 shadow-xs">
            <ArrowRight size={16} />
          </div>
        </section>

        {/* Clinic Shortcut: Reports & Community Q&A */}
        <section className="space-y-2.5">
          <button
            type="button"
            onClick={() => goToSection('Community Q&A', '/receptionist/community')}
            className="w-full oviaan-card p-3.5 flex items-center justify-between gap-3 text-left hover:border-indigo-400 transition-all cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <MessageSquare size={18} />
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold text-[#1E1B4B] truncate">
                  Oviaan Community Q&amp;A
                </div>
                <div className="text-[11px] text-slate-500 truncate">Answer patient questions &amp; get bookings</div>
              </div>
            </div>
            <ChevronRight size={16} className="text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => goToSection('Analysis', '/receptionist/reports')}
            className="w-full oviaan-card p-3.5 flex items-center justify-between gap-3 text-left hover:border-[#5120C8]/40 transition-all cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#E9F9F0] text-[#059669] flex items-center justify-center shrink-0">
                <BarChart3 size={18} />
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold text-[#1E1B4B] truncate">
                  Clinic Reports &amp; Analytics
                </div>
                <div className="text-[11px] text-slate-500 truncate">Revenue, patient stats &amp; trends</div>
              </div>
            </div>
            <ChevronRight size={16} className="text-slate-400 shrink-0" />
          </button>
        </section>

        {/* Upcoming Appointments / Live Queue */}
        <section>
          <div className="flex items-center justify-between mb-2.5">
            <h3 className="text-sm font-bold text-[#1E1B4B]">Upcoming Appointments</h3>
            <button
              type="button"
              onClick={() => goToSection('Today Appointment', '/receptionist/track-appointments')}
              className="text-xs font-semibold text-[#5120C8] flex items-center gap-1 hover:underline cursor-pointer"
            >
              <span>View All</span>
              <ArrowRight size={13} />
            </button>
          </div>

          {loading ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((n) => (
                <div key={n} className="oviaan-card p-4 h-16 animate-pulse bg-white" />
              ))}
            </div>
          ) : upcomingList.length === 0 ? (
            <DoctorEmptyState
              icon={CalendarCheck}
              title="No appointments scheduled for today"
              description="Book a new appointment or open Calendar View to review upcoming dates."
              actionLabel="Book Appointment"
              onAction={() => goToSection('New Appointment', '/receptionist/new-appointment')}
            />
          ) : (
            <div className="space-y-2.5">
              {upcomingList.map((appt) => {
                const pid = appt.patientId || appt.patient?._id || appt.patient;
                const pName = appt.patientName || 'Patient';
                const statusVal = appt.status || 'confirmed';
                return (
                  <div
                    key={appt._id || appt.id}
                    onClick={() => {
                      if (pid) {
                        navigate(
                          isAdminPanel ? `/admin/patient/${pid}` : `/receptionist/patient/${pid}`
                        );
                      } else {
                        goToSection('Today Appointment', '/receptionist/track-appointments');
                      }
                    }}
                    className="oviaan-card p-3.5 flex items-center justify-between gap-3 cursor-pointer hover:border-[#5120C8]/40 transition-all"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-[#EDE7FF] text-[#5120C8] font-bold text-sm flex items-center justify-center shrink-0">
                        {pName.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#1E1B4B] truncate">{pName}</div>
                        <div className="text-xs text-slate-500 truncate">
                          {appt.time || 'Scheduled'} &bull;{' '}
                          {appt.reason || appt.specialty || 'Consultation'}
                        </div>
                      </div>
                    </div>
                    <DoctorStatusBadge status={statusVal} />
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* More Options Bottom Sheet / Modal */}
      {showMoreSheet && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setShowMoreSheet(false)}
          />
          <div className="relative z-10 w-full sm:max-w-lg bg-[#F7F5FF] rounded-t-3xl sm:rounded-3xl p-5 max-h-[85vh] overflow-y-auto shadow-2xl border border-[#E9E3FF]">
            <div className="w-12 h-1.5 bg-slate-300 rounded-full mx-auto mb-4 sm:hidden" />
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-[#1E1B4B]">All Clinic Modules</h3>
                <p className="text-xs text-slate-500">Quick access to every doctor &amp; clinic tool</p>
              </div>
              <button
                type="button"
                onClick={() => setShowMoreSheet(false)}
                className="p-2 rounded-full bg-white text-slate-500 hover:text-[#5120C8] cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {moreModules.map((mod) => (
                <button
                  key={mod.label}
                  type="button"
                  onClick={() => {
                    setShowMoreSheet(false);
                    mod.onClick();
                  }}
                  className="oviaan-card p-3 flex items-center gap-2.5 text-left hover:border-[#5120C8]/40 cursor-pointer"
                >
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${mod.tone}`}
                  >
                    <mod.icon size={17} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#1E1B4B] truncate">{mod.label}</div>
                    <div className="text-[10px] text-slate-500 truncate">{mod.desc}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Patient Picker for Create Bill (Dental Billing) */}
      <PatientPickerModal
        isOpen={showBillPatientPicker}
        onClose={() => setShowBillPatientPicker(false)}
        initialPatients={patientsList}
        title="Select Patient for Bill"
        subtitle="Creates a bill in the Dental Billing section"
        onSelectPatient={async (p) => {
          setShowBillPatientPicker(false);
          setSelectedBillPatient(p);
          const pid = p._id || p.patientId;
          const matchingToday = todayAppts.filter(
            (a) => String(a.patientId?._id || a.patientId || '') === String(pid || '')
          );
          setBillPatientAppointments(matchingToday);
          try {
            const allAppts = await appointmentApi.getAll({ patientId: p._id });
            const arr = Array.isArray(allAppts) ? allAppts : allAppts?.appointments || [];
            if (arr.length > 0) setBillPatientAppointments(arr);
          } catch {}
        }}
      />

      {/* Dental Create Bill Modal */}
      {selectedBillPatient && (
        <DentalBillingCreatorModal
          patientId={selectedBillPatient._id || selectedBillPatient.patientId}
          patientData={selectedBillPatient}
          appointments={billPatientAppointments}
          onClose={() => setSelectedBillPatient(null)}
          onComplete={() => {
            setSelectedBillPatient(null);
            loadDashboardData();
          }}
        />
      )}

      {/* Patient Picker for Prescription */}
      <PatientPickerModal
        isOpen={showNotesPatientPicker}
        onClose={() => setShowNotesPatientPicker(false)}
        initialPatients={patientsList}
        title="Select Patient for Clinical Note"
        subtitle="Saves note directly inside this patient's profile"
        onSelectPatient={(p) => {
          setShowNotesPatientPicker(false);
          setSelectedNotesPatient(p);
        }}
      />

      {selectedNotesPatient && (
        <PatientClinicalNoteModal
          isOpen={true}
          patientId={selectedNotesPatient._id}
          onClose={() => setSelectedNotesPatient(null)}
          onSave={() => {
            setSelectedNotesPatient(null);
          }}
        />
      )}

      {/* Patient Picker for Prescription */}
      <PatientPickerModal
        isOpen={showPatientPickerForRx}
        onClose={() => setShowPatientPickerForRx(false)}
        initialPatients={patientsList}
        title="Select Patient for Prescription"
        subtitle="Choose a patient to view or create a prescription"
        onSelectPatient={(p) => {
          setShowPatientPickerForRx(false);
          setRxChoicePatient(p);
        }}
      />

      {/* Ask: See Prescription vs Create Prescription */}
      {rxChoicePatient && (
        <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setRxChoicePatient(null)}
          />
          <div className="relative z-10 w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl border border-[#E9E3FF] space-y-4">
            <div className="w-12 h-1.5 bg-slate-300 rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-full bg-[#EDE7FF] text-[#5120C8] font-bold text-sm flex items-center justify-center shrink-0">
                  {(rxChoicePatient.fullName || rxChoicePatient.name || 'P').charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-[#1E1B4B] truncate">
                    {rxChoicePatient.fullName ||
                      rxChoicePatient.name ||
                      `${rxChoicePatient.firstName || ''} ${rxChoicePatient.lastName || ''}`.trim() ||
                      'Patient'}
                  </h3>
                  <p className="text-xs text-slate-500 truncate">
                    P. ID: {rxChoicePatient.patientId || 'N/A'}
                    {rxChoicePatient.age ? ` • ${rxChoicePatient.age}Y` : ''}
                    {rxChoicePatient.gender ? `/${rxChoicePatient.gender}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRxChoicePatient(null)}
                className="p-2 rounded-full bg-[#F7F5FF] text-slate-500 hover:text-[#5120C8] cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <p className="text-xs font-medium text-slate-600">
              What would you like to do for this patient?
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  const target = rxChoicePatient;
                  setRxChoicePatient(null);
                  navigate(
                    isAdminPanel
                      ? `/admin/patient/${target._id}?tab=prescriptions`
                      : `/receptionist/patient/${target._id}?tab=prescriptions`
                  );
                }}
                className="py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
              >
                <Eye size={16} />
                <span>See Prescription</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const target = rxChoicePatient;
                  setRxChoicePatient(null);
                  setRxModalMode(isDentistClinic ? 'dental' : 'general');
                  setSelectedRxPatient(target);
                }}
                className="py-3 px-4 rounded-2xl bg-[#5120C8] hover:bg-[#4318AD] text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
              >
                <FileText size={16} />
                <span>Create Prescription</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Notifications Drawer / Modal */}
      {showNotificationsDrawer && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setShowNotificationsDrawer(false)}
          />
          <div className="relative z-10 w-full sm:max-w-md bg-[#F7F5FF] rounded-t-3xl sm:rounded-3xl p-5 max-h-[82vh] flex flex-col shadow-2xl border border-[#E9E3FF]">
            <div className="w-12 h-1.5 bg-slate-300 rounded-full mx-auto mb-3 sm:hidden" />
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E9E3FF]">
              <div>
                <h3 className="text-base font-bold text-[#1E1B4B]">
                  Notifications ({activeNotifications.length})
                </h3>
                <p className="text-[11px] text-slate-500">
                  {effectiveUnreadCount > 0 ? `${effectiveUnreadCount} unread` : 'All caught up'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {activeNotifications.length > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        if (propOnMarkAllRead) {
                          await propOnMarkAllRead();
                        } else {
                          await notificationApi.markAllAsRead();
                          setLocalNotifications((prev) =>
                            prev.map((n) => ({ ...n, isRead: true, read: true }))
                          );
                        }
                      } catch {}
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-[#EDE7FF] text-[#5120C8] text-xs font-semibold hover:bg-[#E1D7FF] cursor-pointer"
                  >
                    Mark all read
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowNotificationsDrawer(false)}
                  className="p-2 rounded-full bg-white text-slate-500 hover:text-[#5120C8] cursor-pointer"
                >
                  <X size={17} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto pt-3 space-y-2 min-h-[180px]">
              {(propNotificationsLoading || localNotifLoading) ? (
                <div className="space-y-2">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="oviaan-card p-3.5 h-16 animate-pulse bg-white" />
                  ))}
                </div>
              ) : activeNotifications.length === 0 ? (
                <DoctorEmptyState
                  icon={Bell}
                  title="No notifications yet"
                  description="Updates for appointments and patient activity will appear here."
                />
              ) : (
                activeNotifications.map((n, idx) => {
                  const unread = !n.isRead && !n.read;
                  return (
                    <button
                      key={n.id || n._id || `notif-${idx}`}
                      type="button"
                      onClick={async () => {
                        setShowNotificationsDrawer(false);
                        if (propOnNotificationClick) {
                          propOnNotificationClick(n);
                        } else {
                          const nid = n._id || n.id;
                          if (nid) {
                            notificationApi.markAsRead(nid).catch(() => {});
                            setLocalNotifications((prev) =>
                              prev.map((item) =>
                                (item._id || item.id) === nid
                                  ? { ...item, isRead: true, read: true }
                                  : item
                              )
                            );
                          }
                        }
                      }}
                      className={`w-full text-left oviaan-card p-3.5 flex items-start gap-3 transition-all cursor-pointer ${
                        unread ? 'border-[#5120C8]/40 bg-white' : 'bg-white/80 opacity-85'
                      }`}
                    >
                      <div
                        className={`w-2.5 h-2.5 rounded-full mt-1.5 shrink-0 ${
                          unread ? 'bg-[#5120C8]' : 'bg-slate-300'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-[#1E1B4B] leading-snug">
                          {n.message || n.title || 'Notification'}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-1">
                          {n.time || (n.createdAt ? format(new Date(n.createdAt), 'MMM d, h:mm a') : '')}
                        </p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Embedded Prescription Modal (Dental or General based on clinic type) */}
      {selectedRxPatient && rxModalMode === 'dental' && (
        <DentalPrescriptionModal
          isOpen={true}
          onClose={() => setSelectedRxPatient(null)}
          patient={selectedRxPatient}
          onSaveSuccess={() => {
            setSelectedRxPatient(null);
            loadDashboardData();
          }}
          onSwitchToGeneral={() => setRxModalMode('general')}
        />
      )}
      {selectedRxPatient && rxModalMode !== 'dental' && (
        <PrescriptionModal
          isOpen={true}
          onClose={() => setSelectedRxPatient(null)}
          patient={selectedRxPatient}
          doctors={doctorsList}
          onSaveSuccess={() => {
            setSelectedRxPatient(null);
            loadDashboardData();
          }}
          onSwitchToDental={isDentistClinic ? () => setRxModalMode('dental') : undefined}
        />
      )}

      {/* Local Patient Form fallback when on Receptionist route */}
      {showLocalPatientForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/50 backdrop-blur-xs">
          <div className="relative bg-white rounded-3xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-4">
            <button
              type="button"
              onClick={() => setShowLocalPatientForm(false)}
              className="absolute right-4 top-4 p-2 rounded-full bg-[#F7F5FF] text-slate-600 hover:text-[#5120C8] cursor-pointer"
            >
              <X size={18} />
            </button>
            <PatientForm
              onClose={() => setShowLocalPatientForm(false)}
              onSuccess={() => {
                setShowLocalPatientForm(false);
                loadDashboardData();
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default DoctorHomeDashboard;
