/** In words, so that the direction is not shown by colour or sign alone. */
export function compared({ recent, before }: { recent: number; before: number }): string {
  if (recent === before) return "Same as the 30 days before";
  if (before <= 0) return "Nothing to compare with in the 30 days before";
  const percent = Math.round((Math.abs(recent - before) / before) * 100);
  return `${percent < 1 ? "Less than 1" : percent}% ${recent > before ? "more" : "less"} than in the 30 days before`;
}
