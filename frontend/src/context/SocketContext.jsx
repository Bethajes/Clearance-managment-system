import React, { createContext, useContext, useEffect, useState } from 'react'
import { io } from 'socket.io-client'
import { useAuth } from './AuthContext'

const SocketContext = createContext(null)

export const useSocket = () => {
  const context = useContext(SocketContext)
  if (!context) {
    throw new Error('useSocket must be used within a SocketProvider')
  }
  return context
}

export const SocketProvider = ({ children }) => {
  const { user, token } = useAuth()
  const [socket, setSocket] = useState(null)
  const [isConnected, setIsConnected] = useState(false)

  useEffect(() => {
    if (!token || !user) {
      if (socket) {
        socket.disconnect()
        setSocket(null)
        setIsConnected(false)
      }
      return
    }

    let socketUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000'
    // Ensure the socket URL is just the origin, without /api or other paths
    try {
      const url = new URL(socketUrl)
      socketUrl = url.origin
    } catch (e) {
      // Fallback if URL is invalid
    }
    
    const newSocket = io(socketUrl, {
      auth: { token },
      transports: ['websocket'],
    })

    newSocket.on('connect', () => {
      setIsConnected(true)
      console.log('Connected to WebSocket server')
    })

    newSocket.on('disconnect', () => {
      setIsConnected(false)
      console.log('Disconnected from WebSocket server')
    })

    newSocket.on('connect_error', (err) => {
      console.error('WebSocket connection error:', err.message)
      setIsConnected(false)
    })

    setSocket(newSocket)

    return () => {
      newSocket.disconnect()
    }
  }, [token, user])

  return (
    <SocketContext.Provider value={{ socket, isConnected }}>
      {children}
    </SocketContext.Provider>
  )
}
