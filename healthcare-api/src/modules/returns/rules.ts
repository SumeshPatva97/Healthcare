import { addDays, indiaDate } from "../../lib/dates.js";

/** The last moment to ask for a return: the end of the day in India, a number of days after delivery. */
export const returnUntil = (deliveredAt: Date, returnDays: number) => new Date(addDays(indiaDate(deliveredAt), returnDays + 1).getTime() - 330 * 60_000 - 1);
