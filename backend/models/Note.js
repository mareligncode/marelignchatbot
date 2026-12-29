import mongoose from 'mongoose'

export const NOTE_CATEGORIES = ['dev', 'social', 'ads', 'ai', 'idea']

const noteSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      default: '',
      trim: true,
      maxlength: 120,
    },
    content: {
      type: String,
      required: [true, 'Note content is required'],
      trim: true,
      maxlength: 3000,
    },
    category: {
      type: String,
      enum: NOTE_CATEGORIES,
      default: 'idea',
    },
    source: {
      type: String,
      enum: ['dashboard', 'telegram'],
      default: 'dashboard',
    },
  },
  { timestamps: true },
)

export default mongoose.model('Note', noteSchema)
