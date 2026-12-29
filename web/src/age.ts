const unit = (name: "minute" | "hour" | "day") =>
  new Intl.NumberFormat("en-US", { style: "unit", unit: name, unitDisplay: "narrow" });

const minutes = unit("minute");
const hours = unit("hour");
const days = unit("day");

/** How old an article is, as short as a list row needs: "now", "12m", "11h", "5d". */
export function age(date: string, now = Date.now()) {
  const elapsed = Math.floor((now - Date.parse(date)) / 60_000);
  if (elapsed < 1) return "now";
  if (elapsed < 60) return minutes.format(elapsed);
  if (elapsed < 24 * 60) return hours.format(Math.floor(elapsed / 60));
  return days.format(Math.floor(elapsed / (24 * 60)));
}
