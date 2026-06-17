import Redis from 'ioredis'
import dotenv from 'dotenv'
import path from 'path'
import { fileURLToPath } from 'url'

dotenv.config()

// If not loaded (e.g. running tests from project root), try relative to this file
if (!process.env.REDIS_URL && !process.env.DATABASE_URL) {
  const __dirname = path.dirname(fileURLToPath(import.meta.url))
  dotenv.config({ path: path.resolve(__dirname, '../../.env') })
}

const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379'

const redis = new Redis(redisUrl, {
  maxRetriesPerRequest: null, // Allow queuing instead of crashing
  enableOfflineQueue: true,
  retryStrategy(times) {
    // Exponential backoff with a cap at 30 seconds
    const delay = Math.min(times * 100, 30000)
    return delay
  },
  reconnectOnError(err) {
    const targetError = 'READONLY'
    if (err.message.slice(0, targetError.length) === targetError) {
      return true
    }
    return false
  },
})

let lastErrorTime = 0
const ERROR_LOG_INTERVAL = 60000 // Log once per minute

redis.on('error', (err) => {
  const now = Date.now()
  if (now - lastErrorTime > ERROR_LOG_INTERVAL) {
    console.warn('Redis connection issue (throttled):', err.message)
    lastErrorTime = now
  }
})

redis.on('connect', () => {
  console.log('Connected to Redis')
  lastErrorTime = 0 // Reset error timer on successful connection
})

export default redis
