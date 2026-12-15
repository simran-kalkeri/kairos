import mongoose from 'mongoose';
import { normalizeCategory } from '../engine/estimation.js';

export const STATUSES = ['Open', 'In Progress', 'Done'];

const taskSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Title is required'],
      trim: true,
      maxlength: [200, 'Title must be at most 200 characters'],
    },
    description: { type: String, trim: true, maxlength: [2000, 'Description is too long'], default: '' },
    category: {
      type: String,
      maxlength: [40, 'Category must be at most 40 characters'],
      default: 'general',
      set: normalizeCategory,
    },
    estimateMinutes: {
      type: Number,
      default: null,
      min: [1, 'Estimate must be at least 1 minute'],
      max: [10080, 'Estimate must be at most one week (10080 minutes)'],
    },
    deadline: { type: Date, default: null },
    dependsOn: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Task' }],
    status: {
      type: String,
      enum: { values: STATUSES, message: 'Status must be Open, In Progress or Done' },
      default: 'Open',
    },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

export const Task = mongoose.model('Task', taskSchema);
