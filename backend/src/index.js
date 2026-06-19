import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import path from 'path'
import fs from 'fs'
import http from 'http'
import { fileURLToPath } from 'url'
import { initWebSocket } from './lib/websocket.js'
import authRoutes from './routes/auth.routes.js'
import laptopRoutes from './routes/laptop.routes.js'
import gateRoutes from './routes/gate.routes.js'
import guestRoutes from './routes/guest.routes.js'
import studentRoutes from './routes/student.routes.js'
import clearanceRoutes from './routes/clearance.routes.js'
import holdsRoutes from './routes/holds.routes.js'
import pool from './lib/db.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const app = express()
app.use(
  cors({
    origin: [
      'http://localhost:5173',
      'http://localhost:5174',
      'http://127.0.0.1:5173',
      'http://127.0.0.1:5174',
      'https://aastu-gate.vercel.app'
    ],
    credentials: true
  })
)
app.use(express.json())
app.use(express.urlencoded({ extended: true }))

// Serve uploaded photos
app.use('/uploads', express.static(path.join(__dirname, '../uploads')))

// Ensure certificates upload directory exists
fs.mkdirSync(path.join(__dirname, '../uploads/certificates'), { recursive: true })
fs.mkdirSync(path.join(__dirname, '../uploads/hold-evidence'), { recursive: true })

app.use('/api/auth', authRoutes)
app.use('/api/laptops', laptopRoutes)
app.use('/api/gate', gateRoutes)
app.use('/api/guests', guestRoutes)
app.use('/api/students', studentRoutes)
app.use('/api/clearance', clearanceRoutes)
app.use('/api/holds', holdsRoutes)

app.get('/api/health', (req, res) => {
  res.json({ ok: true })
})

app.get('/api/_auth_routes', (req, res) => {
  const stack = authRoutes?.stack || []
  const routes = []
  for (const layer of stack) {
    if (layer?.route?.path) {
      const methods = Object.keys(layer.route.methods || {}).filter(Boolean)
      routes.push({ path: layer.route.path, methods })
    }
  }
  res.json({ count: routes.length, routes })
})

app.get('/api/_routes', (req, res) => {
  const router = app.router || app._router
  const stack = router?.stack || []

  const routes = []
  for (const layer of stack) {
    if (!layer) continue
    if (layer.route?.path) {
      const methods = Object.keys(layer.route.methods || {}).filter(Boolean)
      routes.push({ path: layer.route.path, methods })
      continue
    }
    // Mounted routers: layer.handle.stack contains route layers
    const mount = layer.regexp && layer.handle?.stack ? layer : null
    if (mount) {
      const mountPath = layer?.path || layer?.route?.path
      for (const sub of layer.handle.stack) {
        if (sub?.route?.path) {
          const methods = Object.keys(sub.route.methods || {}).filter(Boolean)
          routes.push({ path: `${mountPath || ''}${sub.route.path}`, methods })
        }
      }
    }
  }

  res.json({ count: routes.length, routes })
})

app.get('/', (req, res) => res.json({ message: 'AASTU Gate Pass API running' }))

const PORT = process.env.PORT || 5000

;(async () => {
  try {
    // Quick DB connectivity check so missing/invalid credentials fail fast with a clear message
    await pool.query('SELECT 1')
    console.log('Database connection OK')
  } catch (err) {
    console.error('Database connection failed. Please verify DATABASE_URL or DB_* env vars.');
    console.error(err && err.message ? err.message : err)
    process.exit(1)
  }

  const httpServer = http.createServer(app)
  initWebSocket(httpServer, [
    'http://localhost:5173',
    'http://localhost:5174',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:5174',
    'https://aastu-gate.vercel.app',
  ])

  httpServer.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`Port ${PORT} is already in use. Stop the existing backend process or set a different PORT.`)
      process.exit(1)
    }

    console.error('Server failed to start:', err)
    process.exit(1)
  })

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on port ${PORT} (HTTP + WebSocket)`)
  })
})()
