import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendRoot = path.resolve(__dirname, '..');

const nodeEnv = (process.env.NODE_ENV || 'development').toLowerCase();

if (nodeEnv === 'production') {
  const prodEnvPath = path.join(backendRoot, '.env.production');
  const prodResult = dotenv.config({ path: prodEnvPath });
  if (prodResult.error) {
    dotenv.config({ path: path.join(backendRoot, '.env') });
  }
} else {
  dotenv.config({ path: path.join(backendRoot, '.env') });
  dotenv.config();
}
