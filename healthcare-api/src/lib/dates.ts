const DAY = 86_400_000;

/** The calendar date in India, as midnight UTC. DATE columns use the same form. */
export const indiaDate = (now = new Date()) => new Date(new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10));

export const addDays = (date: Date, days: number) => new Date(date.getTime() + days * DAY);
export const daysBetween = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / DAY);
export const toDay = (date: Date) => date.toISOString().slice(0, 10);
