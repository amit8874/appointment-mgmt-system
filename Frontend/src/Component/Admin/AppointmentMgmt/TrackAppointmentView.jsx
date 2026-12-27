import { DoctorScreenHeader, DoctorStatusBadge, DoctorEmptyState } from '../../../components/doctor/OviaanDoctorUI';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Stethoscope, Search, Calendar, RefreshCw, CheckCircle, XCircle, Timer, CalendarDays, X, Loader2, MessageSquare, Sparkles, Zap, FileText, MoreVertical, UserCheck, User, Clock, Edit, Edit3, Plus, ChevronRight } from 'lucide-react';
import { format, parse } from 'date-fns';
import { getSocketUrl } from '../../../services/api';
import api, { whatsappApi } from '../../../services/api';
import { io } from 'socket.io-client';
import { useAuth } from '../../../context/AuthContext';
import { toast } from 'react-toastify';
import DateInput from '../../../components/common/DateInput';
import { getLocalTodayYMD } from '../../../utils/dateUtils';
import OviaanSourceBadge from '../../../components/common/OviaanSourceBadge';

const TrackAppointmentView = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentTime, setCurrentTime] = useState(new Date());
  const [activeFilter, setActiveFilter] = useState('all');
  const [openActionId, setOpenActionId] = useState(null);

  const handlePatientClick = (app) => {
    const targetPatientId = app.patientId || app.patient?._id || app.patient;
    if (!targetPatientId) {
      toast.warning('Patient ID not available for this appointment.');
      return;
    }
    const role = (user?.role || '').toLowerCase();
    if (role === 'receptionist') {
      navigate(`/receptionist/patient/${targetPatientId}`);
    } else {
      navigate(`/admin/patient/${targetPatientId}`);
    }
  };

  useEffect(() => {
    const handleOutsideClick = () => {
      setOpenActionId(null);
    };
    document.addEventListener('click', handleOutsideClick);
    return () => document.removeEventListener('click', handleOutsideClick);
  }, []);

  // Socket state
  const socketRef = useRef(null);

  // Modal State
  const [rescheduleData, setRescheduleData] = useState(null);
  const [cancelData, setCancelData] = useState(null);
  const [availableSlots, setAvailableSlots] = useState([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [processingId, setProcessingId] = useState(null);

  // Visit Notes State
  const [visitNotesData, setVisitNotesData] = useState(null);
  const [isSavingNotes, setIsSavingNotes] = useState(false);

  // AI Summary State
  const [aiSummaryData, setAiSummaryData] = useState(null);
  const [isAiLoading, setIsAiLoading] = useState(false);



  const fetchTodayAppointments = async () => {
    try {
      setLoading(true);
      // Pass local date to ensure we don't get yesterday's appointments based on UTC server time
      const todayDateStr = format(new Date(), 'yyyy-MM-dd');
      const { data } = await api.get(`/appointments/today?date=${todayDateStr}`);
      setAppointments(Array.isArray(data) ? data : (data?.appointments || []));
      setError(null);
    } catch (err) {
      console.error('Error fetching today\'s appointments:', err);
      setError('Failed to load schedule.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTodayAppointments();

    // Initialize Socket.io
    const token = sessionStorage.getItem('token') || localStorage.getItem('token');
    if (!token) return;

    const socketUrl = getSocketUrl();
    const socket = io(socketUrl, {
      auth: { token },
      transports: ['websocket'],
      upgrade: false
    });

    socketRef.current = socket;

    socket.on('connect', () => {
      if (user?.organizationId) {
        socket.emit('join-tenant', user.organizationId);
      }
    });

    socket.on('appointment-updated', (data) => {

      setAppointments(prev => {
        const appointmentId = data.appointmentId || data.appointment?._id || data.appointment?.id;
        if (!appointmentId) return prev;

        const idStr = appointmentId.toString();

        if (data.type === 'cancelled') {
          return prev.filter(app => (app._id || app.id)?.toString() !== idStr);
        }

        const index = prev.findIndex(app => (app._id || app.id)?.toString() === idStr);

        if (index !== -1) {
          console.log(`Updating row index ${index} for ID ${idStr}`);
          const newAppts = [...prev];
          newAppts[index] = data.appointment;
          return newAppts;
        } else {
          // If it's a new appointment or migrated from another collection for today, add it
          const appDateStr = data.appointment?.appointmentDate || data.appointment?.date;
          const todayStr = getLocalTodayYMD();

          if (appDateStr === todayStr) {
            console.log('Adding new appointment for today:', idStr);
            return [...prev, data.appointment];
          }
          return prev;
        }
      });
    });

    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);

    return () => {
      clearInterval(timer);
      if (socketRef.current) socketRef.current.disconnect();
    };
  }, [user?.id || user?._id]);

  const parseTime = (timeStr) => {
    if (!timeStr || typeof timeStr !== 'string') return 0;
    try {
      const startTimePart = timeStr.split('-')[0].trim();
      // Try formats: 11:00 AM, 11:00 (24h), 11:00 (no AM/PM)
      let parsed = parse(startTimePart, 'h:mm a', new Date());
      if (isNaN(parsed.getTime())) {
        parsed = parse(startTimePart, 'HH:mm', new Date());
      }
      if (isNaN(parsed.getTime())) {
        parsed = parse(startTimePart, 'h:mm', new Date());
      }
      return isNaN(parsed.getTime()) ? 0 : parsed.getTime();
    } catch (e) {
      return 0;
    }
  };

  const handleStatusUpdate = async (id, newStatus, extraData = {}) => {
    try {
      setProcessingId(id);
      let res;
      if (newStatus === 'cancelled') {
        res = await api.delete(`/appointments/${id}`);
        if (res.status === 200) {
          setAppointments(prev => prev.filter(app => (app._id || app.id)?.toString() !== id.toString()));
        }
      } else {
        res = await api.patch(`/appointments/${id}/status`, { status: newStatus, ...extraData });
        if (res.status === 200) {
          // Immediate Local Update
          setAppointments(prev => prev.map(app =>
            (app._id || app.id)?.toString() === id.toString() ? res.data : app
          ));
        }
      }
    } catch (err) {
      console.error('Error updating status:', err);
      toast.error(err?.response?.data?.message || 'Failed to update appointment status');
    } finally {
      setProcessingId(null);
    }
  };

  const handleReschedule = async () => {
    if (!rescheduleData.date) {
      toast.error('Please select a date');
      return;
    }
    try {
      setProcessingId(rescheduleData.id);
      const res = await api.patch(`/appointments/${rescheduleData.id}/reschedule`, {
        appointmentDate: rescheduleData.date,
        appointmentTime: rescheduleData.time || ''
      });
      if (res.status === 200) {
        // Immediate Local Update
        setAppointments(prev => prev.map(app =>
          (app._id || app.id)?.toString() === rescheduleData.id.toString() ? res.data : app
        ));
        toast.success('Appointment rescheduled successfully!');
      }
      setRescheduleData(null);
    } catch (err) {
      console.error('Reschedule error:', err);
      toast.error(err?.response?.data?.message || 'Failed to reschedule appointment');
    } finally {
      setProcessingId(null);
    }
  };

  const handleWhatsAppNotify = async (app) => {
    const phone = app.patientPhone?.replace(/\D/g, '');
    if (!phone) return toast.warning('No phone number available for this patient.');

    // For prescriptions, we want to use the template
    const notes = app.visitNotes || app.symptoms || app.reason || "Follow-up required";

    try {
      setProcessingId(app._id);
      const clinicName = user?.organization?.name || user?.organizationId?.name || "Our Clinic";
      const res = await whatsappApi.sendPrescription(phone, app.patientName, notes, clinicName);
      if (res.success) {
        toast.success(`Prescription sent to ${app.patientName} via WhatsApp!`);
      }
    } catch (err) {
      console.error('WhatsApp Error:', err);
      toast.error("Failed to send WhatsApp. Is the 'prescription_share' template approved?");
    } finally {
      setProcessingId(null);
    }
  };

  const handleSaveNotes = async () => {
    if (!visitNotesData?.id) return;
    setIsSavingNotes(true);
    try {
      const payload = {
        notes: visitNotesData.notes,
        visitNotes: visitNotesData.notes
      };

      // 1. Update main appointment route (syncs with clinical notes)
      await api.put(`/appointments/${visitNotesData.id}`, payload);

      // 2. Also ping /notes endpoint for compatibility
      try {
        await api.put(`/appointments/${visitNotesData.id}/notes`, payload);
      } catch (errNotes) {
        // Fallback already satisfied
      }

      toast.success('Doctor notes saved successfully');
      setAppointments(prev => prev.map(app =>
        (app._id || app.id)?.toString() === visitNotesData.id.toString() 
          ? { ...app, notes: visitNotesData.notes, visitNotes: visitNotesData.notes } 
          : app
      ));
      setVisitNotesData(null);
    } catch (err) {
      console.error('Error saving notes:', err);
      toast.error('Failed to save visit notes. Please try again.');
    } finally {
      setIsSavingNotes(false);
    }
  };

  const fetchSlots = async (doctorId, date) => {
    if (!doctorId || !date) return;
    setSlotsLoading(true);
    try {
      const res = await api.get(`/doctors/${doctorId}/slots?date=${date}&allowPast=true`);
      if (res.status === 200 && res.data.available) {
        setAvailableSlots(res.data.slots.map(s => typeof s === 'string' ? s : s.time));
      } else {
        setAvailableSlots([]);
      }
    } catch (err) {
      setAvailableSlots([]);
    } finally {
      setSlotsLoading(false);
    }
  };

  useEffect(() => {
    if (rescheduleData?.doctorId && rescheduleData?.date) {
      fetchSlots(rescheduleData.doctorId, rescheduleData.date);
    }
  }, [rescheduleData?.doctorId, rescheduleData?.date]);

  const handleFetchAiSummary = async (patientId, patientName, currentSymptoms = '') => {
    try {
      setIsAiLoading(true);
      setAiSummaryData({ loading: true, patientName, text: null });

      let baseText = '';
      if (currentSymptoms && currentSymptoms.trim().toLowerCase() !== 'none' && currentSymptoms.trim() !== '') {
        baseText = `📌 CURRENT VISIT REASON:\n${currentSymptoms}\n\n‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾\n🏥 MAYA MEDICAL HISTORY ANALYSIS:\n`;
      } else {
        baseText = `🏥 MAYA MEDICAL HISTORY ANALYSIS:\n`;
      }

      const res = await api.get(`/patients/${patientId}/ai-summary`);
      if (res.status === 200 && res.data.text) {
        setAiSummaryData({ loading: false, patientName, text: baseText + res.data.text });
      } else {
        setAiSummaryData({ loading: false, patientName, text: baseText + 'No prior medical history available on record.' });
      }
    } catch (err) {
      console.error('Error fetching AI Summary:', err);
      let errorText = '';
      if (currentSymptoms && currentSymptoms.trim().toLowerCase() !== 'none' && currentSymptoms.trim() !== '') {
        errorText = `📌 CURRENT VISIT REASON:\n${currentSymptoms}\n\n‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾\n🏥 MAYA MEDICAL HISTORY ANALYSIS:\nNo prior medical history available on record.`;
      } else {
        errorText = `🏥 MAYA MEDICAL HISTORY ANALYSIS:\nNo prior medical history available on record.`;
      }
      setAiSummaryData({ loading: false, patientName, text: errorText });
    } finally {
      setIsAiLoading(false);
    }
  };

  const getStatusInfo = (app) => {
    const status = (app.status || '').toLowerCase();

    if (status === 'completed' || status === 'checkout') {
      return { 
        label: 'Checked Out', 
        shortLabel: 'Checkout', 
        color: 'emerald', 
        bg: 'bg-emerald-50 text-emerald-700 border border-emerald-200' 
      };
    }
    if (status === 'in-progress' || status === 'with-doctor') {
      return { 
        label: 'With Dr', 
        shortLabel: 'With Dr', 
        color: 'purple', 
        bg: 'bg-purple-50 text-purple-700 border border-purple-200' 
      };
    }
    if (status === 'arrived' || status === 'waiting') {
      return { 
        label: 'Arrived', 
        shortLabel: 'Arrived', 
        color: 'amber', 
        bg: 'bg-amber-50 text-amber-700 border border-amber-200' 
      };
    }
    if (status === 'cancelled') {
      return { 
        label: 'Cancelled', 
        shortLabel: 'Cancelled', 
        color: 'slate', 
        bg: 'bg-slate-100 text-slate-600 border border-slate-200' 
      };
    }
    if (status === 'missed') {
      return { 
        label: 'Missed', 
        shortLabel: 'Missed', 
        color: 'rose', 
        bg: 'bg-rose-50 text-rose-700 border border-rose-200' 
      };
    }

    const startTime = parseTime(app.time);
    const now = currentTime.getTime();

    if (startTime > 0 && now > startTime + (20 * 60 * 1000) && status === 'pending') {
      return { 
        label: 'Missed', 
        shortLabel: 'Missed', 
        color: 'rose', 
        bg: 'bg-rose-50 text-rose-700 border border-rose-200' 
      };
    }

    return { 
      label: 'Confirmed', 
      shortLabel: 'Confirmed', 
      color: 'blue', 
      bg: 'bg-blue-50 text-blue-700 border border-blue-200' 
    };
  };

  // Check if date is in the future (after today)
  const isFutureDate = (dateStr) => {
    if (!dateStr) return false;
    const appDate = new Date(dateStr);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    appDate.setHours(0, 0, 0, 0);
    return appDate > today;
  };

  const isCurrentApp = (app) => {
    const status = (app.status || '').toLowerCase();
    if (status === 'in-progress' || status === 'with-doctor') return true;
    if (status === 'completed' || status === 'cancelled' || status === 'missed') return false;

    const startTime = parseTime(app.time);
    const now = currentTime.getTime();
    const duration = 30 * 60 * 1000;

    return startTime > 0 && now >= startTime && now < startTime + duration;
  };

  const counts = useMemo(() => {
    return {
      all: appointments.length,
      confirmed: appointments.filter(a => {
        const s = (a.status || '').toLowerCase();
        return !s || s === 'confirmed' || s === 'pending';
      }).length,
      arrived: appointments.filter(a => ['arrived', 'waiting'].includes((a.status || '').toLowerCase())).length,
      withDr: appointments.filter(a => ['in-progress', 'with-doctor'].includes((a.status || '').toLowerCase())).length,
      completed: appointments.filter(a => ['completed', 'checkout'].includes((a.status || '').toLowerCase())).length,
    };
  }, [appointments]);

  const processedAppointments = useMemo(() => {
    return appointments
      .filter(app => {
        // Search Filter
        const matchesSearch =
          app.patientName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
          app.doctorName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
          app.shortId?.toString().includes(searchTerm) ||
          app.patientId?.toString().toLowerCase().includes(searchTerm.toLowerCase());

        if (!matchesSearch) return false;

        const s = (app.status || '').toLowerCase();

        // Tab Filter
        if (activeFilter === 'all') return true;
        if (activeFilter === 'confirmed') return !s || s === 'confirmed' || s === 'pending';
        if (activeFilter === 'arrived') return s === 'arrived' || s === 'waiting';
        if (activeFilter === 'withDr') return s === 'in-progress' || s === 'with-doctor';
        if (activeFilter === 'completed') return s === 'completed' || s === 'checkout';
        if (activeFilter === 'cancelled') return s === 'cancelled';
        if (activeFilter === 'missed') return getStatusInfo(app).label === 'Missed';
        if (activeFilter === 'rescheduled') return app.isRescheduled === true;

        return true;
      })
      .sort((a, b) => parseTime(a.time) - parseTime(b.time));
  }, [appointments, searchTerm, activeFilter, currentTime]);

  const isReceptionistRoute = window.location.pathname.includes('/receptionist');
  const openCalendarView = () => {
    if (isReceptionistRoute) navigate('/receptionist/appointments');
    else if (typeof window.handleTabChange === 'function') window.handleTabChange('Calendar View');
  };
  const openBookAppointment = () => {
    if (isReceptionistRoute) navigate('/receptionist/new-appointment');
    else if (typeof window.handleTabChange === 'function') window.handleTabChange('New Appointment');
  };

  return (
    <>
      <div className="md:hidden">
    <div className="oviaan-doctor-surface min-h-screen pb-24 sm:pb-8 relative">
      <DoctorScreenHeader
        title="Appointments"
        subtitle={`${format(new Date(), 'EEE, d MMM')} • Live ${format(currentTime, 'hh:mm a')}`}
        onMenu={() => window.dispatchEvent(new CustomEvent('oviaan:toggle-sidebar'))}
        rightSlot={
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={openCalendarView}
              className="w-9 h-9 rounded-xl bg-white border border-[#E9E3FF] text-[#5120C8] flex items-center justify-center shadow-2xs hover:bg-[#EDE7FF] cursor-pointer"
              title="Calendar View"
            >
              <Calendar size={17} />
            </button>
            <button
              type="button"
              onClick={fetchTodayAppointments}
              className="w-9 h-9 rounded-xl bg-white border border-[#E9E3FF] text-slate-600 flex items-center justify-center shadow-2xs hover:bg-[#EDE7FF] cursor-pointer"
              title="Refresh"
            >
              <RefreshCw size={16} className={loading ? 'animate-spin text-[#5120C8]' : ''} />
            </button>
            <button
              type="button"
              onClick={openBookAppointment}
              className="w-9 h-9 rounded-full bg-[#5120C8] text-white flex items-center justify-center shadow-sm active:scale-95 cursor-pointer"
              title="Book Appointment"
            >
              <Plus size={18} />
            </button>
          </div>
        }
      />

      <div className="max-w-6xl mx-auto px-3.5 sm:px-6 pt-3.5 space-y-3.5">
        {/* Search */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              type="text"
              placeholder="Search patient name or ID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10 pr-4 py-2.5 bg-white border border-[#E9E3FF] rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-[#5120C8]/25 focus:border-[#5120C8] w-full shadow-2xs text-[#1E1B4B] placeholder-slate-400"
            />
          </div>
        </div>

        {/* Workflow Filter Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          {[
            { id: 'all', label: 'All', count: counts.all },
            { id: 'confirmed', label: 'Upcoming', count: counts.confirmed },
            { id: 'arrived', label: 'Waiting', count: counts.arrived },
            { id: 'withDr', label: 'In Consultation', count: counts.withDr },
            { id: 'completed', label: 'Completed', count: counts.completed },
            { id: 'cancelled', label: 'Cancelled', count: counts.cancelled || 0 },
          ].map((tab) => {
            const isActive = activeFilter === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveFilter(tab.id)}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-[#5120C8] text-white shadow-sm'
                    : 'bg-white border border-[#E9E3FF] text-slate-600 hover:bg-[#EDE7FF]/60'
                }`}
              >
                <span>{tab.label}</span>
                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                  isActive ? 'bg-white/20 text-white' : 'bg-[#F7F5FF] text-slate-600'
                }`}>
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Appointments Grid */}
        {loading ? (
          <div className="flex items-center justify-center py-20 bg-white rounded-2xl border border-gray-200 shadow-sm">
            <div className="flex items-center gap-3 text-gray-400 font-medium">
              <RefreshCw className="animate-spin text-blue-500" size={24} />
              <span>Syncing live schedule...</span>
            </div>
          </div>
        ) : processedAppointments.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {processedAppointments.map((app) => {
              const status = getStatusInfo(app);
              const isNow = isCurrentApp(app);
              const patientId = (typeof app.patientId === 'object' ? (app.patientId?.patientId || app.patientId?._id) : app.patientId)
                || app.patient?.patientId
                || app.patient?._id
                || (typeof app.patient === 'string' ? app.patient : null)
                || app.patientDetails?.patientId;
              return (
                <div key={app._id} className={`oviaan-card p-4 transition-all relative flex flex-col justify-between min-h-[160px] ${isNow ? 'border-[#5120C8]/50 ring-1 ring-[#5120C8]/20' : ''} ${app.status === 'cancelled' ? 'opacity-65 select-none' : ''}`}>
                  {isNow && <div className="absolute inset-y-0 left-0 w-1 bg-[#5120C8] rounded-l-2xl" />}
                  
                  {/* Card Header (Time & Actions Dropdown) */}
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-[#5120C8] shrink-0" />
                      <span className="text-xs font-bold text-[#1E1B4B]">{app.time?.split('-')[0].trim() || '--:--'}</span>
                      <DoctorStatusBadge status={app.status || 'confirmed'} labelOverride={status.label} />
                    </div>
                    
                    {/* Dropdown Button */}
                    {app.status !== 'cancelled' && (
                      <div className="relative">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenActionId(openActionId === app._id ? null : app._id);
                          }}
                          className="p-1.5 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-50 transition-colors"
                          title="Actions"
                        >
                          <MoreVertical size={16} />
                        </button>
                        
                        {openActionId === app._id && (
                          <div className="absolute right-0 top-full mt-1 w-48 bg-white border border-gray-100 rounded-xl shadow-lg py-1.5 z-20">
                            {processingId === app._id.toString() ? (
                              <div className="p-3 text-blue-500 flex items-center justify-center animate-spin">
                                <Loader2 size={18} />
                              </div>
                            ) : (


                              <div className="flex flex-col">
                                {/* View Patient Profile */}
                                <button
                                  onClick={() => {
                                    handlePatientClick(app);
                                    setOpenActionId(null);
                                  }}
                                  className="w-full text-left px-3 py-2 text-xs font-semibold text-blue-600 hover:bg-blue-50 flex items-center gap-2 transition-colors border-b border-gray-100"
                                >
                                  <User size={13} className="text-blue-600" />
                                  <span>View Patient Profile</span>
                                </button>

                                {/* Quick Status Overrides */}
                                <div className="px-3 py-1 text-[9px] font-black uppercase tracking-widest text-gray-400 bg-slate-50 border-b border-gray-100">
                                  Set Status
                                </div>
                                {app.status !== 'arrived' && app.status !== 'waiting' && (
                                  <button
                                    onClick={() => {
                                      handleStatusUpdate(app._id, 'arrived');
                                      setOpenActionId(null);
                                    }}
                                    className="w-full text-left px-3 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-50 flex items-center gap-2 transition-colors"
                                  >
                                    <UserCheck size={13} className="text-amber-600" />
                                    <span>Mark Arrived</span>
                                  </button>
                                )}
                                {app.status !== 'in-progress' && app.status !== 'with-doctor' && (
                                  <button
                                    onClick={() => {
                                      handleStatusUpdate(app._id, 'in-progress');
                                      setOpenActionId(null);
                                    }}
                                    className="w-full text-left px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 flex items-center gap-2 transition-colors"
                                  >
                                    <Stethoscope size={13} className="text-indigo-600" />
                                    <span>Mark With Dr</span>
                                  </button>
                                )}
                                {app.status !== 'completed' && app.status !== 'checkout' && (
                                  <button
                                    onClick={() => {
                                      handleStatusUpdate(app._id, 'completed');
                                      setOpenActionId(null);
                                    }}
                                    className="w-full text-left px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 flex items-center gap-2 transition-colors"
                                  >
                                    <CheckCircle size={13} className="text-emerald-600" />
                                    <span>Mark Checkout</span>
                                  </button>
                                )}
                                {app.status && app.status !== 'confirmed' && (
                                  <button
                                    onClick={() => {
                                      handleStatusUpdate(app._id, 'confirmed');
                                      setOpenActionId(null);
                                    }}
                                    className="w-full text-left px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 flex items-center gap-2 transition-colors"
                                  >
                                    <Clock size={13} className="text-blue-600" />
                                    <span>Reset to Confirmed</span>
                                  </button>
                                )}
                                <div className="border-t border-gray-100 my-1" />

                                {app.status !== 'completed' && app.status !== 'cancelled' && (
                                  <button
                                    onClick={() => {
                                      setRescheduleData({ id: app._id, doctorId: app.doctorId, date: app.date, time: app.time });
                                      setOpenActionId(null);
                                    }}
                                    className="w-full text-left px-3 py-2 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 flex items-center gap-2 transition-colors"
                                  >
                                    <CalendarDays size={14} />
                                    <span>Reschedule</span>
                                  </button>
                                )}

                                {/* Cancel */}
                                {app.status !== 'completed' && app.status !== 'cancelled' && (
                                  <button
                                    onClick={() => {
                                      setCancelData({ id: app._id, patientName: app.patientName });
                                      setOpenActionId(null);
                                    }}
                                    className="w-full text-left px-3 py-2 text-xs font-semibold text-red-600 hover:bg-rose-50 flex items-center gap-2 transition-colors"
                                  >
                                    <XCircle size={14} />
                                    <span>Cancel Appointment</span>
                                  </button>
                                )}

                                {/* Doctor Notes for all appointments */}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setVisitNotesData({ 
                                      id: app._id || app.id, 
                                      notes: app.notes || app.visitNotes || '', 
                                      doctorName: app.doctorName, 
                                      patientName: app.patientName 
                                    });
                                    setOpenActionId(null);
                                  }}
                                  className="w-full text-left px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-50 flex items-center gap-2 transition-colors cursor-pointer"
                                >
                                  <FileText size={14} className="text-amber-600" />
                                  <span>{app.notes || app.visitNotes ? "Edit Doctor Notes" : "+ Add Doctor Notes"}</span>
                                </button>

                                {/* WhatsApp Notify - Only for Upcoming */}
                                {app.patientPhone && app.status !== 'completed' && app.status !== 'cancelled' && app.status !== 'confirmed' && (
                                  <button
                                    onClick={() => {
                                      handleWhatsAppNotify(app);
                                      setOpenActionId(null);
                                    }}
                                    className="w-full text-left px-3 py-2 text-xs font-semibold text-green-600 hover:bg-green-50 flex items-center gap-2 transition-colors border-t border-gray-50"
                                  >
                                    <MessageSquare size={14} />
                                    <span>Send Prescription</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  
                  {/* Card Content (Patient Info, Doctor, Age) */}
                  <div className="flex-1 flex flex-col gap-2">
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => handlePatientClick(app)}
                        className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs flex-shrink-0 cursor-pointer hover:opacity-80 transition-opacity ${isNow ? 'bg-blue-600 text-white shadow-md' : 'bg-blue-50 text-blue-600'}`}
                        title="View Patient Profile"
                      >
                        {app.patientName?.charAt(0)}
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1 flex-wrap">
                          <button
                            type="button"
                            onClick={() => handlePatientClick(app)}
                            className={`inline-flex items-center gap-1.5 text-sm font-bold truncate hover:text-blue-600 hover:underline cursor-pointer text-left transition-colors ${isNow ? 'text-blue-800' : 'text-gray-800'}`}
                            title="View Patient Profile"
                          >
                            <OviaanSourceBadge record={app} size="xs" />
                            <span className="truncate">{app.patientName}</span>
                          </button>
                          <button
                            onClick={() => handleFetchAiSummary(app.patientId, app.patientName, app.symptoms || app.reason)}
                            className="text-amber-500 hover:text-amber-600 hover:bg-amber-50 p-0.5 rounded-full transition-all flex-shrink-0"
                            title="AI Medical Summary"
                          >
                            <Sparkles size={12} />
                          </button>
                        </div>
                        {patientId && (
                          <div className="mt-0.5">
                            <span
                              onClick={() => handlePatientClick(app)}
                              className="text-[10px] text-slate-500 font-semibold bg-slate-50 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200 border border-slate-200 px-1.5 py-0.5 rounded inline-block leading-none cursor-pointer transition-colors"
                              title="View Patient Profile"
                            >
                              ID: {patientId}
                            </span>
                          </div>
                        )}
                        <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                          <span className="text-[10px] text-gray-400 font-bold uppercase">Age: {app.patientAge || '—'}</span>
                          {app.patientPhone && <span className="text-[10px] text-gray-300">•</span>}
                          {app.patientPhone && <span className="text-[10px] text-gray-400 font-medium">{app.patientPhone}</span>}
                        </div>
                      </div>
                    </div>
                    
                    <div className="flex items-center gap-1.5 mt-1 text-xs text-gray-600 font-semibold bg-slate-50 px-2.5 py-1.5 rounded-xl border border-slate-100/55 self-start">
                      <Stethoscope size={12} className={isNow ? 'text-blue-600' : 'text-gray-400'} />
                      <span className="truncate max-w-[120px]">{app.doctorName}</span>
                    </div>

                    {/* Doctor Clinical Notes on the card */}
                    {app.notes || app.visitNotes ? (
                      <div
                        onClick={() => setVisitNotesData({
                          id: app._id || app.id,
                          notes: app.notes || app.visitNotes || '',
                          doctorName: app.doctorName,
                          patientName: app.patientName
                        })}
                        className="mt-1 p-2 bg-amber-50/70 hover:bg-amber-100/70 border border-amber-200/80 rounded-xl cursor-pointer transition-all group flex items-start gap-1.5"
                        title="Click to view or edit doctor notes"
                      >
                        <FileText size={12} className="text-amber-600 shrink-0 mt-0.5 group-hover:scale-110 transition-transform" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1 mb-0.5">
                            <span className="text-[10px] font-black uppercase tracking-wider text-amber-900">Doctor Note:</span>
                            <span className="text-[10px] font-bold text-amber-700 group-hover:underline flex items-center gap-0.5">
                              <Edit3 size={10} /> Edit
                            </span>
                          </div>
                          <p className="text-xs text-slate-700 font-medium line-clamp-2 leading-tight">
                            {app.notes || app.visitNotes}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setVisitNotesData({
                          id: app._id || app.id,
                          notes: '',
                          doctorName: app.doctorName,
                          patientName: app.patientName
                        })}
                        className="mt-1 text-left px-2 py-1 bg-slate-50 hover:bg-amber-50 border border-dashed border-slate-200 hover:border-amber-300 rounded-lg text-[11px] text-slate-500 hover:text-amber-800 flex items-center gap-1.5 transition-colors cursor-pointer group"
                        title="Add Doctor Note"
                      >
                        <FileText size={11} className="text-slate-400 group-hover:text-amber-600" />
                        <span className="italic text-slate-400">No notes recorded •</span>
                        <span className="font-bold text-amber-700 group-hover:underline">+ Add Note</span>
                      </button>
                    )}
                  </div>
                  
                  {/* Card Footer (Status & Next Step Button) */}
                  <div className="flex items-center justify-between border-t border-gray-100 pt-3 mt-3">
                    <span className={`px-2.5 py-1 rounded-full text-[9px] font-black uppercase tracking-wider ${status.bg} text-nowrap`}>
                      {status.label}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {/* Sequential Workflow Button: Arrived -> With Dr -> Checkout */}
                      {app.status !== 'cancelled' && (
                        <>
                          {/* 1. Confirmed / Pending -> Click Arrived */}
                          {(!app.status || app.status === 'pending' || app.status === 'confirmed') && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleStatusUpdate(app._id, 'arrived');
                              }}
                              disabled={processingId === (app._id || app.id)?.toString()}
                              className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[9px] font-black uppercase tracking-wider transition-all shadow-sm shadow-blue-100 flex items-center gap-1 active:scale-95"
                              title="Mark Arrived (Patient in waiting area)"
                            >
                              <UserCheck size={11} />
                              <span>Arrived</span>
                            </button>
                          )}

                          {/* 2. Arrived / Waiting -> Click With Dr */}
                          {(app.status === 'arrived' || app.status === 'waiting') && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleStatusUpdate(app._id, 'in-progress');
                              }}
                              disabled={processingId === (app._id || app.id)?.toString()}
                              className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[9px] font-black uppercase tracking-wider transition-all shadow-sm shadow-indigo-100 flex items-center gap-1 active:scale-95 animate-pulse"
                              title="Send With Doctor (Treatment / Consultation)"
                            >
                              <Stethoscope size={11} />
                              <span>With Dr</span>
                            </button>
                          )}

                          {/* 3. With Dr (in-progress) -> Click Checkout */}
                          {(app.status === 'in-progress' || app.status === 'with-doctor') && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleStatusUpdate(app._id, 'completed');
                              }}
                              disabled={processingId === (app._id || app.id)?.toString()}
                              className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[9px] font-black uppercase tracking-wider transition-all shadow-sm shadow-emerald-100 flex items-center gap-1 active:scale-95"
                              title="Checkout (Treatment Finished)"
                            >
                              <CheckCircle size={11} />
                              <span>Checkout</span>
                            </button>
                          )}

                          {/* 4. Completed / Checked Out */}
                          {(app.status === 'completed' || app.status === 'checkout') && (
                            <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-md text-[9px] font-black uppercase tracking-wider flex items-center gap-1">
                              <CheckCircle size={10} className="text-emerald-600" />
                              <span>Done</span>
                            </span>
                          )}
                        </>
                      )}
                      {/* Doctor Notes Quick Action Button (available for all appointment statuses) */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setVisitNotesData({ 
                            id: app._id || app.id, 
                            notes: app.notes || app.visitNotes || '', 
                            doctorName: app.doctorName, 
                            patientName: app.patientName 
                          });
                        }}
                        className={`px-2 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer ${
                          app.notes || app.visitNotes
                            ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300'
                            : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                        }`}
                        title={app.notes || app.visitNotes ? "View/Edit Doctor Note" : "+ Add Doctor Note"}
                      >
                        <FileText size={10} className={app.notes || app.visitNotes ? 'text-amber-700' : 'text-slate-400'} />
                        <span>{app.notes || app.visitNotes ? 'Note' : '+ Note'}</span>
                      </button>
                      {isNow && (
                        <div className="px-2 py-0.5 bg-blue-600 text-white rounded text-[8px] font-black uppercase tracking-tighter animate-pulse shadow-sm">
                          NOW
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <DoctorEmptyState
            icon={Calendar}
            title="No appointments found"
            description="No matching appointments in this queue today."
            actionLabel="Book Appointment"
            onAction={openBookAppointment}
          />
        )}
      </div>
      </div>
      </div>
      <div className="hidden md:block">
    <div className="bg-gray-50 min-h-screen p-6 relative">
      <div className="max-w-full mx-auto space-y-6">

        {/* Professional Header */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 md:pl-10 transition-all">
              <h1 className="text-xl md:text-2xl font-black text-gray-800 uppercase tracking-tight">Today's Appointments</h1>
              <div className="flex items-center gap-1.5 px-2 py-1 bg-blue-50 border border-blue-100 rounded-lg text-blue-600 text-[10px] font-black uppercase shadow-sm">
                <Timer size={12} className="animate-pulse" />
                <span>LIVE: {format(currentTime, 'hh:mm:ss a')}</span>
              </div>
              <div className="flex items-center gap-1.5 px-2 py-1 bg-emerald-50 border border-emerald-100 rounded-lg text-emerald-600 text-[9px] font-black uppercase tracking-widest shadow-sm">
                <Zap size={10} className="animate-bounce" />
                <span>Active</span>
              </div>
            </div>
            <div className="flex items-center gap-2 text-gray-500 text-xs font-bold uppercase tracking-wider md:pl-10 transition-all">
              <Calendar size={12} />
              <span>{format(new Date(), 'EEEE, dd MMMM yyyy')}</span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative flex-1 sm:flex-none">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={14} />
              <input
                type="text"
                placeholder="Search patient..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9 pr-4 py-2 bg-white border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 w-full sm:w-48 shadow-sm font-bold text-slate-600"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={fetchTodayAppointments}
                className="flex-1 sm:flex-none p-2 bg-white border border-gray-200 rounded-xl hover:bg-gray-50 transition-colors text-gray-600 shadow-sm flex justify-center"
                title="Refresh"
              >
                <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>
        </div>

        {/* Workflow Tabs / Quick Filters */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none md:pl-10">
          {[
            { id: 'all', label: 'All', count: counts.all, color: 'text-slate-700 bg-slate-100 hover:bg-slate-200' },
            { id: 'confirmed', label: 'Confirmed', count: counts.confirmed, color: 'text-blue-700 bg-blue-50 hover:bg-blue-100 border-blue-200' },
            { id: 'arrived', label: 'Arrived', count: counts.arrived, color: 'text-amber-700 bg-amber-50 hover:bg-amber-100 border-amber-200' },
            { id: 'withDr', label: 'With Dr', count: counts.withDr, color: 'text-purple-700 bg-purple-50 hover:bg-purple-100 border-purple-200' },
            { id: 'completed', label: 'Checked Out', count: counts.completed, color: 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border-emerald-200' },
          ].map((tab) => {
            const isActive = activeFilter === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveFilter(tab.id)}
                className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap border ${
                  isActive
                    ? 'bg-slate-900 text-white border-slate-900 shadow-md scale-[1.02]'
                    : `${tab.color} border-transparent`
                }`}
              >
                <span>{tab.label}</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                  isActive ? 'bg-white/20 text-white' : 'bg-black/5 text-inherit'
                }`}>
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Appointments Grid */}
        {loading ? (
          <div className="flex items-center justify-center py-20 bg-white rounded-2xl border border-gray-200 shadow-sm">
            <div className="flex items-center gap-3 text-gray-400 font-medium">
              <RefreshCw className="animate-spin text-blue-500" size={24} />
              <span>Syncing live schedule...</span>
            </div>
          </div>
        ) : processedAppointments.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
            {processedAppointments.map((app) => {
              const status = getStatusInfo(app);
              const isNow = isCurrentApp(app);
              const patientId = (typeof app.patientId === 'object' ? (app.patientId?.patientId || app.patientId?._id) : app.patientId)
                || app.patient?.patientId
                || app.patient?._id
                || (typeof app.patient === 'string' ? app.patient : null)
                || app.patientDetails?.patientId;
              return (
                <div key={app._id} className={`bg-white rounded-2xl border border-gray-200 p-4 shadow-sm hover:shadow-md transition-all relative flex flex-col justify-between min-h-[170px] ${isNow ? 'bg-blue-50/20 border-blue-200 ring-1 ring-blue-100' : ''} ${app.status === 'cancelled' ? 'opacity-60 grayscale select-none' : ''}`}>
                  {isNow && <div className="absolute inset-y-0 left-0 w-1 bg-blue-600 rounded-l-2xl shadow-[0_0_10px_rgba(37,99,235,0.4)]" />}
                  
                  {/* Card Header (Time & Actions Dropdown) */}
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-1.5 px-2.5 py-1 bg-slate-50 rounded-xl text-slate-700 text-xs font-bold border border-slate-100">
                      <span>{app.time?.split('-')[0].trim() || '--:--'}</span>
                    </div>
                    
                    {/* Dropdown Button */}
                    {app.status !== 'cancelled' && (
                      <div className="relative">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenActionId(openActionId === app._id ? null : app._id);
                          }}
                          className="p-1.5 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-50 transition-colors"
                          title="Actions"
                        >
                          <MoreVertical size={16} />
                        </button>
                        
                        {openActionId === app._id && (
                          <div className="absolute right-0 top-full mt-1 w-48 bg-white border border-gray-100 rounded-xl shadow-lg py-1.5 z-20">
                            {processingId === app._id.toString() ? (
                              <div className="p-3 text-blue-500 flex items-center justify-center animate-spin">
                                <Loader2 size={18} />
                              </div>
                            ) : (


                              <div className="flex flex-col">
                                {/* View Patient Profile */}
                                <button
                                  onClick={() => {
                                    handlePatientClick(app);
                                    setOpenActionId(null);
                                  }}
                                  className="w-full text-left px-3 py-2 text-xs font-semibold text-blue-600 hover:bg-blue-50 flex items-center gap-2 transition-colors border-b border-gray-100"
                                >
                                  <User size={13} className="text-blue-600" />
                                  <span>View Patient Profile</span>
                                </button>

                                {/* Quick Status Overrides */}
                                <div className="px-3 py-1 text-[9px] font-black uppercase tracking-widest text-gray-400 bg-slate-50 border-b border-gray-100">
                                  Set Status
                                </div>
                                {app.status !== 'arrived' && app.status !== 'waiting' && (
                                  <button
                                    onClick={() => {
                                      handleStatusUpdate(app._id, 'arrived');
                                      setOpenActionId(null);
                                    }}
                                    className="w-full text-left px-3 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-50 flex items-center gap-2 transition-colors"
                                  >
                                    <UserCheck size={13} className="text-amber-600" />
                                    <span>Mark Arrived</span>
                                  </button>
                                )}
                                {app.status !== 'in-progress' && app.status !== 'with-doctor' && (
                                  <button
                                    onClick={() => {
                                      handleStatusUpdate(app._id, 'in-progress');
                                      setOpenActionId(null);
                                    }}
                                    className="w-full text-left px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 flex items-center gap-2 transition-colors"
                                  >
                                    <Stethoscope size={13} className="text-indigo-600" />
                                    <span>Mark With Dr</span>
                                  </button>
                                )}
                                {app.status !== 'completed' && app.status !== 'checkout' && (
                                  <button
                                    onClick={() => {
                                      handleStatusUpdate(app._id, 'completed');
                                      setOpenActionId(null);
                                    }}
                                    className="w-full text-left px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 flex items-center gap-2 transition-colors"
                                  >
                                    <CheckCircle size={13} className="text-emerald-600" />
                                    <span>Mark Checkout</span>
                                  </button>
                                )}
                                {app.status && app.status !== 'confirmed' && (
                                  <button
                                    onClick={() => {
                                      handleStatusUpdate(app._id, 'confirmed');
                                      setOpenActionId(null);
                                    }}
                                    className="w-full text-left px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 flex items-center gap-2 transition-colors"
                                  >
                                    <Clock size={13} className="text-blue-600" />
                                    <span>Reset to Confirmed</span>
                                  </button>
                                )}
                                <div className="border-t border-gray-100 my-1" />

                                {app.status !== 'completed' && app.status !== 'cancelled' && (
                                  <button
                                    onClick={() => {
                                      setRescheduleData({ id: app._id, doctorId: app.doctorId, date: app.date, time: app.time });
                                      setOpenActionId(null);
                                    }}
                                    className="w-full text-left px-3 py-2 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 flex items-center gap-2 transition-colors"
                                  >
                                    <CalendarDays size={14} />
                                    <span>Reschedule</span>
                                  </button>
                                )}

                                {/* Cancel */}
                                {app.status !== 'completed' && app.status !== 'cancelled' && (
                                  <button
                                    onClick={() => {
                                      setCancelData({ id: app._id, patientName: app.patientName });
                                      setOpenActionId(null);
                                    }}
                                    className="w-full text-left px-3 py-2 text-xs font-semibold text-red-600 hover:bg-rose-50 flex items-center gap-2 transition-colors"
                                  >
                                    <XCircle size={14} />
                                    <span>Cancel Appointment</span>
                                  </button>
                                )}

                                {/* Doctor Notes for all appointments */}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setVisitNotesData({ 
                                      id: app._id || app.id, 
                                      notes: app.notes || app.visitNotes || '', 
                                      doctorName: app.doctorName, 
                                      patientName: app.patientName 
                                    });
                                    setOpenActionId(null);
                                  }}
                                  className="w-full text-left px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-50 flex items-center gap-2 transition-colors cursor-pointer"
                                >
                                  <FileText size={14} className="text-amber-600" />
                                  <span>{app.notes || app.visitNotes ? "Edit Doctor Notes" : "+ Add Doctor Notes"}</span>
                                </button>

                                {/* WhatsApp Notify - Only for Upcoming */}
                                {app.patientPhone && app.status !== 'completed' && app.status !== 'cancelled' && app.status !== 'confirmed' && (
                                  <button
                                    onClick={() => {
                                      handleWhatsAppNotify(app);
                                      setOpenActionId(null);
                                    }}
                                    className="w-full text-left px-3 py-2 text-xs font-semibold text-green-600 hover:bg-green-50 flex items-center gap-2 transition-colors border-t border-gray-50"
                                  >
                                    <MessageSquare size={14} />
                                    <span>Send Prescription</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  
                  {/* Card Content (Patient Info, Doctor, Age) */}
                  <div className="flex-1 flex flex-col gap-2">
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => handlePatientClick(app)}
                        className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs flex-shrink-0 cursor-pointer hover:opacity-80 transition-opacity ${isNow ? 'bg-blue-600 text-white shadow-md' : 'bg-blue-50 text-blue-600'}`}
                        title="View Patient Profile"
                      >
                        {app.patientName?.charAt(0)}
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1 flex-wrap">
                          <button
                            type="button"
                            onClick={() => handlePatientClick(app)}
                            className={`inline-flex items-center gap-1.5 text-sm font-bold truncate hover:text-blue-600 hover:underline cursor-pointer text-left transition-colors ${isNow ? 'text-blue-800' : 'text-gray-800'}`}
                            title="View Patient Profile"
                          >
                            <OviaanSourceBadge record={app} size="xs" />
                            <span className="truncate">{app.patientName}</span>
                          </button>
                          <button
                            onClick={() => handleFetchAiSummary(app.patientId, app.patientName, app.symptoms || app.reason)}
                            className="text-amber-500 hover:text-amber-600 hover:bg-amber-50 p-0.5 rounded-full transition-all flex-shrink-0"
                            title="AI Medical Summary"
                          >
                            <Sparkles size={12} />
                          </button>
                        </div>
                        {patientId && (
                          <div className="mt-0.5">
                            <span
                              onClick={() => handlePatientClick(app)}
                              className="text-[10px] text-slate-500 font-semibold bg-slate-50 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200 border border-slate-200 px-1.5 py-0.5 rounded inline-block leading-none cursor-pointer transition-colors"
                              title="View Patient Profile"
                            >
                              ID: {patientId}
                            </span>
                          </div>
                        )}
                        <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                          <span className="text-[10px] text-gray-400 font-bold uppercase">Age: {app.patientAge || '—'}</span>
                          {app.patientPhone && <span className="text-[10px] text-gray-300">•</span>}
                          {app.patientPhone && <span className="text-[10px] text-gray-400 font-medium">{app.patientPhone}</span>}
                        </div>
                      </div>
                    </div>
                    
                    <div className="flex items-center gap-1.5 mt-1 text-xs text-gray-600 font-semibold bg-slate-50 px-2.5 py-1.5 rounded-xl border border-slate-100/55 self-start">
                      <Stethoscope size={12} className={isNow ? 'text-blue-600' : 'text-gray-400'} />
                      <span className="truncate max-w-[120px]">{app.doctorName}</span>
                    </div>

                    {/* Doctor Clinical Notes on the card */}
                    {app.notes || app.visitNotes ? (
                      <div
                        onClick={() => setVisitNotesData({
                          id: app._id || app.id,
                          notes: app.notes || app.visitNotes || '',
                          doctorName: app.doctorName,
                          patientName: app.patientName
                        })}
                        className="mt-1 p-2 bg-amber-50/70 hover:bg-amber-100/70 border border-amber-200/80 rounded-xl cursor-pointer transition-all group flex items-start gap-1.5"
                        title="Click to view or edit doctor notes"
                      >
                        <FileText size={12} className="text-amber-600 shrink-0 mt-0.5 group-hover:scale-110 transition-transform" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1 mb-0.5">
                            <span className="text-[10px] font-black uppercase tracking-wider text-amber-900">Doctor Note:</span>
                            <span className="text-[10px] font-bold text-amber-700 group-hover:underline flex items-center gap-0.5">
                              <Edit3 size={10} /> Edit
                            </span>
                          </div>
                          <p className="text-xs text-slate-700 font-medium line-clamp-2 leading-tight">
                            {app.notes || app.visitNotes}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setVisitNotesData({
                          id: app._id || app.id,
                          notes: '',
                          doctorName: app.doctorName,
                          patientName: app.patientName
                        })}
                        className="mt-1 text-left px-2 py-1 bg-slate-50 hover:bg-amber-50 border border-dashed border-slate-200 hover:border-amber-300 rounded-lg text-[11px] text-slate-500 hover:text-amber-800 flex items-center gap-1.5 transition-colors cursor-pointer group"
                        title="Add Doctor Note"
                      >
                        <FileText size={11} className="text-slate-400 group-hover:text-amber-600" />
                        <span className="italic text-slate-400">No notes recorded •</span>
                        <span className="font-bold text-amber-700 group-hover:underline">+ Add Note</span>
                      </button>
                    )}
                  </div>
                  
                  {/* Card Footer (Status & Next Step Button) */}
                  <div className="flex items-center justify-between border-t border-gray-100 pt-3 mt-3">
                    <span className={`px-2.5 py-1 rounded-full text-[9px] font-black uppercase tracking-wider ${status.bg} text-nowrap`}>
                      {status.label}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {/* Sequential Workflow Button: Arrived -> With Dr -> Checkout */}
                      {app.status !== 'cancelled' && (
                        <>
                          {/* 1. Confirmed / Pending -> Click Arrived */}
                          {(!app.status || app.status === 'pending' || app.status === 'confirmed') && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleStatusUpdate(app._id, 'arrived');
                              }}
                              disabled={processingId === (app._id || app.id)?.toString()}
                              className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[9px] font-black uppercase tracking-wider transition-all shadow-sm shadow-blue-100 flex items-center gap-1 active:scale-95"
                              title="Mark Arrived (Patient in waiting area)"
                            >
                              <UserCheck size={11} />
                              <span>Arrived</span>
                            </button>
                          )}

                          {/* 2. Arrived / Waiting -> Click With Dr */}
                          {(app.status === 'arrived' || app.status === 'waiting') && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleStatusUpdate(app._id, 'in-progress');
                              }}
                              disabled={processingId === (app._id || app.id)?.toString()}
                              className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[9px] font-black uppercase tracking-wider transition-all shadow-sm shadow-indigo-100 flex items-center gap-1 active:scale-95 animate-pulse"
                              title="Send With Doctor (Treatment / Consultation)"
                            >
                              <Stethoscope size={11} />
                              <span>With Dr</span>
                            </button>
                          )}

                          {/* 3. With Dr (in-progress) -> Click Checkout */}
                          {(app.status === 'in-progress' || app.status === 'with-doctor') && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleStatusUpdate(app._id, 'completed');
                              }}
                              disabled={processingId === (app._id || app.id)?.toString()}
                              className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[9px] font-black uppercase tracking-wider transition-all shadow-sm shadow-emerald-100 flex items-center gap-1 active:scale-95"
                              title="Checkout (Treatment Finished)"
                            >
                              <CheckCircle size={11} />
                              <span>Checkout</span>
                            </button>
                          )}

                          {/* 4. Completed / Checked Out */}
                          {(app.status === 'completed' || app.status === 'checkout') && (
                            <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-md text-[9px] font-black uppercase tracking-wider flex items-center gap-1">
                              <CheckCircle size={10} className="text-emerald-600" />
                              <span>Done</span>
                            </span>
                          )}
                        </>
                      )}
                      {/* Doctor Notes Quick Action Button (available for all appointment statuses) */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setVisitNotesData({ 
                            id: app._id || app.id, 
                            notes: app.notes || app.visitNotes || '', 
                            doctorName: app.doctorName, 
                            patientName: app.patientName 
                          });
                        }}
                        className={`px-2 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer ${
                          app.notes || app.visitNotes
                            ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300'
                            : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                        }`}
                        title={app.notes || app.visitNotes ? "View/Edit Doctor Note" : "+ Add Doctor Note"}
                      >
                        <FileText size={10} className={app.notes || app.visitNotes ? 'text-amber-700' : 'text-slate-400'} />
                        <span>{app.notes || app.visitNotes ? 'Note' : '+ Note'}</span>
                      </button>
                      {isNow && (
                        <div className="px-2 py-0.5 bg-blue-600 text-white rounded text-[8px] font-black uppercase tracking-tighter animate-pulse shadow-sm">
                          NOW
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm py-20 text-center text-gray-400 font-medium italic">
            <Calendar size={48} className="mx-auto opacity-25 mb-4 text-gray-400" />
            <p>No appointments found for today.</p>
          </div>
        )}
      </div>
      </div>
      </div>
      {/* Mobile Reschedule Sheet */}
      <div className="md:hidden">
      {rescheduleData && (
        <div className="fixed inset-0 z-[1001] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-[#F7F5FF] rounded-t-3xl sm:rounded-3xl w-full max-w-md max-h-[90dvh] shadow-2xl border border-[#E9E3FF] flex flex-col overflow-hidden">
            <div className="w-12 h-1.5 bg-slate-300 rounded-full mx-auto mt-3 sm:hidden shrink-0" />
            <div className="px-5 py-3.5 border-b border-[#E9E3FF] bg-white flex justify-between items-center shrink-0">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[#1E1B4B] tracking-tight">Reschedule Appointment</h2>
                <p className="text-[11px] text-slate-500">Pick a new date and time slot</p>
              </div>
              <button
                type="button"
                onClick={() => setRescheduleData(null)}
                className="p-2 rounded-full bg-[#F7F5FF] text-slate-500 hover:text-[#5120C8] cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
              <div className="oviaan-card p-3.5">
                <label className="text-[11px] font-bold uppercase text-slate-500 tracking-wider mb-1.5 block">New Date</label>
                <DateInput
                  className="w-full px-3.5 py-2.5 bg-[#F7F5FF] border border-[#E9E3FF] rounded-xl font-semibold text-sm text-[#1E1B4B] outline-none focus:border-[#5120C8]"
                  value={rescheduleData.date}
                  onChange={(e) => setRescheduleData({ ...rescheduleData, date: e.target.value, time: '' })}
                />
              </div>

              <div className="oviaan-card p-3.5 space-y-2.5">
                <label className="text-[11px] font-bold uppercase text-slate-500 tracking-wider block">Available Slots</label>
                {slotsLoading ? (
                  <div className="py-6 flex items-center justify-center gap-2 text-[#5120C8] text-xs font-semibold">
                    <Loader2 size={16} className="animate-spin" />
                    Checking Availability...
                  </div>
                ) : availableSlots.length === 0 ? (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 font-semibold">
                    No slots available on this date.
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
                    {availableSlots.map((slot) => {
                      const active = rescheduleData.time === slot;
                      return (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => setRescheduleData({
                            ...rescheduleData,
                            time: rescheduleData.time === slot ? '' : slot
                          })}
                          className={`py-2 px-1.5 rounded-xl text-xs font-semibold border transition-all text-center cursor-pointer ${
                            active
                              ? 'bg-[#5120C8] text-white border-[#5120C8] shadow-xs'
                              : 'bg-white text-[#1E1B4B] border-[#E9E3FF] hover:border-[#5120C8]/50'
                          }`}
                        >
                          {slot}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {rescheduleData.time && (
                <div className="rounded-2xl bg-[#EDE7FF] border border-[#DDD2FF] px-4 py-2 text-center text-xs font-bold text-[#5120C8]">
                  Selected Slot: {rescheduleData.time}
                </div>
              )}
            </div>

            <div className="p-4 bg-white border-t border-[#E9E3FF] shrink-0">
              <button
                type="button"
                onClick={handleReschedule}
                disabled={!rescheduleData.date || processingId === rescheduleData.id}
                className="w-full py-3.5 oviaan-btn-primary text-sm disabled:opacity-50 cursor-pointer"
              >
                Update Schedule
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
      {/* Desktop Reschedule Modal (Original Untouched Layout) */}
      <div className="hidden md:block">
      {rescheduleData && (
        <div className="fixed inset-0 z-[1001] flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white rounded-[2.5rem] p-8 w-full max-w-md shadow-2xl border border-slate-100 flex flex-col gap-6">
            <div className="flex justify-between items-center">
              <h2 className="text-2xl font-black text-slate-800 tracking-tight">Reschedule</h2>
              <button onClick={() => setRescheduleData(null)}><X className="text-slate-400 hover:text-slate-600" /></button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest mb-2 block">New Date</label>
                <DateInput
                  className="w-full p-4 bg-slate-50 border-none rounded-2xl font-bold text-slate-700"
                  value={rescheduleData.date}
                  onChange={(e) => setRescheduleData({ ...rescheduleData, date: e.target.value, time: '' })}
                />
              </div>

              <div>
                <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest mb-2 block">New Time Slot (Optional)</label>
                {slotsLoading ? (
                  <div className="p-4 bg-slate-50 rounded-2xl flex items-center gap-2 text-slate-400 text-sm font-bold">
                    <Loader2 size={16} className="animate-spin" />
                    Checking Availability...
                  </div>
                ) : (
                  <select
                    className="w-full p-4 bg-slate-50 border-none rounded-2xl font-bold text-slate-700 appearance-none"
                    value={rescheduleData.time || ''}
                    onChange={(e) => setRescheduleData({ ...rescheduleData, time: e.target.value })}
                  >
                    <option value="">No slot selected (Optional)</option>
                    {availableSlots.map(slot => (
                      <option key={slot} value={slot}>{slot}</option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <button
              onClick={handleReschedule}
              disabled={!rescheduleData.date || processingId === rescheduleData.id}
              className="w-full py-4 bg-blue-600 text-white rounded-2xl font-black uppercase tracking-widest shadow-lg shadow-blue-200 hover:scale-[1.02] active:scale-95 transition-all disabled:opacity-50"
            >
              Update Schedule
            </button>
          </div>
        </div>
      )}
      </div>

      {/* Cancel Modal */}
      {cancelData && (
        <div className="fixed inset-0 z-[1001] flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white rounded-[2.5rem] p-8 w-full max-w-md shadow-2xl border border-slate-100 flex flex-col gap-6">
            <div className="flex justify-between items-center">
              <h2 className="text-2xl font-black text-rose-800 tracking-tight">Cancel Appt</h2>
              <button onClick={() => setCancelData(null)}><X className="text-slate-400 hover:text-slate-600" /></button>
            </div>

            <p className="text-slate-500 font-medium">Are you sure you want to cancel <span className="font-bold text-slate-700">{cancelData.patientName}</span>'s appointment?</p>

            <textarea
              placeholder="Enter cancellation reason (optional)..."
              className="w-full p-4 bg-slate-50 border-none rounded-2xl font-medium text-slate-700 min-h-[120px] focus:ring-2 focus:ring-rose-500"
              onChange={(e) => setCancelData({ ...cancelData, reason: e.target.value })}
            />

            <div className="flex gap-4">
              <button
                onClick={() => setCancelData(null)}
                className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl font-black uppercase tracking-widest hover:bg-slate-200 transition-all"
              >
                No, Keep
              </button>
              <button
                onClick={() => {
                  handleStatusUpdate(cancelData.id, 'cancelled', { cancellationReason: cancelData.reason });
                  setCancelData(null);
                }}
                className="flex-1 py-4 bg-rose-600 text-white rounded-2xl font-black uppercase tracking-widest shadow-lg shadow-rose-200 hover:scale-[1.02] active:scale-95 transition-all"
              >
                Confirm Cancel
              </button>
            </div>
          </div>
        </div>
      )}
      {/* AI Summary Modal */}
      {aiSummaryData && (
        <div className="fixed inset-0 z-[1001] flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white rounded-[2.5rem] p-8 w-full max-w-lg shadow-2xl border border-slate-100 flex flex-col gap-6 relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-amber-50 rounded-full -mr-16 -mt-16 opacity-50 blur-2xl"></div>

            <div className="flex justify-between items-start relative">
              <div>
                <div className="flex items-center gap-2 mb-1 text-amber-500">
                  <Sparkles size={20} />
                  <span className="text-[10px] font-black uppercase tracking-widest text-amber-600">Maya Clinical Analysis</span>
                </div>
                <h2 className="text-2xl font-black text-slate-800 tracking-tight">{aiSummaryData.patientName}</h2>
              </div>
              <button onClick={() => setAiSummaryData(null)} className="p-2 hover:bg-slate-50 text-slate-400 rounded-xl transition-all">
                <X size={20} />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-100 p-6 rounded-3xl min-h-[150px] relative">
              {aiSummaryData.loading ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-400 gap-3">
                  <Loader2 size={24} className="animate-spin text-amber-500" />
                  <span className="text-sm font-bold tracking-tight animate-pulse text-amber-600/70">Analyzing patient history...</span>
                </div>
              ) : (
                <div className="prose prose-sm text-slate-700 font-medium prose-p:my-1 prose-ul:my-1 prose-li:my-1">
                  {aiSummaryData.text?.split(/\\n|\n/).map((line, i) => (
                    <p key={i} className={`mb-2 last:mb-0 text-sm leading-relaxed ${line.startsWith('📌') || line.startsWith('🏥') ? 'font-black text-slate-800' : ''}`}>
                      {line}
                    </p>
                  ))}
                </div>
              )}
            </div>

            <button
              onClick={() => setAiSummaryData(null)}
              className="w-full py-4 bg-slate-900 text-white rounded-2xl font-black uppercase tracking-widest shadow-lg shadow-slate-200 hover:bg-slate-800 active:scale-95 transition-all text-sm"
            >
              Close Summary
            </button>
          </div>
        </div>
      )}

      {/* Visit Notes Modal */}
      {visitNotesData && (
        <div className="fixed inset-0 z-[1001] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-[2.5rem] p-6 lg:p-8 w-full max-w-2xl shadow-2xl border border-slate-100 flex flex-col gap-6 transform transition-all">
            <div className="flex justify-between items-start">
              <div>
                <h2 className="text-xl sm:text-2xl font-black text-slate-800 tracking-tight flex items-center gap-3">
                  <div className="p-2 sm:p-3 bg-indigo-100 text-indigo-600 rounded-xl">
                    <FileText size={20} />
                  </div>
                  Doctor Visit Notes
                </h2>
                <p className="text-[10px] sm:text-xs font-bold text-slate-400 uppercase tracking-widest mt-2">
                  Patient: <span className="text-slate-600">{visitNotesData.patientName}</span> • Dr. <span className="text-slate-600">{visitNotesData.doctorName}</span>
                </p>
              </div>
              <button
                onClick={() => setVisitNotesData(null)}
                className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-4">
              <label className="text-[10px] sm:text-xs font-black uppercase text-slate-400 tracking-widest block">
                Clinical Observations & Prescriptions
              </label>
              <textarea
                className="w-full h-48 sm:h-64 p-4 sm:p-5 bg-slate-50 border border-slate-200 focus:border-indigo-400 rounded-2xl font-medium text-slate-700 text-sm sm:text-base resize-none focus:outline-none focus:ring-4 focus:ring-indigo-100 transition-all custom-scrollbar placeholder:text-slate-300 placeholder:italic"
                placeholder="Type your notes, observations, or prescribed medications here..."
                value={visitNotesData.notes}
                onChange={(e) => setVisitNotesData({ ...visitNotesData, notes: e.target.value })}
                autoFocus
              />
              <p className="text-[10px] font-bold text-slate-400 flex items-center gap-1.5 opacity-80 mt-2">
                <Sparkles size={12} className="text-amber-500" />
                These notes will be automatically analyzed by Maya AI in future visits.
              </p>
            </div>

            <div className="flex items-center gap-3 pt-4 border-t border-slate-100 mt-2">
              <button
                onClick={() => setVisitNotesData(null)}
                className="flex-1 py-3 sm:py-4 bg-slate-50 text-slate-500 rounded-xl sm:rounded-2xl font-black uppercase tracking-widest hover:bg-slate-100 transition-colors text-[10px] sm:text-xs"
                disabled={isSavingNotes}
              >
                Cancel
              </button>
              <button
                onClick={handleSaveNotes}
                disabled={isSavingNotes}
                className="flex-[2] py-3 sm:py-4 bg-gradient-to-r from-indigo-500 to-indigo-600 text-white rounded-xl sm:rounded-2xl font-black uppercase tracking-widest shadow-lg shadow-indigo-200 hover:shadow-xl hover:shadow-indigo-300 transition-all disabled:opacity-70 disabled:cursor-not-allowed text-[10px] sm:text-xs flex items-center justify-center gap-2"
              >
                {isSavingNotes ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    Saving Notes...
                  </>
                ) : (
                  <>Save Notes</>
                )}
              </button>
              <button
                onClick={async () => {
                  const app = appointments.find(a => (a._id || a.id)?.toString() === visitNotesData.id?.toString());
                  if (app) {
                    // 1. Save notes first so they are updated in the database
                    await handleSaveNotes();
                    // 2. Then send via WhatsApp
                    handleWhatsAppNotify({ ...app, visitNotes: visitNotesData.notes });
                  } else {
                    toast.error("Appointment not found");
                  }
                }}
                disabled={isSavingNotes || !visitNotesData.notes}
                className="p-3 sm:p-4 bg-green-500 text-white rounded-xl sm:rounded-2xl font-black uppercase tracking-widest shadow-lg shadow-green-200 hover:bg-green-600 transition-all disabled:opacity-50 flex items-center justify-center"
                title="Save & Send Prescription to WhatsApp"
              >
                <MessageSquare size={18} />
              </button>
            </div>
          </div>
        </div>
      )}


    </>
  );
};

export default TrackAppointmentView;
