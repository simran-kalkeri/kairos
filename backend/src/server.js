import 'dotenv/config';
import mongoose from 'mongoose';
import { createApp } from './app.js';

const PORT = Number(process.env.PORT) || 5000;
const { MONGO_URI } = process.env;
const corsOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

if (!MONGO_URI) {
  console.error('MONGO_URI is not set. Copy backend/.env.example to backend/.env and fill it in.');
  process.exit(1);
}

try {
  await mongoose.connect(MONGO_URI);
  console.log('MongoDB connected');
} catch (err) {
  console.error('Could not connect to MongoDB:', err.message);
  process.exit(1);
}

createApp({ corsOrigins }).listen(PORT, () => {
  console.log(`Kairos API listening on port ${PORT}`);
});
