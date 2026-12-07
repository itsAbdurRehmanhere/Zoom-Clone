import { useEffect, useState } from 'react'

export default function useCountdown(endsAt, offsetMs = 0) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!endsAt) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [endsAt])

  if (!endsAt) return null
  return Math.max(0, Math.ceil((endsAt - (now + offsetMs)) / 1000))
}