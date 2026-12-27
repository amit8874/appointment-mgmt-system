import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Bell, 
  Clock, 
  User, 
  Stethoscope, 
  X, 
  MapPin, 
  Calendar, 
  AlertCircle,
  CheckCircle2,
  CalendarDays,
  Globe,
  Zap,
  Phone,
  Mail,
  Info,
  MessageSquare
} from 'lucide-react';
import { io } from 'socket.io-client';
import { format, isSameDay, parse, subMinutes, addMinutes, isAfter, isBefore } from 'date-fns';
import { getSocketUrl, consultationVisitApi, calendarTaskApi } from '../../services/api';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import OviaanSourceBadge from './OviaanSourceBadge';
import { playNotificationChime } from '../../utils/soundUtils';

const SmartNotificationSystem = () => {
  const { user } = useAuth();
  const [appointments, setAppointments] = useState([]);
  const [activePopups, setActivePopups] = useState([]);
  const [realTimePopups, setRealTimePopups] = useState([]);
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [insufficientCreditError, setInsufficientCreditError] = useState(null);
  const [subscriptionUpgradePopup, setSubscriptionUpgradePopup] = useState(null);
  const [broadcastCampaign, setBroadcastCampaign] = useState(null);
  const [consultationPopups, setConsultationPopups] = useState([]);

  const triggerUpgradePopup = (msg) => {
    setSubscriptionUpgradePopup(msg);
    playNotificationChime();

    setTimeout(() => {
      setSubscriptionUpgradePopup(null);
    }, 10000);
  };
  const processedRef = useRef(new Set()); // Format: apptId_type (e.g. 123_reminder, 123_now, 123_late)
  const seenActivityIdsRef = useRef(new Set());
  const sessionMountedAtRef = useRef(Date.now());
  const socketRef = useRef(null);

  // Run for all Clinic Staff roles including Doctor, Admin, Receptionist, OrgAdmin, SuperAdmin
  const canSeeNotifications = ['admin', 'receptionist', 'orgadmin', 'doctor', 'superadmin'].includes(
    user?.role?.toLowerCase()
  );

  const dispatchActivityPopup = (payload) => {
    if (!payload?.message) return;
    const notifId = String(payload._id || payload.id || `${payload.title}_${payload.message}_${Math.floor(Date.now() / 2000)}`);
    if (seenActivityIdsRef.current.has(notifId)) return;
    seenActivityIdsRef.current.add(notifId);

    const popupTitle = payload.title || 'Clinic Update';
    const uniqueId = `act_${notifId}`;

    setRealTimePopups((prev) => [
      {
        uniqueId,
        type: 'clinic_activity',
        title: popupTitle,
        message: payload.message,
        category: payload.category || 'clinic_activity',
        actorName: payload.actorName || '',
        createdAt: payload.createdAt || new Date().toISOString(),
      },
      ...prev.slice(0, 4),
    ]);

    playNotificationChime();

    // Native Android Capacitor Notification Bridge
    if (typeof window !== 'undefined' && window.OviaanAndroidNotify?.showNotification) {
      try {
        window.OviaanAndroidNotify.showNotification(
          popupTitle,
          payload.message,
          payload.category || 'clinic_activity'
        );
      } catch (e) {}
    } else if (typeof window !== 'undefined' && 'Notification' in window && document.hidden && window.Notification.permission === 'granted') {
      try {
        new window.Notification(popupTitle, { body: payload.message, icon: '/logo.png' });
      } catch (e) {}
    }

    setTimeout(() => {
      setRealTimePopups((prev) => prev.filter((p) => p.uniqueId !== uniqueId));
    }, 9000);
  };

  const fetchTodayAppointments = async () => {
    if (!canSeeNotifications) return;
    try {
      const { data } = await api.get('/appointments');
      const today = new Date();
      const filtered = data.filter(app => {
        const appDate = new Date(app.date);
        return isSameDay(appDate, today) && app.status !== 'completed' && app.status !== 'cancelled';
      });
      setAppointments(filtered);
    } catch (err) {
      console.error('Notification error fetching:', err);
    }
  };

  const parseTime = (timeStr) => {
    if (!timeStr || typeof timeStr !== 'string') return 0;
    try {
      const startTimePart = timeStr.split('-')[0].trim();
      return parse(startTimePart, 'h:mm a', new Date()).getTime();
    } catch (e) {
      return 0;
    }
  };

  const checkTriggers = () => {
    if (!canSeeNotifications || appointments.length === 0) return;

    const now = new Date();
    const nowTime = now.getTime();
    const newPopups = [];

    appointments.forEach(app => {
      const appTime = parseTime(app.time);
      if (!appTime) return;

      // 1. Reminder (10 mins before)
      const reminderTriggerTime = appTime - (10 * 60 * 1000);
      const reminderKey = `${app._id}_reminder`;
      if (nowTime >= reminderTriggerTime && nowTime < appTime && !processedRef.current.has(reminderKey)) {
        newPopups.push({ ...app, type: 'reminder', title: 'Upcoming Appointment' });
        processedRef.current.add(reminderKey);
      }

      // 2. Start (Exact time)
      const nowKey = `${app._id}_now`;
      if (nowTime >= appTime && nowTime < appTime + (1 * 60 * 1000) && !processedRef.current.has(nowKey)) {
        newPopups.push({ ...app, type: 'now', title: 'Appointment Now' });
        processedRef.current.add(nowKey);
      }

      // 3. Late (5 mins after, if not arrived)
      const lateTriggerTime = appTime + (5 * 60 * 1000);
      const lateKey = `${app._id}_late`;
      if (nowTime >= lateTriggerTime && app.status !== 'in-progress' && !processedRef.current.has(lateKey)) {
        newPopups.push({ ...app, type: 'late', title: 'Patient Late' });
        processedRef.current.add(lateKey);
      }
    });

    if (newPopups.length > 0) {
      setActivePopups(prev => [...prev, ...newPopups]);
      // Play a subtle notification sound if allowed
      playNotificationChime();
    }
  };

  useEffect(() => {
    if (!canSeeNotifications) return;
    fetchTodayAppointments();
    const fetchInterval = setInterval(fetchTodayAppointments, 5 * 60 * 1000); // 5 mins
    const checkInterval = setInterval(checkTriggers, 30 * 1000); // 30 seconds

    return () => {
      clearInterval(fetchInterval);
      clearInterval(checkInterval);
    };
  }, [user?.role, user?.id]);

  // Scheduled Calendar Task reminders ONLY for selected/assigned team members
  useEffect(() => {
    if (!canSeeNotifications || !user) return;
    const myId = String(user._id || user.id || '');
    if (!myId) return;

    let cachedTasks = [];
    const loadTasks = async () => {
      try {
        const list = await calendarTaskApi.getAll();
        cachedTasks = Array.isArray(list) ? list : [];
      } catch {}
    };

    const checkTaskReminders = () => {
      if (cachedTasks.length === 0) return;
      const nowDate = new Date();
      const todayYmd = format(nowDate, 'yyyy-MM-dd');
      const nowMs = nowDate.getTime();

      cachedTasks.forEach((task) => {
        if (!task || task.status === 'completed' || !task.date) return;
        const assignedIds = Array.isArray(task.assignedUserIds)
          ? task.assignedUserIds.map(String)
          : [];
        if (!assignedIds.includes(myId)) return;

        // Check if task occurs today (exact date or recurring)
        let occursToday = task.date === todayYmd;
        if (!occursToday && todayYmd > task.date) {
          const startObj = new Date(`${task.date}T00:00:00`);
          if (!Number.isNaN(startObj.getTime())) {
            if (task.repeat === 'daily') occursToday = true;
            else if (task.repeat === 'weekly') occursToday = startObj.getDay() === nowDate.getDay();
            else if (task.repeat === 'monthly') occursToday = startObj.getDate() === nowDate.getDate();
          }
        }
        if (!occursToday) return;

        const [sh = 16, sm = 0] = String(task.startTime || '16:00').split(':').map(Number);
        const startMs = new Date(
          nowDate.getFullYear(),
          nowDate.getMonth(),
          nowDate.getDate(),
          Number.isFinite(sh) ? sh : 16,
          Number.isFinite(sm) ? sm : 0,
          0
        ).getTime();

        const key10 = `caltask_${task._id}_${todayYmd}_10m`;
        const keyNow = `caltask_${task._id}_${todayYmd}_now`;

        if (nowMs >= startMs - 10 * 60 * 1000 && nowMs < startMs && !processedRef.current.has(key10)) {
          processedRef.current.add(key10);
          dispatchActivityPopup({
            _id: key10,
            title: `Upcoming Task: ${task.title || 'Task'}`,
            message: `Starts in 10 mins (${task.startTime})`,
            category: 'calendar_task',
          });
        } else if (nowMs >= startMs && nowMs < startMs + 60 * 1000 && !processedRef.current.has(keyNow)) {
          processedRef.current.add(keyNow);
          dispatchActivityPopup({
            _id: keyNow,
            title: `Task Due Now: ${task.title || 'Task'}`,
            message: `${task.title || 'Task'} is scheduled now (${task.startTime} – ${task.endTime}).`,
            category: 'calendar_task',
          });
        }
      });
    };

    loadTasks().then(checkTaskReminders);
    const refreshTimer = setInterval(loadTasks, 2 * 60 * 1000);
    const tickTimer = setInterval(checkTaskReminders, 30 * 1000);

    return () => {
      clearInterval(refreshTimer);
      clearInterval(tickTimer);
    };
  }, [canSeeNotifications, user?._id, user?.id]);

  // Socket.io Real-time Receiver
  useEffect(() => {
    if (!canSeeNotifications || !user) return;

    const rawOrgId = user.organizationId || user.organization?._id || user.organization;
    const orgId = typeof rawOrgId === 'object' ? (rawOrgId?._id || rawOrgId?.id) : rawOrgId;
    
    if (!orgId) return;

    const orgIdStr = String(orgId);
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
      socket.emit('join-tenant', orgIdStr);
    });

    socket.on('clinic-activity-notification', (data) => {
      if (Array.isArray(data?.targetUserIds)) {
        const currentUserId = String(user?._id || user?.id || '');
        if (!currentUserId || !data.targetUserIds.map(String).includes(currentUserId)) {
          return;
        }
      }
      dispatchActivityPopup(data);
    });

    socket.on('public-appointment-booked', (data) => {
      const newBooking = {
        ...data.appointment,
        uniqueId: `rt_${data.appointment._id}_${Date.now()}`,
        type: 'public_booking',
        title: 'New Web Booking'
      };

      setRealTimePopups(prev => [newBooking, ...prev]);

      if (typeof window !== 'undefined' && window.OviaanAndroidNotify?.showNotification) {
        try {
          window.OviaanAndroidNotify.showNotification(
            'New Web Booking',
            `${data.appointment?.patientName || 'Patient'} booked with Dr. ${data.appointment?.doctorName || 'Doctor'} on ${data.appointment?.date || ''}`,
            'appointment_booking'
          );
        } catch (e) {}
      }
      
      // Play notification chime
      playNotificationChime();
    });

    socket.on('insufficient-whatsapp-credits', (data) => {
      setInsufficientCreditError(data);
      // Play alert chime
      playNotificationChime();
    });

    socket.on('subscription-upgraded', (data) => {
      triggerUpgradePopup(data.message);
      if (data?.aiStatus) {
        window.dispatchEvent(new CustomEvent('oviaan:ai-status-updated', { detail: data.aiStatus }));
      }
    });

    socket.on('oviaan-ai-updated', (aiStatus) => {
      if (aiStatus) {
        window.dispatchEvent(new CustomEvent('oviaan:ai-status-updated', { detail: aiStatus }));
      }
    });

    socket.on('broadcast-progress', (data) => {
      setBroadcastCampaign(data);
      if (data.status === 'stopped_low_credits') {
        setTimeout(() => setBroadcastCampaign(null), 10000);
      }
    });

    socket.on('broadcast-completed', (data) => {
      setBroadcastCampaign({ ...data, status: 'completed' });
      playNotificationChime();
      setTimeout(() => {
        setBroadcastCampaign(null);
      }, 10000);
    });

    return () => {
      if (socketRef.current) socketRef.current.disconnect();
    };
  }, [user?.id || user?._id, canSeeNotifications]);

  const dismissPopup = (id) => {
    setActivePopups(prev => prev.filter(p => `${p._id}_${p.type}` !== id));
  };

  const dismissRealTimePopup = (uniqueId) => {
    setRealTimePopups(prev => prev.filter(p => p.uniqueId !== uniqueId));
  };

  const handleAction = async (app, action) => {
    try {
      if (action === 'arrive') {
        await api.put(`/appointments/${app._id}/status`, { status: 'in-progress' });
      } else if (action === 'cancel') {
        await api.put(`/appointments/${app._id}/status`, { status: 'cancelled' });
      } else if (action === 'reschedule') {
        // Navigate
        const path = user.role === 'receptionist' ? '/receptionist/appointments' : '/admin-dashboard?tab=Appointment+Mgmt';
        window.location.href = path;
      }
      dismissPopup(`${app._id}_${app.type}`);
      fetchTodayAppointments();
    } catch (err) {
      console.error('Popup action error:', err);
    }
  };

  // Listener for Insufficient WhatsApp Credits
  useEffect(() => {
    const handleInsufficientCredits = (event) => {
      setInsufficientCreditError(event.detail);
    };

    window.addEventListener('insufficient-whatsapp-credits', handleInsufficientCredits);
    return () => {
      window.removeEventListener('insufficient-whatsapp-credits', handleInsufficientCredits);
    };
  }, []);

  // Poll recent unread notifications as fallback for Android WebView sleep / reconnects
  useEffect(() => {
    if (!canSeeNotifications || !user) return;

    const pollRecentActivity = async () => {
      try {
        const { data } = await api.get('/notifications?limit=10');
        if (!Array.isArray(data)) return;
        for (const n of data) {
          const idStr = String(n._id || '');
          if (!idStr || seenActivityIdsRef.current.has(idStr)) continue;
          const createdTs = n.createdAt ? new Date(n.createdAt).getTime() : 0;
          if (createdTs > sessionMountedAtRef.current - 5000 && !n.isRead) {
            dispatchActivityPopup(n);
          } else {
            seenActivityIdsRef.current.add(idStr);
          }
        }
      } catch (err) {}
    };

    const pollInterval = setInterval(pollRecentActivity, 15000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') pollRecentActivity();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      clearInterval(pollInterval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [user?.id || user?._id, canSeeNotifications]);

  useEffect(() => {
    if (!canSeeNotifications || !user) return;
    const hasOrg = Boolean(user.organizationId || user.organization || localStorage.getItem('tenantSlug'));
    if (!hasOrg) return;

    const getTodayLocalStr = () => {
      const now = new Date();
      return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    };

    const getDismissedSet = () => {
      try {
        const raw = sessionStorage.getItem('dismissedConsultationReminders');
        return new Set(raw ? JSON.parse(raw) : []);
      } catch {
        return new Set();
      }
    };

    const checkConsultationVisitReminders = async () => {
      try {
        const todayStr = getTodayLocalStr();
        const res = await consultationVisitApi.getReminders(todayStr);
        const dismissed = getDismissedSet();
        const todayItems = (res?.todayReminders || []).map((v) => ({ ...v, isToday: true }));
        const upcomingItems = (res?.upcomingReminders || []).slice(0, 2).map((v) => ({ ...v, isToday: false }));
        const combined = [...todayItems, ...upcomingItems].filter(
          (v) => !dismissed.has(`${v._id}_${todayStr}`)
        );
        setConsultationPopups(combined);
      } catch (err) {
        // Silent fail so superadmin / non-tenant views are unaffected
      }
    };

    checkConsultationVisitReminders();
    const interval = setInterval(checkConsultationVisitReminders, 5 * 60 * 1000);
    const onUpdated = () => checkConsultationVisitReminders();
    window.addEventListener('consultation-visit-updated', onUpdated);

    return () => {
      clearInterval(interval);
      window.removeEventListener('consultation-visit-updated', onUpdated);
    };
  }, [user?.id || user?._id, canSeeNotifications]);

  const dismissConsultationPopup = (visitId) => {
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    try {
      const raw = sessionStorage.getItem('dismissedConsultationReminders');
      const arr = raw ? JSON.parse(raw) : [];
      const key = `${visitId}_${todayStr}`;
      if (!arr.includes(key)) arr.push(key);
      sessionStorage.setItem('dismissedConsultationReminders', JSON.stringify(arr));
    } catch {}
    setConsultationPopups((prev) => prev.filter((v) => v._id !== visitId));
  };

  const completeConsultationFromPopup = async (visitId) => {
    try {
      await consultationVisitApi.updateStatus(visitId, { status: 'Completed' });
      setConsultationPopups((prev) => prev.filter((v) => v._id !== visitId));
      window.dispatchEvent(new CustomEvent('consultation-visit-updated'));
    } catch (err) {}
  };

  // Check unread subscription notifications on mount
  useEffect(() => {
    if (!canSeeNotifications || !user) return;

    const checkSubscriptionNotifications = async () => {
      try {
        const { data } = await api.get('/notifications?limit=20');
        // Find first unread subscription notification
        const unreadSubNotif = data.find(n => n.category === 'subscription' && !n.isRead);
        if (unreadSubNotif) {
          triggerUpgradePopup(unreadSubNotif.message);
          // Mark it as read immediately so it shows only once
          await api.put(`/notifications/${unreadSubNotif._id}/read`);
        }
      } catch (err) {
        console.error('Failed to check subscription notifications:', err);
      }
    };

    // Delay checking slightly to let dashboard mount smoothly
    const timer = setTimeout(checkSubscriptionNotifications, 3000);
    return () => clearTimeout(timer);
  }, [user?.id || user?._id, canSeeNotifications]);

  if (
    !user ||
    !canSeeNotifications ||
    (activePopups.length === 0 &&
      realTimePopups.length === 0 &&
      !insufficientCreditError &&
      !subscriptionUpgradePopup &&
      !broadcastCampaign &&
      consultationPopups.length === 0 &&
      !selectedDetail)
  ) return null;

  return (
    <>
      <div className="fixed top-3 left-3 right-3 sm:left-auto sm:top-6 sm:right-6 z-[10000] flex flex-col gap-3 pointer-events-none">
        <AnimatePresence>
          {/* Scheduled/Interval Popups */}
          {activePopups.map((popup) => {
            const id = `${popup._id}_${popup.type}`;
            return (
              <motion.div
                key={id}
                initial={{ opacity: 0, x: 200, scale: 0.9 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8, transition: { duration: 0.2 } }}
                className={`p-6 w-96 rounded-3xl shadow-2xl border pointer-events-auto bg-white/95 backdrop-blur-xl ${
                  popup.type === 'late' ? 'border-rose-100 shadow-rose-200/50' : 
                  popup.type === 'now' ? 'border-blue-100 shadow-blue-200/50' : 
                  'border-amber-100 shadow-amber-200/50'
                }`}
              >
                {/* Header */}
                <div className="flex justify-between items-start mb-4">
                  <div className="flex items-center gap-3">
                    <div className={`p-2 rounded-xl ${
                      popup.type === 'late' ? 'bg-rose-500 text-white' : 
                      popup.type === 'now' ? 'bg-blue-600 text-white' : 
                      'bg-amber-500 text-white'
                    }`}>
                      {popup.type === 'late' ? <AlertCircle size={20} /> : <Bell size={20} />}
                    </div>
                    <div>
                      <h3 className="text-sm font-black uppercase tracking-widest text-slate-400 leading-none mb-1">
                        {popup.title}
                      </h3>
                      <p className="text-xs font-bold text-slate-500">{popup.time}</p>
                    </div>
                  </div>
                  <button onClick={() => dismissPopup(id)} className="p-1 hover:bg-slate-100 rounded-full text-slate-400 transition-colors">
                    <X size={18} />
                  </button>
                </div>

                {/* Patient/Doctor Info */}
                <div className="space-y-3 mb-6 bg-slate-50 p-4 rounded-2xl border border-slate-100">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 font-black text-xs">
                      {popup.patientName?.charAt(0)}
                    </div>
                    <div>
                      <p className="text-sm font-black text-slate-800 uppercase leading-none mb-1">{popup.patientName}</p>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Age: {popup.patientAge} Years</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-slate-500">
                    <Stethoscope size={14} className="text-indigo-500" />
                    <p className="text-xs font-bold uppercase tracking-tight">Dr. {popup.doctorName}</p>
                  </div>
                </div>

                {/* Actions */}
                <div className="grid grid-cols-2 gap-3 mb-2">
                  <button 
                    onClick={() => handleAction(popup, 'arrive')}
                    className="flex items-center justify-center gap-2 py-3 bg-blue-600 text-white rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-blue-700 transition shadow-lg shadow-blue-200"
                  >
                    <CheckCircle2 size={14} />
                    Mark Arrived
                  </button>
                  <button 
                    onClick={() => handleAction(popup, 'reschedule')}
                    className="flex items-center justify-center gap-2 py-3 bg-white border border-slate-200 text-slate-600 rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-slate-50 transition"
                  >
                    <CalendarDays size={14} />
                    Reschedule
                  </button>
                </div>
                <button 
                  onClick={() => handleAction(popup, 'cancel')}
                  className="w-full py-2.5 text-rose-500 text-[10px] font-black uppercase tracking-widest hover:bg-rose-50 rounded-2xl transition"
                >
                  Cancel Appointment
                </button>
              </motion.div>
            );
          })}

          {/* Subscription Upgrade Popup */}
          {subscriptionUpgradePopup && (
            <motion.div
              initial={{ opacity: 0, x: 200, scale: 0.9, y: -20 }}
              animate={{ opacity: 1, x: 0, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.8, x: 100, transition: { duration: 0.2 } }}
              className="p-6 w-96 rounded-3xl shadow-[0_20px_50px_rgba(245,158,11,0.25)] border border-amber-100 pointer-events-auto bg-gradient-to-br from-amber-50 to-white backdrop-blur-2xl relative overflow-hidden group text-left"
            >
              {/* Subtle animated background element */}
              <div className="absolute -top-10 -right-10 w-32 h-32 bg-amber-100/50 rounded-full blur-3xl group-hover:bg-amber-100 transition-colors duration-500" />
              
              {/* Header */}
              <div className="flex justify-between items-start mb-4 relative z-10">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-amber-500 text-white rounded-2xl shadow-lg shadow-amber-200">
                    <Zap size={20} className="animate-bounce" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black uppercase tracking-[0.15em] text-amber-600 leading-none mb-1">
                      Plan Upgraded
                    </h3>
                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Just Now • System</p>
                  </div>
                </div>
                <button 
                  onClick={() => setSubscriptionUpgradePopup(null)} 
                  className="p-2 hover:bg-amber-100/50 rounded-full text-slate-400 hover:text-slate-600 transition-all pointer-events-auto"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Message Content */}
              <div className="relative z-10">
                <p className="text-slate-600 font-medium text-sm leading-relaxed">
                  {subscriptionUpgradePopup}
                </p>
              </div>
            </motion.div>
          )}

          {/* Consultation Visit Calendar Top Reminder Popups */}
          {consultationPopups.map((visit) => (
            <motion.div
              key={`cv_${visit._id}`}
              initial={{ opacity: 0, x: 200, scale: 0.92, y: -12 }}
              animate={{ opacity: 1, x: 0, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.85, x: 100, transition: { duration: 0.2 } }}
              className={`p-5 w-full sm:w-96 rounded-3xl shadow-2xl border pointer-events-auto bg-white/95 backdrop-blur-2xl relative overflow-hidden ${
                visit.isToday ? 'border-teal-300 shadow-teal-200/40' : 'border-amber-200 shadow-amber-200/40'
              }`}
            >
              <div className="flex justify-between items-start gap-3 mb-3">
                <div className="flex items-center gap-3">
                  <div className={`p-2 rounded-xl text-white ${visit.isToday ? 'bg-teal-600' : 'bg-amber-500'}`}>
                    <Calendar size={18} />
                  </div>
                  <div>
                    <h3 className={`text-xs font-black uppercase tracking-wider ${visit.isToday ? 'text-teal-700' : 'text-amber-700'}`}>
                      {visit.isToday ? 'Consultation Visit Today' : 'Upcoming Consultation Visit'}
                    </h3>
                    <p className="text-[11px] font-bold text-slate-500">
                      {visit.visitDate}{visit.visitTime ? ` • ${visit.visitTime}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => dismissConsultationPopup(visit._id)}
                  className="p-1.5 hover:bg-slate-100 rounded-full text-slate-400 hover:text-slate-600 transition-all"
                  title="Dismiss"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="space-y-1 mb-4">
                <p className="text-sm font-black text-slate-900">{visit.clinicName}</p>
                <p className="text-xs text-slate-600 font-medium">
                  Expected Fee: ₹{Number(visit.amountPaid || 0).toLocaleString('en-IN')} ({visit.paymentStatus})
                  {Number(visit.expenseAmount || 0) > 0 ? ` • Exp: ₹${Number(visit.expenseAmount).toLocaleString('en-IN')}` : ''}
                </p>
                {visit.notes && <p className="text-xs text-slate-500 italic line-clamp-2">{visit.notes}</p>}
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => completeConsultationFromPopup(visit._id)}
                  className="flex-1 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold transition"
                >
                  Mark Completed
                </button>
                <button
                  onClick={() => {
                    if (window.handleTabChange) {
                      window.handleTabChange('Consultation Visit');
                    } else {
                      window.location.href = '/admin-dashboard?tab=Consultation%20Visit';
                    }
                    dismissConsultationPopup(visit._id);
                  }}
                  className="px-3 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl text-xs font-bold transition"
                >
                  Open Calendar
                </button>
                <button
                  onClick={() => dismissConsultationPopup(visit._id)}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition"
                >
                  Dismiss
                </button>
              </div>
            </motion.div>
          ))}

          {/* Real-time Clinic Activity & Public Booking Popups */}
          {realTimePopups.map((popup) => {
            if (popup.type === 'clinic_activity') {
              return (
                <motion.div
                  key={popup.uniqueId}
                  initial={{ opacity: 0, x: 200, scale: 0.92, y: -12 }}
                  animate={{ opacity: 1, x: 0, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.85, x: 100, transition: { duration: 0.2 } }}
                  className="p-4 sm:p-5 w-full sm:w-96 rounded-2xl sm:rounded-3xl shadow-[0_18px_45px_rgba(15,23,42,0.18)] border border-indigo-100 pointer-events-auto bg-white/95 backdrop-blur-2xl relative overflow-hidden"
                >
                  <div className="flex justify-between items-start gap-3">
                    <div className="flex items-start gap-3">
                      <div className="p-2 bg-indigo-600 text-white rounded-xl shadow-md shadow-indigo-200 shrink-0">
                        <Bell size={18} />
                      </div>
                      <div>
                        <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-indigo-700 leading-tight mb-1">
                          {popup.title}
                        </h3>
                        <p className="text-xs sm:text-sm text-slate-700 font-medium leading-snug">
                          {popup.message}
                        </p>
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1.5">
                          Just Now{popup.actorName ? ` • ${popup.actorName}` : ''}
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => dismissRealTimePopup(popup.uniqueId)}
                      className="p-1.5 hover:bg-slate-100 rounded-full text-slate-400 hover:text-slate-600 transition-all shrink-0"
                    >
                      <X size={16} />
                    </button>
                  </div>
                </motion.div>
              );
            }

            return (
              <motion.div
                key={popup.uniqueId}
                initial={{ opacity: 0, x: 200, scale: 0.9, y: -20 }}
                animate={{ opacity: 1, x: 0, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.8, x: 100, transition: { duration: 0.2 } }}
                className="p-6 w-full sm:w-96 rounded-[2.5rem] shadow-[0_20px_50px_rgba(37,99,235,0.2)] border border-blue-100 pointer-events-auto bg-white/95 backdrop-blur-2xl relative overflow-hidden group"
              >
                {/* Subtle animated background element */}
                <div className="absolute -top-10 -right-10 w-32 h-32 bg-blue-50 rounded-full blur-3xl group-hover:bg-blue-100 transition-colors duration-500" />
                
                {/* Header */}
                <div className="flex justify-between items-start mb-5 relative z-10">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 bg-blue-600 text-white rounded-2xl shadow-lg shadow-blue-200">
                      <Globe size={20} className="animate-pulse" />
                    </div>
                    <div>
                      <h3 className="text-sm font-black uppercase tracking-[0.15em] text-blue-600 leading-none mb-1">
                        {popup.title}
                      </h3>
                      <div className="flex items-center gap-2">
                         <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-ping" />
                         <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Just Now • Web Portal</p>
                      </div>
                    </div>
                  </div>
                  <button 
                    onClick={() => dismissRealTimePopup(popup.uniqueId)} 
                    className="p-2 hover:bg-slate-100 rounded-full text-slate-300 hover:text-slate-500 transition-all"
                  >
                    <X size={18} />
                  </button>
                </div>

                {/* Message Content */}
                <div className="mb-6 relative z-10">
                  <p className="text-slate-600 font-medium text-sm leading-relaxed">
                     <span className="inline-flex items-center gap-1.5 font-black text-slate-900">
                       <OviaanSourceBadge record={popup} size="xs" />
                       <span>{popup.patientName}</span>
                     </span> has booked an appointment with <span className="font-black text-blue-700">Dr. {popup.doctorName}</span> on <span className="font-bold text-slate-800">{popup.date}</span>.
                  </p>
                </div>

                {/* View Detail Button */}
                <button 
                  onClick={() => setSelectedDetail(popup)}
                  className="w-full py-4 bg-slate-900 text-white rounded-2xl text-[10px] font-black uppercase tracking-[0.2em] hover:bg-blue-600 hover:shadow-xl hover:shadow-blue-200 active:scale-95 transition-all flex items-center justify-center gap-2"
                >
                  <Zap size={14} className="fill-current" />
                  View Detail
                </button>
              </motion.div>
            );
          })}

          {/* WhatsApp Broadcast Campaign Progress */}
          {broadcastCampaign && (
            <motion.div
              key="broadcast_campaign"
              initial={{ opacity: 0, x: 200, scale: 0.9 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8, x: 100, transition: { duration: 0.2 } }}
              className="p-6 w-96 rounded-[2rem] shadow-2xl border border-indigo-100 pointer-events-auto bg-white/95 backdrop-blur-2xl relative overflow-hidden text-left"
            >
              <div className="flex justify-between items-start mb-3">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-indigo-600 text-white rounded-xl shadow-lg shadow-indigo-200">
                    <MessageSquare size={18} className={broadcastCampaign.status !== 'completed' ? "animate-pulse" : ""} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black uppercase tracking-[0.1em] text-indigo-600 leading-none mb-1">
                      {broadcastCampaign.status === 'completed' ? 'Broadcast Complete' : 'Sending Broadcast'}
                    </h3>
                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">
                      {broadcastCampaign.status === 'completed' ? 'All messages sent' : `Sending queue in background`}
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => setBroadcastCampaign(null)} 
                  className="p-1 hover:bg-slate-100 rounded-full text-slate-400 transition-colors"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="space-y-3">
                <div className="flex justify-between text-xs font-bold text-slate-650">
                  <span>Progress ({broadcastCampaign.sentCount + broadcastCampaign.failedCount} / {broadcastCampaign.total})</span>
                  <span className="text-indigo-600">
                    {Math.round(((broadcastCampaign.sentCount + broadcastCampaign.failedCount) / broadcastCampaign.total) * 100)}%
                  </span>
                </div>
                
                <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                  <div 
                    className="bg-indigo-600 h-full rounded-full transition-all duration-500"
                    style={{ width: `${((broadcastCampaign.sentCount + broadcastCampaign.failedCount) / broadcastCampaign.total) * 100}%` }}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2 text-center text-[10px] font-bold uppercase tracking-wider bg-slate-50 p-2.5 rounded-xl border border-slate-100/50">
                  <div>
                    <p className="text-slate-400">Sent</p>
                    <p className="text-emerald-600 text-sm font-black">{broadcastCampaign.sentCount}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">Failed</p>
                    <p className="text-rose-500 text-sm font-black">{broadcastCampaign.failedCount}</p>
                  </div>
                </div>

                {broadcastCampaign.status !== 'completed' && broadcastCampaign.status !== 'stopped_low_credits' && broadcastCampaign.currentPatientName && (
                  <p className="text-[9px] font-black text-indigo-500 bg-indigo-50/50 px-3 py-1.5 rounded-xl border border-indigo-100/50 text-center animate-pulse uppercase tracking-wider">
                    Next in 60s: {broadcastCampaign.currentPatientName}
                  </p>
                )}

                {broadcastCampaign.status === 'stopped_low_credits' && (
                  <p className="text-[9px] font-black text-red-500 bg-red-50 px-3 py-1.5 rounded-xl border border-red-100 text-center uppercase tracking-wider">
                    Credits Empty! Recharge soon.
                  </p>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Detail Modal for Public Booking */}
      <AnimatePresence>
        {selectedDetail && (
          <div className="fixed inset-0 z-[10001] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-md">
             <motion.div 
               initial={{ opacity: 0, scale: 0.9, y: 20 }}
               animate={{ opacity: 1, scale: 1, y: 0 }}
               exit={{ opacity: 0, scale: 0.95, y: 10 }}
               className="bg-white rounded-[3rem] w-full max-w-lg shadow-2xl border border-slate-100 overflow-hidden"
             >
                <div className="bg-gradient-to-br from-blue-600 to-indigo-700 p-8 text-white relative">
                   <button 
                     onClick={() => setSelectedDetail(null)}
                     className="absolute top-6 right-6 p-2 bg-white/10 hover:bg-white/20 rounded-full transition-colors"
                   >
                     <X size={20} />
                   </button>
                   
                   <div className="flex items-center gap-5 mb-6">
                      <div className="w-16 h-16 rounded-3xl bg-white/20 backdrop-blur-sm flex items-center justify-center text-2xl font-black">
                         {selectedDetail.patientName?.charAt(0)}
                      </div>
                      <div>
                         <h2 className="text-2xl font-black tracking-tight leading-none mb-2 inline-flex items-center gap-2">
                           <OviaanSourceBadge record={selectedDetail} size="sm" className="ring-white/40" />
                           <span>{selectedDetail.patientName}</span>
                         </h2>
                         <div className="flex items-center gap-3">
                            <span className="px-3 py-1 bg-white/20 rounded-full text-[10px] font-black uppercase tracking-widest">Web Booking</span>
                            <span className="px-3 py-1 bg-emerald-400 text-emerald-950 rounded-full text-[10px] font-black uppercase tracking-widest">New Patient</span>
                         </div>
                      </div>
                   </div>

                   <div className="grid grid-cols-2 gap-4 mt-8">
                      <div className="bg-white/10 p-4 rounded-2xl border border-white/10">
                         <p className="text-[10px] font-black uppercase text-blue-100 tracking-wider mb-1">Appointment Date</p>
                         <p className="font-bold">{selectedDetail.date}</p>
                      </div>
                      <div className="bg-white/10 p-4 rounded-2xl border border-white/10">
                         <p className="text-[10px] font-black uppercase text-blue-100 tracking-wider mb-1">Time Slot</p>
                         <p className="font-bold">{selectedDetail.time}</p>
                      </div>
                   </div>
                </div>

                <div className="p-10 space-y-8">
                   <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                      <div className="space-y-6">
                         <div>
                            <label className="text-[10px] font-black uppercase text-slate-400 tracking-[0.2em] mb-3 block">Patient Info</label>
                            <div className="space-y-3">
                               <div className="flex items-center gap-3 text-slate-600">
                                  <Phone size={16} className="text-blue-500" />
                                  <span className="text-sm font-bold">{selectedDetail.patientPhone || 'N/A'}</span>
                               </div>
                               <div className="flex items-center gap-3 text-slate-600">
                                  <Mail size={16} className="text-blue-500" />
                                  <span className="text-sm font-bold truncate max-w-[180px]">{selectedDetail.patientEmail || 'N/A'}</span>
                               </div>
                               {selectedDetail.patientDetails?.age && (
                                <div className="flex items-center gap-3 text-slate-600">
                                   <Info size={16} className="text-blue-500" />
                                   <span className="text-sm font-bold">Age: {selectedDetail.patientDetails.age} ({selectedDetail.patientDetails.gender})</span>
                                </div>
                               )}
                            </div>
                         </div>
                      </div>

                      <div className="space-y-6">
                         <div>
                            <label className="text-[10px] font-black uppercase text-slate-400 tracking-[0.2em] mb-3 block">Assigned Doctor</label>
                            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100">
                               <div className="flex items-center gap-3">
                                  <Stethoscope size={18} className="text-indigo-600" />
                                  <div>
                                     <p className="text-sm font-black text-slate-800">Dr. {selectedDetail.doctorName}</p>
                                     <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{selectedDetail.specialty}</p>
                                  </div>
                               </div>
                            </div>
                         </div>
                      </div>
                   </div>

                   <div className="pt-6 border-t border-slate-100 flex gap-4">
                      <button 
                        onClick={() => setSelectedDetail(null)}
                        className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-[1.5rem] font-black uppercase tracking-widest hover:bg-slate-200 transition-all"
                      >
                        Close
                      </button>
                      <button 
                         onClick={() => {
                           const path = user.role === 'receptionist' ? '/receptionist/appointments' : '/admin-dashboard';
                           window.location.href = path;
                         }}
                        className="flex-1 py-4 bg-blue-600 text-white rounded-[1.5rem] font-black uppercase tracking-widest shadow-xl shadow-blue-100 hover:scale-[1.02] active:scale-95 transition-all"
                      >
                        Go to Schedule
                      </button>
                   </div>
                </div>
             </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Insufficient WhatsApp Credits Modal */}
      <AnimatePresence>
        {insufficientCreditError && (
          <div className="fixed inset-0 z-[10002] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-md">
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="bg-white dark:bg-gray-800 rounded-[2.5rem] w-full max-w-md shadow-2xl overflow-hidden border border-red-100 dark:border-red-900/30"
            >
              <div className="p-8 text-center">
                <div className="w-20 h-20 bg-red-50 dark:bg-red-900/20 rounded-3xl flex items-center justify-center mx-auto mb-6">
                  <Zap size={40} className="text-red-500 fill-red-500/10" />
                </div>
                <h2 className="text-2xl font-black text-slate-900 dark:text-white uppercase tracking-tight mb-4 italic">
                  Credits Exhausted
                </h2>
                <p className="text-slate-600 dark:text-slate-400 font-medium leading-relaxed mb-8">
                  {insufficientCreditError.message}
                </p>
                <div className="space-y-3">
                  {['admin', 'orgadmin', 'superadmin'].includes(user?.role) ? (
                    <button 
                      onClick={() => {
                        setInsufficientCreditError(null);
                        const profilePath = user.role === 'receptionist' ? '/receptionist/profile' : '/admin-profile-page';
                        window.location.href = `${profilePath}?tab=whatsapp`;
                      }}
                      className="w-full py-4 bg-red-600 text-white rounded-2xl font-black text-xs uppercase tracking-widest shadow-lg shadow-red-200 dark:shadow-none hover:bg-red-700 active:scale-95 transition-all"
                    >
                      Recharge Now
                    </button>
                  ) : (
                    <button 
                      onClick={() => setInsufficientCreditError(null)}
                      className="w-full py-4 bg-slate-100 text-slate-600 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-slate-200 active:scale-95 transition-all"
                    >
                      Close
                    </button>
                  )}
                  <button 
                    onClick={() => setInsufficientCreditError(null)}
                    className="w-full py-3 text-slate-400 font-bold text-[10px] uppercase tracking-widest hover:text-slate-600 transition-colors"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};

export default SmartNotificationSystem;
