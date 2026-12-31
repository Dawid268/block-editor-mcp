/** The caller asked for something the tool must never do. */
export class RefusalError extends Error {}

/** The input is wrong. The message always says what to try next. */
export class UsageError extends Error {}
