import mongoose from 'mongoose';

// Weekday evenings and weekend afternoons, as a starting point you can edit.
export const DEFAULT_SETTINGS = Object.freeze({
  timezone: 'Asia/Kolkata',
  availability: [
    { day: 1, start: '18:00', end: '21:00' },
    { day: 2, start: '18:00', end: '21:00' },
    { day: 3, start: '18:00', end: '21:00' },
    { day: 4, start: '18:00', end: '21:00' },
    { day: 5, start: '18:00', end: '21:00' },
    { day: 6, start: '10:00', end: '13:00' },
    { day: 6, start: '15:00', end: '18:00' },
    { day: 0, start: '15:00', end: '18:00' },
  ],
  horizonDays: 14,
  minBlockMinutes: 25,
});

const windowSchema = new mongoose.Schema(
  { day: { type: Number, required: true }, start: { type: String, required: true }, end: { type: String, required: true } },
  { _id: false },
);

// Kairos is single-user, so there is one settings document.
const settingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'default', unique: true },
    timezone: { type: String, default: DEFAULT_SETTINGS.timezone },
    availability: { type: [windowSchema], default: () => DEFAULT_SETTINGS.availability.map((w) => ({ ...w })) },
    horizonDays: { type: Number, default: DEFAULT_SETTINGS.horizonDays, min: 1, max: 60 },
    minBlockMinutes: { type: Number, default: DEFAULT_SETTINGS.minBlockMinutes, min: 0, max: 240 },
  },
  { timestamps: true },
);

export const Settings = mongoose.model('Settings', settingsSchema);

// The plan you last committed to, used to show what slipped since.
const planSnapshotSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'current', unique: true },
    committedAt: { type: Date, required: true },
    tasks: [
      {
        _id: false,
        task: { type: mongoose.Schema.Types.ObjectId, ref: 'Task' },
        projectedFinish: { type: Date, default: null },
      },
    ],
  },
  { timestamps: true },
);

export const PlanSnapshot = mongoose.model('PlanSnapshot', planSnapshotSchema);
