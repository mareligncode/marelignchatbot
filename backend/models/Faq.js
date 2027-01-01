import mongoose from 'mongoose'

const localizedFaqSchema = new mongoose.Schema(
  {
    question: { type: String, default: '', trim: true, maxlength: 300 },
    answer: { type: String, default: '', trim: true, maxlength: 2000 },
  },
  { _id: false },
)

const faqSchema = new mongoose.Schema(
  {
    question: {
      type: String,
      required: [true, 'Question is required'],
      trim: true,
      maxlength: 300,
    },
    answer: {
      type: String,
      required: [true, 'Answer is required'],
      trim: true,
      maxlength: 2000,
    },
    category: {
      type: String,
      default: 'general',
      trim: true,
      maxlength: 60,
    },
    // Optional native Amharic (am) and Afaan Oromo (om) Q&A pairs
    translations: {
      am: { type: localizedFaqSchema, default: () => ({}) },
      om: { type: localizedFaqSchema, default: () => ({}) },
    },
  },
  { timestamps: true },
)

export default mongoose.model('Faq', faqSchema)
