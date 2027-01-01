import mongoose from 'mongoose'

export const LOG_CHANNELS = [
  'telegram',
  'dashboard',
  'website',
  'whatsapp',
  'messenger',
  'instagram',
]

const messageLogSchema = new mongoose.Schema(
  {
    telegramUserId: {
      type: String,
      default: '',
      index: true,
    },
    username: {
      type: String,
      default: 'owner',
    },
    command: {
      type: String,
      default: 'chat',
    },
    userMessage: {
      type: String,
      required: true,
      maxlength: 2000,
    },
    botReply: {
      type: String,
      required: true,
      maxlength: 4000,
    },
    usedAi: {
      type: Boolean,
      default: false,
    },
    isVoice: {
      type: Boolean,
      default: false,
    },
    voiceDuration: {
      type: Number,
      default: 0,
    },
    // Phase 4: User feedback rating & unanswered tracker
    feedback: {
      type: String,
      enum: ['none', 'up', 'down'],
      default: 'none',
    },
    isUnanswered: {
      type: Boolean,
      default: false,
      index: true,
    },
    channel: {
      type: String,
      enum: LOG_CHANNELS,
      default: 'telegram',
    },
  },
  { timestamps: true },
)

export default mongoose.model('MessageLog', messageLogSchema)
