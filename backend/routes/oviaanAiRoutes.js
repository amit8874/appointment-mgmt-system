import express from 'express';
import { chatWithOviaanAI } from '../controllers/oviaanAiController.js';
import { createRateLimiter } from '../utils/securityHelpers.js';

const router = express.Router();

const oviaanAiRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 25,
  keyPrefix: 'oviaan-ai-public',
  message: 'Too many AI search requests. Please wait a minute before trying again.',
});

// Public Oviaan AI chat endpoint (strictly uses public doctor directory only, rate-limited)
router.post('/chat', oviaanAiRateLimiter, chatWithOviaanAI);

export default router;
