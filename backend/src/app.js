import cors from 'cors';
import express from 'express';
import mongoose from 'mongoose';
import { errorHandler, notFound } from './middleware/errors.js';
import planningRoutes from './routes/planning.js';
import taskRoutes from './routes/tasks.js';
import timerRoutes from './routes/timer.js';

/**
 * Builds the Express app without connecting to MongoDB or listening, so tests
 * can use it directly. `now` is injectable so tests control the clock.
 */
export function createApp({ corsOrigins = ['http://localhost:5173'], now = () => Date.now() } = {}) {
  const app = express();
  app.locals.now = now;

  app.use(cors({ origin: corsOrigins }));
  app.use(express.json({ limit: '100kb' }));

  app.get('/health', (req, res) => {
    res.json({ status: 'ok', database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected' });
  });
  app.use('/tasks', taskRoutes);
  app.use('/timer', timerRoutes);
  app.use('/', planningRoutes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
