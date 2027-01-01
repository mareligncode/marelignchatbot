import mongoose from 'mongoose'

export const REQUEST_STATUSES = ['new', 'contacted', 'proposal', 'won', 'closed']
export const REQUEST_CHANNELS = ['telegram', 'website', 'whatsapp', 'messenger', 'instagram']

const replyItemSchema = new mongoose.Schema(
  {
    text: { type: String, required: true, trim: true, maxlength: 2000 },
    sentBy: { type: String, default: 'admin', trim: true, maxlength: 80 },
    sentAt: { type: Date, default: Date.now },
  },
  { _id: false },
)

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
    // Phase 7: Unified Inbox source channel
    channel: {
      type: String,
      enum: REQUEST_CHANNELS,
      default: 'telegram',
      index: true,
    },
    externalUserId: {
      type: String,
      default: '',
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
    // Phase 4: CRM internal notes & direct reply timeline
    adminNotes: {
      type: String,
      default: '',
      trim: true,
      maxlength: 2000,
    },
    replies: {
      type: [replyItemSchema],
      default: [],
    },
  },
  { timestamps: true },
)

export default mongoose.model('ContactRequest', contactRequestSchema)
