import jwt from 'jsonwebtoken'
import { Server } from 'socket.io'

const JWT_SECRET = process.env.JWT_SECRET || 'aastusecretkey123'

let io = null

/**
 * Attach Socket.IO to an HTTP server. Call once from index.js after creating the server.
 */
export function initWebSocket(httpServer, corsOrigins) {
  io = new Server(httpServer, {
    cors: {
      origin: corsOrigins,
      credentials: true,
    },
  })

  io.use((socket, next) => {
    const token =
      socket.handshake.auth?.token ||
      socket.handshake.query?.token ||
      socket.handshake.headers?.authorization?.split(' ')[1]

    if (!token) {
      return next(new Error('Authentication required'))
    }

    try {
      const decoded = jwt.verify(token, JWT_SECRET)
      socket.user = decoded
      next()
    } catch {
      next(new Error('Invalid token'))
    }
  })

  io.on('connection', (socket) => {
    socket.join(`user:${socket.user.id}`)
    if (socket.user.role === 'ADMIN') {
      socket.join('admins')
    }

    socket.on('bulk-job:subscribe', ({ jobId }) => {
      if (!jobId || typeof jobId !== 'string') return
      if (socket.user.role !== 'ADMIN') return
      socket.join(`bulk-job:${jobId}`)
    })

    socket.on('bulk-job:unsubscribe', ({ jobId }) => {
      if (!jobId) return
      socket.leave(`bulk-job:${jobId}`)
    })

    socket.on('clearance:subscribe', ({ studentId }) => {
      if (!studentId || typeof studentId !== 'string') return
      socket.join(`clearance:${studentId}`)
    })

    socket.on('clearance:unsubscribe', ({ studentId }) => {
      if (!studentId) return
      socket.leave(`clearance:${studentId}`)
    })
  })

  return io
}

export function getIo() {
  return io
}

/**
 * Emit bulk processing progress (design: bulk:verification:progress).
 */
export function emitBulkProgress(payload) {
  if (!io) return
  const event = {
    ...payload,
    timestamp: new Date().toISOString(),
  }
  io.to('admins').emit('bulk:verification:progress', event)
  if (payload.jobId) {
    io.to(`bulk-job:${payload.jobId}`).emit('bulk:verification:progress', event)
  }
}

export function emitBulkCompleted(payload) {
  if (!io) return
  const event = {
    ...payload,
    timestamp: new Date().toISOString(),
  }
  io.to('admins').emit('bulk:verification:completed', event)
  if (payload.jobId) {
    io.to(`bulk-job:${payload.jobId}`).emit('bulk:verification:completed', event)
  }
}

/**
 * Emit student dashboard status change (design: verification:status-changed).
 */
export function emitVerificationStatusChanged(payload) {
  if (!io) return
  const event = {
    ...payload,
    timestamp: new Date().toISOString(),
  }
  if (payload.studentId) {
    io.to(`clearance:${payload.studentId}`).emit('verification:status-changed', event)
  }
}

/**
 * Emit student verification started (design: verification:started).
 */
export function emitVerificationStarted(payload) {
  if (!io) return
  const event = {
    ...payload,
    timestamp: new Date().toISOString(),
  }
  if (payload.studentId) {
    io.to(`clearance:${payload.studentId}`).emit('verification:started', event)
  }
}

/**
 * Emit student verification completed (design: verification:completed).
 */
export function emitVerificationCompleted(payload) {
  if (!io) return
  const event = {
    ...payload,
    timestamp: new Date().toISOString(),
  }
  if (payload.studentId) {
    io.to(`clearance:${payload.studentId}`).emit('verification:completed', event)
  }
}

/**
 * Emit in-app notification delivery (design: notification:new).
 */
export function emitNotificationDelivered(payload) {
  if (!io) return
  const event = {
    ...payload,
    timestamp: new Date().toISOString(),
  }
  if (payload.userId) {
    io.to(`user:${payload.userId}`).emit('notification:new', event)
  }
}
