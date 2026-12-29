import mongoose from 'mongoose'

/**
 * Connects to MongoDB using MONGODB_URI from .env.
 * If MongoDB isn't configured yet, the API still starts so you can see
 * helpful status messages in the dashboard instead of crashing.
 */
export async function connectDatabase() {
  const mongoUri = process.env.MONGODB_URI

  if (!mongoUri) {
    console.warn('[DB] MONGODB_URI is missing in .env. Running without database.')
    return false
  }

  try {
    await mongoose.connect(mongoUri)
    console.log(`[DB] Connected to MongoDB: ${mongoose.connection.name}`)
    return true
  } catch (error) {
    console.error('[DB] MongoDB connection failed:', error.message)
    console.warn('[DB] Tip: Make sure MongoDB is running or check MONGODB_URI in backend/.env')
    return false
  }
}

export function isDbConnected() {
  return mongoose.connection.readyState === 1
}
