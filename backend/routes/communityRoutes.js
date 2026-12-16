import express from 'express';
import multer from 'multer';
import { authenticateToken } from '../middleware/auth.js';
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
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype && file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed.'), false);
    }
  }
});

// Community WhatsApp OTP & minimal profile routes
router.post('/auth/send-otp', sendCommunityOtp);
router.post('/auth/verify-otp', verifyCommunityOtp);
router.get('/profile', getCommunityProfile);
router.put('/profile', updateCommunityProfile);
router.post('/upload-image', upload.single('image'), uploadCommunityImage);

// Verified Doctor status check (CMS JWT)
router.get('/doctor/status', getVerifiedDoctorStatus);

// Public Q&A feed & single thread
router.get('/questions', getCommunityQuestions);
router.get('/questions/:slugOrId', getSingleCommunityQuestion);
router.post('/questions', createCommunityQuestion);

// Helpful upvotes & reporting
router.post('/questions/:id/helpful', toggleQuestionHelpful);
router.post('/questions/:id/replies/:replyId/helpful', toggleReplyHelpful);
router.post('/questions/:id/report', reportCommunityQuestion);

// Verified Doctor replies, edit/delete & AI draft assistant (requires CMS JWT)
router.post('/questions/:id/reply', authenticateToken, replyToCommunityQuestion);
router.put('/questions/:id/replies/:replyId', authenticateToken, updateCommunityReply);
router.delete('/questions/:id/replies/:replyId', authenticateToken, deleteCommunityReply);
router.post('/questions/:id/ai-draft', authenticateToken, generateAiReplyDraft);

export default router;
