/**
 * The sign-out dialog's warning that `count` results made offline are not
 * saved yet and would be lost, with Montenegrin's plural forms: 1, 21
 * ("rezultat"); 2–4, 22–24 ("rezultata … nisu"); 5–20, 25… ("… nije").
 */
export function unsentResultsMessage(count: number): string {
  const lastTwo = count % 100;
  const last = count % 10;
  if (last === 1 && lastTwo !== 11) {
    return `Još ${count} rezultat nije sačuvan. Ako se sada odjaviš, biće izgubljen.`;
  }
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) {
    return `Još ${count} rezultata nisu sačuvana. Ako se sada odjaviš, biće izgubljena.`;
  }
  return `Još ${count} rezultata nije sačuvano. Ako se sada odjaviš, biće izgubljeno.`;
}
