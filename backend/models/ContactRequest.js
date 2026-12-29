import mongoose from 'mongoose'

export const REQUEST_STATUSES = ['new', 'contacted', 'closed']

const contactRequestSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      maxlength: 120,
    },
    business: {
      type: String,
      required: [true, 'Business name is required'],
      trim: true,
      maxlength: 160,
    },
    need: {
      type: String,
      required: [true, 'Need description is required'],
      trim: true,
      maxlength: 1500,
    },
    contact: {
      type: String,
      required: [true, 'Phone or Telegram username is required'],
      trim: true,
      maxlength: 160,
    },
    telegramUserId: {
      type: String,
      default: '',
    },
    telegramUsername: {
      type: String,
      default: '',
    },
    status: {
      type: String,
      enum: REQUEST_STATUSES,
      default: 'new',
    },
  },
  { timestamps: true },
)

export default mongoose.model('ContactRequest', contactRequestSchema)
