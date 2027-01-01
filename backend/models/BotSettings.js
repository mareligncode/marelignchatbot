import mongoose from 'mongoose'

const botSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, unique: true, default: 'global' },
    defaultLanguage: {
      type: String,
      enum: ['auto', 'en', 'am', 'om'],
      default: 'auto',
    },
    voiceEnabled: { type: Boolean, default: true },
    voiceRepliesEnabled: { type: Boolean, default: true },
    maxVoiceSeconds: { type: Number, default: 45, min: 5, max: 180 },
    rateLimitMax: { type: Number, default: 8, min: 1, max: 60 },
    rateLimitWindowSeconds: { type: Number, default: 60, min: 10, max: 3600 },
    workingHours: {
      type: String,
      default: 'Mon–Sat, 8:30 AM – 6:30 PM EAT (Ethiopia)',
      trim: true,
      maxlength: 200,
    },
    maintenanceMode: { type: Boolean, default: false },
    maintenanceMessage: {
      type: String,
      default: 'I am briefly updating my bot right now. Please try again shortly or check back soon!',
      trim: true,
      maxlength: 500,
    },
  },
  { timestamps: true },
)

export default mongoose.model('BotSettings', botSettingsSchema)
