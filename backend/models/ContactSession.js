import mongoose from 'mongoose'

/**
 * Stores in-progress "Contact me" 4-step form sessions in MongoDB so server
 * restarts (like `node --watch`) never wipe a visitor's answers mid-form.
 * Sessions auto-expire after 1 hour.
 */
const contactSessionSchema = new mongoose.Schema(
  {
    telegramUserId: {
      type: String,
      required: true,
      unique: true,
    },
    stepIndex: {
      type: Number,
      default: 0,
    },
    data: {
      name: { type: String, default: '' },
      business: { type: String, default: '' },
      need: { type: String, default: '' },
      contact: { type: String, default: '' },
    },
    updatedAt: {
      type: Date,
      default: Date.now,
      expires: 3600, // auto-delete after 1 hour
    },
  },
  { versionKey: false },
)

export default mongoose.model('ContactSession', contactSessionSchema)
