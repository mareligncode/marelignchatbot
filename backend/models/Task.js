import mongoose from 'mongoose'

export const TASK_CATEGORIES = ['dev', 'social', 'ads', 'ai', 'personal']
export const TASK_PRIORITIES = ['low', 'medium', 'high']

const taskSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Task title is required'],
      trim: true,
      maxlength: 200,
    },
    category: {
      type: String,
      enum: TASK_CATEGORIES,
      default: 'personal',
    },
    priority: {
      type: String,
      enum: TASK_PRIORITIES,
      default: 'medium',
    },
    completed: {
      type: Boolean,
      default: false,
    },
    dueDate: {
      type: Date,
      default: null,
    },
    source: {
      type: String,
      enum: ['dashboard', 'telegram'],
      default: 'dashboard',
    },
  },
  { timestamps: true },
)

export default mongoose.model('Task', taskSchema)
