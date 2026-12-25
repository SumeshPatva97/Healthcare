/**
 * The time of the last change is also the version a moderator has read, so every change needs a later time
 * than the one before, even when the clocks of two servers differ a little.
 */
export const nextVersion = (before: Date | undefined) => new Date(Math.max(Date.now(), (before?.getTime() ?? 0) + 1));
