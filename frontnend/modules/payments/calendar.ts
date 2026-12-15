import "server-only";

export function businessDate(
  now = new Date(),
  timeZone = process.env.BUSINESS_TIME_ZONE ?? "America/Argentina/Buenos_Aires",
) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, year: "numeric", month: "numeric", day: "numeric",
  }).formatToParts(now);
  const value = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find(part => part.type === type)!.value);
  return { year: value("year"), month: value("month"), day: value("day") };
}

export function calculateCurrentAmount(baseAmount: number | string, now = new Date()) {
  const amount = Number(baseAmount);
  if (!Number.isFinite(amount)) return 0;
  const { day } = businessDate(now);
  if (day <= 15) return amount;
  return Math.round(amount * (day <= 21 ? 1.1 : 1.15));
}
