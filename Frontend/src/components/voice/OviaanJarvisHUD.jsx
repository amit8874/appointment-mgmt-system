import React, { useEffect, useRef, useState, useCallback } from 'react';
import { io } from 'socket.io-client';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Mic,
  MicOff,
  Sparkles,
  X,
  Check,
  Volume2,
  Send,
  UserPlus,
  FileText,
  Receipt,
  Pill,
  Ear,
  EarOff,
  Loader2,
  Minimize2,
  Maximize2,
  GripHorizontal,
  Trash2,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { useAuth } from '../../context/AuthContext';
import { getSocketUrl, subscriptionApi } from '../../services/api';
import { OviaanAudioEngine } from '../../utils/oviaanAudio';
import { setOviaanAiActivated } from '../../utils/oviaanAssistantState';

const STAFF_ROLES = new Set(['admin', 'orgadmin', 'doctor', 'receptionist', 'superadmin']);
const WAKE_REGEX = /\b((hey|hi|hello|ok|okay|he|a)\s+(o\s*v[iy]a*n+|o\s*b[iy]a*n+|a\s*v[iy]a*n+|u\s*v[iy]a*n+|o\s*v[iy]|v[iy]a+n+|r[iy]a+n+|bryan|brian|oh\s*v[iy]a*n+)|oviaan|oviyan|ovian|obian|ovyon)\b/i;

const INACTIVITY_TIMEOUT_MS = 10000;
const TURNING_OFF_WINDOW_MS = 3500;
const VOICE_ACTIVITY_LEVEL = 0.11;
const INTERRUPT_VOICE_LEVEL = 0.28;

const HUD_POS_STORAGE_KEY = 'oviaan_hud_position';
const ORB_SIZE = 56;
const VIEWPORT_MARGIN = 8;

const getViewportSize = () => ({
  w: typeof window !== 'undefined' ? window.innerWidth : 1280,
  h: typeof window !== 'undefined' ? window.innerHeight : 800,
});

const getDefaultOrbPosition = (vp = getViewportSize()) => {
  const isDesktop = vp.w >= 768;
  const rightGap = isDesktop ? 20 : 16;
  const bottomGap = isDesktop ? 24 : 64;
  return {
    x: Math.max(VIEWPORT_MARGIN, vp.w - ORB_SIZE - rightGap),
    y: Math.max(VIEWPORT_MARGIN, vp.h - ORB_SIZE - bottomGap),
  };
};

const clampOrbPosition = (pos, vp = getViewportSize()) => ({
  x: Math.min(Math.max(VIEWPORT_MARGIN, pos.x), Math.max(VIEWPORT_MARGIN, vp.w - ORB_SIZE - VIEWPORT_MARGIN)),
  y: Math.min(Math.max(VIEWPORT_MARGIN, pos.y), Math.max(VIEWPORT_MARGIN, vp.h - ORB_SIZE - VIEWPORT_MARGIN)),
});

const loadSavedOrbPosition = (vp = getViewportSize()) => {
  try {
    const raw = localStorage.getItem(HUD_POS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Number.isFinite(parsed?.x) && Number.isFinite(parsed?.y)) {
      return clampOrbPosition({ x: parsed.x, y: parsed.y }, vp);
    }
  } catch {}
  return null;
};

const getGreetingDetails = (user) => {
  const hour = new Date().getHours();
  let period = 'evening';
  let salutation = 'Good evening';
  let subtitle = "Hey Dr., how can I help you today? Just say \"Hey Oviaan\" anytime.";

  if (hour >= 5 && hour < 12) {
    period = 'morning';
    salutation = 'Good morning';
    subtitle = "Hey Dr., how can I help you today? Ready to register patients, take notes, or manage bills hands-free.";
  } else if (hour >= 12 && hour < 17) {
    period = 'afternoon';
    salutation = 'Good afternoon';
    subtitle = "Hey Dr., how can I help your clinic today? Say \"Hey Oviaan\" or tap O anytime.";
  }

  const rawName = user?.name || [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() || '';
  const cleanName = rawName.replace(/^dr\.?\s+/i, '').trim();
  const drName = cleanName ? `Dr. ${cleanName}` : 'Doctor';

  return {
    period,
    headline: `${salutation}, ${drName}!`,
    subtitle,
  };
};

const playWakeChime = () => {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [587.33, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);
      gain.gain.setValueAtTime(0.08, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.17);
    });
    setTimeout(() => ctx.close().catch(() => {}), 500);
  } catch (e) {}
};

const DRAFT_META = {
  patient_registration: {
    icon: UserPlus,
    accent: 'from-emerald-500 to-teal-600',
    badge: 'Patient Registration Draft',
  },
  prescription: {
    icon: Pill,
    accent: 'from-violet-500 to-indigo-600',
    badge: 'Digital Prescription Draft',
  },
  bill: {
    icon: Receipt,
    accent: 'from-amber-500 to-orange-600',
    badge: 'Bill & Invoice Draft',
  },
  bill_update: {
    icon: Receipt,
    accent: 'from-amber-500 to-rose-600',
    badge: 'Update Existing Bill Draft',
  },
  clinical_note: {
    icon: FileText,
    accent: 'from-sky-500 to-blue-600',
    badge: 'Clinical Note Draft',
  },
  expense: {
    icon: Receipt,
    accent: 'from-rose-500 to-amber-600',
    badge: 'Clinic Expense Draft',
  },
};

export default function OviaanJarvisHUD() {
  const { isAuthenticated, user } = useAuth();
  const navigate = useNavigate();

  const isStaff = isAuthenticated && STAFF_ROLES.has(user?.role);

  const [sessionState, setSessionState] = useState('standby'); // standby | connecting | active | error
  const [isExpanded, setIsExpanded] = useState(false);
  const [wakeWordEnabled, setWakeWordEnabled] = useState(() => {
    try {
      return localStorage.getItem('oviaan_wake_word') !== 'false';
    } catch {
      return true;
    }
  });
  const [wakeStatus, setWakeStatus] = useState('off'); // off | listening | needs-permission | unsupported
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isTurningOff, setIsTurningOff] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [activeTool, setActiveTool] = useState(null);
  const [activePatient, setActivePatient] = useState(null);
  const [draft, setDraft] = useState(null);
  const [transcripts, setTranscripts] = useState([]);
  const [textInput, setTextInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [aiStatus, setAiStatus] = useState(null);
  const [upgradeNotice, setUpgradeNotice] = useState(null);
  const [greetingPopup, setGreetingPopup] = useState(null);

  const [viewport, setViewport] = useState(() => getViewportSize());
  const hasCustomPosRef = useRef(false);
  const [orbPos, setOrbPos] = useState(() => {
    const vp = getViewportSize();
    const saved = loadSavedOrbPosition(vp);
    if (saved) {
      hasCustomPosRef.current = true;
      return saved;
    }
    return getDefaultOrbPosition(vp);
  });
  const [isDragging, setIsDragging] = useState(false);
  const [isOrbDragging, setIsOrbDragging] = useState(false);
  const [isOverTrash, setIsOverTrash] = useState(false);
  const overTrashRef = useRef(false);
  const [expandAnchor, setExpandAnchor] = useState({ placeBelow: false, alignLeft: false });

  const socketRef = useRef(null);
  const audioRef = useRef(null);
  const wakeRecRef = useRef(null);
  const wakeRestartTimerRef = useRef(null);
  const turningOffTimerRef = useRef(null);
  const lastActivityRef = useRef(Date.now());
  const speechGuardUntilRef = useRef(0);
  const transcriptEndRef = useRef(null);
  const panelRef = useRef(null);
  const suppressOrbClickRef = useRef(false);
  const wasExpandedRef = useRef(false);
  const orbPosRef = useRef(orbPos);
  orbPosRef.current = orbPos;
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;
  const sessionStateRef = useRef(sessionState);
  sessionStateRef.current = sessionState;
  const isTurningOffRef = useRef(isTurningOff);
  isTurningOffRef.current = isTurningOff;
  const isSpeakingRef = useRef(isSpeaking);
  isSpeakingRef.current = isSpeaking;
  const activeToolRef = useRef(activeTool);
  activeToolRef.current = activeTool;
  const wakeWordEnabledRef = useRef(wakeWordEnabled);
  wakeWordEnabledRef.current = wakeWordEnabled;

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcripts, draft]);

  const appendTranscript = useCallback((role, text) => {
    if (!text || !text.trim()) return;
    setTranscripts((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === role && Date.now() - last.ts < 4000) {
        return [...prev.slice(0, -1), { ...last, text: `${last.text} ${text}`.trim(), ts: Date.now() }];
      }
      return [...prev.slice(-18), { id: `${Date.now()}-${Math.random()}`, role, text: text.trim(), ts: Date.now() }];
    });
  }, []);

  const stopWakeListener = useCallback(() => {
    if (wakeRestartTimerRef.current) {
      clearTimeout(wakeRestartTimerRef.current);
      wakeRestartTimerRef.current = null;
    }
    if (wakeRecRef.current) {
      try {
        wakeRecRef.current.onend = null;
        wakeRecRef.current.onerror = null;
        wakeRecRef.current.onresult = null;
        wakeRecRef.current.abort();
      } catch (e) {}
      wakeRecRef.current = null;
    }
  }, []);

  const handleNavigation = useCallback(
    ({ target: rawTarget, patientId }) => {
      const aliasMap = {
        go_back: 'back',
        previous: 'back',
        previous_page: 'back',
        patient_directory: 'patients',
        today_appointment: 'today_appointments',
        todays_appointments: 'today_appointments',
        calendar: 'calendar_view',
        analysis: 'analytics',
        followup: 'follow_ups',
        followups: 'follow_ups',
        billing_payments: 'billing',
        billing_and_payments: 'billing',
        expenses: 'expense_dashboard',
        equipment: 'equipment_expenses',
        consumables: 'consumer_expenses',
      };
      const cleanKey = String(rawTarget || '')
        .trim()
        .toLowerCase()
        .replace(/[&/]+/g, '_')
        .replace(/[\s-]+/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_|_$/g, '');
      const target = aliasMap[cleanKey] || cleanKey || 'dashboard';

      const onRecPath = window.location.pathname.startsWith('/receptionist');
      const isRecOrDoc = onRecPath || user?.role === 'receptionist' || user?.role === 'doctor';

      if (target === 'back') {
        if (window.handleTabChange && window.location.pathname === '/admin-dashboard') {
          window.handleTabChange('Patients', 'admin');
          return;
        }
        if (window.history.length > 1) {
          navigate(-1);
        } else {
          navigate(isRecOrDoc ? '/receptionist/patients' : '/admin-dashboard?tab=Patients&mode=admin');
        }
        return;
      }

      if (target === 'patient_profile' && patientId) {
        navigate(isRecOrDoc ? `/receptionist/patient/${patientId}` : `/admin/patient/${patientId}`);
        return;
      }

      if (isRecOrDoc) {
        const recMap = {
          dashboard: '/receptionist',
          patients: '/receptionist/patients',
          appointments: '/receptionist/appointments',
          calendar_view: '/receptionist/appointments',
          today_appointments: '/receptionist/track-appointments',
          follow_ups: '/receptionist/followup',
          billing: '/receptionist/billing',
          notes: '/receptionist/notes',
          new_appointment: '/receptionist/new-appointment',
          doctors: '/receptionist/doctor',
          doctor_schedule: '/receptionist/doctor-schedule',
          messages: '/receptionist/messages',
          whatsapp_credits: '/receptionist/whatsapp-credits',
          profile: '/receptionist/profile',
        };
        if (recMap[target]) {
          navigate(recMap[target]);
        } else {
          navigate('/receptionist');
        }
        return;
      }

      if (target === 'profile') {
        navigate('/admin-profile-page');
        return;
      }

      const pharmacyTabSet = new Set([
        'Pharmacy Dashboard',
        'Inventory',
        'Bulk Upload',
        'Opening Stock',
        'Purchase Stock',
        'Pharmacy Billing',
        'Expiry & Low Stock',
        'Suppliers',
        'Reports',
      ]);

      const tabMap = {
        dashboard: 'Dashboard',
        analytics: 'Analysis',
        patients: 'Patients',
        appointments: 'Appointment Mgmt',
        calendar_view: 'Calendar View',
        today_appointments: 'Today Appointment',
        follow_ups: 'Followup and Reminder',
        billing: 'Billing & Payments',
        notes: 'Notes',
        new_appointment: 'New Appointment',
        doctors: 'Doctor',
        doctor_schedule: 'Doctor Schedule',
        user_management: 'User Management',
        messages: 'Messages',
        whatsapp_credits: 'WhatsApp Credits',
        intelligence: 'Oviaan Intelligence',
        dentist_dashboard: 'Dentist Dashboard',
        lab_work: 'Lab Work',
        pharmacy_dashboard: 'Pharmacy Dashboard',
        pharmacy_inventory: 'Inventory',
        pharmacy_billing: 'Pharmacy Billing',
        pharmacy_expiry_low_stock: 'Expiry & Low Stock',
        pharmacy_suppliers: 'Suppliers',
        pharmacy_reports: 'Reports',
        expense_dashboard: 'Expense Dashboard',
        expense_reports: 'Expense Reports',
        expense_analytics: 'Expense Analytics',
        equipment_expenses: 'Dental Equipment',
        consumer_expenses: 'Dental Consumable Products',
        lab_expenses: 'Dental Lab Expenses',
        more_expenses: 'More Expenses',
      };

      const mappedTab = tabMap[target];
      if (!mappedTab) {
        if (target === 'notes') navigate('/admin/notes');
        return;
      }

      const nextMode = pharmacyTabSet.has(mappedTab) ? 'pharmacy' : 'admin';
      const isOnAdminDashboard = window.location.pathname === '/admin-dashboard';

      if (isOnAdminDashboard && typeof window.handleTabChange === 'function') {
        window.handleTabChange(mappedTab, nextMode);
      } else {
        navigate(`/admin-dashboard?tab=${encodeURIComponent(mappedTab)}&mode=${nextMode}`);
      }
    },
    [navigate, user?.role]
  );

  const handleNavigationRef = useRef(handleNavigation);
  useEffect(() => {
    handleNavigationRef.current = handleNavigation;
  }, [handleNavigation]);

  const cancelTurnOffAndReactivate = useCallback(() => {
    if (turningOffTimerRef.current) {
      clearTimeout(turningOffTimerRef.current);
      turningOffTimerRef.current = null;
    }
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch (e) {}
    }
    speechGuardUntilRef.current = 0;
    isTurningOffRef.current = false;
    setIsTurningOff(false);
    lastActivityRef.current = Date.now();
  }, []);

  const markVoiceActivity = useCallback(() => {
    lastActivityRef.current = Date.now();
    if (isTurningOffRef.current) {
      cancelTurnOffAndReactivate();
    }
  }, [cancelTurnOffAndReactivate]);

  const stopLiveSession = useCallback(() => {
    cancelTurnOffAndReactivate();
    if (audioRef.current) {
      audioRef.current.stopMic();
      audioRef.current.clearPlaybackQueue(setIsSpeaking);
    }
    if (socketRef.current) {
      try {
        socketRef.current.emit('oviaan:stop');
        socketRef.current.disconnect();
      } catch (e) {}
      socketRef.current = null;
    }
    setSessionState('standby');
    setIsSpeaking(false);
    setMicLevel(0);
    setActiveTool(null);
  }, [cancelTurnOffAndReactivate]);

  const beginTurnOff = useCallback(() => {
    if (isTurningOffRef.current || sessionStateRef.current !== 'active') return;
    isTurningOffRef.current = true;
    setIsTurningOff(true);
    speechGuardUntilRef.current = Date.now() + 1400;

    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance('Turning off');
        utter.lang = 'en-IN';
        utter.rate = 1.0;
        utter.pitch = 1.05;
        utter.volume = 0.95;
        const voices = window.speechSynthesis.getVoices?.() || [];
        const preferred = voices.find((v) => /en[-_]in/i.test(v.lang)) || voices.find((v) => /^en/i.test(v.lang));
        if (preferred) utter.voice = preferred;
        utter.onend = () => {
          speechGuardUntilRef.current = Date.now() + 300;
        };
        utter.onerror = () => {
          speechGuardUntilRef.current = Date.now() + 100;
        };
        window.speechSynthesis.speak(utter);
      } catch (e) {
        speechGuardUntilRef.current = Date.now() + 200;
      }
    } else {
      speechGuardUntilRef.current = 0;
    }

    if (turningOffTimerRef.current) {
      clearTimeout(turningOffTimerRef.current);
    }
    turningOffTimerRef.current = setTimeout(() => {
      turningOffTimerRef.current = null;
      if (isTurningOffRef.current && sessionStateRef.current === 'active') {
        stopLiveSession();
        setIsExpanded(false);
      }
    }, TURNING_OFF_WINDOW_MS);
  }, [stopLiveSession]);

  const startLiveSession = useCallback(async () => {
    if (sessionStateRef.current === 'connecting' || sessionStateRef.current === 'active') {
      setIsExpanded(true);
      return;
    }

    stopWakeListener();
    setGreetingPopup(null);
    setErrorMsg('');
    setUpgradeNotice(null);
    setSessionState('connecting');
    setIsExpanded(true);

    try {
      if (!audioRef.current) {
        audioRef.current = new OviaanAudioEngine();
      }
      await audioRef.current.ensureOutputContext();

      if (socketRef.current) {
        try {
          socketRef.current.removeAllListeners?.();
          socketRef.current.disconnect();
        } catch (e) {}
        socketRef.current = null;
      }

      const token = sessionStorage.getItem('token') || localStorage.getItem('token');
      const socketUrl = `${getSocketUrl()}/oviaan-voice`;

      const socket = io(socketUrl, {
        auth: {
          token,
          organizationId: user?.organizationId?._id || user?.organizationId || undefined,
        },
        transports: ['websocket', 'polling'],
        reconnection: false,
      });
      socketRef.current = socket;

      socket.once('connect', () => {
        socket.emit('oviaan:start', { skipGreet: false });
      });

      socket.on('connect_error', (err) => {
        setErrorMsg(err.message || 'Voice connection failed');
        setSessionState('error');
        if (socketRef.current === socket) {
          socketRef.current = null;
        }
        toast.error(err.message || 'Could not connect to Oviaan Voice');
      });

      socket.on('oviaan:status', async ({ state }) => {
        if (state === 'ready' || state === 'connected') {
          markVoiceActivity();
          setSessionState('active');
          try {
            await audioRef.current.startMic({
              onChunk: (base64Chunk) => {
                if (socket.connected) {
                  socket.emit('oviaan:audio_in', { data: base64Chunk });
                }
              },
              onLevel: (lvl) => {
                setMicLevel(lvl);
                if (isTurningOffRef.current) {
                  const pastEchoGuard = Date.now() >= speechGuardUntilRef.current;
                  if ((pastEchoGuard && lvl > VOICE_ACTIVITY_LEVEL) || lvl > INTERRUPT_VOICE_LEVEL) {
                    markVoiceActivity();
                  }
                } else if (lvl > VOICE_ACTIVITY_LEVEL) {
                  lastActivityRef.current = Date.now();
                }
              },
            });
          } catch (micErr) {
            setErrorMsg('Microphone permission denied or unavailable.');
            toast.warning('Microphone unavailable — you can still type commands below.');
          }
        } else if (state === 'closed' || state === 'standby') {
          cancelTurnOffAndReactivate();
          setSessionState('standby');
          setIsSpeaking(false);
          setMicLevel(0);
          setActiveTool(null);
          audioRef.current?.stopMic();
          audioRef.current?.clearPlaybackQueue(setIsSpeaking);
          if (socketRef.current === socket) {
            try {
              socket.disconnect();
            } catch (e) {}
            socketRef.current = null;
          }
        } else if (state === 'error') {
          cancelTurnOffAndReactivate();
          setSessionState('error');
          setIsSpeaking(false);
          setMicLevel(0);
          setActiveTool(null);
          audioRef.current?.stopMic();
          audioRef.current?.clearPlaybackQueue(setIsSpeaking);
          if (socketRef.current === socket) {
            try {
              socket.disconnect();
            } catch (e) {}
            socketRef.current = null;
          }
        }
      });

      socket.on('oviaan:audio_out', ({ data }) => {
        markVoiceActivity();
        audioRef.current?.enqueuePcm24k(data, setIsSpeaking);
      });

      socket.on('oviaan:interrupted', () => {
        markVoiceActivity();
        audioRef.current?.clearPlaybackQueue(setIsSpeaking);
      });

      socket.on('oviaan:transcript', ({ role, text }) => {
        appendTranscript(role, text);
        if (role === 'user') {
          const clean = String(text || '').trim().toLowerCase().replace(/[^a-z\s]/g, '');
          const isSelfTurnOffEcho = isTurningOffRef.current && Date.now() <= speechGuardUntilRef.current && clean === 'turning off';
          if (!isSelfTurnOffEcho) {
            markVoiceActivity();
          }
        } else {
          lastActivityRef.current = Date.now();
        }
      });

      socket.on('oviaan:tool_status', ({ name, status }) => {
        lastActivityRef.current = Date.now();
        setActiveTool(status === 'running' ? name : null);
      });

      socket.on('oviaan:draft_update', ({ draft: nextDraft, activePatient: nextPatient }) => {
        setDraft(nextDraft || null);
        if (nextPatient !== undefined) {
          setActivePatient(nextPatient);
        }
        window.dispatchEvent(
          new CustomEvent('oviaan:form-sync', { detail: nextDraft || null })
        );
      });

      socket.on('oviaan:action_result', (payload) => {
        if (payload?.message) toast.success(payload.message);
        window.dispatchEvent(new CustomEvent('oviaan:data-updated', { detail: payload }));
      });

      socket.on('oviaan:navigate', (payload) => {
        if (payload) handleNavigationRef.current?.(payload);
      });

      socket.on('oviaan:ai_status', (statusPayload) => {
        if (statusPayload) setAiStatus(statusPayload);
      });

      socket.on('oviaan:quota_exceeded', (payload) => {
        setUpgradeNotice({
          type: 'quota',
          message: payload?.message || 'AI voice minutes reached limit. Upgrade or top up to continue.',
        });
        setErrorMsg(payload?.message || 'AI minutes limit reached');
      });

      socket.on('oviaan:plan_locked', (payload) => {
        setUpgradeNotice({
          type: 'locked',
          requiredPlan: payload?.requiredPlan,
          message: payload?.message || 'Upgrade your Oviaan AI plan to unlock this feature.',
        });
      });

      socket.on('oviaan:session_end_requested', () => {
        setTimeout(() => {
          stopLiveSession();
        }, 1800);
      });

      socket.on('oviaan:error', ({ message }) => {
        setErrorMsg(message || 'Oviaan voice error');
        toast.error(message || 'Oviaan voice error');
      });
    } catch (err) {
      setErrorMsg(err.message || 'Failed to initialize voice engine');
      setSessionState('error');
    }
  }, [appendTranscript, cancelTurnOffAndReactivate, handleNavigation, markVoiceActivity, stopLiveSession, stopWakeListener, user?.organizationId]);

  // Keep inactivity timer fresh whenever Oviaan finishes speaking or finishes a tool call
  useEffect(() => {
    if (sessionState !== 'active') return;
    lastActivityRef.current = Date.now();
  }, [isSpeaking, activeTool, sessionState]);

  // Auto turn-off after 10s of silence -> speaks "Turning off" -> reactivates if Dr speaks during turn-off window
  useEffect(() => {
    if (!isStaff || sessionState !== 'active') {
      cancelTurnOffAndReactivate();
      return;
    }

    lastActivityRef.current = Date.now();
    const timer = setInterval(() => {
      if (sessionStateRef.current !== 'active') return;
      if (isSpeakingRef.current || activeToolRef.current) {
        lastActivityRef.current = Date.now();
        return;
      }
      if (!isTurningOffRef.current && Date.now() - lastActivityRef.current >= INACTIVITY_TIMEOUT_MS) {
        beginTurnOff();
      }
    }, 250);

    return () => {
      clearInterval(timer);
    };
  }, [isStaff, sessionState, beginTurnOff, cancelTurnOffAndReactivate]);

  // Persist wake-word preference and unlock AudioContext on first user interaction
  useEffect(() => {
    try {
      localStorage.setItem('oviaan_wake_word', String(wakeWordEnabled));
    } catch {}
  }, [wakeWordEnabled]);

  useEffect(() => {
    if (!isStaff) return;
    const unlockAudio = () => {
      if (!audioRef.current) {
        audioRef.current = new OviaanAudioEngine();
      }
      audioRef.current.ensureOutputContext().catch(() => {});
    };
    window.addEventListener('pointerdown', unlockAudio, { once: true });
    window.addEventListener('keydown', unlockAudio, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, [isStaff]);

  // Fetch initial Oviaan AI subscription & listen for live updates after Razorpay checkout
  useEffect(() => {
    if (!isStaff) return;
    subscriptionApi
      .getAiStatus()
      .then((res) => {
        if (res?.success) setAiStatus(res.data);
      })
      .catch(() => {});

    const onUpdated = (e) => {
      if (e?.detail) {
        const nextStatus = e.detail;
        setAiStatus(nextStatus);
        if (nextStatus.eligible === false) {
          setUpgradeNotice(nextStatus);
          setErrorMsg(nextStatus.message || 'Oviaan AI access is disabled.');
          if (sessionStateRef.current === 'active') {
            stopLiveSession();
            toast.error(nextStatus.message || 'Oviaan AI access was disabled by SuperAdmin.');
          }
        } else {
          setUpgradeNotice(null);
          setErrorMsg('');
        }
      }
    };
    window.addEventListener('oviaan:ai-status-updated', onUpdated);
    return () => window.removeEventListener('oviaan:ai-status-updated', onUpdated);
  }, [isStaff, stopLiveSession]);

  // Lightweight standby "Hey Oviaan" wake-word listener
  useEffect(() => {
    if (!isStaff || !wakeWordEnabled || sessionState !== 'standby') {
      stopWakeListener();
      if (!wakeWordEnabled) setWakeStatus('off');
      return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setWakeStatus('unsupported');
      setWakeWordEnabled(false);
      return;
    }

    let cancelled = false;
    let permissionBlocked = false;

    const startRecognizer = () => {
      if (cancelled || permissionBlocked || !wakeWordEnabledRef.current || sessionStateRef.current !== 'standby') {
        return;
      }

      const rec = new SpeechRecognition();
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 3;
      rec.lang = 'en-IN';

      rec.onstart = () => {
        if (!cancelled) setWakeStatus('listening');
      };

      rec.onresult = (event) => {
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const resultList = event.results[i];
          for (let alt = 0; alt < resultList.length; alt++) {
            const spoken = resultList[alt]?.transcript || '';
            if (WAKE_REGEX.test(spoken)) {
              cancelled = true;
              stopWakeListener();
              playWakeChime();
              startLiveSession();
              return;
            }
          }
        }
      };

      rec.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          permissionBlocked = true;
          setWakeStatus('needs-permission');
        }
      };

      rec.onend = () => {
        if (!cancelled && !permissionBlocked && wakeWordEnabledRef.current && sessionStateRef.current === 'standby') {
          wakeRestartTimerRef.current = setTimeout(() => {
            startRecognizer();
          }, 450);
        }
      };

      try {
        rec.start();
        wakeRecRef.current = rec;
      } catch (e) {
        setWakeStatus('needs-permission');
      }
    };

    const initDelay = setTimeout(startRecognizer, 350);

    return () => {
      cancelled = true;
      clearTimeout(initDelay);
      stopWakeListener();
    };
  }, [isStaff, wakeWordEnabled, sessionState, startLiveSession, stopWakeListener]);

  // Show welcome greeting popup on login, and occasionally on refresh (auto-dismisses after 10s)
  useEffect(() => {
    if (!isStaff) {
      setGreetingPopup(null);
      return;
    }

    const token = sessionStorage.getItem('token') || localStorage.getItem('token') || user?._id || 'staff';
    const { period, headline, subtitle } = getGreetingDetails(user);

    let shouldShow = false;
    try {
      const lastToken = sessionStorage.getItem('oviaan_greet_token');
      const lastPeriod = sessionStorage.getItem('oviaan_greet_period');
      const lastAt = Number(sessionStorage.getItem('oviaan_greet_at') || 0);
      const count = Number(sessionStorage.getItem('oviaan_refresh_count') || 0) + 1;
      sessionStorage.setItem('oviaan_refresh_count', String(count));

      const isNewLogin = lastToken !== token;
      const isPeriodChanged = Boolean(lastPeriod && lastPeriod !== period);
      const isCooldownElapsed = Date.now() - lastAt > 25 * 60 * 1000;
      const isPeriodicRefresh = count > 1 && count % 3 === 1;

      shouldShow = isNewLogin || isPeriodChanged || isCooldownElapsed || isPeriodicRefresh;

      if (shouldShow) {
        sessionStorage.setItem('oviaan_greet_token', token);
        sessionStorage.setItem('oviaan_greet_period', period);
        sessionStorage.setItem('oviaan_greet_at', String(Date.now()));
      }
    } catch {
      shouldShow = true;
    }

    if (!shouldShow) return;

    const showTimer = setTimeout(() => {
      setGreetingPopup({ headline, subtitle, id: Date.now() });
    }, 650);

    const hideTimer = setTimeout(() => {
      setGreetingPopup(null);
    }, 10650);

    return () => {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
    };
  }, [isStaff, user?._id, user?.name]);

  // Global keyboard shortcut: Alt + O and custom open-voice trigger
  useEffect(() => {
    if (!isStaff) return;
    const onKeyDown = (e) => {
      if (e.altKey && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        if (sessionStateRef.current === 'active') {
          stopLiveSession();
        } else {
          startLiveSession();
        }
      }
    };
    const onOpenVoice = () => {
      if (sessionStateRef.current !== 'active') {
        startLiveSession();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('oviaan:open-voice', onOpenVoice);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('oviaan:open-voice', onOpenVoice);
    };
  }, [isStaff, startLiveSession, stopLiveSession]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopWakeListener();
      stopLiveSession();
      audioRef.current?.destroy();
    };
  }, [stopLiveSession, stopWakeListener]);

  // Keep viewport in sync and clamp HUD position within screen bounds on resize/orientation change
  useEffect(() => {
    const handleResize = () => {
      const nextVp = getViewportSize();
      setViewport(nextVp);
      setOrbPos((prev) =>
        hasCustomPosRef.current ? clampOrbPosition(prev, nextVp) : getDefaultOrbPosition(nextVp)
      );
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Choose where the expanded panel opens relative to the O button when opening
  useEffect(() => {
    if (isExpanded && !wasExpandedRef.current) {
      const vp = viewportRef.current;
      const pos = orbPosRef.current;
      setExpandAnchor({
        placeBelow: pos.y < vp.h * 0.45,
        alignLeft: pos.x + ORB_SIZE / 2 < vp.w / 2,
      });
    }
    wasExpandedRef.current = isExpanded;
  }, [isExpanded]);

  const persistOrbPosition = useCallback((pos) => {
    try {
      localStorage.setItem(
        HUD_POS_STORAGE_KEY,
        JSON.stringify({ x: Math.round(pos.x), y: Math.round(pos.y) })
      );
    } catch {}
  }, []);

  const clampHeaderDrag = useCallback(
    (pos, vp) => {
      const panelEl = panelRef.current;
      const actualW = panelEl?.offsetWidth || Math.min(400, Math.round(vp.w * 0.92));
      const actualH = panelEl?.offsetHeight || 360;

      let minX = VIEWPORT_MARGIN;
      let maxX = Math.max(VIEWPORT_MARGIN, vp.w - ORB_SIZE - VIEWPORT_MARGIN);
      if (expandAnchor.alignLeft) {
        maxX = Math.max(VIEWPORT_MARGIN, vp.w - actualW - VIEWPORT_MARGIN);
      } else {
        minX = Math.min(maxX, Math.max(VIEWPORT_MARGIN, actualW - ORB_SIZE + VIEWPORT_MARGIN));
      }

      let minY = VIEWPORT_MARGIN;
      let maxY = Math.max(VIEWPORT_MARGIN, vp.h - ORB_SIZE - VIEWPORT_MARGIN);
      if (expandAnchor.placeBelow) {
        maxY = Math.max(
          VIEWPORT_MARGIN,
          vp.h - ORB_SIZE - 12 - Math.min(actualH, 90) - VIEWPORT_MARGIN
        );
      } else {
        minY = Math.min(maxY, actualH + 12 + VIEWPORT_MARGIN);
      }

      return {
        x: Math.min(Math.max(minX, pos.x), maxX),
        y: Math.min(Math.max(minY, pos.y), maxY),
      };
    },
    [expandAnchor]
  );

  const handleDeactivateToTrash = useCallback(() => {
    stopWakeListener();
    stopLiveSession();
    setOviaanAiActivated(user, false);
    toast.info('Oviaan AI moved to Trash and deactivated. Activate it anytime from Get Started.');
  }, [stopWakeListener, stopLiveSession, user]);

  const startPointerDrag = useCallback(
    (e, { threshold = 6, clampFn, allowTrashDrop = false, onDragComplete } = {}) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      const pointerId = e.pointerId;
      const startX = e.clientX;
      const startY = e.clientY;
      const startOrb = orbPosRef.current;
      let moved = false;
      overTrashRef.current = false;

      const handleMove = (moveEvent) => {
        if (moveEvent.pointerId !== pointerId) return;
        const dx = moveEvent.clientX - startX;
        const dy = moveEvent.clientY - startY;
        if (!moved) {
          if (Math.hypot(dx, dy) < threshold) return;
          moved = true;
          setIsDragging(true);
          if (allowTrashDrop) {
            setIsOrbDragging(true);
          }
        }
        const vp = viewportRef.current;
        const nextRaw = { x: startOrb.x + dx, y: startOrb.y + dy };
        const nextPos = clampFn
          ? clampFn(nextRaw, vp)
          : clampOrbPosition(nextRaw, vp);
        orbPosRef.current = nextPos;
        setOrbPos(nextPos);

        if (allowTrashDrop) {
          const orbCenterX = nextPos.x + ORB_SIZE / 2;
          const orbCenterY = nextPos.y + ORB_SIZE / 2;
          const trashCenterX = vp.w / 2;
          const trashCenterY = vp.h - 56;
          const isHit = Math.hypot(orbCenterX - trashCenterX, orbCenterY - trashCenterY) <= 72;
          if (isHit !== overTrashRef.current) {
            overTrashRef.current = isHit;
            setIsOverTrash(isHit);
          }
        }
      };

      const handleEnd = (endEvent) => {
        if (endEvent.pointerId !== pointerId) return;
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', handleEnd);
        window.removeEventListener('pointercancel', handleEnd);
        const droppedInTrash = allowTrashDrop && overTrashRef.current;
        setIsDragging(false);
        setIsOrbDragging(false);
        overTrashRef.current = false;
        setIsOverTrash(false);

        if (droppedInTrash) {
          orbPosRef.current = startOrb;
          setOrbPos(startOrb);
          onDragComplete?.();
          handleDeactivateToTrash();
          return;
        }

        if (moved) {
          hasCustomPosRef.current = true;
          persistOrbPosition(orbPosRef.current);
          onDragComplete?.();
        }
      };

      window.addEventListener('pointermove', handleMove);
      window.addEventListener('pointerup', handleEnd);
      window.addEventListener('pointercancel', handleEnd);
    },
    [persistOrbPosition, handleDeactivateToTrash]
  );

  if (!isStaff) return null;

  const toggleMute = () => {
    const next = !isMicMuted;
    setIsMicMuted(next);
    audioRef.current?.setMuted(next);
    markVoiceActivity();
    if (next) {
      socketRef.current?.emit('oviaan:audio_stream_end');
    }
  };

  const sendTextCommand = (e) => {
    e.preventDefault();
    const trimmed = textInput.trim();
    if (!trimmed) return;
    if (socketRef.current && sessionState === 'active') {
      markVoiceActivity();
      socketRef.current.emit('oviaan:text_in', { text: trimmed });
      setTextInput('');
    }
  };

  const DraftIcon = draft ? DRAFT_META[draft.type]?.icon || Sparkles : Sparkles;

  const isOrbLeftHalf = orbPos.x + ORB_SIZE / 2 < viewport.w / 2;
  const panelWidth = Math.min(400, Math.round(viewport.w * 0.92));
  const rawPanelLeft = expandAnchor.alignLeft ? orbPos.x : orbPos.x + ORB_SIZE - panelWidth;
  const panelLeft = Math.min(
    Math.max(VIEWPORT_MARGIN, rawPanelLeft),
    Math.max(VIEWPORT_MARGIN, viewport.w - panelWidth - VIEWPORT_MARGIN)
  );
  const panelMaxHeight = expandAnchor.placeBelow
    ? Math.max(220, viewport.h - (orbPos.y + ORB_SIZE + 12) - VIEWPORT_MARGIN)
    : Math.max(220, orbPos.y - 12 - VIEWPORT_MARGIN);

  const popupWidth = Math.min(330, Math.round(viewport.w * 0.86));
  const rawPopupLeft = isOrbLeftHalf ? orbPos.x : orbPos.x + ORB_SIZE - popupWidth;
  const popupLeft = Math.min(
    Math.max(VIEWPORT_MARGIN, rawPopupLeft),
    Math.max(VIEWPORT_MARGIN, viewport.w - popupWidth - VIEWPORT_MARGIN)
  );
  const popupPlaceBelow = orbPos.y < 180;

  return (
    <>
      {/* Expanded Oviaan AI Panel */}
      <AnimatePresence>
        {isExpanded && (
          <motion.div
            ref={panelRef}
            initial={{ opacity: 0, y: expandAnchor.placeBelow ? -18 : 18, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: expandAnchor.placeBelow ? -18 : 18, scale: 0.95 }}
            style={{
              left: panelLeft,
              width: panelWidth,
              maxHeight: panelMaxHeight,
              ...(expandAnchor.placeBelow
                ? { top: orbPos.y + ORB_SIZE + 12 }
                : { bottom: viewport.h - orbPos.y + 12 }),
            }}
            className="fixed z-[9990] flex flex-col select-none rounded-3xl bg-slate-950/95 text-slate-100 border border-[#8B5CF6]/40 shadow-[0_20px_60px_rgba(81,32,200,0.35)] backdrop-blur-xl overflow-hidden"
          >
            {/* Header (Draggable) */}
            <div
              onPointerDown={(e) => {
                if (e.target.closest('button, a, input, [data-no-drag]')) return;
                startPointerDrag(e, { threshold: 4, clampFn: clampHeaderDrag });
              }}
              title="Drag to move Oviaan AI"
              className={`px-4 py-3 bg-gradient-to-r from-[#5120C8]/90 via-[#2E1065] to-[#1E1B4B] border-b border-white/10 flex items-center justify-between touch-none shrink-0 ${
                isDragging ? 'cursor-grabbing' : 'cursor-grab'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <GripHorizontal size={15} className="text-slate-400/80 shrink-0" />
                <div className="relative w-8 h-8 shrink-0 rounded-full bg-gradient-to-br from-[#7C3AED] to-[#5120C8] flex items-center justify-center shadow-lg shadow-[#5120C8]/40">
                  {sessionState === 'connecting' ? (
                    <Loader2 size={16} className="animate-spin text-white" />
                  ) : isSpeaking ? (
                    <Volume2 size={16} className="animate-pulse text-white" />
                  ) : (
                    <Sparkles size={16} className="text-white" />
                  )}
                </div>
                <div>
                  <div className="text-sm font-bold tracking-wide flex items-center gap-2">
                    OVIAAN AI
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full uppercase font-semibold ${
                        isTurningOff
                          ? 'bg-amber-500/25 text-amber-300 border border-amber-500/40 animate-pulse'
                          : sessionState === 'active'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          : sessionState === 'connecting'
                          ? 'bg-amber-500/20 text-amber-300'
                          : sessionState === 'error'
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-slate-700/60 text-slate-300'
                      }`}
                    >
                      {activeTool
                        ? activeTool.replace(/_/g, ' ')
                        : isTurningOff
                        ? 'Turning off...'
                        : isSpeaking
                        ? 'Speaking'
                        : sessionState === 'active'
                        ? isMicMuted
                          ? 'Muted'
                          : 'Listening'
                        : sessionState}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    {activePatient
                      ? `Active: ${activePatient.fullName || activePatient.firstName} (${activePatient.patientId})`
                      : aiStatus
                      ? `${aiStatus.badge || aiStatus.planName} • ${aiStatus.remainingMinutes ?? 0}m left`
                      : 'Voice-controlled Clinical Assistant'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  onClick={() => setWakeWordEnabled((v) => !v)}
                  title={wakeWordEnabled ? 'Disable "Hey Oviaan" wake listener' : 'Enable "Hey Oviaan" wake listener'}
                  className={`p-1.5 rounded-xl text-xs transition ${
                    wakeWordEnabled ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {wakeWordEnabled ? <Ear size={16} /> : <EarOff size={16} />}
                </button>
                <button
                  onClick={() => setIsExpanded(false)}
                  title="Minimize"
                  className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition"
                >
                  <Minimize2 size={16} />
                </button>
                {sessionState === 'active' && (
                  <button
                    onClick={stopLiveSession}
                    title="End Voice Session"
                    className="p-1.5 rounded-xl text-rose-400 hover:bg-rose-500/20 transition"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
            </div>

            {/* Body */}
            <div className="p-3.5 min-h-0 max-h-[360px] overflow-y-auto space-y-3 text-xs">
              {isTurningOff && (
                <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 flex items-center justify-between gap-2 animate-pulse">
                  <span>Turning off... say anything to stay active.</span>
                  <button
                    type="button"
                    onClick={markVoiceActivity}
                    className="px-2 py-0.5 rounded-lg bg-amber-500/30 hover:bg-amber-500/45 text-amber-100 font-semibold shrink-0 transition"
                  >
                    Stay Active
                  </button>
                </div>
              )}
              {upgradeNotice && (
                <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <span className="leading-snug">{upgradeNotice.message}</span>
                    <button
                      type="button"
                      onClick={() => setUpgradeNotice(null)}
                      className="text-amber-300/80 hover:text-white shrink-0"
                    >
                      <X size={13} />
                    </button>
                  </div>
                  {['admin', 'orgadmin', 'superadmin'].includes(user?.role) && (
                    <button
                      type="button"
                      onClick={() => {
                        setUpgradeNotice(null);
                        setIsExpanded(false);
                        navigate(user?.role === 'orgadmin' ? '/organization/subscription' : '/admin-profile-page');
                      }}
                      className="w-full py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black uppercase tracking-wider text-[10px] transition"
                    >
                      Upgrade / Top Up AI Plan
                    </button>
                  )}
                </div>
              )}
              {errorMsg && (
                <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-200">
                  {errorMsg}
                </div>
              )}

              {/* Live Draft Preview Card */}
              {draft && (
                <div className="rounded-2xl bg-slate-900/95 border border-cyan-400/30 p-3 space-y-2 shadow-inner">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                      <DraftIcon size={14} />
                      {DRAFT_META[draft.type]?.badge || 'Pending Action'}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300">
                      Awaiting Confirmation
                    </span>
                  </div>

                  <div className="text-xs text-slate-200 space-y-1">
                    {draft.type === 'patient_registration' && (
                      <div className="space-y-1.5">
                        <div className="font-semibold text-sm text-white">{draft.data.fullName}</div>
                        <div className="text-slate-300">
                          {[
                            draft.data.age ? `${draft.data.age} ${draft.data.ageType}` : null,
                            draft.data.gender,
                            draft.data.phone ? `📞 ${draft.data.phone}` : null,
                          ]
                            .filter(Boolean)
                            .join(' • ')}
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 text-[11px] bg-white/5 p-2 rounded-lg">
                          <div>
                            <span className="text-slate-400">Doctor:</span>{' '}
                            <span className="text-white font-medium">
                              {draft.data.doctorName ? `Dr. ${draft.data.doctorName.replace(/^Dr\.?\s*/i, '')}` : 'Default'}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400">Fee:</span>{' '}
                            <span className="text-emerald-300 font-semibold">
                              {draft.data.skipBilling ? 'Free Visit' : `₹${draft.data.consultationFee}`}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400">Date:</span>{' '}
                            <span className="text-cyan-200 font-medium">{draft.data.appointmentDate}</span>
                          </div>
                          <div>
                            <span className="text-slate-400">Slot:</span>{' '}
                            <span className="text-cyan-200 font-medium">{draft.data.appointmentTime || 'Auto'}</span>
                          </div>
                          <div>
                            <span className="text-slate-400">Payment:</span>{' '}
                            <span className={draft.data.isPaid ? 'text-emerald-300 font-semibold' : 'text-amber-300 font-semibold'}>
                              {draft.data.skipBilling ? 'No Billing' : draft.data.isPaid ? `Paid (${draft.data.paymentMode})` : 'Pending'}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400">WhatsApp:</span>{' '}
                            <span className={draft.data.sendWhatsApp ? 'text-emerald-300 font-semibold' : 'text-slate-400'}>
                              {draft.data.sendWhatsApp ? '✓ Patient' : 'Off'}
                            </span>
                          </div>
                        </div>
                        {draft.data.notes && (
                          <div className="text-[11px] bg-indigo-500/15 border border-indigo-400/20 px-2 py-1 rounded-lg text-indigo-200">
                            📝 Note: {draft.data.notes}
                          </div>
                        )}
                        {draft.data.symptoms && (
                          <div className="text-slate-400">Symptoms: {draft.data.symptoms}</div>
                        )}
                      </div>
                    )}

                    {draft.type === 'prescription' && (
                      <>
                        <div className="font-semibold text-white">{draft.data.patientName}</div>
                        {draft.data.diagnosis?.length > 0 && (
                          <div className="text-slate-300">
                            Dx: {draft.data.diagnosis.map((d) => d.name).join(', ')}
                          </div>
                        )}
                        <ul className="space-y-1 mt-1">
                          {(draft.data.medications || []).map((m, idx) => (
                            <li key={idx} className="bg-white/5 px-2 py-1 rounded-lg text-[11px]">
                              <span className="font-semibold text-cyan-200">{m.name}</span> — {m.dose}, {m.frequency},{' '}
                              {m.when} ({m.duration} {m.durationUnit})
                            </li>
                          ))}
                        </ul>
                        {draft.data.advice && <div className="text-slate-400">Advice: {draft.data.advice}</div>}
                      </>
                    )}

                    {(draft.type === 'bill' || draft.type === 'bill_update') && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-white">{draft.data.patientName}</span>
                          <span className="text-[11px] text-cyan-200 font-medium">
                            {draft.data.billId ? `${draft.data.billId} • ` : ''}
                            {draft.data.billDate}
                          </span>
                        </div>
                        <ul className="space-y-1">
                          {(draft.data.items || []).map((it, idx) => (
                            <li key={idx} className="flex justify-between text-[11px] text-slate-300">
                              <span>
                                {it.description} × {it.qty || 1}
                              </span>
                              <span>₹{it.subtotal ?? it.total ?? it.price}</span>
                            </li>
                          ))}
                        </ul>
                        <div className="pt-1 border-t border-white/10 grid grid-cols-3 gap-1 text-[11px]">
                          <div>
                            <span className="text-slate-400">Total:</span>{' '}
                            <span className="font-bold text-white">₹{draft.data.grandTotal}</span>
                          </div>
                          <div>
                            <span className="text-slate-400">Paid:</span>{' '}
                            <span className="font-bold text-emerald-300">₹{draft.data.paidAmount}</span>
                          </div>
                          <div>
                            <span className="text-slate-400">Due:</span>{' '}
                            <span className="font-bold text-amber-300">₹{draft.data.dueAmount}</span>
                          </div>
                        </div>
                        <div className="text-[11px] text-slate-300">
                          Status: <span className="font-semibold text-cyan-200">{draft.data.status}</span> • Mode:{' '}
                          <span className="font-semibold text-cyan-200">{draft.data.paymentMethod}</span>
                        </div>
                        {draft.data.installments?.length > 0 && (
                          <div className="bg-white/5 p-1.5 rounded-lg space-y-0.5 text-[10px] text-slate-300">
                            <div className="font-semibold text-slate-400 uppercase">Payments</div>
                            {draft.data.installments.map((inst, idx) => (
                              <div key={idx} className="flex justify-between">
                                <span>
                                  {inst.date} ({inst.paymentMethod})
                                </span>
                                <span className="text-emerald-300 font-semibold">₹{inst.amount}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {draft.type === 'clinical_note' && (
                      <>
                        <div className="font-semibold text-white">{draft.data.patientName}</div>
                        <div className="bg-white/5 p-2 rounded-lg text-slate-200">{draft.data.note}</div>
                      </>
                    )}

                    {draft.type === 'expense' && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-sm text-white">{draft.data.name}</span>
                          <span className="text-[11px] text-cyan-200 font-medium">
                            {draft.data.expenseTypeLabel}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 text-[11px] bg-white/5 p-2 rounded-lg">
                          <div>
                            <span className="text-slate-400">Date:</span>{' '}
                            <span className="text-cyan-200 font-medium">{draft.data.date}</span>
                          </div>
                          <div>
                            <span className="text-slate-400">Qty × Price:</span>{' '}
                            <span className="text-white font-medium">
                              {draft.data.quantity} × ₹{draft.data.unitPrice}
                            </span>
                          </div>
                          {(draft.data.category || draft.data.treatmentType) && (
                            <div>
                              <span className="text-slate-400">
                                {draft.data.expenseType === 'lab' ? 'Work:' : 'Category:'}
                              </span>{' '}
                              <span className="text-slate-200">
                                {draft.data.treatmentType || draft.data.category}
                              </span>
                            </div>
                          )}
                          {(draft.data.vendor || draft.data.patientName) && (
                            <div>
                              <span className="text-slate-400">
                                {draft.data.expenseType === 'lab' ? 'Patient:' : 'Vendor:'}
                              </span>{' '}
                              <span className="text-slate-200">
                                {draft.data.expenseType === 'lab' ? draft.data.patientName : draft.data.vendor}
                              </span>
                            </div>
                          )}
                          <div>
                            <span className="text-slate-400">Status:</span>{' '}
                            <span
                              className={
                                draft.data.paymentStatus === 'Paid'
                                  ? 'text-emerald-300 font-semibold'
                                  : 'text-amber-300 font-semibold'
                              }
                            >
                              {draft.data.paymentStatus}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400">Mode:</span>{' '}
                            <span className="text-cyan-200 font-medium">{draft.data.paymentMethod}</span>
                          </div>
                        </div>
                        <div className="pt-1 border-t border-white/10 flex justify-between font-bold text-emerald-300">
                          <span>Total {draft.data.gstAmount > 0 ? `(incl. ₹${draft.data.gstAmount} GST)` : ''}</span>
                          <span>₹{draft.data.totalAmount}</span>
                        </div>
                        {draft.data.notes && (
                          <div className="text-[11px] text-slate-400">Note: {draft.data.notes}</div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex gap-2 pt-1">
                    <button
                      onClick={() => {
                        markVoiceActivity();
                        socketRef.current?.emit('oviaan:confirm_draft');
                      }}
                      className="flex-1 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-semibold flex items-center justify-center gap-1 transition"
                    >
                      <Check size={14} /> Confirm & Save
                    </button>
                    <button
                      onClick={() => {
                        markVoiceActivity();
                        socketRef.current?.emit('oviaan:cancel_draft');
                      }}
                      className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 font-medium transition"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Transcript Feed */}
              {transcripts.length === 0 ? (
                <div className="text-center py-5 text-slate-400 space-y-1.5">
                  <p className="font-medium text-slate-300">
                    {sessionState === 'active'
                      ? 'Speak naturally, Doctor...'
                      : 'Tap Start or enable "Hey Oviaan" wake ear.'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Try: "Register patient Rahul, 32 male, phone 9876543210, fever" or "Make a bill of 500 rupees"
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {transcripts.map((t) => (
                    <div
                      key={t.id}
                      className={`flex ${t.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[85%] px-3 py-1.5 rounded-2xl leading-relaxed ${
                          t.role === 'user'
                            ? 'bg-[#5120C8]/50 border border-[#8B5CF6]/40 text-purple-50'
                            : 'bg-white/10 border border-white/10 text-slate-100'
                        }`}
                      >
                        {t.text}
                      </div>
                    </div>
                  ))}
                  <div ref={transcriptEndRef} />
                </div>
              )}
            </div>

            {/* Footer Controls */}
            <div className="px-3.5 py-2.5 bg-slate-900/90 border-t border-white/10 flex items-center gap-2">
              {sessionState === 'active' ? (
                <>
                  <button
                    onClick={toggleMute}
                    className={`p-2 rounded-xl transition ${
                      isMicMuted
                        ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                        : 'bg-[#5120C8]/40 text-purple-200 border border-[#8B5CF6]/40'
                    }`}
                    title={isMicMuted ? 'Unmute Mic' : 'Mute Mic'}
                  >
                    {isMicMuted ? <MicOff size={16} /> : <Mic size={16} />}
                  </button>
                  <form onSubmit={sendTextCommand} className="flex-1 flex items-center gap-1.5">
                    <input
                      value={textInput}
                      onChange={(e) => {
                        setTextInput(e.target.value);
                        markVoiceActivity();
                      }}
                      placeholder="Or type a command..."
                      className="flex-1 bg-white/5 border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400/60"
                    />
                    <button
                      type="submit"
                      className="p-2 rounded-xl bg-[#5120C8] hover:bg-[#6D3DF2] text-white transition"
                    >
                      <Send size={14} />
                    </button>
                  </form>
                </>
              ) : (
                <button
                  onClick={startLiveSession}
                  disabled={sessionState === 'connecting'}
                  className="w-full py-2 rounded-xl bg-gradient-to-r from-[#5120C8] to-[#6D3DF2] hover:from-[#4318AD] hover:to-[#5120C8] text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20 transition disabled:opacity-60"
                >
                  {sessionState === 'connecting' ? (
                    <>
                      <Loader2 size={15} className="animate-spin" /> Connecting to Oviaan...
                    </>
                  ) : (
                    <>
                      <Mic size={15} /> Start "Hey Oviaan" Voice (Alt+O)
                    </>
                  )}
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Animated 10s Welcome Greeting Pop-up */}
      <AnimatePresence>
        {greetingPopup && !isExpanded && sessionState === 'standby' && (
          <motion.div
            key={greetingPopup.id}
            initial={{ opacity: 0, y: popupPlaceBelow ? -16 : 16, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: popupPlaceBelow ? -12 : 12, scale: 0.94 }}
            transition={{ type: 'spring', stiffness: 340, damping: 24 }}
            onClick={() => {
              setGreetingPopup(null);
              startLiveSession();
            }}
            style={{
              left: popupLeft,
              width: popupWidth,
              ...(popupPlaceBelow
                ? { top: orbPos.y + ORB_SIZE + 12 }
                : { bottom: viewport.h - orbPos.y + 12 }),
            }}
            className="fixed z-[9990] select-none cursor-pointer rounded-2xl bg-slate-950/95 text-slate-100 border border-[#8B5CF6]/40 shadow-[0_14px_45px_rgba(81,32,200,0.35)] backdrop-blur-xl overflow-hidden"
          >
            <div className="p-3.5 flex items-start gap-3">
              <div className="w-9 h-9 shrink-0 rounded-full bg-gradient-to-br from-[#7C3AED] via-[#5120C8] to-[#3B159E] flex items-center justify-center shadow-md shadow-cyan-500/30 font-black text-base tracking-tight text-white">
                O
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-extrabold text-purple-200 tracking-wide truncate">
                    {greetingPopup.headline}
                  </p>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setGreetingPopup(null);
                    }}
                    className="text-slate-400 hover:text-white p-0.5 rounded-md transition"
                    aria-label="Dismiss greeting"
                  >
                    <X size={13} />
                  </button>
                </div>
                <p className="text-[11.5px] leading-relaxed text-slate-200 mt-0.5">
                  {greetingPopup.subtitle}
                </p>
              </div>
            </div>
            {/* 10-second auto-dismiss progress bar */}
            <motion.div
              initial={{ width: '100%' }}
              animate={{ width: '0%' }}
              transition={{ duration: 10, ease: 'linear' }}
              className="h-0.5 bg-gradient-to-r from-cyan-400 via-blue-500 to-indigo-500"
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Status Pill next to Orb (not draggable) */}
      <div
        style={{
          top: orbPos.y + ORB_SIZE / 2,
          transform: 'translateY(-50%)',
          ...(isOrbLeftHalf
            ? { left: orbPos.x + ORB_SIZE + 8 }
            : { right: viewport.w - orbPos.x + 8 }),
        }}
        className="fixed z-[9990] select-none pointer-events-none flex items-center"
      >
        {!isExpanded && !greetingPopup && sessionState === 'standby' && wakeWordEnabled && wakeStatus === 'listening' && (
          <button
            onClick={startLiveSession}
            className="hidden sm:flex pointer-events-auto items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-950/85 text-slate-200 border border-emerald-500/30 text-[11px] font-medium shadow-lg hover:border-cyan-400/50 transition whitespace-nowrap"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            Say "Hey Oviaan"
          </button>
        )}

        {!isExpanded && sessionState === 'standby' && wakeWordEnabled && wakeStatus === 'needs-permission' && (
          <button
            onClick={() => {
              setWakeWordEnabled(true);
              startLiveSession();
            }}
            className="pointer-events-auto flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-950/90 text-amber-200 border border-amber-500/40 text-[11px] font-medium shadow-lg whitespace-nowrap"
          >
            Tap once to allow mic
          </button>
        )}

        {!isExpanded && sessionState === 'active' && (
          <button
            onClick={() => setIsExpanded(true)}
            className={`pointer-events-auto px-3 py-1.5 rounded-full text-xs font-semibold shadow-lg flex items-center gap-1.5 border whitespace-nowrap ${
              isTurningOff
                ? 'bg-amber-950/90 text-amber-200 border-amber-500/50 animate-pulse'
                : 'bg-[#1E1B4B]/95 text-purple-200 border-[#8B5CF6]/50'
            }`}
          >
            <Maximize2 size={12} />
            {isTurningOff ? 'Oviaan turning off...' : isSpeaking ? 'Oviaan speaking...' : 'Oviaan listening'}
          </button>
        )}
      </div>

      {/* Bottom Drag-to-Trash Drop Zone (shown only while dragging the orb) */}
      <AnimatePresence>
        {isOrbDragging && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: isOverTrash ? 1.12 : 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 380, damping: 26 }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[9995] pointer-events-none flex flex-col items-center gap-1.5 select-none"
          >
            <div
              className={`w-16 h-16 rounded-full flex items-center justify-center border-2 transition-all duration-150 ${
                isOverTrash
                  ? 'bg-rose-600 border-rose-200 text-white shadow-[0_0_32px_rgba(225,29,72,0.7)]'
                  : 'bg-slate-900/90 border-rose-400/70 text-rose-400 shadow-[0_10px_30px_rgba(15,23,42,0.55)] backdrop-blur-md'
              }`}
            >
              <Trash2 size={isOverTrash ? 26 : 22} className="transition-transform" />
            </div>
            <span
              className={`px-3 py-0.5 rounded-full text-[11px] font-bold tracking-wide shadow-md transition-colors ${
                isOverTrash
                  ? 'bg-rose-600 text-white'
                  : 'bg-slate-900/90 text-slate-200 border border-white/10'
              }`}
            >
              {isOverTrash ? 'Release to Deactivate' : 'Drag here to Delete'}
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Draggable "O" Orb */}
      <button
        onPointerDown={(e) => {
          startPointerDrag(e, {
            threshold: 6,
            allowTrashDrop: true,
            onDragComplete: () => {
              suppressOrbClickRef.current = true;
              setTimeout(() => {
                suppressOrbClickRef.current = false;
              }, 60);
            },
          });
        }}
        onClick={() => {
          if (suppressOrbClickRef.current) {
            suppressOrbClickRef.current = false;
            return;
          }
          if (sessionState === 'standby' || sessionState === 'error') {
            startLiveSession();
          } else {
            setIsExpanded((v) => !v);
          }
        }}
        style={{
          left: orbPos.x,
          top: orbPos.y,
          width: ORB_SIZE,
          height: ORB_SIZE,
        }}
        title="Hey Oviaan Voice Agent (Alt+O) — Drag to move or drag to Trash to deactivate"
        className={`fixed z-[9996] select-none touch-none rounded-full bg-gradient-to-br from-[#6D3DF2] via-[#5120C8] to-[#3B159E] text-white shadow-[0_8px_30px_rgba(81,32,200,0.45)] flex items-center justify-center hover:scale-105 active:scale-95 transition-transform ${
          isDragging ? 'cursor-grabbing scale-105' : 'cursor-grab'
        } ${isOverTrash ? 'ring-4 ring-rose-400/90 opacity-85 scale-90' : ''}`}
      >
        {/* Voice pulse ring */}
        {sessionState === 'active' && (
          <span
            className="absolute inset-0 rounded-full border-2 border-[#C4B5FD]/80 animate-ping"
            style={{
              transform: `scale(${1 + micLevel * 0.35})`,
              animationDuration: isSpeaking ? '0.9s' : '1.8s',
            }}
          />
        )}
        {sessionState === 'connecting' ? (
          <Loader2 size={24} className="animate-spin" />
        ) : sessionState === 'active' ? (
          isSpeaking ? (
            <Volume2 size={24} className="animate-pulse" />
          ) : (
            <Mic size={24} />
          )
        ) : (
          <span className="relative flex items-center justify-center w-9 h-9 rounded-full border border-purple-200/40 bg-white/10 pointer-events-none">
            <span className="font-black text-2xl leading-none tracking-tight text-white drop-shadow-[0_0_8px_rgba(165,243,252,0.85)]">
              O
            </span>
          </span>
        )}
      </button>
    </>
  );
}
