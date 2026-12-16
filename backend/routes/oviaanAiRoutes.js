import express from 'express';
import { chatWithOviaanAI } from '../controllers/oviaanAiController.js';

const router = express.Router();

// Public Oviaan AI chat endpoint (strictly uses public doctor directory only)
router.post('/chat', chatWithOviaanAI);

export default router;
