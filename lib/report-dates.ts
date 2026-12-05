export interface DateRangeResult {
  startIso: string
  endIso: string
  days: number
}

/** Returns YYYY-MM-DD and numeric year/month/day parts anchored in Asia/Kolkata (IST). */
export function getISTDateParts(offsetDays = 0): {
  iso: string
  year: number
  month: number
  day: number
} {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date())

  const y = Number(parts.find((p) => p.type === "year")?.value)
  const m = Number(parts.find((p) => p.type === "month")?.value)
  const d = Number(parts.find((p) => p.type === "day")?.value)

  const utcDate = new Date(Date.UTC(y, m - 1, d + offsetDays))
  const pad = (n: number) => String(n).padStart(2, "0")
  const year = utcDate.getUTCFullYear()
  const month = utcDate.getUTCMonth() + 1
  const day = utcDate.getUTCDate()

  return {
    iso: `${year}-${pad(month)}-${pad(day)}`,
    year,
    month,
    day,
  }
}

export function getDefaultCustomDates(): { startDate: string; endDate: string } {
  const now = getISTDateParts()
  const start = new Date(Date.UTC(now.year, now.month - 2, now.day))
  const pad = (n: number) => String(n).padStart(2, "0")
  return {
    startDate: `${start.getUTCFullYear()}-${pad(start.getUTCMonth() + 1)}-${pad(start.getUTCDate())}`,
    endDate: now.iso,
  }
}

export function parseReportDates(
  dateRange: string = "This Month",
  customStart?: string | null,
  customEnd?: string | null
): DateRangeResult {
  const pad = (n: number) => String(n).padStart(2, "0")
  const fmtUTC = (d: Date) =>
    `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`

  const today = getISTDateParts()
  const todayStr = today.iso
  const baseUTC = new Date(Date.UTC(today.year, today.month - 1, today.day))

  // If custom dates are explicitly provided
  if ((dateRange === "Custom" || dateRange === "custom") && customStart && customEnd) {
    const s = new Date(customStart)
    const e = new Date(customEnd)
    const diffDays = Math.max(1, Math.round(Math.abs((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24))))
    return {
      startIso: customStart,
      endIso: customEnd,
      days: diffDays,
    }
  }

  switch (dateRange) {
    case "Today": {
      return { startIso: todayStr, endIso: todayStr, days: 1 }
    }
    case "Yesterday": {
      const y = getISTDateParts(-1)
      return { startIso: y.iso, endIso: y.iso, days: 1 }
    }
    case "This Week":
    case "Last 7 Days": {
      const s = getISTDateParts(-6)
      return { startIso: s.iso, endIso: todayStr, days: 7 }
    }
    case "This Month": {
      return { startIso: `${today.year}-${pad(today.month)}-01`, endIso: todayStr, days: 30 }
    }
    case "Last 30 Days": {
      const s = getISTDateParts(-29)
      return { startIso: s.iso, endIso: todayStr, days: 30 }
    }
    case "Last 3 Months":
    case "Last 90 Days": {
      const s = new Date(baseUTC)
      s.setUTCMonth(s.getUTCMonth() - 3)
      return { startIso: fmtUTC(s), endIso: todayStr, days: 90 }
    }
    case "Last 6 Months": {
      const s = new Date(baseUTC)
      s.setUTCMonth(s.getUTCMonth() - 6)
      return { startIso: fmtUTC(s), endIso: todayStr, days: 180 }
    }
    case "This Year":
    case "Last 12 Months": {
      return { startIso: `${today.year}-01-01`, endIso: todayStr, days: 365 }
    }
    default: {
      if (customStart && customEnd) {
        return { startIso: customStart, endIso: customEnd, days: 30 }
      }
      return { startIso: `${today.year}-${pad(today.month)}-01`, endIso: todayStr, days: 30 }
    }
  }
}
