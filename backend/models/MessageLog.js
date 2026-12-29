import mongoose from 'mongoose'

const messageLogSchema = new mongoose.Schema(
  {
    telegramUserId: {
      type: String,
      default: '',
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
    channel: {
      type: String,
      enum: ['telegram', 'dashboard'],
      default: 'telegram',
    },
  },
  { timestamps: true },
)

export default mongoose.model('MessageLog', messageLogSchema)
