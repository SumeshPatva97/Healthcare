/** Gives the answer to a question, from memory if it was worked out moments ago. */
export type AnswerMemory = <T>(question: string, answer: () => Promise<T>) => Promise<T>;

/**
 * Keeps answers for a few seconds, so many people on the same page cost one look in the database.
 * People who ask at the same moment wait for the same answer. Each API process has its own memory.
 */
export function createAnswerMemory({ seconds, most }: { seconds: number; most: number }, now = Date.now): AnswerMemory {
  const known = new Map<string, { until: number; answer: Promise<unknown> }>();
  return <T>(question: string, work: () => Promise<T>) => {
    const found = known.get(question);
    if (found && found.until > now()) return found.answer as Promise<T>;
    known.delete(question);
    const [oldest] = known.keys();
    if (oldest !== undefined && known.size >= most) known.delete(oldest);
    const answer = work();
    const entry = { until: now() + seconds * 1000, answer };
    known.set(question, entry);
    // A failure is not an answer, so the next person tries again.
    answer.catch(() => known.get(question) === entry && known.delete(question));
    return answer;
  };
}
