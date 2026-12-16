import { test, expect } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { seed, read } from "../src/music";
import { fromMidi } from "../src/midi";
const file = ".smoke-live/project.json";
const disk = () => read(readFileSync(file, "utf8"));
test.beforeEach(async ({ page }) => {
  writeFileSync(file, JSON.stringify(seed()));
  await page.goto("/");
  await expect(page.getByText("Live files", { exact: true })).toBeVisible();
});
test("tab, audition, roll, undo and live files share notes", async ({
  page,
}) => {
  const fret = page.getByLabel("G3 fret", { exact: true });
  await fret.fill("7");
  await fret.press("Enter");
  const note = page.getByRole("button", { name: "c1 D4", exact: true });
  await expect(note).toBeVisible();
  await expect.poll(() => disk().events[0].notes.at(-1)?.pitch).toBe(62);
  await expect
    .poll(
      () =>
        fromMidi(readFileSync(".smoke-live/project.mid")).events[0].notes.at(-1)
          ?.pitch,
    )
    .toBe(62);
  await page.evaluate(() => {
    const create = AudioContext.prototype.createOscillator;
    const hz: number[] = [];
    Object.assign(window, { hz });
    AudioContext.prototype.createOscillator = function () {
      const o = create.call(this);
      const fn = o.start.bind(o);
      o.start = (t) => {
        hz.push(o.frequency.value);
        fn(t);
      };
      return o;
    };
  });
  await page.getByLabel("Audition chord").click();
  await expect
    .poll(() => page.evaluate(() => (window as any).hz))
    .toHaveLength(3);
  expect((await page.evaluate(() => (window as any).hz))[2]).toBeCloseTo(
    293.665,
    1,
  );
  await page.getByLabel("Stop", { exact: true }).click();
  const r = (await note.boundingBox())!;
  await page.mouse.move(r.x + 35, r.y + 6);
  await page.mouse.down();
  await page.mouse.move(r.x + 35, r.y + 20);
  await page.mouse.up();
  await expect(fret).toHaveValue("6");
  await page.getByLabel("Undo").click();
  await expect(fret).toHaveValue("7");
  await expect(note).toBeVisible();
  await expect(page.getByText("Live files", { exact: true })).toBeVisible();
  const q = disk();
  q.events[0].notes.at(-1)!.pitch = 63;
  q.events[0].notes.at(-1)!.fret = 8;
  writeFileSync(file, JSON.stringify(q));
  await expect(fret).toHaveValue("8");
  await page.getByLabel("Undo").click();
  await expect.poll(() => disk().events[0].notes.at(-1)?.pitch).toBe(62);
});
test("invalid file and competing edits preserve the draft", async ({
  page,
}) => {
  writeFileSync(file, "{");
  await expect(page.getByText("Sync paused")).toBeVisible();
  const input = page.getByLabel("Tempo", { exact: true });
  await input.fill("123");
  await input.press("Enter");
  expect(readFileSync(file, "utf8")).toBe("{");
  writeFileSync(file, JSON.stringify({ ...seed(), tempo: 111 }));
  await expect(page.getByText("Keep browser")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Keep browser")).toBeVisible();
  await expect(input).toHaveValue("123");
  await page.getByText("Use file").click();
  await expect(input).toHaveValue("111");
  await page.getByLabel("Undo").click();
  await expect.poll(() => disk().tempo).toBe(123);
});
test("a harness follows selection, edits one event and gets a stale revision rejection", async ({
  page,
}) => {
  const session = () =>
    JSON.parse(readFileSync(".smoke-live/session.json", "utf8"));
  await page.locator(".pick").nth(1).click();
  await expect.poll(() => session().selectedEventId).toBe("c2");
  const base = session().revision,
    id = crypto.randomUUID();
  const send = (key: string) =>
    writeFileSync(
      ".smoke-live/edit.json",
      JSON.stringify({
        id: key,
        base,
        events: { c2: { label: "New harmony", velocity: 88 } },
      }),
    );
  send(id);
  await expect.poll(() => session().lastEdit?.id).toBe(id);
  expect(session().lastEdit.accepted).toBe(true);
  await expect(page.locator(".pick").nth(1)).toContainText("New harmony");
  expect(disk().events[1].velocity).toBe(88);
  const tempo = page.getByLabel("Tempo", { exact: true });
  await tempo.fill("101");
  await tempo.press("Enter");
  await expect.poll(() => disk().tempo).toBe(101);
  send(id + "-stale");
  await expect.poll(() => session().lastEdit?.id).toBe(id + "-stale");
  expect(session().lastEdit.error).toContain("Stale");
  expect(disk().tempo).toBe(101);
});
test("MIDI preview, fills, moving and duplicating chords", async ({ page }) => {
  await page.locator(".pick").nth(1).click();
  await page.getByLabel("Chord settings").click();
  await page.getByLabel("Fill after").selectOption("split");
  await page.getByLabel("Close", { exact: true }).click();
  await expect(page.locator(".pick")).toHaveCount(9);
  await page.getByLabel("Move left").click();
  await expect.poll(() => disk().events[1].role).toBe("fill");
  await page.getByLabel("Duplicate").click();
  await expect(page.locator(".pick")).toHaveCount(11);
  await page.getByLabel("Delete chord").click();
  await expect(page.locator(".pick")).toHaveCount(9);
  await page.getByText("Import", { exact: true }).click();
  await page.getByLabel("Import file").setInputFiles(".smoke-live/project.mid");
  await page.getByText("Replace current project").click({ timeout: 5000 });
  await expect(page.getByLabel("Project title")).toHaveValue("project.mid");
  await expect.poll(() => disk().title).toBe("project.mid");
});

test("previews each pitch before committing, with optional chord and persistent sounds", async ({
  page,
}) => {
  await page.evaluate(() => {
    const start = OscillatorNode.prototype.start;
    const tones: { pitch: number; type: string }[] = [];
    Object.assign(window, { tones });
    OscillatorNode.prototype.start = function (t) {
      tones.push({
        pitch: Math.round(69 + 12 * Math.log2(this.frequency.value / 440)),
        type: this.type,
      });
      start.call(this, t);
    };
  });
  const pitches = () =>
    page.evaluate(() =>
      (window as any).tones.splice(0).map((o: { pitch: number }) => o.pitch),
    );
  const note = page.getByRole("button", { name: "c1 C#4", exact: true });
  await note.click();
  expect(await pitches()).toEqual([61]);
  const r = (await note.boundingBox())!;
  const x = r.x + 30,
    y = r.y + 6;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 6, y - 14, { steps: 4 });
  await page.mouse.move(x + 8, y - 28, { steps: 4 });
  expect(await pitches()).toEqual([61, 62, 63]);
  expect(disk().events[0].notes[2].pitch).toBe(61);
  await page.mouse.up();
  await expect.poll(() => disk().events[0].notes[2].pitch).toBe(63);
  const full = page.getByLabel("Preview full chord");
  await full.check();
  await page.mouse.move(x, y - 28);
  await page.mouse.down();
  await page.mouse.move(x, y - 14);
  expect(await pitches()).toEqual([43, 50, 63, 43, 50, 62]);
  await page.mouse.up();
  await expect.poll(() => disk().events[0].notes[2].pitch).toBe(62);
  const sound = page.getByLabel("Sound", { exact: true });
  for (const label of (await sound.locator("option").allTextContents()).slice(
    1,
  )) {
    await sound.selectOption({ label });
    expect((await pitches()).length).toBeGreaterThanOrEqual(3);
  }
  await sound.selectOption("Nylon guitar");
  expect(await pitches()).toHaveLength(12);
  await page.reload();
  await expect(full).toBeChecked();
  await expect(sound).toHaveValue("Nylon guitar");
  await full.uncheck();
  await page.getByLabel("G3 fret", { exact: true }).fill("6");
  await page.getByLabel("G3 fret", { exact: true }).press("Enter");
  await expect.poll(() => disk().events[0].notes.at(-1)?.pitch).toBe(61);
});
test("dragging a slot moves its fill and undo restores the timeline", async ({
  page,
}) => {
  const cards = page.locator(".pick");
  await cards.nth(1).click();
  await page.getByLabel("Chord settings").click();
  await page.getByLabel("Fill after").selectOption("split");
  await page.getByLabel("Close", { exact: true }).click();
  await cards.nth(1).dragTo(cards.nth(4));
  await expect
    .poll(() =>
      disk()
        .events.slice(0, 5)
        .map((v) => v.id),
    )
    .toEqual(["c1", "c4", "c5", "c2", "c3"]);
  await expect(page.locator(".card.selected")).toContainText("Dmaj7");
  await cards.nth(3).dragTo(cards.first());
  await expect.poll(() => disk().events[1].id).toBe("c3");
  await page.getByLabel("Undo").click();
  await expect.poll(() => disk().events[4].start).toBe(7200);
});
test("collapse panels and edit across reader views", async ({ page }) => {
  const tab = (name: string) => page.getByRole("tab", { name, exact: true });
  await page.getByLabel("Collapse fretboard").click();
  await expect(page.locator(".neck")).toBeHidden();
  await page.getByLabel("Collapse piano roll").click();
  await expect(page.locator(".scroll")).toBeHidden();
  await page.getByLabel("Expand fretboard").click();
  await page.getByLabel("Expand piano roll").click();
  await expect(page.locator(".scroll")).toBeVisible();
  await tab("Sheet music").click();
  await expect(page.locator(".paper svg")).toBeVisible();
  await page.locator(".abcjs-note").nth(1).click();
  await expect(page.locator(".card.selected")).toContainText("Dmaj7");
  await tab("Tablature").click();
  const input = page.getByLabel("Slot 1 G3 fret");
  await input.fill("7");
  await input.press("Enter");
  await tab("Piano roll").click();
  await expect(
    page.getByRole("button", { name: "c1 D4", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Undo").click();
  await tab("Fretboard").click();
  await expect(page.getByLabel("G3 fret", { exact: true })).toHaveValue("6");
});
test("staff entry, dragging, deletion and undo update the same notes", async ({
  page,
}) => {
  const view = (name: string) =>
    page.getByRole("tab", { name, exact: true }).click();
  await view("Sheet music");
  const staff = page.locator(".abcjs-staff").nth(1);
  const r = (await staff.boundingBox())!;
  await page.mouse.dblclick(r.x + 80, r.y + r.height - 1);
  await expect.poll(() => disk().events[5].notes[0]?.pitch).toBe(52);
  const head = page.locator(".abcjs-notehead.picked").first();
  const box = (await head.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    box.x + box.width / 2,
    box.y + box.height / 2 - r.height / 4,
    { steps: 5 },
  );
  await page.mouse.up();
  await expect.poll(() => disk().events[5].notes[0]?.pitch).toBe(55);
  await page.keyboard.press("ArrowUp");
  await expect.poll(() => disk().events[5].notes[0]?.pitch).toBe(56);
  await view("Tablature");
  await expect(page.getByLabel("Slot 5 tick 240 D3 fret")).toHaveValue("6");
  await view("Split");
  await expect(page.getByLabel("D3 fret", { exact: true })).toHaveValue("6");
  await expect(
    page.getByRole("button", { name: "c6 G#3", exact: true }),
  ).toBeVisible();
  await view("Sheet music");
  await page.locator(".abcjs-note").last().locator(".abcjs-notehead").click();
  await page.keyboard.press("Delete");
  await expect.poll(() => disk().events[5].notes.length).toBe(0);
  await page.getByLabel("Undo").click();
  await expect.poll(() => disk().events[5].notes[0]?.pitch).toBe(56);
});
test("piano keyboard plays only the clicked pitch without editing", async ({
  page,
}) => {
  await page.getByLabel("Preview full chord").check();
  await page.evaluate(() => {
    const tones: number[] = [];
    Object.assign(window, { tones });
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (t) {
      tones.push(Math.round(69 + 12 * Math.log2(this.frequency.value / 440)));
      start.call(this, t);
    };
  });
  for (const pitch of ["C4", "C#4"])
    await page
      .getByRole("button", { name: "Preview " + pitch, exact: true })
      .click();
  expect(await page.evaluate(() => (window as any).tones)).toEqual([60, 61]);
  expect(disk()).toEqual(seed());
  await expect(page.getByLabel("Play", { exact: true })).toBeVisible();
});
test("dragging a chord tone between staff rows preserves the other voices", async ({
  page,
}) => {
  await page.getByRole("tab", { name: "Sheet music" }).click();
  const first = page
    .locator(".abcjs-note")
    .first()
    .locator(".abcjs-notehead")
    .last();
  const box = (await first.boundingBox())!;
  const row = page.locator(".abcjs-staff");
  const a = (await row.first().boundingBox())!,
    b = (await row.last().boundingBox())!;
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(b.x + 65, y + b.y - a.y, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => disk().events[5].notes[0]?.pitch).toBe(61);
  expect(disk().events[0].notes.map((n) => n.pitch)).toEqual([43, 50]);
  await expect(page.getByLabel("Delete note")).toBeEnabled();
  await page.getByLabel("Delete note").click();
  await expect.poll(() => disk().events[5].notes.length).toBe(0);
});
test("write a riff and ringing bass, then edit individual attacks in staff and roll", async ({
  page,
}) => {
  const view = (name: string) =>
    page.getByRole("tab", { name, exact: true }).click();
  await view("Tablature");
  await page.getByLabel("Slot 5 D2 fret").click();
  for (const f of ["0", "2", "3", "5"]) {
    await page.keyboard.type(f);
    await page.keyboard.press("Enter");
  }
  const notes = () => disk().events[5].notes;
  await expect
    .poll(() =>
      notes().map((n) => [n.string, n.offset ?? 0, n.length, n.pitch]),
    )
    .toEqual([
      [0, 0, 240, 38],
      [0, 240, 240, 40],
      [0, 480, 240, 41],
      [0, 720, 240, 43],
    ]);
  await page.getByLabel("Let ring").check();
  await page.getByLabel("Slot 5 A2 fret").fill("0");
  await page.keyboard.press("Enter");
  await page.getByLabel("Slot 5 tick 240 D3 fret").fill("2");
  await page.keyboard.press("Enter");
  await expect.poll(() => notes().length).toBe(6);
  await view("Sheet music");
  await expect(page.locator(".abcjs-note")).toHaveCount(9);
  await page
    .locator(".abcjs-note")
    .nth(5)
    .locator(".abcjs-notehead")
    .first()
    .click();
  await page.keyboard.press("ArrowUp");
  await expect.poll(() => notes()[1].pitch).toBe(41);
  await view("Piano roll");
  await page.getByRole("button", { name: "c6 G2", exact: true }).click();
  await page.keyboard.press("ArrowUp");
  await expect.poll(() => notes()[3].pitch).toBe(44);
  await view("Tablature");
  await page.getByLabel("Tab grid").selectOption("4");
  await expect(page.getByLabel("Slot 5 tick 240 D2 fret")).toHaveValue("3");
  await expect(page.getByLabel("Slot 5 tick 720 D2 fret")).toHaveValue("6");
  await page.getByLabel("Slot 5 tick 480 D2 fret").fill("x");
  await page.keyboard.press("Enter");
  await expect
    .poll(() =>
      notes()
        .filter((n) => n.string === 0)
        .map((n) => n.offset ?? 0),
    )
    .toEqual([0, 240, 720]);
  await page.getByLabel("Undo").click();
  await expect.poll(() => notes().length).toBe(6);
});
test("32nd notes stay separate in sheet music and tab undo", async ({
  page,
}) => {
  await page.getByRole("tab", { name: "Tablature" }).click();
  await page.getByLabel("Tab grid").selectOption("32");
  await page.getByLabel("Slot 5 D2 fret").click();
  for (const f of ["0", "2", "0"]) {
    await page.keyboard.type(f);
    await page.keyboard.press("Enter");
  }
  await page.keyboard.press("Control+z");
  await expect.poll(() => disk().events[5].notes.length).toBe(2);
  await page.keyboard.press("Control+y");
  await expect.poll(() => disk().events[5].notes.length).toBe(3);
  await page.getByRole("tab", { name: "Sheet music" }).click();
  await expect(page.locator(".abcjs-note")).toHaveCount(7);
  await page
    .locator(".abcjs-note")
    .nth(5)
    .locator(".abcjs-notehead")
    .first()
    .click();
  await page.keyboard.press("Delete");
  await expect
    .poll(() => disk().events[5].notes.map((n) => n.offset ?? 0))
    .toEqual([0, 120]);
});
