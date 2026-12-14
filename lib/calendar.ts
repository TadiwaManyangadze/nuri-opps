import type { Opportunity } from '@/lib/types'

function toIcsDate(date: Date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

function escapeIcs(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n')
}

export function buildIcs(opp: Opportunity): string | null {
  if (!opp.deadline) return null
  const end = new Date(opp.deadline)
  const start = new Date(end.getTime() - 60 * 60 * 1000)
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//NuriOpps//Opportunity Radar//EN',
    'BEGIN:VEVENT',
    `UID:${opp.id}@nuriopps`,
    `DTSTAMP:${toIcsDate(new Date())}`,
    `DTSTART:${toIcsDate(start)}`,
    `DTEND:${toIcsDate(end)}`,
    `SUMMARY:${escapeIcs(`Deadline: ${opp.title}`)}`,
    `DESCRIPTION:${escapeIcs(`${opp.organizer ?? ''}\nApply: ${opp.apply_url}`)}`,
    `URL:${opp.apply_url}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT48H',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcs(`48h left: ${opp.title}`)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')
}

export function downloadIcs(opp: Opportunity) {
  const ics = buildIcs(opp)
  if (!ics) return
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${opp.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 60)}.ics`
  a.click()
  URL.revokeObjectURL(url)
}

export function googleCalendarUrl(opp: Opportunity): string | null {
  if (!opp.deadline) return null
  const end = new Date(opp.deadline)
  const reminder = new Date(end.getTime() - 48 * 60 * 60 * 1000)
  const reminderEnd = new Date(reminder.getTime() + 60 * 60 * 1000)
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `Apply: ${opp.title}`,
    dates: `${toIcsDate(reminder)}/${toIcsDate(reminderEnd)}`,
    details: `48 hours until the deadline (${end.toUTCString()}).\n${opp.apply_url}`,
  })
  return `https://calendar.google.com/calendar/render?${params.toString()}`
}

export function countdownParts(deadline: string | null, now: number) {
  if (!deadline) return null
  const ms = new Date(deadline).getTime() - now
  if (ms <= 0) return { expired: true, label: 'Closed', hours: 0 }
  const hours = ms / 3_600_000
  const d = Math.floor(hours / 24)
  const h = Math.floor(hours % 24)
  const m = Math.floor((ms % 3_600_000) / 60_000)
  const label = d > 0 ? `${d}d ${h}h left` : h > 0 ? `${h}h ${m}m left` : `${m}m left`
  return { expired: false, label, hours }
}
