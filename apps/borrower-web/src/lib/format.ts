/** Display helpers for timestamps. Times are shown in East Africa Time (Africa/Kampala). */
const dateTimeFormatter = new Intl.DateTimeFormat("en-UG", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Africa/Kampala",
});

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${dateTimeFormatter.format(date)} EAT`;
}

export function formatTerm(months: number): string {
  return `${months} ${months === 1 ? "month" : "months"}`;
}
