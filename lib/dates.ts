/** Fecha local (YYYY-MM-DD) en una zona horaria IANA. */
export function localDate(timezone: string, at: Date = new Date()): string {
  // en-CA formatea como YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(at);
}

export function localWeekday(timezone: string, at: Date = new Date()): string {
  return new Intl.DateTimeFormat('es', { timeZone: timezone, weekday: 'long' }).format(at);
}

export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
