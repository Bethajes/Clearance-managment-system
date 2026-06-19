import { useState, useEffect, useRef, useCallback } from 'react'

export default function GuardQRScanner({ onDetected, onClose }) {
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const streamRef = useRef(null)
  const rafRef = useRef(null)
  const [camError, setCamError] = useState(null)

  const tick = useCallback(() => {
    const video = videoRef.current
    const canvas = canvasRef.current
    if (!video || !canvas || video.readyState !== video.HAVE_ENOUGH_DATA) {
      rafRef.current = requestAnimationFrame(tick)
      return
    }
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const ctx = canvas.getContext('2d')
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
    if (window.jsQR) {
      const code = window.jsQR(imageData.data, imageData.width, imageData.height)
      if (code && /^\d{8}$/.test(code.data)) {
        onDetected(code.data)
        return
      }
    }
    rafRef.current = requestAnimationFrame(tick)
  }, [onDetected])

  useEffect(() => {
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' } })
      .then((stream) => {
        streamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          videoRef.current.play()
        }
        rafRef.current = requestAnimationFrame(tick)
      })
      .catch(() => setCamError('Camera access denied. Please use manual entry.'))
    return () => {
      cancelAnimationFrame(rafRef.current)
      streamRef.current?.getTracks().forEach((t) => t.stop())
    }
  }, [tick])

  return (
    <div className="w-full p-4 rounded-xl border border-slate-200 bg-white">
      {camError ? (
        <div className="p-3 rounded-lg bg-red-50 text-red-800 border border-red-200 text-sm font-bold">{camError}</div>
      ) : (
        <>
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <video ref={videoRef} className="w-full max-w-md rounded-xl border-2 border-[#0B2A8A]" playsInline />
          <canvas ref={canvasRef} className="hidden" />
        </>
      )}
      <button
        type="button"
        onClick={onClose}
        className="mt-3 px-4 py-2 rounded-lg border border-slate-200 bg-white font-bold text-sm"
      >
        Stop Scanner
      </button>
    </div>
  )
}
