import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Search,
  Filter,
  Plus,
  Clock,
  User,
  Activity,
  CheckCircle,
  XCircle,
  MoreHorizontal,
  Bell,
  UserPlus,
  Clock as ClockIcon,
  List,
  ChevronDown,
  Printer,
  FileText,
  Stethoscope,
  Phone,
  CalendarDays,
  MoreVertical,
  UserCheck,
  Sparkles,
  AlertCircle,
  Edit3,
  Grid,
  Save,
  Loader2,
  Menu,
  X,
  Check,
  RefreshCw,
  Lock,
  ShieldCheck,
  CalendarCheck,
  Award,
  Timer,
  ListChecks,
  DoorOpen,
  CalendarX,
  Trash2,
  Palette,
  PanelRightOpen,
  PanelRightClose,
  ExternalLink,
} from 'lucide-react';
import {
  format,
  addMonths,
  subMonths,
  addYears,
  subYears,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  isSameMonth,
  isSameDay,
  addDays,
  eachDayOfInterval,
  isToday,
  setHours,
  parse
} from 'date-fns';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import api, { googleCalendarApi, calendarTaskApi, organizationApi } from '../../../services/api';

// Custom Component imports
import NewAppointmentForm from '../NewAppointmentForm';
import CalendarTaskDrawer from './CalendarTaskDrawer';
import TodaySchedulePanel from './TodaySchedulePanel';
import CalendarStatusManagerModal from './CalendarStatusManagerModal';
import OviaanSourceBadge from '../../../components/common/OviaanSourceBadge';
import {
  DEFAULT_CALENDAR_STATUSES,
  resolveEventCalendarStatus,
  getContrastTextColor,
  getSoftTintBg,
} from '../../../utils/calendarStatusConfig';
import {
  AppointmentDetailsModal,
  WaitlistModal,
  AddToWaitlistModal
} from './Modals';

const AppointmentManagment = ({ isEmbedded = false, rebookData, onClearRebookData, onSwitchToList, onOpenNewAppointment }) => {
  const navigate = useNavigate();
  const { user } = useAuth();

  // --- State ---
  const [appointments, setAppointments] = useState([]);
  const [calendarTasks, setCalendarTasks] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [patients, setPatients] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  // Custom Calendar State
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [view, setView] = useState('month'); // 'month', 'week', 'day'
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [miniCalMonth, setMiniCalMonth] = useState(new Date());
  const [showMobileSearch, setShowMobileSearch] = useState(false);
  const [showMobileMiniCal, setShowMobileMiniCal] = useState(false);
  const [showStatusSection, setShowStatusSection] = useState(true);
  const [showDoctorSection, setShowDoctorSection] = useState(true);
  const [now, setNow] = useState(() => new Date());
  const weekScrollRef = useRef(null);

  // Filter/Search State
  const [doctorFilter, setDoctorFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [dayFilter, setDayFilter] = useState('all');

  // Organization Custom Calendar Labels & Today's Schedule Panel
  const canManageCalendarStatuses = ['admin', 'orgadmin', 'superadmin'].includes(
    String(user?.role || '').toLowerCase()
  );
  const [calendarStatuses, setCalendarStatuses] = useState(DEFAULT_CALENDAR_STATUSES);
  const [isStatusManagerOpen, setIsStatusManagerOpen] = useState(false);
  const [isSchedulePanelOpen, setIsSchedulePanelOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : true
  );

  // Modal State
  const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
  const [isWaitlistModalOpen, setIsWaitlistModalOpen] = useState(false);
  const [isAddToWaitlistModalOpen, setIsAddToWaitlistModalOpen] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [bookingSlotInfo, setBookingSlotInfo] = useState(null);
  const [editingEvent, setEditingEvent] = useState(null);
  const [waitlist, setWaitlist] = useState([]);

  // New Dropdown + Task Drawer States
  const [showNewMenu, setShowNewMenu] = useState(false);
  const newMenuRef = useRef(null);
  const [taskDrawer, setTaskDrawer] = useState({
    isOpen: false,
    mode: 'task',
    editingTask: null,
  });
  const [selectedTask, setSelectedTask] = useState(null);
  const [taskActionLoading, setTaskActionLoading] = useState(false);

  useEffect(() => {
    if (!showNewMenu) return;
    const handleClickOutside = (e) => {
      if (newMenuRef.current && !newMenuRef.current.contains(e.target)) {
        setShowNewMenu(false);
      }
    };
    const handleEscape = (e) => {
      if (e.key === 'Escape') setShowNewMenu(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [showNewMenu]);

  // Google Calendar once-per-login popup state & synced Google events (Organization Owner / Admin only)
  const [gcalStatus, setGcalStatus] = useState({
    loading: true,
    canManage: false,
    connected: false,
    googleEmail: '',
    syncEnabled: true,
  });
  const [showGcalModal, setShowGcalModal] = useState(false);
  const [gcalActionLoading, setGcalActionLoading] = useState(false);
  const [googleCalendarEvents, setGoogleCalendarEvents] = useState([]);
  const [showGoogleEvents, setShowGoogleEvents] = useState(true);
  const [selectedGoogleEvent, setSelectedGoogleEvent] = useState(null);

  const getGcalDismissKey = () => {
    const token = sessionStorage.getItem('token') || localStorage.getItem('token') || '';
    return token ? `gcal_popup_dismissed_${token.slice(-24)}` : 'gcal_popup_dismissed';
  };

  const dismissGcalModalForSession = () => {
    try {
      sessionStorage.setItem(getGcalDismissKey(), '1');
    } catch {
      // Ignore storage errors
    }
    setShowGcalModal(false);
  };

  const fetchGcalStatus = useCallback(async () => {
    try {
      const data = await googleCalendarApi.getStatus();
      const canManage = Boolean(data.canManage);
      const connected = Boolean(data.connected);
      const syncEnabled = data.syncEnabled !== false;
      setGcalStatus({
        loading: false,
        canManage,
        connected,
        googleEmail: data.googleEmail || '',
        syncEnabled,
      });

      if (canManage && !connected) {
        setGoogleCalendarEvents([]);
        let alreadyDismissed = false;
        try {
          alreadyDismissed = sessionStorage.getItem(getGcalDismissKey()) === '1';
        } catch {
          alreadyDismissed = false;
        }
        if (!alreadyDismissed) {
          setShowGcalModal(true);
        }
      } else {
        setShowGcalModal(false);
      }
    } catch {
      setGcalStatus({
        loading: false,
        canManage: false,
        connected: false,
        googleEmail: '',
        syncEnabled: true,
      });
      setGoogleCalendarEvents([]);
      setShowGcalModal(false);
    }
  }, []);

  const fetchGoogleCalendarEvents = useCallback(async () => {
    if (!gcalStatus.connected || !gcalStatus.syncEnabled) {
      setGoogleCalendarEvents([]);
      return;
    }
    try {
      const rangeStart = subMonths(startOfMonth(currentMonth), 1).toISOString();
      const rangeEnd = addMonths(endOfMonth(currentMonth), 2).toISOString();
      const res = await googleCalendarApi.getEvents({
        timeMin: rangeStart,
        timeMax: rangeEnd,
      });
      setGoogleCalendarEvents(Array.isArray(res?.events) ? res.events : []);
    } catch {
      // Non-blocking external Google Calendar fetch
    }
  }, [gcalStatus.connected, gcalStatus.syncEnabled, currentMonth]);

  useEffect(() => {
    fetchGoogleCalendarEvents();
  }, [fetchGoogleCalendarEvents]);

  useEffect(() => {
    const handleGcalExternalUpdate = () => {
      fetchGcalStatus();
    };
    window.addEventListener('oviaan:gcal-updated', handleGcalExternalUpdate);
    return () => window.removeEventListener('oviaan:gcal-updated', handleGcalExternalUpdate);
  }, [fetchGcalStatus]);

  useEffect(() => {
    fetchGcalStatus();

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
  }, [fetchGcalStatus]);

  const handleConnectGoogleCalendar = async () => {
    try {
      setGcalActionLoading(true);
      const data = await googleCalendarApi.getAuthUrl('Calendar View');
      if (data?.url) {
        window.location.href = data.url;
      } else {
        toast.error('Could not generate Google authorization URL.');
      }
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Unable to connect Google Calendar.');
    } finally {
      setGcalActionLoading(false);
    }
  };

  // Day View Interaction States
  const [openActionId, setOpenActionId] = useState(null);
  const [actionMenuPos, setActionMenuPos] = useState({ top: 0, right: 0 });
  const [activeActionApp, setActiveActionApp] = useState(null);
  const [mobileActionApp, setMobileActionApp] = useState(null);

  const handleActionClick = (e, app) => {
    e.stopPropagation();
    if (window.innerWidth < 768) {
      setMobileActionApp(app);
      setOpenActionId(null);
      setActiveActionApp(null);
      return;
    }
    if (openActionId === app.id) {
      setOpenActionId(null);
      setActiveActionApp(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    setActionMenuPos({
      top: rect.bottom + 6,
      right: window.innerWidth - rect.right,
    });
    setOpenActionId(app.id);
    setActiveActionApp(app);
  };
  const [editingNotesApp, setEditingNotesApp] = useState(null);
  const [noteInput, setNoteInput] = useState('');
  const [isSavingNote, setIsSavingNote] = useState(false);

  useEffect(() => {
    const handleClose = () => {
      setOpenActionId(null);
      setActiveActionApp(null);
    };
    document.addEventListener('click', handleClose);
    window.addEventListener('scroll', handleClose, true);
    return () => {
      document.removeEventListener('click', handleClose);
      window.removeEventListener('scroll', handleClose, true);
    };
  }, []);

  const handlePatientClick = (patientId) => {
    if (!patientId) {
      toast.warning('Patient ID not available for this appointment.');
      return;
    }
    const role = (user?.role || '').toLowerCase();
    const basePath = role === 'receptionist' ? '/receptionist' : '/admin';
    navigate(`${basePath}/patient/${patientId}`);
  };

  const getStatusBadge = (statusStr = '') => {
    const s = (statusStr || '').toLowerCase();
    if (s === 'arrived' || s === 'waiting') {
      return { label: 'Arrived', bg: 'bg-amber-100 text-amber-800 border border-amber-300' };
    }
    if (s === 'in-progress' || s === 'with-doctor') {
      return { label: 'With Doctor', bg: 'bg-indigo-100 text-indigo-800 border border-indigo-300' };
    }
    if (s === 'completed' || s === 'checkout') {
      return { label: 'Completed', bg: 'bg-emerald-100 text-emerald-800 border border-emerald-300' };
    }
    if (s === 'cancelled') {
      return { label: 'Cancelled', bg: 'bg-rose-100 text-rose-800 border border-rose-300' };
    }
    if (s === 'missed') {
      return { label: 'Missed', bg: 'bg-rose-100 text-rose-800 border border-rose-300' };
    }
    return { label: 'Confirmed', bg: 'bg-blue-100 text-blue-800 border border-blue-300' };
  };

  const handleStatusUpdate = async (appointmentId, newStatus) => {
    try {
      const response = await api.put(`/appointments/${appointmentId}/status`, { status: newStatus });
      if (response.status === 200) {
        const updatedApp = response.data || {};
        toast.success(`Status updated to ${newStatus}`);
        setAppointments(prev => prev.map(a => a.id === appointmentId ? {
          ...a,
          resource: {
            ...a.resource,
            status: updatedApp.status || newStatus,
            ...(updatedApp.calendarStatusKey ? { calendarStatusKey: updatedApp.calendarStatusKey } : {}),
          }
        } : a));
        setSelectedEvent(prev => (prev && prev.id === appointmentId ? {
          ...prev,
          resource: {
            ...prev.resource,
            status: updatedApp.status || newStatus,
            ...(updatedApp.calendarStatusKey ? { calendarStatusKey: updatedApp.calendarStatusKey } : {}),
          }
        } : prev));
      }
    } catch (e) {
      toast.error('Failed to update status');
    }
  };

  const handleSelectCalendarStatus = async (appointmentId, statusOption) => {
    if (!statusOption) return;
    try {
      const response = await api.put(`/appointments/${appointmentId}/status`, {
        status: statusOption.baseStatus || 'confirmed',
        calendarStatusKey: statusOption.key,
      });
      if (response.status === 200) {
        const updatedApp = response.data || {};
        toast.success(`Marked as ${statusOption.label}`);
        const nextStatus = updatedApp.status || statusOption.baseStatus || 'confirmed';
        const nextKey = updatedApp.calendarStatusKey || statusOption.key;
        setAppointments((prev) =>
          prev.map((a) =>
            a.id === appointmentId
              ? {
                  ...a,
                  resource: {
                    ...a.resource,
                    status: nextStatus,
                    calendarStatusKey: nextKey,
                  },
                }
              : a
          )
        );
        setSelectedEvent((prev) =>
          prev && prev.id === appointmentId
            ? {
                ...prev,
                resource: {
                  ...prev.resource,
                  status: nextStatus,
                  calendarStatusKey: nextKey,
                },
              }
            : prev
        );
      }
    } catch (e) {
      toast.error('Failed to update appointment status');
    }
  };

  const handleToggleAppointmentStar = async (appointmentId, nextStarred) => {
    try {
      const response = await api.put(`/appointments/${appointmentId}/status`, {
        isStarred: Boolean(nextStarred),
      });
      if (response.status === 200) {
        setAppointments((prev) =>
          prev.map((a) =>
            a.id === appointmentId
              ? {
                  ...a,
                  resource: {
                    ...a.resource,
                    isStarred: Boolean(nextStarred),
                  },
                }
              : a
          )
        );
      }
    } catch (e) {
      toast.error('Failed to update priority star');
    }
  };

  const handleSaveCalendarStatuses = async (nextStatuses) => {
    const res = await organizationApi.updateCalendarStatuses(nextStatuses);
    if (Array.isArray(res?.calendarStatuses)) {
      setCalendarStatuses(res.calendarStatuses);
    } else {
      setCalendarStatuses(nextStatuses);
    }
    toast.success('Calendar labels & colors saved for your clinic');
  };

  const handleSaveNotes = async () => {
    if (!editingNotesApp) return;
    setIsSavingNote(true);
    try {
      await api.put(`/appointments/${editingNotesApp.id}`, { 
        notes: noteInput,
        visitNotes: noteInput 
      });
      try {
        await api.put(`/appointments/${editingNotesApp.id}/notes`, { 
          notes: noteInput,
          visitNotes: noteInput 
        });
      } catch (err) {
        // Fallback already succeeded
      }
      toast.success('Doctor notes saved successfully');
      setAppointments(prev => prev.map(a => a.id === editingNotesApp.id ? {
        ...a,
        resource: { 
          ...a.resource, 
          notes: noteInput,
          visitNotes: noteInput 
        }
      } : a));
      if (selectedEvent && selectedEvent.id === editingNotesApp.id) {
        setSelectedEvent(prev => prev ? {
          ...prev,
          resource: { ...prev.resource, notes: noteInput, visitNotes: noteInput }
        } : null);
      }
      setEditingNotesApp(null);
    } catch (e) {
      toast.error('Failed to save notes');
    } finally {
      setIsSavingNote(false);
    }
  };

  const handlePrintDailySchedule = () => {
    window.print();
  };

  const stats = useMemo(() => {
    const getStatus = (a) => (a.resource?.status || '').toLowerCase();
    return {
      total: appointments.length,
      confirmed: appointments.filter(a => ['confirmed', 'completed', 'arrived', 'waiting', 'in-progress', 'with-doctor'].includes(getStatus(a))).length,
      pending: appointments.filter(a => getStatus(a) === 'pending').length,
      cancelled: appointments.filter(a => getStatus(a) === 'cancelled').length,
      waitlistCount: waitlist.length
    };
  }, [appointments, waitlist]);



  // --- Date Parsing Helper ---
  const safeParseDate = (dateStr, timeStr) => {
    try {
      if (!dateStr) return new Date();
      const baseDate = new Date(dateStr);
      if (isNaN(baseDate.getTime())) return new Date();

      if (!timeStr) return baseDate;

      // Handle time range like "9:00-9 AM" or "09:30-10 AM"
      // Extract the first part: "9:00" or "09:30"
      const startTimePart = timeStr.split('-')[0].trim();

      // Check for AM/PM in the original string
      const isPM = timeStr.toUpperCase().includes('PM');
      const isAM = timeStr.toUpperCase().includes('AM');

      // Try to parse HH:mm
      const timeMatch = startTimePart.match(/(\d+):(\d+)/);
      if (timeMatch) {
        let hours = parseInt(timeMatch[1]);
        const minutes = parseInt(timeMatch[2]);

        if (isPM && hours < 12) hours += 12;
        if (isAM && hours === 12) hours = 0;

        baseDate.setHours(hours, minutes, 0, 0);
        return baseDate;
      }

      return baseDate;
    } catch (e) {
      console.error("Error parsing date:", dateStr, timeStr, e);
      return new Date();
    }
  };

  // --- Data Fetching ---
  const fetchAppointments = async () => {
    try {
      const response = await api.get('/appointments');
      const data = response.data;

      const transformed = data.map(app => {
        const startDate = safeParseDate(app.date, app.time);
        return {
          id: app._id,
          start: startDate,
          end: new Date(startDate.getTime() + 30 * 60000),
          title: app.patientName,
          resource: {
            shortId: app.shortId,
            patientName: app.patientName,
            patientId: app.patientId || app.patient?._id || app.patient,
            doctorName: app.doctorName,
            doctorId: app.doctorId,
            reason: app.reason || '',
            status: app.status || 'confirmed',
            calendarStatusKey: app.calendarStatusKey || '',
            isStarred: Boolean(app.isStarred),
            patientAge: app.patientAge,
            bookingDate: app.createdAt,
            paymentStatus: app.paymentStatus || 'pending',
            // Added patient details for rescheduling
            firstName: app.firstName || app.patientName?.split(' ')[0] || '',
            lastName: app.lastName || app.patientName?.split(' ').slice(1).join(' ') || '',
            phone: app.patientPhone || app.mobile || '',
            email: app.patientEmail || '',
            gender: app.gender || 'Male',
            designation: app.designation || 'MR.',
            ageType: app.ageType || 'Year',
            notes: app.notes || '',
            visitNotes: app.visitNotes || '',
            symptoms: app.symptoms || '',
            specialty: app.specialty || '',
            time: app.time || (startDate ? format(startDate, 'hh:mm a') : ''),
            date: app.date || (startDate ? format(startDate, 'yyyy-MM-dd') : ''),
            bookingSource: app.bookingSource || '',
            isOviaanBooked: Boolean(app.isOviaanBooked || app.bookingSource === 'public_website'),
            rawApp: app
          }
        };
      });
      setAppointments(transformed);
    } catch (error) {
      console.error(error);
      toast.error('Failed to load appointments');
    }
  };

  const fetchDoctors = async () => {
    try {
      const res = await api.get('/doctors');
      const data = res.data;
      // Handle both direct array and paginated object responses
      const doctorsArray = Array.isArray(data) ? data : (data.doctors || []);
      setDoctors(doctorsArray.map(d => ({ id: d.id || d.doctorId || d._id, name: d.name, specialization: d.specialization })));
    } catch (err) { console.error('Error fetching doctors:', err); }
  };

  const fetchPatients = async () => {
    try {
      const res = await api.get('/patients');
      const data = res.data;
      // Handle both direct array and paginated object responses
      const patientsArray = Array.isArray(data) ? data : (data.patients || []);
      setPatients(patientsArray.map(p => ({ id: p.patientId || p._id, name: p.fullName || `${p.firstName} ${p.lastName}` })));
    } catch (err) { console.error('Error fetching patients:', err); }
  };

  const fetchCalendarTasks = useCallback(async () => {
    try {
      const data = await calendarTaskApi.getAll();
      setCalendarTasks(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Error fetching calendar tasks:', err);
    }
  }, []);

  const fetchCalendarStatuses = useCallback(async () => {
    try {
      const data = await organizationApi.getCalendarStatuses();
      if (Array.isArray(data?.calendarStatuses) && data.calendarStatuses.length > 0) {
        setCalendarStatuses(data.calendarStatuses);
      }
    } catch (err) {
      console.error('Error fetching calendar statuses:', err);
    }
  }, []);

  useEffect(() => {
    const init = async () => {
      setIsLoading(true);
      await Promise.all([
        fetchAppointments(),
        fetchCalendarTasks(),
        fetchCalendarStatuses(),
        fetchDoctors(),
        fetchPatients(),
      ]);
      setIsLoading(false);

      if (rebookData) {
        setBookingSlotInfo({ start: new Date(), end: new Date(Date.now() + 30 * 60000) });
        setIsBookingModalOpen(true);
      }
    };
    init();
  }, [rebookData, fetchCalendarTasks, fetchCalendarStatuses]);

  const handleOpenNewAppointmentPage = () => {
    setShowNewMenu(false);
    if (typeof onOpenNewAppointment === 'function') {
      onOpenNewAppointment();
    } else if (typeof window !== 'undefined' && typeof window.handleTabChange === 'function') {
      window.handleTabChange('New Appointment', 'admin');
    } else {
      handleSelectSlot(selectedDate);
    }
  };

  const handleOpenTaskDrawer = (mode = 'task', editingTask = null) => {
    setShowNewMenu(false);
    setTaskDrawer({
      isOpen: true,
      mode,
      editingTask,
    });
  };

  const handleToggleTaskComplete = async (task) => {
    if (!task?._id) return;
    setTaskActionLoading(true);
    try {
      const nextStatus = task.status === 'completed' ? 'pending' : 'completed';
      const updated = await calendarTaskApi.update(task._id, { status: nextStatus });
      setCalendarTasks((prev) => prev.map((t) => (t._id === task._id ? updated : t)));
      setSelectedTask(updated);
      toast.success(nextStatus === 'completed' ? 'Task marked complete' : 'Task reopened');
    } catch {
      toast.error('Failed to update task');
    } finally {
      setTaskActionLoading(false);
    }
  };

  const handleDeleteTask = async (taskId) => {
    if (!taskId) return;
    setTaskActionLoading(true);
    try {
      await calendarTaskApi.remove(taskId);
      setCalendarTasks((prev) => prev.filter((t) => t._id !== taskId));
      setSelectedTask(null);
      toast.info('Task deleted');
    } catch {
      toast.error('Failed to delete task');
    } finally {
      setTaskActionLoading(false);
    }
  };

  const getTasksForDate = useCallback(
    (targetDate) => {
      const targetYmd = format(targetDate, 'yyyy-MM-dd');
      const query = searchQuery.trim().toLowerCase();
      return calendarTasks.filter((task) => {
        if (doctorFilter !== 'all') {
          const staffIds = Array.isArray(task.assignedStaffIds) ? task.assignedStaffIds.map(String) : [];
          const memberIds = Array.isArray(task.teamMembers)
            ? task.teamMembers.flatMap((m) => [m.memberId, m.staffId, m.userId]).filter(Boolean).map(String)
            : [];
          const legacyId = String(task.teamMemberId || '');
          const matchesFilter =
            staffIds.includes(String(doctorFilter)) ||
            memberIds.includes(String(doctorFilter)) ||
            legacyId.split(',').includes(String(doctorFilter));
          if (!matchesFilter) return false;
        }
        if (
          query &&
          !String(task.title || '').toLowerCase().includes(query) &&
          !String(task.teamMemberName || '').toLowerCase().includes(query) &&
          !String(task.description || '').toLowerCase().includes(query)
        ) {
          return false;
        }
        if (!task.date) return false;
        if (task.date === targetYmd) return true;
        if (targetYmd < task.date) return false;
        if (task.repeat === 'daily') return true;
        const startObj = new Date(`${task.date}T00:00:00`);
        if (Number.isNaN(startObj.getTime())) return false;
        if (task.repeat === 'weekly') return startObj.getDay() === targetDate.getDay();
        if (task.repeat === 'monthly') return startObj.getDate() === targetDate.getDate();
        return false;
      });
    },
    [calendarTasks, doctorFilter, searchQuery]
  );

  const getGoogleEventsForDate = useCallback(
    (targetDate) => {
      if (!gcalStatus.connected || !showGoogleEvents || !googleCalendarEvents.length) return [];
      const targetYmd = format(targetDate, 'yyyy-MM-dd');
      const query = searchQuery.trim().toLowerCase();
      return googleCalendarEvents.filter((ev) => {
        if (
          query &&
          !String(ev.title || '').toLowerCase().includes(query) &&
          !String(ev.location || '').toLowerCase().includes(query) &&
          !String(ev.description || '').toLowerCase().includes(query)
        ) {
          return false;
        }
        if (ev.allDay && ev.startDateYmd) {
          return ev.startDateYmd === targetYmd;
        }
        if (!ev.start) return false;
        const parsed = new Date(ev.start);
        return !Number.isNaN(parsed.getTime()) && isSameDay(parsed, targetDate);
      });
    },
    [gcalStatus.connected, showGoogleEvents, googleCalendarEvents, searchQuery]
  );

  // --- Handlers ---
  const handleSelectSlot = (date) => {
    const start = new Date(date);
    const end = new Date(start.getTime() + 30 * 60000);
    setBookingSlotInfo({ start, end });
    setEditingEvent(null);
    setIsBookingModalOpen(true);
  };

  const handleSelectEvent = (event) => {
    setSelectedEvent(event);
    setIsDetailsModalOpen(true);
  };

  const closeModals = () => {
    setIsDetailsModalOpen(false);
    setIsBookingModalOpen(false);
    setSelectedEvent(null);
    setEditingEvent(null);
    if (rebookData && typeof onClearRebookData === 'function') {
      onClearRebookData();
    }
  };

  const handleBookOrUpdate = async (formData) => {
    if (!formData) {
      await fetchAppointments();
      closeModals();
      return;
    }
    const { doctorId, patientName, reason, date, time } = formData;
    const doctor = doctors.find((d) => d.id === doctorId);

    if (editingEvent) {
      try {
        const response = await api.put(`/appointments/${editingEvent.id}`, { date, time, reason });
        if (response.status !== 200) throw new Error('Failed to reschedule');
        toast.success('Appointment rescheduled');
      } catch (error) {
        console.error(error);
        toast.error('Failed to reschedule');
        return;
      }
    } else {
      try {
        const bookingData = {
          patientId: patients.find((p) => p.name === patientName)?.id || patientName,
          doctorId,
          doctorName: doctor?.name || doctorId,
          specialty: doctor?.specialization || 'General',
          date,
          time,
          reason,
        };
        const response = await api.post('/appointments', bookingData);
        if (response.status !== 200 && response.status !== 201) throw new Error('Failed to book');
        toast.success('Appointment booked');
      } catch (error) {
        console.error(error);
        toast.error('Failed to book');
        return;
      }
    }
    await fetchAppointments();
    closeModals();
  };

  const handleCancelAppointment = async (eventId) => {
    try {
      const response = await api.put(`/appointments/${eventId}/status`, { status: 'cancelled' });
      if (response.status !== 200) throw new Error();
      toast.success('Appointment cancelled');
      await fetchAppointments();
      closeModals();
    } catch (e) { toast.error('Failed to cancel'); }
  };

  const handleMarkComplete = async (eventId) => {
    try {
      const response = await api.put(`/appointments/${eventId}/status`, { status: 'completed' });
      if (response.status !== 200) throw new Error();
      toast.success('Completed');
      await fetchAppointments();
      closeModals();
    } catch (e) { toast.error('Failed to update'); }
  };

  const handleOpenReschedule = () => {
    setEditingEvent(selectedEvent);
    setBookingSlotInfo({ start: selectedEvent.start, end: selectedEvent.end });
    setIsDetailsModalOpen(false);
    setIsBookingModalOpen(true);
  };

  // Waitlist Mock Handlers
  const handleAddToWaitlist = (data) => {
    setWaitlist(prev => [...prev, { ...data, id: Date.now() }]);
    toast.success('Added to waitlist');
    setIsAddToWaitlistModalOpen(false);
  };

  const handleRemoveFromWaitlist = (id) => {
    setWaitlist(prev => prev.filter(item => item.id !== id));
  };

  const handleUpdateWaitlistPriority = (id, priority) => {
    setWaitlist(prev => prev.map(item => item.id === id ? { ...item, priority } : item));
  };

  const handleScheduleFromWaitlist = (waitlistItem) => {
    setBookingSlotInfo({ start: new Date(), end: new Date(Date.now() + 30 * 60000) });
    setEditingEvent(null);
    setIsBookingModalOpen(true);
    setIsWaitlistModalOpen(false);
  };

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (view === 'week' && weekScrollRef.current) {
      // Scroll to ~7:30 AM (7.5 * 60px = 450px) so workday hours are centered immediately
      weekScrollRef.current.scrollTop = 420;
    }
  }, [view]);

  // --- Navigation ---
  const next = () => {
    if (view === 'year') {
      const y = addYears(currentMonth, 1);
      setCurrentMonth(y);
      setMiniCalMonth(y);
    } else if (view === 'month') {
      const m = addMonths(currentMonth, 1);
      setCurrentMonth(m);
      setMiniCalMonth(m);
    } else if (view === 'week') {
      const w = addDays(currentMonth, 7);
      setCurrentMonth(w);
      setMiniCalMonth(w);
    } else {
      const nextDay = addDays(selectedDate, 1);
      setSelectedDate(nextDay);
      if (!isSameMonth(nextDay, currentMonth)) {
        setCurrentMonth(nextDay);
        setMiniCalMonth(nextDay);
      }
    }
  };

  const prev = () => {
    if (view === 'year') {
      const y = subYears(currentMonth, 1);
      setCurrentMonth(y);
      setMiniCalMonth(y);
    } else if (view === 'month') {
      const m = subMonths(currentMonth, 1);
      setCurrentMonth(m);
      setMiniCalMonth(m);
    } else if (view === 'week') {
      const w = addDays(currentMonth, -7);
      setCurrentMonth(w);
      setMiniCalMonth(w);
    } else {
      const prevDay = addDays(selectedDate, -1);
      setSelectedDate(prevDay);
      if (!isSameMonth(prevDay, currentMonth)) {
        setCurrentMonth(prevDay);
        setMiniCalMonth(prevDay);
      }
    }
  };

  const goToToday = () => {
    const today = new Date();
    setCurrentMonth(today);
    setMiniCalMonth(today);
    setSelectedDate(today);
  };

  const onDateClick = (day) => {
    setSelectedDate(day);
    setCurrentMonth(day);
    setMiniCalMonth(day);
    setView('day');
  };

  const getEventPillStyle = (resource = {}) => {
    const resolved = resolveEventCalendarStatus(resource, calendarStatuses);
    return {
      backgroundColor: resolved.color,
      color: getContrastTextColor(resolved.color),
    };
  };

  const getEventPillClasses = (statusStr = '') => {
    const s = (statusStr || '').toLowerCase();
    if (s === 'cancelled' || s === 'missed') {
      return 'line-through opacity-90 hover:opacity-100';
    }
    return 'hover:opacity-90';
  };

  // --- Filtering ---
  const filteredAppointments = useMemo(() => {
    return appointments.filter(app => {
      const status = (app.resource?.status || '').toLowerCase();
      const resolvedCal = resolveEventCalendarStatus(app.resource, calendarStatuses);
      const patientName = (app.resource?.patientName || '').toLowerCase();
      const reason = (app.resource?.reason || '').toLowerCase();
      const search = searchQuery.toLowerCase();

      const matchesDoc = doctorFilter === 'all' || app.resource.doctorId === doctorFilter;
      
      // Status mapping: supports both summary cards ('confirmed'/'pending'/'cancelled') and unified calendarStatusKey filters
      let matchesStatus = statusFilter === 'all';
      if (statusFilter === 'confirmed') {
        matchesStatus = ['confirmed', 'completed', 'arrived', 'waiting', 'in-progress', 'with-doctor'].includes(status);
      } else if (statusFilter === 'pending' || statusFilter === 'cancelled') {
        matchesStatus = status === statusFilter.toLowerCase() || resolvedCal.key === statusFilter;
      } else if (statusFilter !== 'all') {
        matchesStatus = resolvedCal.key === statusFilter || status === statusFilter.toLowerCase();
      }

      const matchesSearch = patientName.includes(search) || 
                            reason.includes(search) || 
                            app.resource.shortId?.toString().includes(search);
      
      return matchesDoc && matchesStatus && matchesSearch;
    });
  }, [appointments, doctorFilter, statusFilter, searchQuery, calendarStatuses]);

  // --- Rendering Helpers ---
  const renderMiniCalendar = (onPickDate) => {
    const mStart = startOfMonth(miniCalMonth);
    const mEnd = endOfMonth(mStart);
    const sDate = startOfWeek(mStart);
    const eDate = endOfWeek(mEnd);
    const miniDays = eachDayOfInterval({ start: sDate, end: eDate });

    return (
      <div className="select-none">
        <div className="flex items-center justify-between mb-2 px-1">
          <span className="text-xs font-semibold text-slate-700">
            {format(miniCalMonth, 'MMMM yyyy')}
          </span>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setMiniCalMonth(subMonths(miniCalMonth, 1))}
              className="p-1 rounded-full hover:bg-slate-100 text-slate-600 cursor-pointer"
              title="Previous Month"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              onClick={() => setMiniCalMonth(addMonths(miniCalMonth, 1))}
              className="p-1 rounded-full hover:bg-slate-100 text-slate-600 cursor-pointer"
              title="Next Month"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 text-center mb-1">
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, idx) => (
            <div key={idx} className="text-[10px] font-medium text-slate-500 py-1">
              {d}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-y-0.5 text-center">
          {miniDays.map((d) => {
            const inMonth = isSameMonth(d, mStart);
            const isTodayDate = isToday(d);
            const isSelected = isSameDay(d, selectedDate);
            return (
              <button
                key={d.toString()}
                type="button"
                onClick={() => {
                  onDateClick(d);
                  if (onPickDate) onPickDate(d);
                }}
                className={`w-7 h-7 mx-auto rounded-full flex items-center justify-center text-[11px] transition-colors cursor-pointer ${
                  isTodayDate
                    ? 'bg-[#1a73e8] text-white font-semibold'
                    : isSelected
                    ? 'bg-blue-100 text-[#1a73e8] font-semibold'
                    : inMonth
                    ? 'text-slate-700 hover:bg-slate-100'
                    : 'text-slate-400 hover:bg-slate-50'
                }`}
              >
                {format(d, 'd')}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const renderDesktopSidebar = () => {
    if (!isSidebarOpen) return null;

    const statusOptions = [
      { id: 'all', label: 'All Appointments', colorHex: '#1A73E8' },
      ...calendarStatuses.map((item) => ({
        id: item.key,
        label: item.label,
        colorHex: item.color || '#1A73E8',
      })),
    ];

    return (
      <aside className="hidden lg:flex w-64 shrink-0 border-r border-slate-200 bg-white flex-col gap-5 p-3.5 overflow-y-auto">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setIsWaitlistModalOpen(true)}
            className="w-full px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer flex items-center justify-center gap-2"
            title="View Waitlist"
          >
            <Clock size={14} className="text-slate-500" />
            <span>Waitlist ({stats.waitlistCount})</span>
          </button>
        </div>

        {/* Mini Month Calendar */}
        <div className="px-0.5">{renderMiniCalendar()}</div>

        {/* Status Filters & Custom Labels ("My calendars" style) */}
        <div className="border-t border-slate-100 pt-3">
          <div className="flex items-center justify-between gap-1 px-1 py-1">
            <button
              type="button"
              onClick={() => setShowStatusSection((s) => !s)}
              className="flex-1 flex items-center justify-between text-xs font-semibold text-slate-700 py-0.5 hover:bg-slate-50 rounded-lg cursor-pointer text-left"
            >
              <span>Appointment Status</span>
              <ChevronDown
                size={15}
                className={`text-slate-500 transition-transform ${showStatusSection ? 'rotate-180' : ''}`}
              />
            </button>
            {canManageCalendarStatuses && (
              <button
                type="button"
                onClick={() => setIsStatusManagerOpen(true)}
                className="p-1 rounded-md text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer shrink-0"
                title="Customize calendar status labels & colors"
              >
                <Palette size={13} />
              </button>
            )}
          </div>
          {showStatusSection && (
            <div className="mt-1.5 space-y-1">
              {statusOptions.map((opt) => {
                const active = statusFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStatusFilter(opt.id)}
                    className={`w-full flex items-center gap-2.5 px-1.5 py-1.5 rounded-lg hover:bg-slate-50 text-left cursor-pointer ${
                      active ? 'bg-slate-50 font-semibold' : ''
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-[4px] border flex items-center justify-center transition-colors shrink-0"
                      style={{
                        backgroundColor: active ? opt.colorHex : '#FFFFFF',
                        borderColor: opt.colorHex,
                      }}
                    >
                      {active && <Check size={11} className="text-white stroke-[3]" />}
                    </span>
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: opt.colorHex }}
                    />
                    <span className="text-xs text-slate-700 truncate">{opt.label}</span>
                  </button>
                );
              })}
              {canManageCalendarStatuses && (
                <button
                  type="button"
                  onClick={() => setIsStatusManagerOpen(true)}
                  className="w-full mt-1 flex items-center gap-2 px-1.5 py-1.5 rounded-lg text-[11px] font-semibold text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                >
                  <Plus size={13} />
                  <span>Add / Customize Colors</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Doctors Filter */}
        <div className="border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={() => setShowDoctorSection((s) => !s)}
            className="w-full flex items-center justify-between text-xs font-semibold text-slate-700 py-1.5 px-1 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <span>Doctors</span>
            <ChevronDown
              size={15}
              className={`text-slate-500 transition-transform ${showDoctorSection ? 'rotate-180' : ''}`}
            />
          </button>
          {showDoctorSection && (
            <div className="mt-1.5 space-y-1 max-h-52 overflow-y-auto pr-1">
              <button
                type="button"
                onClick={() => setDoctorFilter('all')}
                className="w-full flex items-center gap-2.5 px-1.5 py-1.5 rounded-lg hover:bg-slate-50 text-left cursor-pointer"
              >
                <span
                  className={`w-4 h-4 rounded-[4px] border flex items-center justify-center ${
                    doctorFilter === 'all' ? 'bg-[#1a73e8] border-[#1a73e8]' : 'border-slate-300 bg-white'
                  }`}
                >
                  {doctorFilter === 'all' && <Check size={11} className="text-white stroke-[3]" />}
                </span>
                <span className="text-xs text-slate-700">All Doctors</span>
              </button>
              {doctors.map((doc) => {
                const active = doctorFilter === doc.id;
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => setDoctorFilter(active ? 'all' : doc.id)}
                    className="w-full flex items-center gap-2.5 px-1.5 py-1.5 rounded-lg hover:bg-slate-50 text-left cursor-pointer"
                  >
                    <span
                      className={`w-4 h-4 rounded-[4px] border flex items-center justify-center shrink-0 ${
                        active ? 'bg-teal-600 border-teal-600' : 'border-slate-300 bg-white'
                      }`}
                    >
                      {active && <Check size={11} className="text-white stroke-[3]" />}
                    </span>
                    <span className="text-xs text-slate-700 truncate">Dr. {doc.name}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Connected Google Calendar Toggle */}
        {gcalStatus.connected && (
          <div className="border-t border-slate-100 pt-3 space-y-1.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-semibold text-slate-700">Connected Calendar</span>
              {gcalStatus.canManage && (
                <button
                  type="button"
                  onClick={() => navigate('/admin-profile-page?profileTab=connected-apps')}
                  className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
                >
                  Manage
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowGoogleEvents((prev) => !prev)}
              className={`w-full flex items-center gap-2.5 px-1.5 py-1.5 rounded-lg hover:bg-slate-50 text-left cursor-pointer ${
                showGoogleEvents ? 'bg-emerald-50/40 font-semibold' : ''
              }`}
              title={gcalStatus.googleEmail || 'Google Calendar'}
            >
              <span
                className="w-4 h-4 rounded-[4px] border flex items-center justify-center transition-colors shrink-0"
                style={{
                  backgroundColor: showGoogleEvents ? '#0B8043' : '#FFFFFF',
                  borderColor: '#0B8043',
                }}
              >
                {showGoogleEvents && <Check size={11} className="text-white stroke-[3]" />}
              </span>
              <span className="w-4 h-4 rounded-full bg-white border border-slate-200 text-[9px] font-extrabold text-[#4285F4] flex items-center justify-center shrink-0">
                G
              </span>
              <span className="text-xs text-slate-700 truncate flex-1">
                {gcalStatus.googleEmail || 'Google Calendar'}
              </span>
            </button>
          </div>
        )}
      </aside>
    );
  };

  const renderHeader = () => {
    const todayDateNum = format(new Date(), 'd');
    const periodLabel =
      view === 'year'
        ? format(currentMonth, 'yyyy')
        : view === 'week'
        ? `${format(startOfWeek(currentMonth), 'd MMM')} – ${format(endOfWeek(currentMonth), 'd MMM, yyyy')}`
        : view === 'day'
        ? format(selectedDate, 'd MMMM yyyy')
        : format(currentMonth, 'MMMM yyyy');

    return (
      <div className="bg-white border-b border-slate-200 shrink-0">
        {/* Desktop Toolbar (Google Calendar style) */}
        <div className="hidden md:flex items-center justify-between gap-3 px-4 h-14">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setIsSidebarOpen((s) => !s)}
              className="p-2 rounded-full hover:bg-slate-100 text-slate-600 transition-colors cursor-pointer"
              title="Toggle sidebar"
            >
              <Menu size={20} />
            </button>

            <div className="flex items-center gap-2 pr-2">
              <div className="w-8 h-8 rounded-lg bg-[#1a73e8] text-white flex flex-col items-center justify-center shadow-xs leading-none">
                <span className="text-[7px] font-bold uppercase tracking-wider opacity-85">
                  {format(new Date(), 'MMM')}
                </span>
                <span className="text-xs font-extrabold">{todayDateNum}</span>
              </div>
              <span className="text-lg font-normal text-slate-700 hidden xl:inline">Calendar</span>
            </div>

            <button
              type="button"
              onClick={goToToday}
              className="px-4 py-1.5 rounded-full border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Today
            </button>

            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={prev}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-600 transition-colors cursor-pointer"
                title="Previous"
              >
                <ChevronLeft size={18} />
              </button>
              <button
                type="button"
                onClick={next}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-600 transition-colors cursor-pointer"
                title="Next"
              >
                <ChevronRight size={18} />
              </button>
            </div>

            <h2 className="text-lg lg:text-xl font-normal text-slate-800 truncate">
              {periodLabel}
            </h2>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Search Input */}
            <div className="relative w-44 lg:w-56">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search patients..."
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-100 hover:bg-slate-200/70 focus:bg-white border border-transparent focus:border-[#1a73e8] rounded-full outline-none transition-all text-slate-700"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            {/* Dark Blue "New" Dropdown Button Next to Search Bar */}
            <div className="relative" ref={newMenuRef}>
              <button
                type="button"
                onClick={() => setShowNewMenu((v) => !v)}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#110a3b] hover:bg-[#1c1359] text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
              >
                <Plus size={14} className="text-white" />
                <span>New</span>
                <ChevronDown
                  size={13}
                  className={`text-white/85 transition-transform duration-150 ${showNewMenu ? 'rotate-180' : ''}`}
                />
              </button>

              {showNewMenu && (
                <div className="absolute right-0 mt-2 w-72 rounded-2xl bg-white shadow-2xl border border-slate-200/90 py-2 z-[60]">
                  {[
                    {
                      id: 'book_appointment',
                      title: 'Book appointment',
                      subtitle: 'Schedule sessions',
                      icon: CalendarCheck,
                      action: handleOpenNewAppointmentPage,
                    },
                    {
                      id: 'program',
                      title: 'Program',
                      subtitle: 'Schedule a multi-session event',
                      icon: Award,
                      action: () => handleOpenTaskDrawer('program'),
                    },
                    {
                      id: 'task',
                      title: 'Task',
                      subtitle: 'Track and complete tasks',
                      icon: ListChecks,
                      action: () => handleOpenTaskDrawer('task'),
                    },
                    {
                      id: 'reminder',
                      title: 'Reminder',
                      subtitle: 'Set important alerts',
                      icon: Timer,
                      action: () => handleOpenTaskDrawer('reminder'),
                    },
                    {
                      id: 'meeting',
                      title: 'Meeting',
                      subtitle: 'Schedule internal meetings',
                      icon: CalendarX,
                      action: () => handleOpenTaskDrawer('meeting'),
                    },
                    {
                      id: 'out_of_office',
                      title: 'Out of office',
                      subtitle: 'Manage availability',
                      icon: DoorOpen,
                      action: () => handleOpenTaskDrawer('out_of_office'),
                    },
                  ].map((opt) => {
                    const OptIcon = opt.icon;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={opt.action}
                        className="w-full px-4 py-2.5 flex items-start gap-3.5 text-left hover:bg-slate-100/90 transition-colors cursor-pointer"
                      >
                        <div className="w-6 h-6 mt-0.5 flex items-center justify-center text-slate-600 shrink-0">
                          <OptIcon size={18} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 leading-snug">
                            {opt.title}
                          </div>
                          <div className="text-xs text-slate-500 leading-snug">
                            {opt.subtitle}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* View Switcher (Month / Week / Day / Year) */}
            <div className="flex items-center bg-slate-100 p-0.5 rounded-full border border-slate-200/80">
              {['month', 'week', 'day', 'year'].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setView(v)}
                  className={`px-3.5 py-1 rounded-full text-xs font-medium capitalize transition-all cursor-pointer ${
                    view === v
                      ? 'bg-white text-[#1a73e8] shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>

            {onSwitchToList && (
              <button
                type="button"
                onClick={onSwitchToList}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                title="Switch to List View"
              >
                <List size={14} />
                <span>List</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsSchedulePanelOpen((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium transition-colors cursor-pointer ${
                isSchedulePanelOpen
                  ? 'border-blue-300 bg-blue-50 text-blue-700'
                  : 'border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
              title={isSchedulePanelOpen ? "Hide Today's Schedule" : "Show Today's Schedule"}
            >
              {isSchedulePanelOpen ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
              <span>Today&apos;s Schedule</span>
            </button>
          </div>
        </div>

        {/* Mobile Toolbar (Google Calendar Phone App style) */}
        <div className="flex md:hidden items-center justify-between gap-1 px-2.5 pt-[env(safe-area-inset-top)] min-h-12 py-1.5 bg-[#fdf8f6]">
          <div className="flex items-center gap-0.5 min-w-0">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('oviaan:toggle-sidebar'))}
              className="p-1.5 rounded-full hover:bg-black/5 text-slate-700 shrink-0 cursor-pointer"
              aria-label="Open Menu"
              title="Open Menu"
            >
              <Menu size={18} />
            </button>
            <button
              type="button"
              onClick={() => setShowMobileMiniCal((s) => !s)}
              className="flex items-center gap-1 px-1.5 py-1 rounded-lg hover:bg-black/5 text-slate-800 font-medium text-base truncate cursor-pointer"
            >
              <span className="truncate">
                {view === 'year' ? format(currentMonth, 'yyyy') : format(currentMonth, 'MMMM')}
              </span>
              {view !== 'year' && (
                <span className="text-xs text-slate-500 font-normal">
                  {format(currentMonth, 'yyyy') !== format(new Date(), 'yyyy') ? format(currentMonth, 'yy') : ''}
                </span>
              )}
              <ChevronDown size={16} className={`text-slate-600 shrink-0 transition-transform ${showMobileMiniCal ? 'rotate-180' : ''}`} />
            </button>
            <button
              type="button"
              onClick={prev}
              className="p-1 rounded-full hover:bg-black/5 text-slate-600 cursor-pointer"
              aria-label="Previous"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={next}
              className="p-1 rounded-full hover:bg-black/5 text-slate-600 cursor-pointer"
              aria-label="Next"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setShowMobileSearch((s) => !s)}
              className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                showMobileSearch || searchQuery ? 'bg-blue-100 text-[#1a73e8]' : 'text-slate-700 hover:bg-black/5'
              }`}
              aria-label="Search"
            >
              <Search size={17} />
            </button>

            <button
              type="button"
              onClick={() => setIsSchedulePanelOpen((s) => !s)}
              className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                isSchedulePanelOpen ? 'bg-blue-100 text-[#1a73e8]' : 'text-slate-700 hover:bg-black/5'
              }`}
              aria-label="Today's Schedule"
              title="Today's Schedule"
            >
              <PanelRightOpen size={17} />
            </button>

            {canManageCalendarStatuses && (
              <button
                type="button"
                onClick={() => setIsStatusManagerOpen(true)}
                className="p-1.5 rounded-full text-slate-700 hover:bg-black/5 cursor-pointer"
                aria-label="Customize Colors"
                title="Calendar Statuses & Colors"
              >
                <Palette size={17} />
              </button>
            )}

            {/* Today badge button like Google Calendar [8] */}
            <button
              type="button"
              onClick={goToToday}
              className="w-7 h-7 rounded-md border-[1.5px] border-slate-700 flex items-center justify-center text-[11px] font-bold text-slate-800 hover:bg-black/5 cursor-pointer"
              title="Jump to Today"
            >
              {todayDateNum}
            </button>

            {/* Compact View Switcher */}
            <div className="flex items-center bg-black/5 p-0.5 rounded-lg">
              {[
                { id: 'month', short: 'M' },
                { id: 'week', short: 'W' },
                { id: 'day', short: 'D' },
                { id: 'year', short: 'Y' },
              ].map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setView(v.id)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                    view === v.id ? 'bg-white text-[#1a73e8] shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  {v.short}
                </button>
              ))}
            </div>

            {onSwitchToList && (
              <button
                type="button"
                onClick={onSwitchToList}
                className="p-1.5 rounded-full text-slate-700 hover:bg-black/5 cursor-pointer"
                title="List View"
              >
                <List size={17} />
              </button>
            )}
          </div>
        </div>

        {/* Mobile Quick Actions & Status Legend Strip */}
        <div className="flex md:hidden items-center gap-1.5 px-2.5 py-1.5 bg-[#fdf8f6] border-t border-slate-200/70 overflow-x-auto scrollbar-none">
          <button
            type="button"
            onClick={handleOpenNewAppointmentPage}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus size={12} />
            <span>Book</span>
          </button>
          <button
            type="button"
            onClick={() => handleOpenTaskDrawer('task')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ListChecks size={12} />
            <span>+ Task</span>
          </button>
          <button
            type="button"
            onClick={() => handleOpenTaskDrawer('reminder')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Timer size={12} />
            <span>+ Reminder</span>
          </button>
          <button
            type="button"
            onClick={() => setIsWaitlistModalOpen(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Activity size={12} />
            <span>Waitlist ({stats.waitlistCount || 0})</span>
          </button>
          {gcalStatus.connected && (
            <button
              type="button"
              onClick={() => setShowGoogleEvents((prev) => !prev)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                showGoogleEvents
                  ? 'bg-[#E6F4EA] border-[#0B8043]/40 text-[#137333]'
                  : 'bg-white border-slate-200 text-slate-600'
              }`}
            >
              <span className="font-extrabold text-[#4285F4]">G</span>
              <span>Google Cal</span>
            </button>
          )}
        </div>

        {/* Mobile Expandable Search & Doctor Filter */}
        {showMobileSearch && (
          <div className="md:hidden px-3 py-2 bg-white border-t border-slate-100 flex items-center gap-2">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search patient or reason..."
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-100 rounded-lg outline-none text-slate-800"
                autoFocus
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400"
                >
                  <X size={13} />
                </button>
              )}
            </div>
            <select
              value={doctorFilter}
              onChange={(e) => setDoctorFilter(e.target.value)}
              className="text-xs bg-slate-100 rounded-lg px-2 py-1.5 text-slate-700 outline-none max-w-[120px]"
            >
              <option value="all">All Drs</option>
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  Dr. {d.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Mobile Expandable Mini Month Picker */}
        {showMobileMiniCal && (
          <div className="md:hidden px-3 py-2.5 bg-white border-t border-slate-200 shadow-md">
            {renderMiniCalendar(() => setShowMobileMiniCal(false))}
          </div>
        )}
      </div>
    );
  };

  const renderDays = () => {
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const todayDow = new Date().getDay();
    return (
      <div className="grid grid-cols-7 bg-[#fdf8f6] md:bg-white border-b border-slate-200/80 shrink-0">
        {days.map((day, i) => (
          <div
            key={i}
            className={`py-1.5 md:py-2 text-center text-[11px] font-medium md:uppercase tracking-normal md:tracking-wider ${
              i === todayDow ? 'text-[#8b5e3c] md:text-[#1a73e8] font-semibold' : 'text-slate-600 md:text-slate-500'
            }`}
          >
            {day}
          </div>
        ))}
      </div>
    );
  };

  const renderCells = () => {
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(monthStart);
    const startDate = startOfWeek(monthStart);
    const endDate = endOfWeek(monthEnd);

    const allDays = eachDayOfInterval({ start: startDate, end: endDate });
    const weeksCount = Math.max(5, Math.ceil(allDays.length / 7));

    return (
      <div
        className="flex-1 grid grid-cols-7 min-h-0 bg-white overflow-hidden"
        style={{ gridTemplateRows: `repeat(${weeksCount}, minmax(0, 1fr))` }}
      >
        {allDays.map((dayItem) => {
          const cloneDay = dayItem;
          const dayAppointments = filteredAppointments
            .filter((app) => isSameDay(app.start, cloneDay))
            .sort((a, b) => a.start - b.start);
          const dayTasks = getTasksForDate(cloneDay);
          const dayGoogleEvents = getGoogleEventsForDate(cloneDay);
          const combinedCount = dayAppointments.length + dayTasks.length + dayGoogleEvents.length;
          const isCurrentMonth = isSameMonth(dayItem, monthStart);
          const isTodayDate = isToday(dayItem);
          const maxVisible = 3;

          return (
            <div
              key={dayItem.toString()}
              onClick={() => onDateClick(cloneDay)}
              className={`border-r border-b border-slate-200/75 px-0.5 py-1 md:px-1.5 md:py-1 flex flex-col min-h-0 overflow-hidden cursor-pointer group transition-colors hover:bg-blue-50/20 relative ${
                !isCurrentMonth ? 'bg-slate-50/40' : 'bg-white'
              }`}
            >
              {/* Day Number */}
              <div className="flex items-center justify-center mb-0.5 md:mb-1 shrink-0 relative">
                <span
                  className={`inline-flex items-center justify-center text-[11px] md:text-xs font-medium transition-colors ${
                    isTodayDate
                      ? 'bg-[#7c4d2b] md:bg-[#1a73e8] text-white rounded-full min-w-[26px] md:min-w-[26px] h-[20px] md:h-[26px] px-1.5 font-semibold shadow-2xs'
                      : isCurrentMonth
                      ? 'text-slate-800 h-[20px] md:h-[26px] px-1'
                      : 'text-slate-400 h-[20px] md:h-[26px] px-1'
                  }`}
                >
                  {format(dayItem, 'd')}
                </span>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSelectSlot(cloneDay);
                  }}
                  className="hidden md:flex absolute right-0.5 top-0 p-0.5 rounded bg-blue-50 text-[#1a73e8] opacity-0 group-hover:opacity-100 transition-opacity hover:bg-[#1a73e8] hover:text-white cursor-pointer"
                  title="Book Appointment"
                >
                  <Plus size={12} />
                </button>
              </div>

              {/* Events Stack (Google Calendar colored pills on BOTH mobile and desktop) */}
              <div className="flex-1 flex flex-col gap-[2px] min-h-0 overflow-hidden">
                {dayAppointments.slice(0, maxVisible).map((app) => (
                  <div
                    key={app.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelectEvent(app);
                    }}
                    style={getEventPillStyle(app.resource)}
                    className={`px-1 md:px-1.5 py-[1px] md:py-[2px] rounded-[4px] text-[10px] md:text-[11px] leading-[1.25] font-medium truncate cursor-pointer transition-opacity shrink-0 ${getEventPillClasses(
                      app.resource?.status
                    )}`}
                    title={`${format(app.start, 'hh:mm a')} • ${app.resource?.patientName || ''}`}
                  >
                    <span className="hidden md:inline opacity-90 mr-1">
                      {format(app.start, 'h:mm')}
                    </span>
                    <OviaanSourceBadge record={app.resource} size="xs" className="mr-1 align-middle" />
                    <span>{app.resource?.patientName || 'Patient'}</span>
                  </div>
                ))}

                {dayAppointments.length < maxVisible &&
                  dayTasks.slice(0, maxVisible - dayAppointments.length).map((task) => (
                    <div
                      key={`task-${task._id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedTask(task);
                      }}
                      className={`px-1 md:px-1.5 py-[1px] md:py-[2px] rounded-[4px] text-[10px] md:text-[11px] leading-[1.25] font-medium truncate cursor-pointer transition-opacity shrink-0 flex items-center gap-1 ${
                        task.status === 'completed'
                          ? 'bg-purple-200 text-purple-900 line-through opacity-75'
                          : 'bg-[#5B21B6] text-white hover:bg-[#4C1D95]'
                      }`}
                      title={`${task.startTime || ''} • ${task.title}${task.teamMemberName ? ` (${task.teamMemberName})` : ''}`}
                    >
                      <ListChecks size={10} className="hidden md:inline shrink-0" />
                      <span className="truncate">{task.title}</span>
                    </div>
                  ))}

                {dayAppointments.length + dayTasks.length < maxVisible &&
                  dayGoogleEvents
                    .slice(0, maxVisible - dayAppointments.length - dayTasks.length)
                    .map((gEv) => (
                      <div
                        key={gEv.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedGoogleEvent(gEv);
                        }}
                        className="px-1 md:px-1.5 py-[1px] md:py-[2px] rounded-[4px] text-[10px] md:text-[11px] leading-[1.25] font-medium truncate cursor-pointer transition-opacity shrink-0 flex items-center gap-1 bg-[#E6F4EA] text-[#137333] border border-[#0B8043]/30 hover:opacity-85"
                        title={`Google Calendar: ${gEv.title}`}
                      >
                        <span className="hidden md:inline font-extrabold text-[#4285F4] shrink-0 text-[9px]">
                          G
                        </span>
                        <span className="truncate">{gEv.title}</span>
                      </div>
                    ))}

                {combinedCount > maxVisible && (
                  <div className="text-[9px] md:text-[10px] font-semibold text-slate-600 px-1 truncate shrink-0">
                    +{combinedCount - maxVisible} more
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const renderWeek = () => {
    const startDate = startOfWeek(currentMonth);
    const days = eachDayOfInterval({ start: startDate, end: addDays(startDate, 6) });
    const hours = Array.from({ length: 24 }, (_, i) => i);
    const HOUR_HEIGHT = 60;
    const nowMinutes = now.getHours() * 60 + now.getMinutes();

    return (
      <div className="flex-1 flex flex-col min-h-0 bg-white overflow-hidden">
        <div className="flex-1 flex flex-col min-h-0 overflow-x-auto">
          <div className="min-w-[640px] md:min-w-0 flex-1 flex flex-col min-h-0">
            {/* Week Day Column Headers */}
            <div className="grid grid-cols-[52px_1fr] md:grid-cols-[64px_1fr] border-b border-slate-200 bg-white shrink-0">
              <div className="py-2 pr-1.5 flex items-end justify-end text-[10px] font-medium text-slate-400 border-r border-slate-200">
                IST
              </div>
              <div className="grid grid-cols-7">
                {days.map((day, i) => {
                  const isTodayDate = isToday(day);
                  return (
                    <div
                      key={i}
                      onClick={() => onDateClick(day)}
                      className="py-2 text-center cursor-pointer hover:bg-slate-50 transition-colors border-r border-slate-100 last:border-r-0"
                    >
                      <div
                        className={`text-[10px] font-semibold uppercase tracking-wider mb-1 ${
                          isTodayDate ? 'text-[#1a73e8]' : 'text-slate-500'
                        }`}
                      >
                        {format(day, 'EEE')}
                      </div>
                      <div
                        className={`w-9 h-9 mx-auto rounded-full flex items-center justify-center text-lg font-normal ${
                          isTodayDate ? 'bg-[#1a73e8] text-white font-medium' : 'text-slate-700'
                        }`}
                      >
                        {format(day, 'd')}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 24-Hour Scrollable Time Grid */}
            <div ref={weekScrollRef} className="flex-1 overflow-y-auto min-h-0">
              <div className="grid grid-cols-[52px_1fr] md:grid-cols-[64px_1fr]" style={{ height: `${24 * HOUR_HEIGHT}px` }}>
                {/* Left Time Gutter */}
                <div className="relative bg-white border-r border-slate-200 select-none">
                  {hours.map((hour) => (
                    <div
                      key={hour}
                      className="relative"
                      style={{ height: `${HOUR_HEIGHT}px` }}
                    >
                      {hour > 0 && (
                        <span className="absolute -top-2 right-1.5 text-[10px] font-medium text-slate-400">
                          {format(setHours(new Date(), hour), 'h a')}
                        </span>
                      )}
                    </div>
                  ))}
                </div>

                {/* 7 Day Columns */}
                <div className="grid grid-cols-7 relative">
                  {days.map((day, dayIdx) => {
                    const dayAppts = filteredAppointments
                      .filter((app) => isSameDay(app.start, day))
                      .sort((a, b) => a.start - b.start);
                    const dayTasks = getTasksForDate(day);
                    const dayGoogleEvents = getGoogleEventsForDate(day);
                    const isTodayDate = isToday(day);

                    return (
                      <div key={dayIdx} className="relative border-r border-slate-200/80 last:border-r-0">
                        {hours.map((hour) => (
                          <div
                            key={hour}
                            style={{ height: `${HOUR_HEIGHT}px` }}
                            onClick={() => handleSelectSlot(setHours(day, hour))}
                            className="border-b border-slate-100 hover:bg-blue-50/30 transition-colors cursor-pointer"
                          />
                        ))}

                        {/* Red Current-Time Line (Google Calendar style) */}
                        {isTodayDate && (
                          <div
                            className="absolute left-0 right-0 z-20 pointer-events-none flex items-center"
                            style={{ top: `${nowMinutes}px` }}
                          >
                            <div className="w-2.5 h-2.5 rounded-full bg-red-600 -ml-[5px] shrink-0" />
                            <div className="flex-1 h-[2px] bg-red-600" />
                          </div>
                        )}

                        {/* Positioned Appointment Blocks */}
                        {dayAppts.map((app) => {
                          const startMin = app.start.getHours() * 60 + app.start.getMinutes();
                          const sameHourGroup = dayAppts.filter(
                            (other) => other.start.getHours() === app.start.getHours()
                          );
                          const idxInSlot = sameHourGroup.findIndex((o) => o.id === app.id);
                          const countInSlot = Math.max(1, sameHourGroup.length);
                          const widthPct = 100 / countInSlot;
                          const leftPct = idxInSlot * widthPct;

                          return (
                            <div
                              key={app.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSelectEvent(app);
                              }}
                              style={{
                                top: `${startMin}px`,
                                height: '28px',
                                left: `calc(${leftPct}% + 2px)`,
                                width: `calc(${widthPct}% - 4px)`,
                                ...getEventPillStyle(app.resource),
                              }}
                              className={`absolute z-10 px-1.5 py-0.5 rounded-[5px] text-[10px] font-medium shadow-xs cursor-pointer overflow-hidden leading-tight ${getEventPillClasses(
                                app.resource?.status
                              )}`}
                              title={`${format(app.start, 'hh:mm a')} • ${app.resource?.patientName || ''}`}
                            >
                              <div className="truncate font-semibold flex items-center gap-1">
                                <OviaanSourceBadge record={app.resource} size="xs" />
                                <span className="truncate">{app.resource?.patientName || 'Patient'}</span>
                              </div>
                              <div className="truncate text-[9px] opacity-90">
                                {format(app.start, 'h:mm a')}
                              </div>
                            </div>
                          );
                        })}

                        {/* Positioned Calendar Task Blocks */}
                        {dayTasks.map((task) => {
                          const [sh = 16, sm = 0] = String(task.startTime || '16:00').split(':').map(Number);
                          const startMin = (Number.isFinite(sh) ? sh : 16) * 60 + (Number.isFinite(sm) ? sm : 0);
                          return (
                            <div
                              key={`week-task-${task._id}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedTask(task);
                              }}
                              style={{
                                top: `${startMin}px`,
                                height: '28px',
                                left: '2px',
                                width: 'calc(100% - 4px)',
                              }}
                              className={`absolute z-10 px-1.5 py-0.5 rounded-[5px] text-[10px] font-medium shadow-xs cursor-pointer overflow-hidden leading-tight ${
                                task.status === 'completed'
                                  ? 'bg-purple-200 text-purple-900 line-through opacity-80'
                                  : 'bg-[#5B21B6] text-white hover:bg-[#4C1D95]'
                              }`}
                              title={`${task.startTime || ''} • ${task.title}`}
                            >
                              <div className="truncate font-semibold flex items-center gap-1">
                                <ListChecks size={10} className="shrink-0" />
                                <span className="truncate">{task.title}</span>
                              </div>
                              <div className="truncate text-[9px] opacity-90">
                                {task.teamMemberName || task.startTime}
                              </div>
                            </div>
                          );
                        })}

                        {/* Connected Google Calendar Event Blocks */}
                        {dayGoogleEvents.map((gEv) => {
                          const startDt = gEv.start ? new Date(gEv.start) : null;
                          const startMin =
                            gEv.allDay || !startDt || Number.isNaN(startDt.getTime())
                              ? 9 * 60
                              : startDt.getHours() * 60 + startDt.getMinutes();
                          return (
                            <div
                              key={`week-${gEv.id}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedGoogleEvent(gEv);
                              }}
                              style={{
                                top: `${startMin}px`,
                                height: '28px',
                                left: '2px',
                                width: 'calc(100% - 4px)',
                              }}
                              className="absolute z-10 px-1.5 py-0.5 rounded-[5px] text-[10px] font-medium shadow-xs cursor-pointer overflow-hidden leading-tight bg-[#E6F4EA] text-[#137333] border border-[#0B8043]/40 hover:opacity-90"
                              title={`Google Calendar: ${gEv.title}`}
                            >
                              <div className="truncate font-semibold flex items-center gap-1">
                                <span className="font-extrabold text-[#4285F4] shrink-0 text-[9px]">
                                  G
                                </span>
                                <span className="truncate">{gEv.title}</span>
                              </div>
                              <div className="truncate text-[9px] opacity-85">
                                {gEv.allDay
                                  ? 'All day'
                                  : startDt && !Number.isNaN(startDt.getTime())
                                  ? format(startDt, 'h:mm a')
                                  : 'Google Calendar'}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderYear = () => {
    const year = currentMonth.getFullYear();
    const months = Array.from({ length: 12 }, (_, mIdx) => new Date(year, mIdx, 1));
    const dayLetters = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

    return (
      <div className="flex-1 overflow-y-auto min-h-0 bg-white px-3 sm:px-8 py-4 sm:py-6 pb-24 md:pb-8">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 sm:gap-x-8 gap-y-6 max-w-6xl mx-auto">
          {months.map((monthDate) => {
            const mStart = startOfMonth(monthDate);
            const sDate = startOfWeek(mStart);
            // Always render 6 full weeks (42 days) so every month aligns cleanly
            const gridDays = Array.from({ length: 42 }, (_, idx) => addDays(sDate, idx));

            return (
              <div
                key={monthDate.getMonth()}
                onClick={() => {
                  setCurrentMonth(monthDate);
                  setMiniCalMonth(monthDate);
                  setView('month');
                }}
                className="cursor-pointer select-none group"
              >
                <div className="mb-2 px-1">
                  <span className="text-sm sm:text-[15px] font-medium text-slate-800 group-hover:text-[#1a73e8] transition-colors">
                    {format(monthDate, 'MMMM')}
                  </span>
                </div>

                <div className="grid grid-cols-7 text-center mb-1">
                  {dayLetters.map((letter, idx) => (
                    <div key={idx} className="text-[10px] sm:text-[11px] font-medium text-slate-500 py-0.5">
                      {letter}
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-y-0.5 text-center">
                  {gridDays.map((d) => {
                    const inMonth = isSameMonth(d, mStart);
                    const isTodayDate = isToday(d);
                    const isSelected = inMonth && isSameDay(d, selectedDate);
                    const hasAppt =
                      inMonth && filteredAppointments.some((app) => isSameDay(app.start, d));

                    return (
                      <div
                        key={d.toString()}
                        className="flex flex-col items-center justify-center relative py-[1px]"
                      >
                        <span
                          className={`w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center text-[11px] sm:text-xs transition-colors ${
                            isTodayDate && inMonth
                              ? 'bg-[#1a73e8] text-white font-semibold'
                              : isSelected
                              ? 'bg-[#d2e3fc] text-[#174ea6] font-semibold'
                              : inMonth
                              ? 'text-slate-800 group-hover:bg-slate-50'
                              : 'text-slate-400'
                          }`}
                        >
                          {format(d, 'd')}
                        </span>
                        {hasAppt && !isTodayDate && (
                          <span className="w-1 h-1 rounded-full bg-[#1a73e8] -mt-0.5" />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderDay = () => {
    // Generate all days in the current month for the circle date strip
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(monthStart);
    const daysInMonth = eachDayOfInterval({ start: monthStart, end: monthEnd });

    // Appointments for the selected day
    const dayAppointments = filteredAppointments
      .filter(app => isSameDay(app.start, selectedDate))
      .sort((a, b) => a.start - b.start);

    // Apply dayFilter if not 'all'
    const displayedAppointments = dayAppointments.filter(app => {
      if (dayFilter === 'all') return true;
      const s = (app.resource?.status || '').toLowerCase();
      if (dayFilter === 'confirmed') return !s || s === 'confirmed' || s === 'pending';
      if (dayFilter === 'arrived') return s === 'arrived' || s === 'waiting';
      if (dayFilter === 'withDr') return s === 'in-progress' || s === 'with-doctor';
      if (dayFilter === 'completed') return s === 'completed' || s === 'checkout';
      if (dayFilter === 'cancelled') return s === 'cancelled';
      return true;
    });

    const statusCounts = {
      all: dayAppointments.length,
      confirmed: dayAppointments.filter(a => {
        const s = (a.resource?.status || '').toLowerCase();
        return !s || s === 'confirmed' || s === 'pending';
      }).length,
      arrived: dayAppointments.filter(a => ['arrived', 'waiting'].includes((a.resource?.status || '').toLowerCase())).length,
      withDr: dayAppointments.filter(a => ['in-progress', 'with-doctor'].includes((a.resource?.status || '').toLowerCase())).length,
      completed: dayAppointments.filter(a => ['completed', 'checkout'].includes((a.resource?.status || '').toLowerCase())).length,
      cancelled: dayAppointments.filter(a => (a.resource?.status || '').toLowerCase() === 'cancelled').length,
    };

    return (
      <div className="bg-slate-50/60 flex-1 flex flex-col min-h-0 overflow-hidden">
        {/* TOP BAR: Month Title, Quick Switch to Calendar, Print Button, Book Slot */}
        <div className="p-2 sm:p-3 md:p-4 bg-white border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 sm:gap-3 shrink-0">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              onClick={() => setView('month')}
              className="flex items-center gap-1 px-2.5 sm:px-3 py-1 sm:py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-normal sm:font-bold transition-all"
              title="Back to Calendar"
            >
              <CalendarDays size={14} className="text-slate-500" />
              <span>Calendar</span>
            </button>
            <span className="text-slate-300">|</span>
            <div className="flex items-center gap-0.5 sm:gap-1">
              <button
                onClick={prev}
                className="p-1 sm:p-1.5 hover:bg-slate-100 rounded-lg text-slate-600 transition-colors"
                title="Previous Day"
              >
                <ChevronLeft size={15} />
              </button>
              <span className="text-xs md:text-sm font-normal md:font-black text-slate-800 px-1">
                {format(currentMonth, 'MMMM yyyy')}
              </span>
              <button
                onClick={next}
                className="p-1 sm:p-1.5 hover:bg-slate-100 rounded-lg text-slate-600 transition-colors"
                title="Next Day"
              >
                <ChevronRight size={15} />
              </button>
            </div>
            <button
              onClick={goToToday}
              className="px-2 sm:px-2.5 py-0.5 sm:py-1 text-[10px] font-normal md:font-black uppercase tracking-normal text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors ml-0.5 sm:ml-1"
            >
              Today
            </button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              onClick={handlePrintDailySchedule}
              className="flex items-center gap-1 px-2.5 sm:px-3.5 py-1.5 sm:py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-normal sm:font-bold shadow-sm transition-all cursor-pointer"
              title="Print all appointments and doctor notes for this date"
            >
              <Printer size={13} />
              <span className="hidden sm:inline">Print Day Schedule</span>
              <span className="sm:hidden">Print</span>
            </button>
            <button
              onClick={() => handleSelectSlot(selectedDate)}
              className="flex items-center gap-1 px-2.5 sm:px-3.5 py-1.5 sm:py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-normal sm:font-bold shadow-sm transition-all cursor-pointer"
            >
              <UserPlus size={13} />
              <span>Book Appointment</span>
            </button>
          </div>
        </div>

        {/* CIRCLE DATE STRIP: 1 to 28/30/31 side by side in small circles */}
        <div className="bg-white border-b border-slate-200/80 px-1.5 sm:px-2 py-1 sm:py-1.5 shadow-xs">
          <div className="flex items-center gap-1 sm:gap-1.5 overflow-x-auto scrollbar-thin pb-0.5">
            {daysInMonth.map((day) => {
              const isCurrentSelected = isSameDay(day, selectedDate);
              const isTodayDate = isToday(day);
              const dayApptsCount = filteredAppointments.filter(a => isSameDay(a.start, day)).length;

              return (
                <button
                  key={day.toString()}
                  type="button"
                  onClick={() => setSelectedDate(day)}
                  className={`flex flex-col items-center justify-center min-w-[32px] sm:min-w-[36px] py-0.5 px-0.5 sm:px-1 rounded-xl transition-all group shrink-0 cursor-pointer ${
                    isCurrentSelected
                      ? 'bg-blue-50 ring-2 ring-blue-500 shadow-2xs'
                      : 'hover:bg-slate-100'
                  }`}
                >
                  <span className={`text-[9px] font-normal sm:font-bold uppercase tracking-normal ${
                    isCurrentSelected
                      ? 'text-blue-600 font-semibold sm:font-black'
                      : isTodayDate
                        ? 'text-blue-500 font-normal sm:font-bold'
                        : 'text-slate-400 group-hover:text-slate-600'
                  }`}>
                    {format(day, 'EEE')}
                  </span>
                  
                  {/* Small Circle */}
                  <div className={`w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center text-[10px] sm:text-[11px] font-normal sm:font-extrabold transition-all relative ${
                    isCurrentSelected
                      ? 'bg-blue-600 text-white shadow-xs scale-105 font-medium sm:font-bold'
                      : isTodayDate
                        ? 'bg-blue-100 text-blue-700 border border-blue-400'
                        : 'bg-slate-100 text-slate-700 group-hover:bg-slate-200'
                  }`}>
                    {format(day, 'd')}
                    
                    {/* Appointment indicator dot */}
                    {dayApptsCount > 0 && (
                      <span className={`absolute -top-0.5 -right-0.5 w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full border border-white ${
                        isCurrentSelected ? 'bg-amber-400' : 'bg-blue-600'
                      }`} />
                    )}
                  </div>

                  {/* Day count */}
                  {dayApptsCount > 0 ? (
                    <span className={`text-[8px] font-normal sm:font-bold leading-none mt-0.5 ${
                      isCurrentSelected ? 'text-blue-600 font-medium sm:font-black' : 'text-slate-400'
                    }`}>
                      {dayApptsCount}
                    </span>
                  ) : (
                    <span className="text-[8px] text-transparent leading-none mt-0.5 select-none">•</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* SELECTED DATE HEADER & STATUS FILTERS */}
        <div className="px-2.5 sm:px-4 py-1.5 sm:py-2 bg-slate-50 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-1.5 sm:gap-2 text-xs">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <span className="font-normal sm:font-extrabold text-slate-800 text-xs sm:text-sm">
              {format(selectedDate, 'EEEE, dd MMMM yyyy')}
            </span>
            <span className="text-slate-400">•</span>
            <span className="text-slate-500 font-normal sm:font-semibold text-xs">
              {dayAppointments.length} patient{dayAppointments.length !== 1 ? 's' : ''}
            </span>
          </div>

          {/* Quick status tabs */}
          <div className="flex items-center gap-1 overflow-x-auto scrollbar-hide bg-white p-0.5 rounded-lg border border-slate-200">
            {[
              { id: 'all', label: 'All', count: statusCounts.all },
              { id: 'confirmed', label: 'Confirmed', count: statusCounts.confirmed },
              { id: 'arrived', label: 'Arrived', count: statusCounts.arrived },
              { id: 'withDr', label: 'With Dr', count: statusCounts.withDr },
              { id: 'completed', label: 'Completed', count: statusCounts.completed },
              { id: 'cancelled', label: 'Cancelled', count: statusCounts.cancelled },
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDayFilter(tab.id)}
                className={`px-2 py-0.5 rounded-md text-[11px] font-normal sm:font-bold transition-all flex items-center gap-1 cursor-pointer ${
                  dayFilter === tab.id
                    ? 'bg-blue-600 text-white shadow-2xs font-medium sm:font-bold'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <span>{tab.label}</span>
                <span className={`text-[9px] px-1 rounded-full font-normal ${
                  dayFilter === tab.id ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-500'
                }`}>
                  {tab.count}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* APPOINTMENT ROWS (VERTICAL: ONE SINGLE COMPACT BOX PER PATIENT, NOTES IN FRONT OF IT) */}
        <div className="flex-1 overflow-y-auto p-2 sm:p-3 space-y-1.5 sm:space-y-2 pb-28 md:pb-6 min-h-0">
          {getTasksForDate(selectedDate).length > 0 && (
            <div className="bg-purple-50/70 border border-purple-200 rounded-xl p-2.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#5B21B6] flex items-center gap-1.5">
                  <ListChecks size={13} />
                  <span>Tasks &amp; Events ({getTasksForDate(selectedDate).length})</span>
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
                {getTasksForDate(selectedDate).map((task) => (
                  <div
                    key={`day-task-${task._id}`}
                    onClick={() => setSelectedTask(task)}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border cursor-pointer transition-all ${
                      task.status === 'completed'
                        ? 'bg-white/70 border-purple-200 text-slate-500 line-through'
                        : 'bg-white border-purple-200 hover:border-[#5B21B6] shadow-2xs'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{task.title}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {task.startTime} – {task.endTime}
                        {task.teamMemberName ? ` • ${task.teamMemberName}` : ''}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                        task.status === 'completed'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-purple-100 text-[#5B21B6]'
                      }`}
                    >
                      {task.status === 'completed' ? 'Completed' : task.eventType || 'Task'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {getGoogleEventsForDate(selectedDate).length > 0 && (
            <div className="bg-[#E6F4EA]/70 border border-[#0B8043]/30 rounded-xl p-2.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#137333] flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded-full bg-white text-[#4285F4] font-extrabold text-[10px] inline-flex items-center justify-center border border-[#0B8043]/25">
                    G
                  </span>
                  <span>
                    Google Calendar ({getGoogleEventsForDate(selectedDate).length})
                  </span>
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
                {getGoogleEventsForDate(selectedDate).map((gEv) => {
                  const st = gEv.start ? new Date(gEv.start) : null;
                  const end = gEv.end ? new Date(gEv.end) : null;
                  const timeText = gEv.allDay
                    ? 'All day'
                    : st && !Number.isNaN(st.getTime())
                    ? `${format(st, 'h:mm a')}${end && !Number.isNaN(end.getTime()) ? ` – ${format(end, 'h:mm a')}` : ''}`
                    : 'Google Calendar';
                  return (
                    <div
                      key={`day-${gEv.id}`}
                      onClick={() => setSelectedGoogleEvent(gEv)}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[#0B8043]/25 bg-white hover:border-[#0B8043] shadow-2xs cursor-pointer transition-all"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{gEv.title}</p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {timeText}
                          {gEv.location ? ` • ${gEv.location}` : ''}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 bg-[#E6F4EA] text-[#137333]">
                        Google
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {displayedAppointments.length === 0 ? (
            <div className="bg-white rounded-xl border border-dashed border-slate-200 p-4 sm:p-8 text-center flex flex-col items-center justify-center">
              <CalendarIcon size={24} className="text-slate-300 mb-1 sm:mb-1.5" />
              <h4 className="text-xs font-normal sm:font-bold text-slate-700">No appointments for this date</h4>
              <p className="text-[11px] font-normal text-slate-400 mt-0.5">
                No scheduled patients on {format(selectedDate, 'd MMMM yyyy')}.
              </p>
              <button
                type="button"
                onClick={() => handleSelectSlot(selectedDate)}
                className="mt-2.5 sm:mt-3 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-normal sm:font-bold shadow-2xs transition-all flex items-center gap-1 cursor-pointer"
              >
                <Plus size={13} />
                <span>Book Appointment</span>
              </button>
            </div>
          ) : (
            displayedAppointments.map((app, index) => {
              const calStatus = resolveEventCalendarStatus(app.resource, calendarStatuses);
              const targetPatientId = app.resource.patientId;
              const isDropUp = index >= displayedAppointments.length - 2 || displayedAppointments.length <= 2;

              return (
                <div
                  key={app.id}
                  className="w-full bg-white rounded-xl border border-gray-200 hover:border-blue-300 hover:shadow-xs transition-all p-2 sm:px-3 sm:py-2 flex flex-col md:flex-row items-start md:items-center justify-between gap-2 sm:gap-3 text-xs"
                >
                  {/* LEFT: Patient Details (Compact 2-3 lines) */}
                  <div className="flex items-center gap-2 sm:gap-2.5 shrink-0 md:w-[45%] lg:w-[40%]">
                    {/* Clickable Avatar */}
                    <button
                      type="button"
                      onClick={() => handlePatientClick(targetPatientId)}
                      className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-blue-50 text-blue-600 font-normal sm:font-extrabold text-xs flex items-center justify-center shrink-0 cursor-pointer hover:bg-blue-600 hover:text-white transition-all shadow-2xs"
                      title="Open Patient Profile"
                    >
                      {app.resource.patientName?.charAt(0) || 'P'}
                    </button>

                    <div className="min-w-0 flex-1">
                      {/* Line 1: Time, Clickable Patient Name, ID, Status */}
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-normal sm:font-bold text-slate-700 bg-slate-100 px-1.5 py-0.2 rounded text-[11px] font-mono shrink-0">
                          {app.resource.time || format(app.start, 'hh:mm a')}
                        </span>
                        <button
                          type="button"
                          onClick={() => handlePatientClick(targetPatientId)}
                          className="inline-flex items-center gap-1.5 font-normal sm:font-bold text-xs sm:text-sm text-slate-900 hover:text-blue-600 hover:underline cursor-pointer truncate text-left"
                          title="Open Patient Profile"
                        >
                          <OviaanSourceBadge record={app.resource} size="xs" />
                          <span className="truncate">{app.resource.patientName}</span>
                        </button>
                        {app.resource.patientId && (
                          <span className="text-[10px] text-slate-500 font-normal bg-slate-50 border border-slate-200 px-1 rounded">
                            ID: {app.resource.patientId}
                          </span>
                        )}
                        <span
                          className="px-2 py-0.5 rounded-full text-[9px] font-semibold uppercase border"
                          style={{
                            backgroundColor: getSoftTintBg(calStatus.color, 0.14),
                            borderColor: getSoftTintBg(calStatus.color, 0.35),
                            color: calStatus.color,
                          }}
                        >
                          {calStatus.label}
                        </span>
                      </div>

                      {/* Line 2: Age, Gender, Phone, Doctor */}
                      <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-slate-500 flex-wrap">
                        <span>Age: {app.resource.patientAge || '—'} {app.resource.gender ? `• ${app.resource.gender}` : ''}</span>
                        {app.resource.phone && (
                          <span className="flex items-center gap-0.5 text-slate-600">
                            • <Phone size={10} className="text-slate-400" /> {app.resource.phone}
                          </span>
                        )}
                        <span className="flex items-center gap-1 text-slate-700 font-medium">
                          • <Stethoscope size={11} className="text-blue-600" /> Dr. {app.resource.doctorName}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* RIGHT: Notes in front of patient info (inside this same box!) */}
                  <div className="flex-1 min-w-0 md:border-l md:border-slate-200 md:pl-3 w-full flex items-center justify-between gap-2">
                    <div 
                      onClick={() => {
                        setEditingNotesApp(app);
                        setNoteInput(app.resource.notes || app.resource.visitNotes || '');
                      }}
                      className="min-w-0 flex-1 cursor-pointer group hover:bg-amber-50/70 p-1.5 rounded-lg transition-all border border-transparent hover:border-amber-200"
                      title="Click to view or edit doctor's notes"
                    >
                      {app.resource.notes || app.resource.visitNotes ? (
                        <div className="flex items-start gap-1.5 text-slate-800">
                          <FileText size={13} className="text-amber-600 shrink-0 mt-0.5 group-hover:scale-110 transition-transform" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1">
                              <span className="font-bold text-amber-900 text-[11px] uppercase">Doctor Note:</span>
                              <span className="text-[10px] text-amber-700 font-semibold opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5 ml-auto">
                                <Edit3 size={10} /> Edit
                              </span>
                            </div>
                            <span className="text-xs font-medium text-slate-800 line-clamp-2 leading-tight">
                              {app.resource.notes || app.resource.visitNotes}
                            </span>
                          </div>
                        </div>
                      ) : app.resource.symptoms || app.resource.reason ? (
                        <div className="flex items-start gap-1.5 text-slate-700">
                          <FileText size={13} className="text-blue-500 shrink-0 mt-0.5 group-hover:scale-110 transition-transform" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1">
                              <span className="font-bold text-slate-800 text-[11px] uppercase">Symptoms/Reason:</span>
                              <span className="text-[10px] text-blue-700 font-semibold opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5 ml-auto">
                                <Edit3 size={10} /> + Add Note
                              </span>
                            </div>
                            <span className="text-xs text-slate-700 italic line-clamp-2 leading-tight">
                              {app.resource.symptoms || app.resource.reason}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between py-0.5">
                          <span className="text-slate-400 italic text-xs flex items-center gap-1">
                            <FileText size={12} className="opacity-40" />
                            No doctor notes recorded
                          </span>
                          <span className="text-[10px] text-amber-700 font-bold opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5">
                            <Edit3 size={10} /> + Add Note
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Inline Note Add/Edit button & Quick Actions */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingNotesApp(app);
                          setNoteInput(app.resource.notes || app.resource.visitNotes || '');
                        }}
                        className={`px-2 py-1 text-[11px] font-bold rounded-lg border transition-colors flex items-center gap-1 cursor-pointer ${
                          app.resource.notes || app.resource.visitNotes
                            ? 'text-amber-800 bg-amber-50 hover:bg-amber-100 border-amber-300'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border-slate-200'
                        }`}
                        title="Add or Edit Notes"
                      >
                        <Edit3 size={11} />
                        <span>{app.resource.notes || app.resource.visitNotes ? 'Edit Note' : '+ Note'}</span>
                      </button>

                      {/* 3-dots actions dropdown trigger */}
                      <button
                        type="button"
                        onClick={(e) => handleActionClick(e, app)}
                        className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                        title="Actions"
                      >
                        <MoreVertical size={16} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  };

  return (
    <div className={`${isEmbedded ? 'h-full w-full flex flex-col bg-white overflow-hidden' : 'md:p-4 h-screen flex flex-col bg-slate-50 overflow-hidden'}`}>

      {!isEmbedded && (
        <div className="mb-4 grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-5 gap-3 md:gap-4 shrink-0 px-2 md:px-0 pt-2 md:pt-0">
          <StatCard 
            title="Total Appts" 
            value={stats.total} 
            icon={<List />} 
            color="blue" 
            onClick={() => setStatusFilter('all')}
            isActive={statusFilter === 'all'}
          />
          <StatCard 
            title="Confirmed" 
            value={stats.confirmed} 
            icon={<CheckCircle />} 
            color="emerald" 
            onClick={() => setStatusFilter('confirmed')}
            isActive={statusFilter === 'confirmed'}
          />
          <StatCard 
            title="Pending" 
            value={stats.pending} 
            icon={<ClockIcon />} 
            color="amber" 
            onClick={() => setStatusFilter('pending')}
            isActive={statusFilter === 'pending'}
          />
          <StatCard 
            title="Cancelled" 
            value={stats.cancelled} 
            icon={<XCircle />} 
            color="rose" 
            onClick={() => setStatusFilter('cancelled')}
            isActive={statusFilter === 'cancelled'}
          />
          <StatCard 
            title="Waitlist" 
            value={stats.waitlistCount} 
            icon={<Activity />} 
            color="indigo" 
            onClick={() => setIsWaitlistModalOpen(true)}
          />
        </div>
      )}

      {/* Full-length & full-breadth Google Calendar Shell */}
      <div className={`flex-1 flex flex-col min-h-0 bg-white overflow-hidden ${isEmbedded ? '' : 'rounded-2xl border border-slate-200 shadow-sm'}`}>
        {renderHeader()}

        <div className="flex-1 flex min-h-0 overflow-hidden">
          {renderDesktopSidebar()}

          <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
            {view === 'month' && renderDays()}
            {view === 'year'
              ? renderYear()
              : view === 'month'
              ? renderCells()
              : view === 'week'
              ? renderWeek()
              : renderDay()}
          </div>

          <TodaySchedulePanel
            isOpen={isSchedulePanelOpen}
            onClose={() => setIsSchedulePanelOpen(false)}
            appointments={appointments}
            calendarStatuses={calendarStatuses}
            scheduleDate={selectedDate}
            canManageStatuses={canManageCalendarStatuses}
            onOpenManageStatuses={() => setIsStatusManagerOpen(true)}
            onSelectCalendarStatus={handleSelectCalendarStatus}
            onToggleStar={handleToggleAppointmentStar}
            onSelectEvent={handleSelectEvent}
          />
        </div>
      </div>

      {/* Once-per-login Google Calendar Connect Popup Modal (Organization Owner / Admin Only) */}
      {showGcalModal && gcalStatus.canManage && !gcalStatus.connected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-900/45 backdrop-blur-[2px]"
            onClick={dismissGcalModalForSession}
          />
          <div className="relative w-full max-w-md rounded-2xl bg-white shadow-2xl border border-slate-200 p-6 animate-in fade-in zoom-in-95">
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700 shrink-0">
                  <CalendarIcon size={17} />
                </div>
                <h3 className="text-lg font-bold text-slate-900 leading-snug">
                  Your whole schedule, in one place
                </h3>
              </div>
              <button
                type="button"
                onClick={dismissGcalModalForSession}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-slate-600 mt-2">
              Connect Google Calendar to automatically sync all your clinic appointments in one place.
            </p>

            {/* 3 Highlight Cards */}
            <div className="grid grid-cols-3 gap-2.5 mt-5">
              <div className="rounded-xl bg-[#faf8f5] border border-slate-100 p-3">
                <RefreshCw size={16} className="text-slate-700 mb-2" />
                <p className="text-xs font-semibold text-slate-900">Instant sync</p>
                <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                  Clinic bookings appear on Google Calendar right away.
                </p>
              </div>
              <div className="rounded-xl bg-[#faf8f5] border border-slate-100 p-3">
                <Lock size={16} className="text-slate-700 mb-2" />
                <p className="text-xs font-semibold text-slate-900">Private to admin</p>
                <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                  Only the organization owner controls this connection.
                </p>
              </div>
              <div className="rounded-xl bg-[#faf8f5] border border-slate-100 p-3">
                <CalendarCheck size={16} className="text-slate-700 mb-2" />
                <p className="text-xs font-semibold text-slate-900">Always updated</p>
                <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                  Reschedules and cancellations update automatically.
                </p>
              </div>
            </div>

            {/* Continue with Google Button */}
            <button
              type="button"
              onClick={handleConnectGoogleCalendar}
              disabled={gcalActionLoading}
              className="mt-5 w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold shadow-2xs disabled:opacity-60 transition-all cursor-pointer"
            >
              {gcalActionLoading ? (
                <Loader2 size={18} className="animate-spin text-slate-600" />
              ) : (
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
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
              )}
              <span>{gcalActionLoading ? 'Connecting...' : 'Continue with Google'}</span>
            </button>

            <p className="text-[11px] text-slate-400 text-center mt-3">
              You can manage or disconnect anytime from Admin Profile &rarr; Connected Apps.
            </p>

            {/* Footer */}
            <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                <ShieldCheck size={15} className="text-emerald-600 shrink-0" />
                <span>Private &amp; encrypted OAuth sync</span>
              </div>
              <button
                type="button"
                onClick={dismissGcalModalForSession}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900 px-2 py-1 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Skip for now
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Floating '+' Create Button (Google Calendar style) */}
      {view !== 'day' && (
        <button
          type="button"
          onClick={() => handleSelectSlot(selectedDate)}
          className="md:hidden fixed bottom-[126px] right-4 z-30 w-13 h-13 rounded-2xl bg-[#f7d8c9] text-slate-900 border border-[#eabfb0] shadow-lg flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
          aria-label="Create Appointment"
          title="Book Appointment"
        >
          <Plus size={24} className="stroke-[2.2]" />
        </button>
      )}

      {/* Modals */}
      {isBookingModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            onClick={closeModals}
          />
          <div className="relative bg-white rounded-xl shadow-2xl w-full max-w-6xl max-h-[90vh] overflow-y-auto">
            <NewAppointmentForm
              onClose={closeModals}
              onSuccess={async () => {
                await fetchAppointments();
                closeModals();
              }}
              initialData={{
                date: bookingSlotInfo?.start ? format(bookingSlotInfo.start, 'yyyy-MM-dd') : '',
                time: '',
                ...(rebookData ? {
                  patientId: rebookData.patientId,
                  doctorId: rebookData.doctorId,
                  department: rebookData.department || rebookData.specialty,
                  procedure: rebookData.reason,
                  patientName: rebookData.patientName,
                  fullName: rebookData.fullName || rebookData.patientName || '',
                  designation: rebookData.designation || '',
                  firstName: rebookData.firstName || rebookData.patientName?.split(' ')[0] || '',
                  lastName: rebookData.lastName || rebookData.patientName?.split(' ').slice(1).join(' ') || '',
                  phone: rebookData.patientPhone,
                  email: rebookData.patientEmail,
                  gender: rebookData.gender,
                  age: rebookData.patientAge,
                  ageType: rebookData.ageType || 'Year',
                  bloodGroup: rebookData.bloodGroup,
                  dateOfBirth: rebookData.dateOfBirth,
                  streetAddress: rebookData.address,
                  city: rebookData.city,
                  state: rebookData.state,
                  postalCode: rebookData.zip
                } : {}),
                ...(editingEvent ? {
                  id: editingEvent.id,
                  patientId: editingEvent.resource.patientId,
                  doctorId: editingEvent.resource.doctorId,
                  department: editingEvent.resource.specialty || '',
                  date: editingEvent.resource.date || (editingEvent.start ? format(editingEvent.start, 'yyyy-MM-dd') : ''),
                  time: editingEvent.resource.rawApp?.time ?? '',
                  procedure: editingEvent.resource.reason,
                  symptoms: editingEvent.resource.symptoms || editingEvent.resource.reason || '',
                  notes: editingEvent.resource.notes || editingEvent.resource.visitNotes || '',
                  patientName: editingEvent.resource.patientName,
                  // Map resource fields to NewAppointmentForm props
                  firstName: editingEvent.resource.firstName,
                  lastName: editingEvent.resource.lastName,
                  phone: editingEvent.resource.phone,
                  email: editingEvent.resource.email,
                  gender: editingEvent.resource.gender,
                  designation: editingEvent.resource.designation,
                  age: editingEvent.resource.patientAge,
                  ageType: editingEvent.resource.ageType,
                } : {})
              }}
            />
          </div>
        </div>
      )}

      <AppointmentDetailsModal
        isOpen={isDetailsModalOpen}
        onClose={closeModals}
        event={selectedEvent}
        onCancel={handleCancelAppointment}
        onComplete={handleMarkComplete}
        onReschedule={handleOpenReschedule}
        calendarStatuses={calendarStatuses}
        onChangeCalendarStatus={handleSelectCalendarStatus}
        onEditNotes={(app) => {
          setIsDetailsModalOpen(false);
          setEditingNotesApp(app);
          setNoteInput(app.resource?.notes || app.resource?.visitNotes || '');
        }}
      />

      {canManageCalendarStatuses && (
        <CalendarStatusManagerModal
          isOpen={isStatusManagerOpen}
          onClose={() => setIsStatusManagerOpen(false)}
          statuses={calendarStatuses}
          onSave={handleSaveCalendarStatuses}
        />
      )}

      <WaitlistModal
        isOpen={isWaitlistModalOpen}
        onClose={() => setIsWaitlistModalOpen(false)}
        waitlist={waitlist}
        onSchedule={handleScheduleFromWaitlist}
        onRemove={handleRemoveFromWaitlist}
        onUpdatePriority={handleUpdateWaitlistPriority}
      />

      <AddToWaitlistModal
        isOpen={isAddToWaitlistModalOpen}
        onClose={() => setIsAddToWaitlistModalOpen(false)}
        onAdd={handleAddToWaitlist}
        doctors={doctors}
        patients={patients}
      />

      {/* Modal to Add / Edit Doctor's Notes */}
      {editingNotesApp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setEditingNotesApp(null)}
          />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-amber-100 text-amber-800 rounded-xl">
                  <FileText size={18} />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-800">
                    Doctor's Notes
                  </h3>
                  <p className="text-xs text-slate-500">
                    Patient: {editingNotesApp.resource.patientName} (ID: {editingNotesApp.resource.patientId || 'N/A'})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingNotesApp(null)}
                className="p-1 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
              >
                <XCircle size={20} />
              </button>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 mb-1.5 block">
                Clinical Remarks & Instructions
              </label>
              <textarea
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Enter doctor notes, instructions, procedure details..."
                rows={5}
                className="w-full border border-gray-300 rounded-xl p-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white"
                autoFocus
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setEditingNotesApp(null)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveNotes}
                disabled={isSavingNote}
                className="px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-all shadow-sm flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {isSavingNote ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                <span>Save Notes</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Printable Daily Schedule Document */}
      <div id="printable-daily-schedule" className="hidden print:block p-8 bg-white text-black font-sans">
        {/* Print Header */}
        <div className="border-b-2 border-slate-900 pb-4 mb-4 flex justify-between items-start">
          <div>
            <h1 className="text-2xl font-black text-slate-900 uppercase tracking-tight">
              {user?.organization?.name || user?.organizationId?.name || 'Clinic Management'}
            </h1>
            <p className="text-xs text-slate-600 font-bold mt-0.5 uppercase tracking-wide">
              Daily Appointment Schedule & Doctor's Notes
            </p>
          </div>
          <div className="text-right">
            <h2 className="text-sm font-extrabold text-slate-900">
              {format(selectedDate, 'EEEE, d MMMM yyyy')}
            </h2>
            <p className="text-xs text-slate-600 font-semibold mt-0.5">
              Total Scheduled Patients: {filteredAppointments.filter(app => isSameDay(app.start, selectedDate)).length}
            </p>
          </div>
        </div>

        {/* Patients List Table / Rows */}
        <div className="space-y-4">
          {filteredAppointments
            .filter(app => isSameDay(app.start, selectedDate))
            .sort((a, b) => a.start - b.start)
            .map((app, index) => (
              <div
                key={app.id}
                className="border border-slate-300 rounded-lg p-3 flex gap-4 text-xs page-break-inside-avoid"
                style={{ pageBreakInside: 'avoid' }}
              >
                {/* Number & Time */}
                <div className="w-24 shrink-0 border-r border-slate-200 pr-3 flex flex-col justify-center">
                  <span className="font-black text-slate-900 text-sm">#{index + 1}</span>
                  <span className="font-bold text-slate-800 mt-1">{app.resource.time || format(app.start, 'hh:mm a')}</span>
                  <span className="text-[10px] font-black uppercase mt-1 px-1.5 py-0.5 bg-slate-100 rounded inline-block text-slate-800 self-start">
                    {app.resource.status || 'Confirmed'}
                  </span>
                </div>

                {/* Patient & Doctor Info */}
                <div className="w-1/3 shrink-0 border-r border-slate-200 pr-3 space-y-1">
                  <div className="font-black text-slate-900 text-sm inline-flex items-center gap-1.5">
                    <OviaanSourceBadge record={app.resource} size="xs" />
                    <span>{app.resource.patientName}</span>
                  </div>
                  {app.resource.patientId && (
                    <div className="text-[11px] font-bold text-slate-700">ID: {app.resource.patientId}</div>
                  )}
                  <div className="text-slate-700">
                    Age: {app.resource.patientAge || '—'} {app.resource.gender ? `• ${app.resource.gender}` : ''}
                  </div>
                  {app.resource.phone && (
                    <div className="text-slate-700 font-medium">Phone: {app.resource.phone}</div>
                  )}
                  <div className="text-slate-900 font-bold pt-1">
                    Doctor: Dr. {app.resource.doctorName}
                  </div>
                </div>

                {/* Doctor's Notes & Remarks */}
                <div className="flex-1 space-y-1.5 pl-1">
                  <div className="font-bold text-slate-900 uppercase text-[10px] tracking-wider border-b border-slate-200 pb-0.5">
                    Doctor's Notes & Clinical Remarks:
                  </div>
                  {app.resource.notes ? (
                    <div className="text-slate-900 font-medium whitespace-pre-wrap">
                      {app.resource.notes}
                    </div>
                  ) : null}
                  {app.resource.visitNotes ? (
                    <div className="text-slate-800 italic">
                      <span className="font-bold not-italic">Consultation: </span>
                      {app.resource.visitNotes}
                    </div>
                  ) : null}
                  {(app.resource.symptoms || app.resource.reason) ? (
                    <div className="text-slate-700 text-[11px]">
                      <span className="font-bold">Symptoms / Reason: </span>
                      {app.resource.symptoms || app.resource.reason}
                    </div>
                  ) : null}
                  {!app.resource.notes && !app.resource.visitNotes && !app.resource.symptoms && !app.resource.reason && (
                    <div className="text-slate-400 italic">No notes recorded</div>
                  )}
                </div>
              </div>
            ))}
        </div>

        {/* Print Footer */}
        <div className="border-t border-slate-300 mt-6 pt-2 text-[10px] text-slate-500 flex justify-between">
          <span>Printed on {format(new Date(), 'dd/MM/yyyy, p')}</span>
          <span>Computer Generated Schedule • Confidential Medical Record</span>
        </div>
      </div>



      {/* FIXED VIEWPORT DOWNSIDE ACTION MENU (NEVER CLIPPED, FULL VIEW) */}
      {openActionId && activeActionApp && (
        <div
          style={{
            position: 'fixed',
            top: `${actionMenuPos.top}px`,
            right: `${actionMenuPos.right}px`,
            zIndex: 9999,
          }}
          onClick={(e) => e.stopPropagation()}
          className="w-48 bg-white border border-gray-200 rounded-xl shadow-2xl py-1 animate-in fade-in zoom-in-95 select-none"
        >
          <button
            type="button"
            onClick={() => {
              handlePatientClick(activeActionApp.resource.patientId);
              setOpenActionId(null);
              setActiveActionApp(null);
            }}
            className="w-full text-left px-3.5 py-2 text-xs font-semibold text-blue-600 hover:bg-blue-50 flex items-center gap-2 border-b border-gray-100 cursor-pointer"
          >
            <User size={13} />
            <span>View Profile</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const app = activeActionApp;
              setOpenActionId(null);
              setActiveActionApp(null);
              setEditingNotesApp(app);
              setNoteInput(app?.resource?.notes || app?.resource?.visitNotes || '');
            }}
            className="w-full text-left px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-50 flex items-center gap-2 border-b border-gray-100 cursor-pointer"
          >
            <Edit3 size={12} className="text-amber-600" />
            <span>{activeActionApp?.resource?.notes || activeActionApp?.resource?.visitNotes ? 'Edit Doctor Note' : '+ Add Doctor Note'}</span>
          </button>
          <div className="px-3.5 py-1 text-[9px] font-black uppercase tracking-wider text-gray-400 bg-slate-50">
            Set Status
          </div>
          <button
            type="button"
            onClick={() => {
              handleStatusUpdate(activeActionApp.id, 'arrived');
              setOpenActionId(null);
              setActiveActionApp(null);
            }}
            className="w-full text-left px-3.5 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-50 flex items-center gap-2 cursor-pointer"
          >
            <UserCheck size={12} />
            <span>Mark Arrived</span>
          </button>
          <button
            type="button"
            onClick={() => {
              handleStatusUpdate(activeActionApp.id, 'in-progress');
              setOpenActionId(null);
              setActiveActionApp(null);
            }}
            className="w-full text-left px-3.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 flex items-center gap-2 cursor-pointer"
          >
            <Stethoscope size={12} />
            <span>Mark With Doctor</span>
          </button>
          <button
            type="button"
            onClick={() => {
              handleStatusUpdate(activeActionApp.id, 'completed');
              setOpenActionId(null);
              setActiveActionApp(null);
            }}
            className="w-full text-left px-3.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 flex items-center gap-2 cursor-pointer"
          >
            <CheckCircle size={12} />
            <span>Mark Checkout</span>
          </button>
          <button
            type="button"
            onClick={() => {
              handleStatusUpdate(activeActionApp.id, 'cancelled');
              setOpenActionId(null);
              setActiveActionApp(null);
            }}
            className="w-full text-left px-3.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 flex items-center gap-2 border-t border-gray-100 cursor-pointer"
          >
            <XCircle size={12} />
            <span>Cancel</span>
          </button>
        </div>
      )}

      {/* NATIVE MOBILE BOTTOM ACTION SHEET FOR DOCTOR */}
      <AnimatePresence>
        {mobileActionApp && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileActionApp(null)}
              className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
            />

            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 26, stiffness: 320 }}
              className="relative w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl p-5 z-10 max-h-[85vh] overflow-y-auto"
            >
              <div className="w-12 h-1.5 bg-slate-300 rounded-full mx-auto mb-4" />

              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3 mb-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-700 font-extrabold flex items-center justify-center text-sm shrink-0">
                    {mobileActionApp.resource.patientName?.charAt(0) || 'P'}
                  </div>
                  <div>
                    <h3 className="font-extrabold text-slate-900 text-sm inline-flex items-center gap-1.5">
                      <OviaanSourceBadge record={mobileActionApp.resource} size="xs" />
                      <span>{mobileActionApp.resource.patientName}</span>
                    </h3>
                    <p className="text-xs text-slate-500 font-medium">
                      {mobileActionApp.resource.time || (mobileActionApp.start ? format(mobileActionApp.start, 'hh:mm a') : '')} • ID: {mobileActionApp.resource.patientId || 'N/A'}
                    </p>
                  </div>
                </div>
                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${getStatusBadge(mobileActionApp.resource.status).bg}`}>
                  {getStatusBadge(mobileActionApp.resource.status).label}
                </span>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    handlePatientClick(mobileActionApp.resource.patientId);
                    setMobileActionApp(null);
                  }}
                  className="w-full flex items-center justify-between p-3 rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100 font-bold text-xs transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <User size={16} />
                    <span>View Patient Profile</span>
                  </div>
                  <ChevronRight size={16} />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const app = mobileActionApp;
                    setMobileActionApp(null);
                    setEditingNotesApp(app);
                    setNoteInput(app.resource.notes || app.resource.visitNotes || '');
                  }}
                  className="w-full flex items-center justify-between p-3 rounded-xl bg-amber-50 text-amber-900 hover:bg-amber-100 font-bold text-xs transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <Edit3 size={16} />
                    <span>{mobileActionApp.resource.notes ? 'Edit Doctor Note' : '+ Add Doctor Note'}</span>
                  </div>
                  <ChevronRight size={16} />
                </button>

                <div className="pt-2">
                  <div className="flex items-center justify-between px-1 mb-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                      Update Calendar Label &amp; Color
                    </span>
                    {canManageCalendarStatuses && (
                      <button
                        type="button"
                        onClick={() => {
                          setMobileActionApp(null);
                          setIsStatusManagerOpen(true);
                        }}
                        className="text-[11px] font-bold text-blue-600 flex items-center gap-1 cursor-pointer"
                      >
                        <Palette size={12} />
                        <span>Customize</span>
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {calendarStatuses.map((st) => {
                      const activeKey = mobileActionApp.resource?.calendarStatusKey;
                      const currentBase = String(mobileActionApp.resource?.status || '').toLowerCase();
                      const isSelected = activeKey
                        ? activeKey === st.key
                        : st.baseStatus === currentBase;
                      return (
                        <button
                          key={st.key}
                          type="button"
                          onClick={() => {
                            handleSelectCalendarStatus(mobileActionApp.id, st);
                            setMobileActionApp(null);
                          }}
                          style={{
                            borderColor: isSelected ? st.color : getSoftTintBg(st.color, 0.35),
                            backgroundColor: isSelected
                              ? getSoftTintBg(st.color, 0.16)
                              : getSoftTintBg(st.color, 0.06),
                          }}
                          className="flex items-center justify-between gap-2 p-2.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer text-left"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-3 h-3 rounded-full shrink-0 border border-black/15"
                              style={{ backgroundColor: st.color }}
                            />
                            <span className="truncate text-slate-800">{st.label}</span>
                          </div>
                          {isSelected && <Check size={13} className="shrink-0" style={{ color: st.color }} />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setMobileActionApp(null)}
                className="mt-4 w-full py-2.5 text-center text-xs font-bold text-slate-500 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
              >
                Close
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Calendar Task Slide-Over Drawer (Images 3 & 4) */}
      <CalendarTaskDrawer
        isOpen={taskDrawer.isOpen}
        initialMode={taskDrawer.mode}
        initialDate={selectedDate}
        editingTask={taskDrawer.editingTask}
        doctors={doctors}
        currentUser={user}
        onClose={() => setTaskDrawer({ isOpen: false, mode: 'task', editingTask: null })}
        onBookAppointment={handleOpenNewAppointmentPage}
        onSaved={fetchCalendarTasks}
      />

      {/* Quick Task Details Modal (Complete / Edit / Delete) */}
      {selectedTask && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs"
          onClick={() => setSelectedTask(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
          >
            <div className="px-5 py-4 bg-[#110a3b] text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                  <ListChecks className="w-4 h-4 text-purple-200" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold truncate">{selectedTask.title}</h3>
                  <p className="text-[11px] text-slate-300 capitalize">
                    {(selectedTask.eventType || 'task').replace(/_/g, ' ')} • {selectedTask.status}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTask(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs sm:text-sm text-slate-700">
              <div className="flex items-center gap-2 text-slate-700 font-semibold">
                <CalendarIcon size={15} className="text-[#5B21B6]" />
                <span>
                  {selectedTask.date} • {selectedTask.startTime} – {selectedTask.endTime}
                  {selectedTask.repeat && selectedTask.repeat !== 'none'
                    ? ` (${selectedTask.repeat})`
                    : ''}
                </span>
              </div>
              {selectedTask.teamMemberName && (
                <div className="flex items-center gap-2 text-slate-600">
                  <User size={15} className="text-[#5B21B6]" />
                  <span>Assigned to: <strong className="text-slate-900">{selectedTask.teamMemberName}</strong></span>
                </div>
              )}
              {selectedTask.description && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 whitespace-pre-wrap">
                  {selectedTask.description}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 flex-wrap">
              <button
                type="button"
                disabled={taskActionLoading}
                onClick={() => handleDeleteTask(selectedTask._id)}
                className="px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Trash2 size={14} />
                <span>Delete</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={taskActionLoading}
                  onClick={() => {
                    const taskToEdit = selectedTask;
                    setSelectedTask(null);
                    handleOpenTaskDrawer(taskToEdit.eventType || 'task', taskToEdit);
                  }}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Edit3 size={14} />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  disabled={taskActionLoading}
                  onClick={() => handleToggleTaskComplete(selectedTask)}
                  className={`px-3.5 py-2 rounded-xl text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                    selectedTask.status === 'completed'
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  <Check size={14} />
                  <span>{selectedTask.status === 'completed' ? 'Reopen' : 'Mark Complete'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Read-only Google Calendar Event Details Modal */}
      {selectedGoogleEvent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs"
          onClick={() => setSelectedGoogleEvent(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
          >
            <div className="px-5 py-4 bg-[#137333] text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-white text-[#4285F4] font-extrabold text-sm flex items-center justify-center shrink-0">
                  G
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold truncate">{selectedGoogleEvent.title}</h3>
                  <p className="text-[11px] text-emerald-100 truncate">
                    Google Calendar{gcalStatus.googleEmail ? ` • ${gcalStatus.googleEmail}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedGoogleEvent(null)}
                className="p-1.5 rounded-lg text-emerald-100 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs sm:text-sm text-slate-700">
              <div className="flex items-center gap-2 text-slate-800 font-semibold">
                <CalendarIcon size={15} className="text-[#137333] shrink-0" />
                <span>
                  {selectedGoogleEvent.allDay
                    ? `${selectedGoogleEvent.startDateYmd || ''} • All day`
                    : selectedGoogleEvent.start
                    ? `${format(new Date(selectedGoogleEvent.start), 'EEE, d MMM yyyy • h:mm a')}${
                        selectedGoogleEvent.end
                          ? ` – ${format(new Date(selectedGoogleEvent.end), 'h:mm a')}`
                          : ''
                      }`
                    : 'Scheduled Event'}
                </span>
              </div>

              {selectedGoogleEvent.location && (
                <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                  <span className="font-bold text-slate-800">Location: </span>
                  {selectedGoogleEvent.location}
                </div>
              )}

              {selectedGoogleEvent.hangoutLink && (
                <a
                  href={selectedGoogleEvent.hangoutLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold hover:bg-blue-100 transition-colors"
                >
                  <span>Join Google Meet</span>
                  <ExternalLink size={13} />
                </a>
              )}

              {selectedGoogleEvent.description && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 whitespace-pre-wrap max-h-40 overflow-y-auto">
                  {selectedGoogleEvent.description}
                </div>
              )}

              <p className="text-[11px] text-slate-400">
                Synced from Google Calendar. Manage or disconnect inside Admin Profile &rarr; Connected Apps.
              </p>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
              {selectedGoogleEvent.htmlLink ? (
                <a
                  href={selectedGoogleEvent.htmlLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <span>Open in Google</span>
                  <ExternalLink size={13} />
                </a>
              ) : (
                <span />
              )}

              <button
                type="button"
                onClick={() => setSelectedGoogleEvent(null)}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          #printable-daily-schedule, #printable-daily-schedule * {
            visibility: visible !important;
          }
          #printable-daily-schedule {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            display: block !important;
            background: white !important;
          }
        }
      `}</style>
    </div>
  );
}

// Sub-components
function StatCard({ title, value, icon, color, onClick, isActive }) {
  const colors = {
    blue: "from-blue-500 to-blue-600 shadow-blue-200 hover:shadow-blue-300",
    emerald: "from-emerald-500 to-emerald-600 shadow-emerald-200 hover:shadow-emerald-300",
    amber: "from-amber-500 to-amber-600 shadow-amber-200 hover:shadow-amber-300",
    rose: "from-rose-500 to-rose-600 shadow-rose-200 hover:shadow-rose-300",
    indigo: "from-indigo-500 to-indigo-600 shadow-indigo-200 hover:shadow-indigo-300"
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.98 }}
      onClick={onClick}
      className={`bg-gradient-to-br ${colors[color]} p-4 md:p-6 rounded-2xl md:rounded-[2rem] shadow-xl text-white cursor-pointer transition-all ${
        isActive ? 'ring-4 ring-white/30 scale-105 shadow-2xl z-10' : 'opacity-90'
      }`}
    >
      <div className="flex items-center justify-between mb-2 md:mb-4">
        <span className="text-[8px] md:text-[10px] font-black uppercase tracking-widest opacity-80">{title}</span>
        <div className="p-1.5 md:p-2 bg-white/20 rounded-lg md:rounded-xl backdrop-blur-md">
          {React.cloneElement(icon, { size: 16 })}
        </div>
      </div>
      <p className="text-xl md:text-3xl font-black">{value}</p>
    </motion.div>
  );
}

export default AppointmentManagment;
