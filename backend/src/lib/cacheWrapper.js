import NodeCache from 'node-cache'

// Global cache for database query results (TTL: 1 minute)
// Requirements: Property 25
const dbCache = new NodeCache({ stdTTL: 60, checkperiod: 120 })

/**
 * Wraps an async function with caching logic.
 * @param {string} key - Cache key
 * @param {Function} fn - Async function to wrap
 * @param {number} ttl - TTL in seconds (optional)
 * @returns {Promise<any>}
 */
export const withCache = async (key, fn, ttl = null) => {
  const cached = dbCache.get(key)
  if (cached !== undefined) {
    return cached
  }

  const result = await fn()
  if (ttl) {
    dbCache.set(key, result, ttl)
  } else {
    dbCache.set(key, result)
  }
  
  return result
}

export default dbCache
