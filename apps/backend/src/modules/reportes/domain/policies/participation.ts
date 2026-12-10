/** Porcentaje de respondidas sobre invitadas con un decimal; 0 si no hay invitaciones. */
export function participationPercentage(invited: number, answered: number): number {
  if (invited <= 0) {
    return 0;
  }
  const ratio = Math.min(answered, invited) / invited;
  return Math.round(ratio * 1000) / 10;
}
