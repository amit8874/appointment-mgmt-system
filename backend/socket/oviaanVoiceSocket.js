import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Session from '../models/Session.js';
import Organization from '../models/Organization.js';
import { getJwtSecret } from '../utils/jwtConfig.js';
import { createOviaanLiveSession } from '../services/oviaanVoiceService.js';
import { getOviaanAiStatusForOrg, consumeOviaanVoiceSeconds } from '../services/oviaanPlanService.js';

const ALLOWED_STAFF_ROLES = new Set(['admin', 'orgadmin', 'doctor', 'receptionist', 'superadmin']);

/**
 * Registers the authenticated `/oviaan-voice` Socket.IO namespace for the
 * "Hey Oviaan" Gemini Live voice assistant.
 */
export const registerOviaanVoiceSocket = (io) => {
  const voiceNs = io.of('/oviaan-voice');

  voiceNs.use(async (socket, next) => {
    try {
      const rawToken =
        socket.handshake.auth?.token ||
        socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, '');

      if (!rawToken) {
        return next(new Error('Authentication token required'));
      }

      const jwtSecret = getJwtSecret();
      const decoded = jwt.verify(rawToken, jwtSecret);
      const user = await User.findById(decoded.id).populate('organizationId').lean();

      if (!user) {
        return next(new Error('User not found'));
      }

      const activeSession = await Session.findOne({ token: rawToken, userId: user._id, isRevoked: false }).lean();
      if (!activeSession) {
        return next(new Error('Session expired or revoked'));
      }

      if (!ALLOWED_STAFF_ROLES.has(user.role)) {
        return next(new Error('Voice agent is available only for clinic staff'));
      }

      const userOrgId = user.organizationId?._id || user.organizationId || null;
      const orgId =
        user.role === 'superadmin'
          ? (socket.handshake.auth?.organizationId || decoded.organizationId || userOrgId)
          : (decoded.organizationId || userOrgId);

      if (!orgId) {
        return next(new Error('Clinic organization context is required'));
      }

      if (user.role !== 'superadmin' && userOrgId && String(orgId) !== String(userOrgId)) {
        const [userOrg, targetOrg] = await Promise.all([
          Organization.findById(userOrgId).select('ownerId').lean(),
          Organization.findById(orgId).select('ownerId').lean(),
        ]);
        const sameOwner = Boolean(
          targetOrg?.ownerId &&
          (String(targetOrg.ownerId) === String(user._id) ||
            (userOrg?.ownerId && String(targetOrg.ownerId) === String(userOrg.ownerId)))
        );
        if (!sameOwner) {
          return next(new Error('Unauthorized organization context'));
        }
      }

      let clinicName = user.organizationId?.name || '';
      if (!clinicName && orgId) {
        const org = await Organization.findById(orgId).select('name').lean();
        clinicName = org?.name || '';
      }

      socket.data.user = user;
      socket.data.organizationId = orgId;
      socket.data.clinicName = clinicName;
      next();
    } catch (err) {
      next(new Error(err.message || 'Invalid session token'));
    }
  });

  voiceNs.on('connection', (socket) => {
    let liveController = null;
    let isStarting = false;
    let startCancelled = false;
    let meterInterval = null;
    let lastMeterTickAt = 0;

    const emitToClient = (event, payload) => {
      if (socket.connected) {
        socket.emit(event, payload);
      }
    };

    const flushRemainingSeconds = async () => {
      if (!lastMeterTickAt) return;
      const elapsedSec = Math.max(0, Math.round((Date.now() - lastMeterTickAt) / 1000));
      lastMeterTickAt = 0;
      if (elapsedSec > 0) {
        try {
          const updated = await consumeOviaanVoiceSeconds(
            socket.data.organizationId,
            elapsedSec,
            socket.data.user?.role
          );
          emitToClient('oviaan:ai_status', updated);
        } catch (err) {
          console.warn('[OviaanVoiceSocket] Metering flush warning:', err.message);
        }
      }
    };

    const cleanupSession = ({ closeController = true } = {}) => {
      startCancelled = true;
      if (meterInterval) {
        clearInterval(meterInterval);
        meterInterval = null;
      }
      flushRemainingSeconds();
      if (closeController && liveController) {
        liveController.close();
      }
      liveController = null;
    };

    socket.on('oviaan:start', async ({ skipGreet = false } = {}) => {
      if (liveController || isStarting) return;
      isStarting = true;
      startCancelled = false;
      emitToClient('oviaan:status', { state: 'connecting' });

      try {
        const aiStatus = await getOviaanAiStatusForOrg(
          socket.data.organizationId,
          socket.data.user?.role
        );
        if (startCancelled || !socket.connected) return;
        emitToClient('oviaan:ai_status', aiStatus);

        if (!aiStatus.eligible) {
          emitToClient('oviaan:quota_exceeded', {
            code: aiStatus.reasonCode,
            plan: aiStatus.plan,
            planName: aiStatus.planName,
            message: aiStatus.message,
            remainingSeconds: aiStatus.remainingSeconds || 0,
          });
          emitToClient('oviaan:error', { message: aiStatus.message });
          emitToClient('oviaan:status', { state: 'standby' });
          return;
        }

        const createdSession = await createOviaanLiveSession({
          user: socket.data.user,
          organizationId: socket.data.organizationId,
          clinicName: socket.data.clinicName,
          emitToClient,
          io,
          aiStatus,
          onSessionClosed: () => cleanupSession({ closeController: false }),
        });

        if (startCancelled || !socket.connected) {
          createdSession?.close();
          return;
        }

        liveController = createdSession;

        lastMeterTickAt = Date.now();
        meterInterval = setInterval(async () => {
          if (!liveController || !lastMeterTickAt) return;
          const now = Date.now();
          const deltaSec = Math.round((now - lastMeterTickAt) / 1000);
          if (deltaSec < 5) return;
          lastMeterTickAt = now;

          try {
            const updated = await consumeOviaanVoiceSeconds(
              socket.data.organizationId,
              deltaSec,
              socket.data.user?.role
            );
            emitToClient('oviaan:ai_status', updated);
            if (!updated.eligible) {
              emitToClient('oviaan:quota_exceeded', {
                code: updated.reasonCode,
                plan: updated.plan,
                planName: updated.planName,
                message: updated.message,
                remainingSeconds: 0,
              });
              emitToClient('oviaan:error', { message: updated.message });
              cleanupSession();
              emitToClient('oviaan:status', { state: 'standby' });
            }
          } catch (meterErr) {
            console.warn('[OviaanVoiceSocket] Metering tick error:', meterErr.message);
          }
        }, 5000);

        emitToClient('oviaan:status', { state: 'ready' });
        if (!skipGreet) {
          liveController.greet();
        }
      } catch (err) {
        console.error('[OviaanVoiceSocket] Failed to start Gemini Live session:', err);
        emitToClient('oviaan:error', {
          message: err.message || 'Could not start Oviaan voice session',
        });
        emitToClient('oviaan:status', { state: 'error' });
      } finally {
        isStarting = false;
      }
    });

    socket.on('oviaan:audio_in', (payload) => {
      const base64 = typeof payload === 'string' ? payload : payload?.data;
      if (liveController && base64) {
        liveController.sendAudioChunk(base64);
      }
    });

    socket.on('oviaan:audio_stream_end', () => {
      liveController?.sendAudioStreamEnd();
    });

    socket.on('oviaan:text_in', (payload) => {
      const text = typeof payload === 'string' ? payload : payload?.text;
      if (liveController && text) {
        emitToClient('oviaan:transcript', { role: 'user', text });
        liveController.sendText(text);
      }
    });

    socket.on('oviaan:confirm_draft', async () => {
      if (!liveController) return;
      try {
        await liveController.confirmPendingDraftFromUI();
      } catch (err) {
        emitToClient('oviaan:error', { message: err.message || 'Confirmation failed' });
      }
    });

    socket.on('oviaan:cancel_draft', async () => {
      if (!liveController) return;
      try {
        await liveController.cancelPendingDraftFromUI();
      } catch (err) {
        emitToClient('oviaan:error', { message: err.message || 'Cancel failed' });
      }
    });

    socket.on('oviaan:stop', () => {
      cleanupSession();
      emitToClient('oviaan:status', { state: 'standby' });
    });

    socket.on('disconnect', () => {
      cleanupSession();
    });
  });

  return voiceNs;
};
