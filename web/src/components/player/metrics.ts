/** What each ranked number means, in a sentence: shown on hover beside the label. */
export const METRIC_HELP: Record<string, string> = {
  bat_avg: "Runs per dismissal.",
  bat_sr: "Runs per 100 balls faced.",
  boundary_pct: "Share of balls faced hit for four or six.",
  balls_per_dismissal: "Balls faced per dismissal: how long they last.",
  bowl_econ: "Runs conceded per over. Lower is better.",
  bowl_sr: "Balls bowled per wicket. Lower is better.",
  wickets_per_match: "Wickets per match played.",
  wins_added_bat: "Every ball's change in their side's chance of winning, added up across the career. 1.0 is one whole match won.",
  wins_added_bowl: "Every ball's change in their side's chance of winning, added up across the career. 1.0 is one whole match won.",
  impact_bat: "Runs added to the side's projected total per innings, against an average batter in the same match situations. 0 is average.",
  impact_bowl: "Runs kept off the side's projected total per four overs, against an average bowler in the same situations. 0 is average.",
};

/** Plain words for the scoreboard labels. */
export const BOARD_HELP: Record<string, string> = {
  Average: "Runs per dismissal.",
  "Strike rate": "Runs per 100 balls faced.",
  Economy: "Runs conceded per six balls.",
  "Balls per wicket": "Balls bowled per wicket taken.",
  Dismissals: "Catches plus stumpings as wicketkeeper.",
};

/** "top 4%" / "bottom 20%" from a percentile (higher is always better). */
export function standing(p: number | null): string | null {
  if (p == null) return null;
  const top = Math.max(1, Math.round(100 - p));
  return top <= 50 ? `top ${top}%` : `bottom ${Math.max(1, Math.round(p))}%`;
}
