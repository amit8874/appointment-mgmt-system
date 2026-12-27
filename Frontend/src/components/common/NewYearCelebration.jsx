import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, Trash2, X } from 'lucide-react';
import { toast } from 'react-toastify';
import { useAuth } from '../../context/AuthContext';
import { userApi } from '../../services/api';
import { isOviaanAiActivated, OVIAAN_ACTIVATION_EVENT } from '../../utils/oviaanAssistantState';
import {
  evaluateNewYearCelebration,
  getMergedNewYearState,
  pickNewYearQuote,
  saveLocalNewYearState,
} from '../../utils/newYearCelebrationState';

const NewYearPopperCanvas = lazy(() => import('./NewYearPopperCanvas'));

const POPPER_POS_STORAGE_KEY = 'oviaan_newyear_popper_position';
const POPPER_SIZE = 46;
const VIEWPORT_MARGIN = 10;
export const FIRST_LOGIN_DELAY_MS = 60 * 1000; // Wait 1 minute after page finishes loading
export const MAGIC_HINT_DURATION_MS = 60 * 1000; // Hide "Click here and see the Magic" after 1 minute
const BANNER_AUTO_CLOSE_MS = 8500;

const getViewportSize = () => ({
  w: typeof window !== 'undefined' ? window.innerWidth : 1280,
  h: typeof window !== 'undefined' ? window.innerHeight : 800,
});

const getDefaultPopperPosition = (vp = getViewportSize(), aiOrbVisible = false) => {
  const isDesktop = vp.w >= 768;
  const rightGap = isDesktop ? 24 : 18;
  const bottomGap = aiOrbVisible ? (isDesktop ? 92 : 132) : isDesktop ? 24 : 68;
  return {
    x: Math.max(VIEWPORT_MARGIN, vp.w - POPPER_SIZE - rightGap),
    y: Math.max(VIEWPORT_MARGIN, vp.h - POPPER_SIZE - bottomGap),
  };
};

const clampPopperPosition = (pos, vp = getViewportSize()) => ({
  x: Math.min(Math.max(VIEWPORT_MARGIN, pos.x), Math.max(VIEWPORT_MARGIN, vp.w - POPPER_SIZE - VIEWPORT_MARGIN)),
  y: Math.min(Math.max(VIEWPORT_MARGIN, pos.y), Math.max(VIEWPORT_MARGIN, vp.h - POPPER_SIZE - VIEWPORT_MARGIN)),
});

const loadSavedPopperPosition = (vp = getViewportSize()) => {
  try {
    const raw = localStorage.getItem(POPPER_POS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Number.isFinite(parsed?.x) && Number.isFinite(parsed?.y)) {
      return clampPopperPosition({ x: parsed.x, y: parsed.y }, vp);
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
};

const PartyPopperSvg = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
    {/* Streamers & sparkles popping from cone */}
    <path d="M18 11C17 7.5 19.5 5 22 4" stroke="#FDE047" strokeWidth="2.1" strokeLinecap="round" />
    <path d="M23.5 14C26.8 12.2 29.8 13.8 31.5 16.5" stroke="#38BDF8" strokeWidth="2.1" strokeLinecap="round" />
    <path d="M21.5 11.5L28 6.5" stroke="#F472B6" strokeWidth="2" strokeLinecap="round" />
    <circle cx="15" cy="6" r="1.7" fill="#34D399" />
    <circle cx="29.5" cy="10.5" r="1.6" fill="#FBBF24" />
    <circle cx="25.5" cy="20" r="1.4" fill="#C084FC" />
    {/* Cone body */}
    <path
      d="M7.5 28.5L13.2 12.4L23.6 22.8L7.5 28.5Z"
      fill="url(#popperConeGrad)"
      stroke="#FEF08A"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    {/* Festive diagonal stripes */}
    <path d="M11.1 18.4L17.6 24.9" stroke="#F43F5E" strokeWidth="2" strokeLinecap="round" />
    <path d="M12.3 15L21 23.7" stroke="#38BDF8" strokeWidth="1.6" strokeLinecap="round" opacity="0.9" />
    <ellipse cx="18.4" cy="17.6" rx="2.1" ry="7.3" transform="rotate(-45 18.4 17.6)" fill="#4C1D95" stroke="#FDE047" strokeWidth="1.1" />
    <defs>
      <linearGradient id="popperConeGrad" x1="7.5" y1="28.5" x2="22.5" y2="13.5" gradientUnits="userSpaceOnUse">
        <stop stopColor="#F59E0B" />
        <stop offset="0.55" stopColor="#FBBF24" />
        <stop offset="1" stopColor="#FDE68A" />
      </linearGradient>
    </defs>
  </svg>
);

const NewYearCelebration = () => {
  const { isAuthenticated, user, updateUser } = useAuth();
  const location = useLocation();

  const [nowTick, setNowTick] = useState(() => new Date());
  const [aiOrbVisible, setAiOrbVisible] = useState(() => isAuthenticated && isOviaanAiActivated(user));
  const [viewport, setViewport] = useState(getViewportSize);
  const [popperPos, setPopperPos] = useState(() => {
    const vp = getViewportSize();
    return loadSavedPopperPosition(vp) || getDefaultPopperPosition(vp, isAuthenticated && isOviaanAiActivated(user));
  });
  const [isDragging, setIsDragging] = useState(false);
  const [isOverTrash, setIsOverTrash] = useState(false);
  const [isBlasting, setIsBlasting] = useState(false);
  const [burstRequest, setBurstRequest] = useState(null);
  const [bannerState, setBannerState] = useState(null); // { year, quote, id, isFirstLogin }
  const [showMagicHint, setShowMagicHint] = useState(false);

  const viewportRef = useRef(viewport);
  const popperPosRef = useRef(popperPos);
  const hasCustomPosRef = useRef(Boolean(loadSavedPopperPosition(getViewportSize())));
  const overTrashRef = useRef(false);
  const suppressClickRef = useRef(false);
  const quoteIndexRef = useRef(Math.floor(Math.random() * 5));
  const autoTriggeredYearRef = useRef(null);
  const magicHintShownKeyRef = useRef(null);
  const bannerStateRef = useRef(null);
  const userRef = useRef(user);
  const pathnameRef = useRef(location.pathname);
  const bannerTimerRef = useRef(null);
  const blastIconTimerRef = useRef(null);
  const magicHintTimerRef = useRef(null);

  viewportRef.current = viewport;
  popperPosRef.current = popperPos;
  bannerStateRef.current = bannerState;
  userRef.current = user;
  pathnameRef.current = location.pathname;

  // Keep clock refreshed periodically & on window focus so midnight transitions on Jan 1 / Feb 1 work live
  useEffect(() => {
    const refreshClock = () => setNowTick(new Date());
    const intervalId = setInterval(refreshClock, 60 * 1000);
    window.addEventListener('focus', refreshClock);
    return () => {
      clearInterval(intervalId);
      window.removeEventListener('focus', refreshClock);
    };
  }, []);

  // Track whether Oviaan AI floating orb is active so default placement never overlaps
  useEffect(() => {
    const syncAi = () => {
      const enabled = Boolean(isAuthenticated && isOviaanAiActivated(user));
      setAiOrbVisible(enabled);
      if (!hasCustomPosRef.current) {
        setPopperPos(getDefaultPopperPosition(viewportRef.current, enabled));
      }
    };
    syncAi();
    window.addEventListener(OVIAAN_ACTIVATION_EVENT, syncAi);
    window.addEventListener('storage', syncAi);
    return () => {
      window.removeEventListener(OVIAAN_ACTIVATION_EVENT, syncAi);
      window.removeEventListener('storage', syncAi);
    };
  }, [isAuthenticated, user]);

  // Keep popper clamped within screen bounds on resize
  useEffect(() => {
    const handleResize = () => {
      const nextVp = getViewportSize();
      setViewport(nextVp);
      setPopperPos((prev) =>
        hasCustomPosRef.current
          ? clampPopperPosition(prev, nextVp)
          : getDefaultPopperPosition(nextVp, aiOrbVisible)
      );
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [aiOrbVisible]);

  const status = useMemo(() => {
    if (!isAuthenticated || !user) {
      return { eligible: false, showPopper: false, shouldAutoCelebrate: false, year: nowTick.getFullYear(), isJanuary: false };
    }
    return evaluateNewYearCelebration({
      user,
      pathname: location.pathname,
      now: nowTick,
    });
  }, [isAuthenticated, user, location.pathname, nowTick]);

  const userDisplayName = useMemo(() => {
    const raw = user?.name || [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim();
    return raw || (String(user?.role || '').toLowerCase() === 'receptionist' ? 'Team' : 'Doctor');
  }, [user]);

  const clinicName = user?.organization?.name || user?.organizationId?.name || '';
  const userStableId = user?._id || user?.id || user?.userId || user?.email || user?.mobile || null;

  const triggerMagicHint = useCallback((year) => {
    const activeUser = userRef.current;
    const uid = activeUser?._id || activeUser?.id || activeUser?.userId || activeUser?.email || activeUser?.mobile || 'staff';
    const hintKey = `${uid}_${year}`;
    if (magicHintShownKeyRef.current === hintKey) return;
    magicHintShownKeyRef.current = hintKey;

    setShowMagicHint(true);
    if (magicHintTimerRef.current) clearTimeout(magicHintTimerRef.current);
    magicHintTimerRef.current = setTimeout(() => {
      setShowMagicHint(false);
    }, MAGIC_HINT_DURATION_MS);
  }, []);

  const closeBanner = useCallback(() => {
    if (bannerTimerRef.current) {
      clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = null;
    }
    const closingBanner = bannerStateRef.current;
    setBannerState(null);
    if (closingBanner?.isFirstLogin) {
      triggerMagicHint(closingBanner.year);
    }
  }, [triggerMagicHint]);

  const markCelebratedForYear = useCallback(
    (year) => {
      const activeUser = userRef.current;
      if (!activeUser || !year) return;
      const merged = getMergedNewYearState(activeUser);
      if (merged.celebratedYear === year) return;

      const uid = activeUser?._id || activeUser?.id || activeUser?.userId || activeUser?.email || activeUser?.mobile || 'staff';
      autoTriggeredYearRef.current = `${uid}_${year}`;

      const nextCelebration = {
        ...merged,
        celebratedYear: year,
      };
      saveLocalNewYearState(activeUser, { celebratedYear: year });
      updateUser({ newYearCelebration: nextCelebration });
      userApi.updateNewYearCelebration({ celebratedYear: year }).catch(() => {});
    },
    [updateUser]
  );

  const showWishAndBlast = useCallback(
    ({ year, intense = false, isFirstLogin = false, originX, originY }) => {
      const quoteIdx = quoteIndexRef.current;
      quoteIndexRef.current = quoteIdx + 1;
      const quote = pickNewYearQuote(year, quoteIdx);

      setIsBlasting(true);
      if (blastIconTimerRef.current) clearTimeout(blastIconTimerRef.current);
      blastIconTimerRef.current = setTimeout(() => setIsBlasting(false), 700);

      setBurstRequest({
        id: Date.now() + Math.random(),
        originX,
        originY,
        intense,
      });

      setBannerState({
        id: Date.now(),
        year,
        quote,
        isFirstLogin,
      });

      if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = setTimeout(() => {
        closeBanner();
      }, BANNER_AUTO_CLOSE_MS);
    },
    [closeBanner]
  );

  // Automatic first-login celebration: waits until page finishes loading, then waits 1 minute after landing
  useEffect(() => {
    if (!status.eligible || !status.shouldAutoCelebrate || !userStableId) return;
    const triggerKey = `${userStableId}_${status.year}`;
    if (autoTriggeredYearRef.current === triggerKey) return;

    let cancelled = false;
    let delayTimer = null;
    let loadHandler = null;

    const startOneMinuteCountdown = () => {
      if (cancelled || delayTimer !== null) return;
      delayTimer = setTimeout(() => {
        if (cancelled) return;
        const activeUser = userRef.current;
        const freshStatus = evaluateNewYearCelebration({
          user: activeUser,
          pathname: pathnameRef.current,
          now: new Date(),
        });
        if (!freshStatus.eligible || !freshStatus.shouldAutoCelebrate) return;
        if (autoTriggeredYearRef.current === triggerKey) return;

        autoTriggeredYearRef.current = triggerKey;
        markCelebratedForYear(freshStatus.year);

        const pos = popperPosRef.current;
        showWishAndBlast({
          year: freshStatus.year,
          intense: true,
          isFirstLogin: true,
          originX: pos.x + POPPER_SIZE / 2,
          originY: pos.y + POPPER_SIZE / 2,
        });
      }, FIRST_LOGIN_DELAY_MS);
    };

    if (typeof document !== 'undefined' && document.readyState !== 'complete') {
      loadHandler = () => {
        startOneMinuteCountdown();
      };
      window.addEventListener('load', loadHandler, { once: true });
    } else {
      startOneMinuteCountdown();
    }

    return () => {
      cancelled = true;
      if (loadHandler) window.removeEventListener('load', loadHandler);
      if (delayTimer !== null) clearTimeout(delayTimer);
    };
  }, [status.eligible, status.shouldAutoCelebrate, status.year, userStableId, markCelebratedForYear, showWishAndBlast]);

  // Hide any active banner/hint if navigated out of panel or moved to Trash
  useEffect(() => {
    if (!status.showPopper) {
      setBannerState(null);
      setShowMagicHint(false);
      setIsDragging(false);
      setIsOverTrash(false);
      if (magicHintTimerRef.current) clearTimeout(magicHintTimerRef.current);
    }
  }, [status.showPopper]);

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
      if (blastIconTimerRef.current) clearTimeout(blastIconTimerRef.current);
      if (magicHintTimerRef.current) clearTimeout(magicHintTimerRef.current);
    };
  }, []);

  const handleMoveToTrashForYear = useCallback(() => {
    if (!user || !status.year) return;
    const year = status.year;
    const merged = getMergedNewYearState(user);
    const nextCelebration = {
      celebratedYear: merged.celebratedYear ?? year,
      trashedYear: year,
    };

    saveLocalNewYearState(user, nextCelebration);
    updateUser({ newYearCelebration: nextCelebration });
    userApi.updateNewYearCelebration({ trashedYear: year, celebratedYear: nextCelebration.celebratedYear }).catch(() => {});

    setBannerState(null);
    setShowMagicHint(false);
    if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
    if (magicHintTimerRef.current) clearTimeout(magicHintTimerRef.current);

    toast.info(`Party popper moved to Trash for January ${year}. It will return next New Year!`);
  }, [user, status.year, updateUser]);

  const handlePointerDown = useCallback(
    (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      const pointerId = e.pointerId;
      const startX = e.clientX;
      const startY = e.clientY;
      const startPos = popperPosRef.current;
      let moved = false;
      overTrashRef.current = false;

      const onMove = (moveEv) => {
        if (moveEv.pointerId !== pointerId) return;
        const dx = moveEv.clientX - startX;
        const dy = moveEv.clientY - startY;

        if (!moved) {
          if (Math.hypot(dx, dy) < 6) return;
          moved = true;
          setIsDragging(true);
          setShowMagicHint(false);
          if (magicHintTimerRef.current) clearTimeout(magicHintTimerRef.current);
        }

        const vp = viewportRef.current;
        const nextPos = clampPopperPosition({ x: startPos.x + dx, y: startPos.y + dy }, vp);
        popperPosRef.current = nextPos;
        setPopperPos(nextPos);

        const popperCenterX = nextPos.x + POPPER_SIZE / 2;
        const popperCenterY = nextPos.y + POPPER_SIZE / 2;
        const trashCenterX = vp.w / 2;
        const trashCenterY = vp.h - 56;
        const hitTrash = Math.hypot(popperCenterX - trashCenterX, popperCenterY - trashCenterY) <= 76;

        if (hitTrash !== overTrashRef.current) {
          overTrashRef.current = hitTrash;
          setIsOverTrash(hitTrash);
        }
      };

      const finishDrag = (endEv) => {
        if (endEv.pointerId !== pointerId) return;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', finishDrag);
        window.removeEventListener('pointercancel', finishDrag);

        const droppedOnTrash = overTrashRef.current;
        overTrashRef.current = false;
        setIsDragging(false);
        setIsOverTrash(false);

        if (moved) {
          suppressClickRef.current = true;
          setTimeout(() => {
            suppressClickRef.current = false;
          }, 80);

          if (droppedOnTrash) {
            handleMoveToTrashForYear();
            return;
          }

          hasCustomPosRef.current = true;
          try {
            localStorage.setItem(
              POPPER_POS_STORAGE_KEY,
              JSON.stringify({
                x: Math.round(popperPosRef.current.x),
                y: Math.round(popperPosRef.current.y),
              })
            );
          } catch {
            // Ignore storage write errors
          }
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', finishDrag);
      window.addEventListener('pointercancel', finishDrag);
    },
    [handleMoveToTrashForYear]
  );

  const handlePopperClick = useCallback(() => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    setShowMagicHint(false);
    if (magicHintTimerRef.current) {
      clearTimeout(magicHintTimerRef.current);
      magicHintTimerRef.current = null;
    }
    markCelebratedForYear(status.year);
    const pos = popperPosRef.current;
    showWishAndBlast({
      year: status.year,
      intense: false,
      isFirstLogin: false,
      originX: pos.x + POPPER_SIZE / 2,
      originY: pos.y + POPPER_SIZE / 2,
    });
  }, [status.year, markCelebratedForYear, showWishAndBlast]);

  if (!status.eligible) return null;

  const isPopperLeftHalf = popperPos.x + POPPER_SIZE / 2 < viewport.w / 2;

  return (
    <div className="no-print">
      {/* Full-viewport 3D confetti & sparkles overlay */}
      <Suspense fallback={null}>
        <NewYearPopperCanvas
          burstRequest={burstRequest}
          onIdle={() => setBurstRequest(null)}
        />
      </Suspense>

      {/* Happy New Year <Year> + Quote Card (Centered & Prominent) */}
      <AnimatePresence>
        {bannerState && status.showPopper && (
          <>
            <motion.div
              key={`backdrop-${bannerState.id}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              onClick={closeBanner}
              className="no-print fixed inset-0 z-[9997] bg-slate-950/45 backdrop-blur-[2px]"
            />

            <div className="no-print fixed inset-0 z-[9999] flex items-center justify-center p-4 sm:p-6 pointer-events-none">
              <motion.div
                key={bannerState.id}
                initial={{ opacity: 0, scale: 0.84, y: 24 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9, y: -16 }}
                transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                className="w-[min(94vw,640px)] pointer-events-auto"
              >
                <div className="relative overflow-hidden rounded-3xl bg-slate-950/95 text-white border border-amber-400/50 shadow-[0_28px_90px_rgba(15,23,42,0.75)] backdrop-blur-2xl px-6 py-7 sm:px-9 sm:py-9 text-center">
                  {/* Festive ambient glows */}
                  <div className="pointer-events-none absolute -top-20 -right-16 w-56 h-56 rounded-full bg-amber-400/20 blur-3xl" />
                  <div className="pointer-events-none absolute -bottom-20 -left-16 w-56 h-56 rounded-full bg-fuchsia-500/20 blur-3xl" />
                  <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-72 h-32 rounded-full bg-violet-500/10 blur-3xl" />

                  <button
                    type="button"
                    onClick={closeBanner}
                    title="Close wish"
                    aria-label="Close New Year wish"
                    className="absolute top-4 right-4 p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition"
                  >
                    <X size={18} />
                  </button>

                  <div className="relative flex flex-col items-center">
                    <motion.div
                      initial={{ rotate: -14, scale: 0.7 }}
                      animate={{ rotate: [0, -8, 6, 0], scale: 1 }}
                      transition={{ duration: 0.65 }}
                      className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-br from-amber-400/30 via-rose-500/20 to-violet-500/30 border border-amber-300/45 flex items-center justify-center shadow-[0_0_30px_rgba(251,191,36,0.28)]"
                    >
                      <PartyPopperSvg className="w-9 h-9 sm:w-11 sm:h-11" />
                    </motion.div>

                    <div className="mt-4 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-300/30 text-[11px] font-bold uppercase tracking-widest text-amber-300">
                      <Sparkles size={12} className="text-amber-300 animate-pulse" />
                      <span>{clinicName ? `${clinicName} • New Year Celebration` : 'Oviaan New Year Wishes'}</span>
                    </div>

                    <h2 className="mt-3 text-3xl sm:text-5xl font-black tracking-tight bg-gradient-to-r from-amber-200 via-yellow-300 to-rose-300 bg-clip-text text-transparent leading-tight">
                      Happy New Year {bannerState.year}!
                    </h2>

                    <div className="mt-4 w-full rounded-2xl bg-white/[0.06] border border-amber-300/25 px-5 py-4 sm:px-6 sm:py-5">
                      <p className="text-sm sm:text-lg text-slate-100 leading-relaxed font-medium">
                        &ldquo;{bannerState.quote}&rdquo;
                      </p>
                    </div>

                    <p className="mt-4 text-xs sm:text-sm text-amber-200/90 font-semibold">
                      Warm wishes to you, {userDisplayName}
                    </p>

                    <button
                      type="button"
                      onClick={closeBanner}
                      className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 font-bold text-xs sm:text-sm shadow-lg shadow-amber-500/25 hover:brightness-105 active:scale-95 transition"
                    >
                      <Sparkles size={15} />
                      Cheers to {bannerState.year}!
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          </>
        )}
      </AnimatePresence>

      {/* Bottom-Center Drag-to-Trash Drop Zone (shown while dragging the popper) */}
      <AnimatePresence>
        {status.showPopper && isDragging && (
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
              {isOverTrash ? `Release to Hide for Jan ${status.year}` : 'Drag here to Delete'}
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Highlighted "Click here and see the Magic" callout shown next to popper for 1 minute after first wish closes */}
      <div
        style={{
          top: popperPos.y + POPPER_SIZE / 2,
          ...(isPopperLeftHalf
            ? { left: popperPos.x + POPPER_SIZE + 12 }
            : { right: viewport.w - popperPos.x + 12 }),
        }}
        className="fixed -translate-y-1/2 z-[9995] select-none flex items-center pointer-events-none"
      >
        <AnimatePresence>
          {status.showPopper && showMagicHint && !isDragging && !bannerState && (
            <motion.button
              type="button"
              initial={{ opacity: 0, scale: 0.85, x: isPopperLeftHalf ? -10 : 10 }}
              animate={{ opacity: 1, scale: 1, x: 0 }}
              exit={{ opacity: 0, scale: 0.88 }}
              transition={{ type: 'spring', stiffness: 360, damping: 24 }}
              onClick={handlePopperClick}
              className="pointer-events-auto group relative flex items-center gap-2 px-3.5 py-2 rounded-full bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-300 text-slate-950 font-extrabold text-xs sm:text-[13px] shadow-[0_0_26px_rgba(251,191,36,0.72)] ring-2 ring-amber-100/90 hover:brightness-105 active:scale-95 transition whitespace-nowrap"
            >
              <span className="w-2 h-2 rounded-full bg-rose-600 animate-ping shrink-0" />
              <Sparkles size={14} className="text-amber-900 shrink-0" />
              <span>Click here and see the Magic</span>
              <span className="font-black text-amber-950">
                {isPopperLeftHalf ? '←' : '→'}
              </span>
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      {/* Small Floating Bottom-Right Party Popper Icon */}
      <AnimatePresence>
        {status.showPopper && (
          <motion.button
            type="button"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{
              opacity: isOverTrash ? 0.85 : 1,
              scale: isOverTrash ? 0.9 : isBlasting ? [1, 1.3, 0.9, 1.08, 1] : 1,
              rotate: isBlasting ? [0, -18, 14, -8, 0] : 0,
            }}
            exit={{ opacity: 0, scale: 0.4 }}
            transition={{ duration: isBlasting ? 0.55 : 0.25 }}
            onPointerDown={handlePointerDown}
            onClick={handlePopperClick}
            style={{
              left: popperPos.x,
              top: popperPos.y,
              width: POPPER_SIZE,
              height: POPPER_SIZE,
            }}
            title={`Happy New Year ${status.year}! Click to celebrate or drag to Trash to hide for Jan ${status.year}`}
            aria-label={`Happy New Year ${status.year} Party Popper`}
            className={`fixed z-[9996] select-none touch-none rounded-full bg-gradient-to-br from-slate-900 via-indigo-950 to-violet-950 border border-amber-400/60 shadow-[0_8px_24px_rgba(81,32,200,0.42)] flex items-center justify-center hover:scale-110 active:scale-95 transition-shadow ${
              isDragging ? 'cursor-grabbing scale-105' : 'cursor-pointer'
            } ${showMagicHint ? 'ring-4 ring-amber-300/90 shadow-[0_0_28px_rgba(251,191,36,0.75)]' : ''} ${
              isOverTrash ? 'ring-4 ring-rose-400/90' : ''
            }`}
          >
            {/* Blast halo ring when clicked */}
            {isBlasting && (
              <motion.span
                initial={{ scale: 0.8, opacity: 0.9 }}
                animate={{ scale: 2.2, opacity: 0 }}
                transition={{ duration: 0.6, ease: 'easeOut' }}
                className="pointer-events-none absolute inset-0 rounded-full border-2 border-amber-300"
              />
            )}
            <span className="pointer-events-none flex items-center justify-center">
              <PartyPopperSvg className="w-6 h-6 drop-shadow-[0_1px_6px_rgba(251,191,36,0.55)]" />
            </span>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
};

export default NewYearCelebration;
