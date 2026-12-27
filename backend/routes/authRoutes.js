import express from 'express';
import {
  sendOtp,
  verifyOtp,
  logout,
  getAssociatedClinics,
  switchClinic,
  sendForgotPasswordOtp,
  verifyForgotPasswordOtp,
  resetPasswordWithOtpToken,
} from '../controllers/authController.js';
import { login, signup, superAdminLogin, createUser, deleteUser, updateUserProfile, updateUserPassword, updateNewYearCelebration } from '../controllers/userController.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';
import { requireTenant } from '../middleware/tenant.js';
import { createRateLimiter } from '../utils/securityHelpers.js';

const router = express.Router();

const otpLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 10, keyPrefix: 'auth-otp' });
const loginLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 25, keyPrefix: 'auth-login' });
const forgotOtpIpLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 8,
  keyPrefix: 'auth-forgot-ip',
  message: 'Too many password reset OTP requests. Please try again in 15 minutes.',
});
const forgotOtpTargetLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 4,
  keyPrefix: 'auth-forgot-target',
  keyGenerator: (req, rawIp) => {
    const raw = String(req.body?.identifier || '').trim().toLowerCase();
    return raw ? `id:${raw}` : `ip:${rawIp}`;
  },
  message: 'Too many OTP requests for this account. Please try again later.',
});
const resetPasswordLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 12,
  keyPrefix: 'auth-reset-pwd',
  message: 'Too many password reset attempts. Please try again later.',
});

// POST /api/auth/send-otp - Send OTP to phone number
router.post('/send-otp', otpLimiter, sendOtp);

// POST /api/auth/verify-otp - Verify OTP
router.post('/verify-otp', otpLimiter, verifyOtp);

// Forgot password OTP + reset routes
router.post('/forgot-password/send-otp', forgotOtpIpLimiter, forgotOtpTargetLimiter, sendForgotPasswordOtp);
router.post('/forgot-password/verify-otp', resetPasswordLimiter, verifyForgotPasswordOtp);
router.post('/forgot-password/reset-password', resetPasswordLimiter, resetPasswordWithOtpToken);

// POST /api/auth/logout - Revoke current session token
router.post('/logout', authenticateToken, logout);

// Alternative paths to bypass IIS issues with /api/users/
router.post('/login', loginLimiter, login);
router.post('/signup', loginLimiter, signup);
router.post('/superadmin-login', loginLimiter, superAdminLogin);

router.post('/create-user', authenticateToken, requireTenant, requireAdmin, createUser);
router.delete('/delete-user/:id', authenticateToken, requireTenant, requireAdmin, deleteUser);

// Alternative update paths to bypass IIS issues with /api/users/ 405 error
router.put('/update-profile/:id', authenticateToken, updateUserProfile);
router.put('/update-password/:id', authenticateToken, updateUserPassword);

// Multi-clinic switching routes
router.get('/my-clinics', authenticateToken, getAssociatedClinics);
router.post('/switch-clinic', authenticateToken, switchClinic);
router.post('/new-year-celebration', authenticateToken, updateNewYearCelebration);

export default router;