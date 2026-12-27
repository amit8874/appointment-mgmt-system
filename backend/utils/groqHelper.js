import Groq from 'groq-sdk';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure backend .env is loaded reliably regardless of working directory
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config();

export const getGroqClient = () => {
  const key = process.env.GROQ_API_KEY;
  if (!key) {
    throw new Error('GROQ_API_KEY is not configured in environment variables');
  }
  return new Groq({ apiKey: key });
};

const DEFAULT_FALLBACK_MODELS = [
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
  'qwen/qwen3.8-27b',
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant'
];

const isRetryableGroqError = (err) => {
  const status = Number(err?.status || err?.statusCode || 0);
  if (!status) return true; // Network/timeout error
  return status === 400 || status === 404 || status === 429 || status >= 500;
};

/**
 * Executes a Groq chat completion with automatic model fallback
 * to ensure AI functionality never fails due to model deprecation, rate limits, or transient upstream errors.
 */
export const createGroqChatCompletion = async (params) => {
  const groq = getGroqClient();
  const preferredModel = params.model || process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
  
  // Deduplicate model list
  const models = Array.from(new Set([preferredModel, ...DEFAULT_FALLBACK_MODELS])).filter(Boolean);

  let lastError;
  for (const model of models) {
    try {
      return await groq.chat.completions.create({
        ...params,
        model
      });
    } catch (err) {
      console.warn(`[Groq Helper] Model '${model}' failed (${err.status || 'network'}): ${err.message}`);
      lastError = err;
      if (!isRetryableGroqError(err)) {
        throw err;
      }
    }
  }
  throw lastError;
};
