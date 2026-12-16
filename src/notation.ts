import {
  active,
  analyze,
  bar,
  duration,
  pc,
  type Note,
  type Project,
} from "./music";

function written(pitch: number) {
  const octave = Math.floor(pitch / 12) - 4;
  return pc(pitch)[0] + (octave < 0 ? "," : "'").repeat(Math.abs(octave));
}

// A page is a projection of the original notes. Only display times are rounded.
export function notation(p: Project, page: number, size: number) {
  const unit = p.ppq / 8,
    meter = bar(p) / unit,
    first = page * size * meter;
  const slots = active(p);
  const toCell = (tick: number) => Math.round(tick / unit);
  const cells = Array.from({ length: size * meter }, () => ({
    notes: new Map<number, Note[]>(),
    id: "",
    label: "",
  }));
  let end = 0;
  slots.forEach((c) => {
    const start = toCell(c.start),
      stop = toCell(c.start + duration(p, p.events.indexOf(c)));
    end = Math.max(end, stop);
    for (
      let j = Math.max(start, first);
      j < Math.min(stop, first + cells.length);
      j++
    ) {
      const cell = cells[j - first];
      cell.id = c.id;
      if (j === start && (c.notes.length || c.label)) {
        cell.label = (c.label || analyze(c).label)
          .replace(/[^a-zA-Z0-9#()+/ .-]/g, "")
          .slice(0, 36);
      }
    }
    for (const n of c.notes) {
      const at = c.start + (n.offset ?? 0),
        a = toCell(at),
        b = Math.max(a + 1, n.length ? toCell(at + n.length) : stop);
      end = Math.max(end, b);
      for (
        let j = Math.max(first, a);
        j < Math.min(first + cells.length, b);
        j++
      ) {
        const cell = cells[j - first];
        cell.notes.set(n.pitch, [...(cell.notes.get(n.pitch) ?? []), n]);
        if (!cell.id) cell.id = c.id;
      }
    }
  });
  let abc =
    "X:1\nM:" + p.timeSignature.join("/") + "\nL:1/16\nK:C clef=treble-8\n";
  const ranges: {
    start: number;
    end: number;
    id: string;
    tick: number;
    heads: Note[][];
  }[] = [];
  const count = Math.min(size, Math.max(1, Math.ceil((end - first) / meter)));
  for (let m = 0; m < count; m++) {
    const accidentals = new Map<string, boolean>();
    const limit = (m + 1) * meter;
    for (let i = m * meter; i < limit;) {
      const cell = cells[i],
        keys = [...cell.notes.keys()].sort((a, b) => a - b);
      let next = i + 1;
      while (
        next < limit &&
        cells[next].id === cell.id &&
        cells[next].notes.size === keys.length &&
        keys.every((k) => {
          const a = cell.notes.get(k)!,
            b = cells[next].notes.get(k);
          return a.length === b?.length && a.every((n, j) => b[j] === n);
        })
      )
        next++;
      const len = [32, 24, 16, 12, 8, 6, 4, 3, 2, 1].find(
        (n) => n <= next - i,
      )!;
      // ABC uses sixteenth-note units. Half a unit is a thirty-second.
      const writtenLength = len % 2 ? len + "/2" : String(len / 2);
      const start = abc.length;
      if (cell.label) abc += '"' + "^" + cell.label + '"';
      const notes = keys.map((k) => {
        const letter = written(k),
          sharp = pc(k).includes("#");
        const sign = sharp ? "^" : accidentals.get(letter) ? "=" : "";
        accidentals.set(letter, sharp);
        return (
          sign +
          letter +
          (cells[i + len]?.notes.get(k)?.[0] === cell.notes.get(k)![0]
            ? "-"
            : "")
        );
      });
      if (notes.length === 0) abc += "z" + writtenLength;
      else if (notes.length === 1)
        abc +=
          notes[0].replace("-", "") +
          writtenLength +
          (notes[0].endsWith("-") ? "-" : "");
      else abc += "[" + notes.join("") + "]" + writtenLength;
      ranges.push({
        start,
        end: abc.length,
        heads: keys.map((k) => cell.notes.get(k)!),
        id: cell.id,
        tick: (first + i) * unit,
      });
      abc += " ";
      i += len;
    }
    abc += "|" + ((m + 1) % 4 === 0 ? "\n" : " ");
  }
  return {
    abc,
    ranges,
    count,
    pages: Math.max(1, Math.ceil(end / meter / size)),
  };
}
