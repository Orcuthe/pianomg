/**
 * Pupils see how a go went in words and stars, not percentages: 92% can feel like failing to a child
 * who expects 100%. Grown-ups can turn percentages back on in Settings > Advanced (`Prefs.showScores`).
 */

/** How a go went, in a word or two. `allPerfect`: every note was graded Perfect. */
export function scoreWord(score: number, allPerfect = false): string {
  if (score >= 100) return allPerfect ? 'Perfect!' : 'Brilliant!';
  if (score >= 90) return 'Great!';
  if (score >= 70) return 'Nearly there!';
  if (score >= 40) return 'Getting there';
  return 'Keep going';
}

/** The tone a score is shown in. */
export function scoreTone(score: number): 'good' | 'meh' | 'bad' {
  return score >= 90 ? 'good' : score >= 60 ? 'meh' : 'bad';
}

/** " (92%)" when percentages are shown, else nothing. */
export function percentNote(score: number, show: boolean): string {
  return show ? ` (${score}%)` : '';
}

/** "9 of 12 notes Perfect!", or nothing when none were. */
export function perfectLine(report: { perfect: number; notes: number }): string {
  if (!report.perfect || !report.notes) return '';
  return report.perfect === report.notes ? 'Every note Perfect!' : `${report.perfect} of ${report.notes} notes Perfect!`;
}
