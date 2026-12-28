/** A page pays nothing for its first minute: opening it is not reading it. */
export const WARMUP_SECONDS = 60;
/** After that one page pays for at most this long in a day, so a page left open cannot be farmed. */
export const MOST_PAID_SECONDS_PER_PAGE = 600;

/** Of `seconds` more spent on a page already read for `before`, how many count towards a coin. */
export function paidSeconds(before: number, seconds: number): number {
  const paid = (total: number): number =>
    Math.min(MOST_PAID_SECONDS_PER_PAGE, Math.max(0, total - WARMUP_SECONDS));
  return paid(before + seconds) - paid(before);
}
