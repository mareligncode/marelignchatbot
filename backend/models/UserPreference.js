import mongoose from 'mongoose'

export const SUPPORTED_LANG_PREFS = ['auto', 'en', 'am', 'om']

const userPreferenceSchema = new mongoose.Schema(
  {
    telegramUserId: {
      type: String,
      required: true,
      unique: true,
    },
    language: {
      type: String,
      enum: SUPPORTED_LANG_PREFS,
      default: 'auto',
    },
    voiceReplies: {
      type: Boolean,
      default: true,
    },
    updatedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { versionKey: false },
)

export default mongoose.model('UserPreference', userPreferenceSchema)
