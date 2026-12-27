import crypto from 'crypto';
import OTP from '../models/OTP.js';
import Session from '../models/Session.js';
import { getJwtSecret } from './jwtConfig.js';
import { safeTimingCompare } from './securityHelpers.js';
import { parseUA } from './uaParser.js';

const MAX_OTP_ATTEMPTS = 5;

export const generateNumericOtp = () =>
  String(crypto.randomInt(100000, 1000000));

export const hashOtp = (phone, purpose, otp) => {
  const secret = getJwtSecret();
  return crypto
    .createHmac('sha256', secret)
    .update(`${String(purpose)}:${String(phone)}:${String(otp)}`)
    .digest('hex');
};

export const issueOtpRecord = async (phone, purpose = 'login') => {
  const otp = generateNumericOtp();
  const otpHash = hashOtp(phone, purpose, otp);
  await OTP.findOneAndUpdate(
    { phone, purpose },
    { otp: otpHash, attempts: 0, createdAt: new Date() },
    { upsert: true, new: true }
  );
  return otp;
};

export const verifyAndConsumeOtpRecord = async (phone, otp, purpose = 'login') => {
  if (!phone || !otp) {
    return { valid: false, reason: 'Invalid or expired OTP' };
  }

  const record = await OTP.findOne({ phone, purpose });
  if (!record) {
    return { valid: false, reason: 'Invalid or expired OTP' };
  }

  if ((record.attempts || 0) >= MAX_OTP_ATTEMPTS) {
    await OTP.deleteOne({ _id: record._id });
    return { valid: false, reason: 'Too many failed OTP attempts. Please request a new OTP.' };
  }

  const expectedHash = hashOtp(phone, purpose, String(otp).trim());
  const isMatch = safeTimingCompare(record.otp, expectedHash);

  if (!isMatch) {
    const nextAttempts = (record.attempts || 0) + 1;
    if (nextAttempts >= MAX_OTP_ATTEMPTS) {
      await OTP.deleteOne({ _id: record._id });
      return { valid: false, reason: 'Too many failed OTP attempts. Please request a new OTP.' };
    }
    await OTP.updateOne({ _id: record._id }, { $set: { attempts: nextAttempts } });
    return { valid: false, reason: 'Invalid or expired OTP' };
  }

  await OTP.deleteOne({ _id: record._id });
  return { valid: true };
};

export const createUserSession = async ({ req, userId, organizationId = null, token, deviceInfo = null }) => {
  if (!userId || !token) return null;
  try {
    return await Session.create({
      userId,
      organizationId: organizationId || null,
      token,
      userAgent: req?.get?.('User-Agent') || 'Unknown',
      ipAddress:
        req?.ip ||
        (typeof req?.headers?.['x-forwarded-for'] === 'string'
          ? req.headers['x-forwarded-for'].split(',')[0].trim()
          : '') ||
        req?.socket?.remoteAddress ||
        '',
      deviceInfo: deviceInfo || parseUA(req?.get?.('User-Agent')),
      lastActive: new Date(),
    });
  } catch (err) {
    console.error('[Session] Failed to create session record:', err.message);
    return null;
  }
};
