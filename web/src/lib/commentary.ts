/** Match commentary, written in the browser from the ball-by-ball events: it knows
 * the situation (scores, spells, the chase), so it works for every saved match,
 * old ones included. Each ball gets a line for the feed, a mood for the match
 * sounds and a heat (0-3) for how big the moment is.
 * Pure and deterministic: the same match always reads the same. */

import { cardFor, superOverNo, type BallEvent, type FullMatch } from "@/lib/xi";

export type Mood = "dot" | "run" | "four" | "six" | "wicket" | "extra" | "milestone" | "win";

export interface Call {
  text: string;        // the feed line, without the ball number
  mood: Mood;
  /** How big a moment for the crowd: 0 quiet, 1 a cheer, 2 a roar, 3 bedlam. */
  heat: 0 | 1 | 2 | 3;
}

// ------------------------------------------------------------------ phrases
// {b} batter, {o} bowler, {f} fielder, {s} the batter's score as "34 (22)".

const DOT = [
  "defended solidly back down the pitch", "beaten! Past the outside edge", "left alone outside off",
  "straight to the fielder at cover", "dabbed to point, no run", "swing and a miss", "kept out, no run",
  "tucked to midwicket, they stay put", "good length, played and missed", "blocked, and {o} has the ball back",
  "punched to mid-off, no run", "inside edge onto the pad", "squeezed out to short leg",
];
const DOT_DEATH = [
  "yorker! Dug out, no run", "full and wide, {b} can't reach it", "slower ball, {b} through the shot too early",
  "right in the blockhole, dot ball", "wide yorker, swung at and missed", "a dot at the death, the bowler punches the air",
];
const ONE = [
  "worked into the gap for a single", "pushed to long-on for one", "quick single, good running",
  "dropped at the feet and they scamper through", "nudged off the hip for one", "driven to deep cover, one",
  "steered to third man for a single", "turned to fine leg, they take one",
];
const TWO = [
  "driven into the deep, they come back for two", "placed well, two runs", "chipped over midwicket, two",
  "hard running turns one into two", "flicked wide of long leg, back for the second",
];
const THREE = ["chased down just inside the rope, three taken", "into the gap at deep cover and they run three"];
const FOUR = [
  "FOUR! Cracking drive through the covers", "FOUR! Pulled away to the fence", "FOUR! Edged, and it races past slip",
  "FOUR! Cut hard behind point", "FOUR! Flicked off the pads, beats fine leg", "FOUR! Straight past the bowler",
  "FOUR! Lofted over mid-off, one bounce over the rope", "FOUR! Short and punished", "FOUR! Glanced fine, nobody there",
  "FOUR! Reverse-swept, cheeky and well placed", "FOUR! Timed, not hit. Gorgeous", "FOUR! Through the legs of the fielder",
];
const SIX = [
  "SIX! Launched over long-on", "SIX! Straight down the ground", "SIX! Slog-swept into the stands",
  "SIX! That's gone miles", "SIX! Pulled into the second tier", "SIX! Up and over extra cover",
  "SIX! Clean as you like over midwicket", "SIX! Down the track and deposited", "SIX! Ramped over the keeper",
  "SIX! Out of the ground!", "SIX! The fielder can only watch it sail over",
];
const WIDE = ["wide, down the leg side", "wide, too far outside off", "wide, the line goes astray", "wide, a bouncer over the head"];
const NOBALL = ["no ball! Overstepped", "no ball, high full toss", "no ball, front foot over the line"];

const OUT: Record<string, string[]> = {
  bowled: ["OUT! Bowled him! {o} knocks back the off stump", "OUT! Clean bowled, through the gate",
    "OUT! Timber! {b} plays all round it", "OUT! Bowled, the stumps are a mess", "OUT! Chopped on! {b} drags it back onto the stumps"],
  lbw: ["OUT! Trapped in front, given lbw", "OUT! LBW! Plumb in front", "OUT! Pinned on the pad, the finger goes up",
    "OUT! LBW, {b} missed the straight one"],
  caught: ["OUT! Caught by {f}", "OUT! Holes out to {f}", "OUT! Skied, and {f} takes it", "OUT! Top edge, {f} settles under it",
    "OUT! Driven straight to {f}", "OUT! {f} takes a sharp one", "OUT! Picked out {f} in the deep"],
  keeper: ["OUT! Edged and taken by {f} behind the stumps", "OUT! Thin edge, {f} gloves it", "OUT! Feathered through to {f}"],
  "caught and bowled": ["OUT! Caught and bowled! {o} holds the return catch", "OUT! Straight back to {o}, who doesn't drop it"],
  stumped: ["OUT! Stumped! Beaten in the flight, {f} whips the bails off", "OUT! Stumped, {b} was miles out of the crease"],
  "run out": ["OUT! Run out! A terrible mix-up", "OUT! Run out by {f}, direct hit!", "OUT! Run out, sent back too late",
    "OUT! Run out going for a second that was never there"],
  "hit wicket": ["OUT! Hit wicket! {b} treads on the stumps", "OUT! Hit wicket, the bat clips the bails"],
};

// ------------------------------------------------------------------ helpers

const legal = (e: BallEvent) => e.kind !== "wide" && e.kind !== "noball";

function fill(t: string, v: Record<string, string>) {
  return t.replace(/\{(\w)\}/g, (_, k: string) => v[k] ?? "");
}

/** A phrase for ball ``i``: spread by the match seed, never the same one twice running. */
function chooser(seed: number) {
  const last = new Map<string[], number>();
  return (list: string[], i: number) => {
    let k = Math.abs((seed * 31 + i * 7919) % list.length);
    if (list.length > 1 && last.get(list) === k) k = (k + 1) % list.length;
    last.set(list, k);
    return list[k];
  };
}

function runsText(n: number) {
  return n === 1 ? "1 run" : `${n} runs`;
}

/** Every ball's commentary for ``match``. ``ballsPerInnings``: 120 or 300 in limited
 * overs, null in a Test. ``who`` names a side (as the page does: "You", "Greats"). */
export function narrate(match: FullMatch, ballsPerInnings: number | null, who: (team: string) => string): Call[] {
  const pick = chooser(match.seed);
  const ev = match.commentary;
  const out: Call[] = [];
  const keepers = findKeepers(match);

  let inns = 0;
  let runs = 0, wickets = 0, legalBalls = 0, pRuns = 0;
  let bat: Record<string, { runs: number; balls: number }> = {};
  let bowlW: Record<string, number> = {};
  let streak: Record<string, number> = {};     // bowler -> wickets in consecutive balls they bowled
  let boundaryRun = 0;
  let wicketAt: number[] = [];
  let firstBoundary = true;

  ev.forEach((e, i) => {
    if (e.inns !== inns) {
      inns = e.inns;
      runs = 0; wickets = 0; legalBalls = 0; pRuns = 0;
      bat = {}; bowlW = {}; streak = {}; boundaryRun = 0; wicketAt = []; firstBoundary = true;
    }
    const card = cardFor(match, inns);
    const target = card?.target ?? null;
    const superOver = superOverNo(match, inns) > 0;
    const perInnings = superOver ? 6 : ballsPerInnings;
    const me = (bat[e.batter] ??= { runs: 0, balls: 0 });
    const before = me.runs;
    const r = e.kind === "wide" ? 0 : e.bat_runs ?? 0;
    if (e.kind !== "wide") { me.balls += 1; me.runs += r; }
    runs += e.runs;
    pRuns += e.runs;
    if (legal(e)) legalBalls += 1;
    const v = { b: e.batter, o: e.bowler, f: e.fielder ?? "the fielder", s: "" };

    let text = "", mood: Mood = "dot", heat: Call["heat"] = 0;
    // Notes on the ball, most important first; only the top two are kept.
    const notes: [number, string][] = [];
    const note = (p: number, t: string) => { notes.push([p, t]); };

    if (e.kind === "wicket") {
      wickets += 1;
      wicketAt.push(i);
      const kind = e.wicket_kind ?? "caught";
      const outName = e.out ?? e.batter;
      const gone = bat[outName] ?? { runs: 0, balls: 0 };
      v.b = outName;
      v.s = `${gone.runs} (${gone.balls})`;
      const keeperCatch = kind === "caught" && !!e.fielder && keepers.get(card?.bowling ?? "") === e.fielder;
      const list = keeperCatch ? OUT.keeper : OUT[kind] ?? OUT.caught;
      text = fill(pick(list, i), v);
      // How long they lasted.
      if (gone.runs === 0 && gone.balls <= 1) text += `. Golden duck for ${outName}`;
      else if (gone.runs === 0) text += `. ${outName} goes for a duck`;
      else if (gone.runs >= 100) text += `. ${outName} departs for a magnificent ${v.s}`;
      else if (gone.runs >= 50) text += `. ${outName} goes for ${v.s}, a fine knock`;
      else text += `. ${outName} ${v.s}`;
      // The bowler's spell.
      const credited = kind !== "run out";
      if (!credited) streak[e.bowler] = 0;
      if (credited) {
        bowlW[e.bowler] = (bowlW[e.bowler] ?? 0) + 1;
        streak[e.bowler] = (streak[e.bowler] ?? 0) + 1;
        const s = streak[e.bowler];
        if (s >= 3) { note(8, `HAT-TRICK for ${e.bowler}!`); heat = 3; }
        else if (s === 2) note(5, `Two in two. ${e.bowler} is on a hat-trick`);
        const w = bowlW[e.bowler];
        if (w === 5) note(6, `Five wickets for ${e.bowler}!`);
        else if (w === 4 && !ballsPerInnings) note(4, `${e.bowler} has four`);
        else if (w === 3 && ballsPerInnings && ballsPerInnings <= 120) note(4, `That's three for ${e.bowler}`);
      }
      // A collapse: three or more wickets in about three overs.
      const recent = wicketAt.filter((at) => countLegal(ev, at, i) <= 18);
      if (recent.length >= 3 && heat < 3) note(4, `${recent.length} wickets in ${Math.ceil(countLegal(ev, recent[0], i) / 6)} overs. A collapse!`);
      if (pRuns - e.runs >= 100) note(3, `A partnership of ${pRuns - e.runs} is broken`);
      pRuns = 0;
      boundaryRun = 0;
      mood = "wicket";
      heat = heat || (gone.runs >= 50 || recent.length >= 3 ? 3 : 2);
    } else {
      if (e.kind === "runs") streak[e.bowler] = 0;       // a wide or no-ball doesn't break a hat-trick
      if (e.kind === "wide") {
        text = pick(WIDE, i) + (e.runs > 1 ? `, ${e.runs - 1} more run${e.runs > 2 ? "s" : ""} from it` : "");
        mood = "extra";
      } else if (e.kind === "noball") {
        text = pick(NOBALL, i) + (r ? `, and ${runsText(r)} off the bat` : "");
        mood = "extra";
      } else if (r === 6) {
        boundaryRun += 1;
        text = fill(pick(SIX, i), v);
        mood = "six"; heat = 2;
      } else if (r === 4) {
        boundaryRun += 1;
        text = fill(pick(FOUR, i), v);
        mood = "four"; heat = 1;
      } else if (r === 0 && e.byes) {
        text = `${e.byes} ${e.byes === 1 ? "bye" : "byes"}, it beats the keeper`;
        mood = "run"; boundaryRun = 0;
      } else if (r === 0) {
        const death = !superOver && ballsPerInnings && legalBalls > ballsPerInnings * 0.8;
        text = fill(pick(death ? DOT_DEATH : DOT, i), v);
        mood = "dot"; boundaryRun = 0;
      } else {
        text = fill(pick(r === 1 ? ONE : r === 2 ? TWO : THREE, i), v);
        mood = "run"; boundaryRun = 0;
      }
      if ((r === 4 || r === 6) && boundaryRun === 2) note(3, "Back-to-back boundaries");
      else if ((r === 4 || r === 6) && boundaryRun >= 3) { note(3, `That's ${boundaryRun} boundaries in a row!`); heat = 2; }
      else if ((r === 4 || r === 6) && firstBoundary && inns === 1 && i < 30) note(1, "First boundary of the match");
      if (r === 4 || r === 6) firstBoundary = false;
      // Milestones.
      for (const mark of [50, 100, 150, 200, 250, 300]) {
        if (before < mark && me.runs >= mark) {
          const word = mark === 50 ? "Fifty" : mark === 100 ? "HUNDRED" : `${mark}`;
          note(7, `${word} for ${e.batter}, off ${me.balls} balls`);
          mood = "milestone"; heat = mark >= 100 ? 3 : 2;
        }
      }
      const pBefore = pRuns - e.runs;
      for (const mark of [50, 100, 150]) {
        if (pBefore < mark && pRuns >= mark && mood !== "milestone") note(2, `The partnership reaches ${mark}`);
      }
    }

    // The chase: once it's close, say what's needed.
    const last = !ev[i + 1] || ev[i + 1].inns !== inns;
    if (target && perInnings) {
      const need = target - runs, left = perInnings - legalBalls;
      if (need <= 0) {
        note(9, `And that's the match! ${matchEnd(match, who)}`);
        mood = "win"; heat = 3;
      } else if (last) {
        note(9, `That's the match. ${matchEnd(match, who)}`);
        mood = mood === "wicket" ? "wicket" : "win"; heat = 3;
      } else if ((left <= 18 || need <= 15) && (left <= 6 || e.kind === "wicket" || r >= 4 || endOfOver(ev, i))) {
        note(left <= 6 ? 6 : 2, `${who(card?.batting ?? "")} need ${runsText(need)} from ${left} ball${left === 1 ? "" : "s"}`);
        if (left <= 6 && (mood === "four" || mood === "six" || mood === "wicket")) heat = 3;
      }
    } else if (last && i === ev.length - 1 && match.result !== "in progress") {
      note(9, matchEnd(match, who));
      mood = mood === "wicket" ? "wicket" : "win"; heat = 3;
    } else if (last && !superOver) {
      const end = `${who(card?.batting ?? "")} finish on ${runs}/${wickets}`;
      note(9, end);
    }

    const kept = notes.sort((x, y) => y[0] - x[0]).slice(0, 2).map((n) => n[1]);
    const full = [text, ...kept].filter(Boolean).join(". ").replace(/\.\./g, ".").replace(/!\./g, "!");
    out.push({ text: full, mood, heat });
  });
  return out;
}

function endOfOver(ev: BallEvent[], i: number) {
  const n = ev[i + 1];
  return !n || n.inns !== ev[i].inns || n.ball.split(".")[0] !== ev[i].ball.split(".")[0];
}

function countLegal(ev: BallEvent[], from: number, to: number) {
  let n = 0;
  for (let k = from + 1; k <= to; k++) if (legal(ev[k])) n += 1;
  return n;
}

/** Each fielding side's keeper, as far as the match shows it: whoever made a
 * stumping, else the side's busiest catcher if they took 3+ (keepers take the most). */
function findKeepers(match: FullMatch) {
  const out = new Map<string, string>();
  const catches = new Map<string, Map<string, number>>();
  for (const e of match.commentary) {
    if (e.kind !== "wicket" || !e.fielder) continue;
    const side = cardFor(match, e.inns)?.bowling ?? "";
    if (e.wicket_kind === "stumped") out.set(side, e.fielder);
    if (e.wicket_kind === "caught") {
      const m = catches.get(side) ?? new Map<string, number>();
      m.set(e.fielder, (m.get(e.fielder) ?? 0) + 1);
      catches.set(side, m);
    }
  }
  for (const [side, m] of catches) {
    if (out.has(side)) continue;
    const [name, n] = [...m].sort((a, b) => b[1] - a[1])[0];
    if (n >= 3) out.set(side, name);
  }
  return out;
}


function matchEnd(match: FullMatch, who: (team: string) => string) {
  if (match.result === "draw") return "The match is drawn.";
  if (match.result === "tie") return "It's a tie!";
  if (!match.winner) return "";
  // margin reads "won by 5 wickets (9 balls left)" or "won by 12 runs".
  const margin = match.margin.replace(/^won /, "").trim();
  return `${who(match.winner)} win${margin ? ` ${margin}` : ""}!`;
}
