import mongoose from 'mongoose'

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
  },
  { timestamps: true },
)

export default mongoose.model('Faq', faqSchema)
