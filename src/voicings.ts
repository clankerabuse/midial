import { ergo, tab, type Chord, type Note, type Project } from "./music";

// Six strings bound exact search to at most 720 complete permutations.
export function alternatives(p: Project, c: Chord, prev?: Chord) {
  const shapes: { notes: Note[]; tab: string; score: number }[] = [];
  if (!c.notes.length || c.notes.length > 6) return shapes;
  const before = tab(prev ?? c);
  const existing = tab(c).join();
  const notes: Note[] = [];
  function visit(mask: number) {
    const n = c.notes[notes.length];
    if (!n) {
      const candidate = { ...c, notes };
      const e = ergo(candidate, p),
        frets = tab(candidate);
      if (
        e.warnings.includes("Wide stretch") ||
        e.fingers > 4 ||
        frets.join() === existing
      )
        return;
      const text = frets.map((f) => f ?? "x").join(" · ");
      if (shapes.some((s) => s.tab === text)) return;
      const travel = frets.reduce<number>(
        (v, f, i) =>
          v +
          (f === null
            ? 0
            : before[i] === f
              ? -4
              : Math.abs(f - (before[i] ?? 0))),
        0,
      );
      shapes.push({
        notes: [...notes],
        tab: text,
        score: travel + e.fingers * 3 + e.warnings.length * 2 + e.span,
      });
      return;
    }
    for (let s = 0; s < 6; s++) {
      const fret = n.pitch - p.tuning[s];
      if (
        mask & (1 << s) ||
        fret < 0 ||
        fret > p.frets ||
        (n.locked && n.string !== s)
      )
        continue;
      notes.push({ ...n, string: s, fret });
      const positive = notes.map((v) => v.fret!).filter(Boolean);
      const span = Math.max(...positive) - Math.min(...positive);
      if (
        span <= p.maxSpan ||
        (span === 4 && p.stretch && positive.length <= 2)
      )
        visit(mask | (1 << s));
      notes.pop();
    }
  }
  visit(0);
  return shapes
    .sort((a, b) => a.score - b.score || a.tab.localeCompare(b.tab))
    .slice(0, 5);
}
