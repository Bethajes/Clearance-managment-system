import { useEffect, useState } from 'react'

export default function AnimatedCounter({ value, suffix = '' }) {
  const [count, setCount] = useState(0)

  useEffect(() => {
    let frameId
    const duration = 1200
    const startTime = performance.now()

    const tick = (time) => {
      const progress = Math.min((time - startTime) / duration, 1)
      const eased = 1 - Math.pow(1 - progress, 3)
      setCount(Math.round(value * eased))
      if (progress < 1) frameId = requestAnimationFrame(tick)
    }

    frameId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frameId)
  }, [value])

  return `${count.toLocaleString()}${suffix}`
}
