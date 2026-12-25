// Groups the solve list by time: today, yesterday, this week, last week, then months. Weeks start on Monday
const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const back = (d, days) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - days);
export const weekStart = (d) => back(d, (d.getDay() + 6) % 7);

/** 'today', 'yesterday', 'week', 'last-week' or the first day of the month as 2026-12 */
export function periodOf(date, now = new Date()) {
  const d = dayStart(new Date(date)), today = dayStart(now);
  if (d >= today) return 'today';
  if (d >= back(today, 1)) return 'yesterday';
  const week = weekStart(today);
  if (d >= week) return 'week';
  if (d >= back(week, 7)) return 'last-week';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Newest first: [{ id, solves: [[solve, index], ...] }] */
export function byPeriod(solves, now = new Date()) {
  const groups = new Map();
  for (let i = solves.length - 1; i >= 0; i--) {
    const id = periodOf(solves[i].date, now);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push([solves[i], i]);
  }
  return [...groups].map(([id, list]) => ({ id, solves: list }));
}
