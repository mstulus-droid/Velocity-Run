// What the page and the server (functions/api/daily.js) must agree on about the
// race of the day. No imports: it runs in both.

export const DAILY_LEN = 5000;       // metres
export const NAME_MAX = 12;
export const NAME_OK = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,10}[\p{L}\p{N}]$/u;
/** Today in western Indonesia, 'YYYY-MM-DD': the day changes for everybody at once. */
export const today = (now = Date.now()) => new Date(now + 7 * 3600e3).toISOString().slice(0, 10);
