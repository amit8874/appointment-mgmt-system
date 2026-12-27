import express from 'express';
import multer from 'multer';
import { authenticateToken } from '../middleware/auth.js';
import { createRateLimiter, isAllowedSafeImageFile } from '../utils/securityHelpers.js';
import {
  sendCommunityOtp,
  verifyCommunityOtp,
  getCommunityProfile,
  updateCommunityProfile,
  uploadCommunityImage,
  getVerifiedDoctorStatus,
  getCommunityQuestions,
  getSingleCommunityQuestion,
  createCommunityQuestion,
  replyToCommunityQuestion,
  updateCommunityReply,
  deleteCommunityReply,
  generateAiReplyDraft,
  toggleQuestionHelpful,
  toggleReplyHelpful,
  reportCommunityQuestion
} from '../controllers/communityController.js';

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (isAllowedSafeImageFile(file)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPEG, PNG, WebP, or GIF images are allowed.'), false);
    }
  }
});

const communityOtpIpLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 8,
  keyPrefix: 'community-otp-ip',
  message: 'Too many OTP requests. Please try again in 15 minutes.',
});

const communityOtpPhoneLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 4,
  keyPrefix: 'community-otp-phone',
  keyGenerator: (req, rawIp) => {
    const cleanedPhone = String(req.body?.phone || '').replace(/\D/g, '').slice(-10);
    return cleanedPhone ? `phone:${cleanedPhone}` : `ip:${rawIp}`;
  },
  message: 'Too many OTP requests for this number. Please try again later.',
});

const communityOtpVerifyLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  keyPrefix: 'community-otp-verify',
  message: 'Too many OTP verification attempts. Please wait a few minutes.',
});

const communityUploadLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 12,
  keyPrefix: 'community-upload',
  message: 'Too many image uploads. Please wait before uploading again.',
});

const communityPostLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 12,
  keyPrefix: 'community-post',
  message: 'Too many questions posted recently. Please wait a moment.',
});

const communityReportLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  keyPrefix: 'community-report',
  message: 'Too many moderation reports submitted. Please try again later.',
});

// Community WhatsApp OTP & minimal profile routes
router.post('/auth/send-otp', communityOtpIpLimiter, communityOtpPhoneLimiter, sendCommunityOtp);
router.post('/auth/verify-otp', communityOtpVerifyLimiter, verifyCommunityOtp);
router.get('/profile', getCommunityProfile);
router.put('/profile', updateCommunityProfile);
router.post('/upload-image', communityUploadLimiter, upload.single('image'), uploadCommunityImage);

// Verified Doctor status check (CMS JWT)
router.get('/doctor/status', getVerifiedDoctorStatus);

// Public Q&A feed & single thread
router.get('/questions', getCommunityQuestions);
router.get('/questions/:slugOrId', getSingleCommunityQuestion);
router.post('/questions', communityPostLimiter, createCommunityQuestion);

// Helpful upvotes & reporting
router.post('/questions/:id/helpful', toggleQuestionHelpful);
router.post('/questions/:id/replies/:replyId/helpful', toggleReplyHelpful);
router.post('/questions/:id/report', communityReportLimiter, reportCommunityQuestion);

// Verified Doctor replies, edit/delete & AI draft assistant (requires CMS JWT)
router.post('/questions/:id/reply', authenticateToken, replyToCommunityQuestion);
router.put('/questions/:id/replies/:replyId', authenticateToken, updateCommunityReply);
router.delete('/questions/:id/replies/:replyId', authenticateToken, deleteCommunityReply);
router.post('/questions/:id/ai-draft', authenticateToken, generateAiReplyDraft);

export default router;
