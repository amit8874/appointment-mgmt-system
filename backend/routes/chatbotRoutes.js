import express from 'express';
import { chatWithMaya, getClinicCities, searchDoctorsForChat } from '../controllers/chatbotController.js';
import { createRateLimiter } from '../utils/securityHelpers.js';

const router = express.Router();

const chatbotRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 25,
  keyPrefix: 'chatbot-public',
  message: 'Too many chat requests. Please wait a minute and try again.',
});

// Public endpoint for landing page chatbot (rate-limited)
router.post('/chat', chatbotRateLimiter, chatWithMaya);

// Helper endpoints for interactive booking
router.get('/stats/cities', chatbotRateLimiter, getClinicCities);
router.get('/search/doctors', chatbotRateLimiter, searchDoctorsForChat);

export default router;
