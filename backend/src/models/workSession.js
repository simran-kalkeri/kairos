import mongoose from 'mongoose';

// One stretch of work on a task: a timer run, or time logged by hand.
const workSessionSchema = new mongoose.Schema(
  {
    task: { type: mongoose.Schema.Types.ObjectId, ref: 'Task', required: true, index: true },
    start: { type: Date, required: true },
    end: { type: Date, default: null }, // null while the timer is running
    source: { type: String, enum: ['timer', 'manual'], default: 'timer' },
    // true only while the timer runs; the unique index below lets one run at a time,
    // even when two start requests arrive together.
    running: { type: Boolean },
  },
  { timestamps: true },
);
workSessionSchema.index({ running: 1 }, { unique: true, partialFilterExpression: { running: true } });

export const WorkSession = mongoose.model('WorkSession', workSessionSchema);
