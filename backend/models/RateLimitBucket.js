import mongoose from 'mongoose'

/**
 * MongoDB-backed sliding-window rate limiter buckets (Phase 6).
 * Survives server restarts and works across multiple server instances.
 */
const rateLimitBucketSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    timestamps: { type: [Number], default: [] },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { versionKey: false },
)

export default mongoose.model('RateLimitBucket', rateLimitBucketSchema)
