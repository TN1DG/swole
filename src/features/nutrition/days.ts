import { useEffect, useState } from 'react'

// Days here are the viewer's own, midnight to midnight, stepped by calendar date
// so that a 23 or 25 hour day doesn't shift the ones around it.

export function startOfDay(ts: number): number {
  return new Date(ts).setHours(0, 0, 0, 0)
}

export function addDays(dayStart: number, days: number): number {
  const d = new Date(dayStart)
  return d.setDate(d.getDate() + days)
}

/** The same time of day as `ts`, on another day. */
export function onDay(ts: number, dayStart: number): number {
  const from = new Date(ts)
  return new Date(dayStart).setHours(from.getHours(), from.getMinutes(), from.getSeconds(), 0)
}

/** "Today", "Yesterday", or "Mon 14 Dec". */
export function dayLabel(dayStart: number, today: number): string {
  if (dayStart === today) return 'Today'
  if (dayStart === addDays(today, -1)) return 'Yesterday'
  return new Date(dayStart).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })
}

const currentHour = () => new Date().setMinutes(0, 0, 0)

/** The current time to the hour, so the page rolls over at midnight if left open. */
export function useCurrentHour(): number {
  const [hour, setHour] = useState(currentHour)
  useEffect(() => {
    const update = () => setHour(currentHour())
    const id = setInterval(update, 60_000)
    document.addEventListener('visibilitychange', update)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  return hour
}
