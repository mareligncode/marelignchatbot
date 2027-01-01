import mongoose from 'mongoose'

const subscriberSchema = new mongoose.Schema(
  {
    telegramUserId: {
      type: String,
      required: true,
      unique: true,
    },
    firstName: { type: String, default: '', trim: true, maxlength: 100 },
    username: { type: String, default: '', trim: true, maxlength: 100 },
    language: {
      type: String,
      enum: ['auto', 'en', 'am', 'om'],
      default: 'auto',
    },
    optedIn: { type: Boolean, default: true },
    lastSeenAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
)

export default mongoose.model('Subscriber', subscriberSchema)
