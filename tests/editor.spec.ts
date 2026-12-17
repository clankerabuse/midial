import { test, expect } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { seed, read } from "../src/music";
import { fromMidi } from "../src/midi";
const file = ".smoke-live/project.json";
const disk = () => read(readFileSync(file, "utf8"));
test.beforeEach(async ({ page }) => {
  writeFileSync(file, JSON.stringify(seed()));
  await page.goto("/");
  await expect(page.getByRole("tab").first()).toHaveText("Piano roll");
  await expect(page.getByRole("tab").first()).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByRole("tab")).toHaveCount(4);
  await expect(page.getByRole("tab", { name: "Split" })).toHaveCount(0);
  await expect(page.locator(".progress")).toHaveCount(0);
  const add = page.getByLabel("Widgets", { exact: true });
  await add.click();
  for (const name of ["Progression", "Inspector"])
    await page.getByRole("checkbox", { name, exact: true }).check();
  await add.click();
  await expect(page.getByText("Live files", { exact: true })).toBeVisible();
});
test("tab, audition, roll, undo and live files share notes", async ({
  page,
}) => {
  const view = (name: string) =>
    page.getByRole("tab", { name, exact: true }).click();
  await view("Fretboard");
  const fret = page.getByLabel("G3 fret", { exact: true });
  await fret.fill("7");
  await fret.press("Enter");
  await view("Piano roll");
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
  await note.scrollIntoViewIfNeeded();
  const r = (await note.boundingBox())!;
  await page.mouse.move(r.x + 35, r.y + 6);
  await page.mouse.down();
  await page.mouse.move(r.x + 35, r.y + 20);
  await page.mouse.up();
  await view("Fretboard");
  await expect(fret).toHaveValue("6");
  await page.getByLabel("Undo").click();
  await expect(fret).toHaveValue("7");
  await view("Piano roll");
  await expect(note).toBeVisible();
  await view("Fretboard");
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
  await page.getByLabel("Duplicate", { exact: true }).click();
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
  await page.getByRole("tab", { name: "Fretboard" }).click();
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
  await tab("Fretboard").click();
  await page.getByLabel("Collapse fretboard").click();
  await expect(page.locator(".neck")).toBeHidden();
  await page.getByLabel("Expand fretboard").click();
  await tab("Piano roll").click();
  await page.getByLabel("Collapse piano roll").click();
  await expect(page.locator(".scroll")).toBeHidden();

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
  await staff.scrollIntoViewIfNeeded();
  const r = (await staff.boundingBox())!;
  const firstBar = (await page
    .locator(".abcjs-staff-wrapper")
    .nth(1)
    .locator(".abcjs-bar")
    .first()
    .boundingBox())!;
  const startX = r.x + r.height * 1.5;
  await page.mouse.dblclick(
    startX + (firstBar.x - startX) / 8,
    r.y + r.height - 1,
  );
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
  await view("Fretboard");
  await expect(page.getByLabel("D3 fret", { exact: true })).toHaveValue("6");
  await view("Piano roll");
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
test("automatic GPT requests persist and receive replies", async ({ page }) => {
  const text = "Keep the bass " + Date.now();
  await page.getByRole("button", { name: "Chat" }).click();
  await page.getByLabel(/Automatic replies/).check();
  await page.getByLabel("Message for GPT").fill(text);
  await page.getByLabel("Message for GPT").press("Enter");
  await expect(page.getByText(text)).toBeVisible();
  const request = JSON.parse(
    readFileSync(".smoke-live/requests.json", "utf8"),
  ).at(-1);
  expect(request.eventId).toBe("c1");
  await expect(page.getByText("Try a pedal tone").last()).toBeVisible();
  expect(disk().tempo).toBe(90);
  await page.getByRole("tab", { name: "Piano roll" }).click();
  await page.evaluate(() => {
    const create = AudioContext.prototype.createOscillator;
    const played: number[] = [];
    Object.assign(window, { played });
    AudioContext.prototype.createOscillator = function () {
      const osc = create.call(this),
        start = osc.start.bind(osc);
      osc.start = (at) => {
        played.push(osc.frequency.value);
        start(at);
      };
      return osc;
    };
  });
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => (window as any).played[0]))
    .toBeCloseTo(440);
  expect(disk().events[0].notes.map((n) => n.pitch)).toEqual([43, 50, 61]);
  await expect(
    page.getByRole("button", { name: "Stop Preview" }),
  ).toBeVisible();
  expect(disk().tempo).toBe(90);
  await page.getByRole("button", { name: "Original", exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as any).played.some((hz: number) => Math.abs(hz - 98) < 0.1),
      ),
    )
    .toBe(true);
  await page.getByRole("button", { name: "Stop Original" }).click();
  await page.getByRole("button", { name: "Apply changes" }).click();
  await expect.poll(() => disk().tempo).toBe(103);
  await page.getByLabel("Undo").click();
  await expect.poll(() => disk().tempo).toBe(90);
  await page.reload();
  await page.getByRole("button", { name: "Chat" }).click();
  await expect(page.getByText(text)).toBeVisible();
  await expect(page.getByText("Try a pedal tone").last()).toBeVisible();
});
test("blank continuous MIDI timeline and optional tools", async ({ page }) => {
  await page.getByRole("button", { name: "New", exact: true }).click();
  await page.getByRole("button", { name: "Blank piano roll" }).click();
  await expect.poll(() => disk().events.length).toBe(1);
  await expect(page.locator(".grid .note")).toHaveCount(0);
  const menu = page.getByLabel("Widgets", { exact: true });
  await menu.click();
  for (const name of ["Inspector", "Progression", "Harmony", "Scale guide"])
    await page.getByRole("checkbox", { name, exact: true }).click();
  await menu.click();
  await page.getByLabel("Scale mode").selectOption("Dorian");
  await expect(page.locator(".scale-row.tonic").first()).toBeAttached();
  const r = (await page.locator(".grid").boundingBox())!;
  await page.mouse.dblclick(r.x + r.width * 0.55, r.y + 67 * 14 + 7);
  await expect.poll(() => disk().events[0].notes[0]?.offset).toBe(3840);
  await expect(page.locator(".harmony").first()).toContainText("C4");
  await page.getByRole("button", { name: "Seek bar 3" }).press("Enter");
  await expect(page.locator(".cursor")).toBeVisible();
  await page.getByLabel("Add a bar").click();
  await expect.poll(() => disk().events[0].duration).toBe(9600);
  await page.reload();
  await expect(page.locator(".progress")).toHaveCount(0);
  await expect(page.getByLabel("Scale mode")).toBeVisible();
});
test("track edits, widget layout and persistence", async ({ page }) => {
  const add = page.getByLabel("Widgets", { exact: true });
  await expect(page.locator("header .add-view")).toBeVisible();
  await expect(page.locator("header .transport")).toBeVisible();
  await expect(page.locator('[data-widget="Transport"]')).toHaveCount(0);
  await expect(page.locator(".studio .track-list")).toBeVisible();
  await page.getByRole("button", { name: "Duplicate track" }).click();
  await expect(page.getByLabel("Edit track 2")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByLabel("Track 2 name").fill("Lead");
  await page.getByLabel("Track 2 name").press("Enter");
  const first = page.locator('[data-widget="Track 1"]'),
    second = page.locator('[data-widget="Track 2"]');
  await expect(first.locator(".scroll")).toBeInViewport();
  await expect(second.locator(".scroll")).toBeInViewport();
  const original = first.getByRole("button", { name: "c1 C#4", exact: true });
  await expect(original).toBeInViewport();
  await original.press("ArrowUp");
  await expect(
    first.getByRole("button", { name: "c1 D4", exact: true }),
  ).toBeVisible();
  await expect(
    second.getByRole("button", { name: "c1 C#4", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Undo", { exact: true }).click();
  await expect(original).toBeVisible();
  await second.getByRole("tab", { name: "Fretboard" }).click();
  const fret = second.getByLabel("G3 fret", { exact: true });
  await fret.fill("7");
  await fret.press("Enter");
  await expect.poll(() => disk().events[0].notes.at(-1)?.pitch).toBe(62);
  await expect(
    first.getByRole("button", { name: "c1 C#4", exact: true }),
  ).toBeVisible();
  await first.getByRole("tab", { name: "Tablature" }).click();
  await expect(first.getByLabel("Slot 1 G3 fret")).toHaveValue("6");
  await expect(fret).toHaveValue("7");
  await first.getByRole("tab", { name: "Piano roll" }).click();
  await second.getByRole("tab", { name: "Piano roll" }).click();
  await page.getByLabel("Play", { exact: true }).click();
  await first.getByRole("button", { name: "c1 C#4", exact: true }).click();
  await expect(page.getByLabel("Pause", { exact: true })).toBeVisible();
  await page.getByLabel("Stop", { exact: true }).click();
  await first.getByTitle("Zoom in").click();
  await first.locator(".scroll").evaluate((el) => (el.scrollLeft = 230));
  await expect
    .poll(() => second.locator(".scroll").evaluate((el) => el.scrollLeft))
    .toBeCloseTo(230, 0);
  await page.getByLabel("Edit track 2").click();
  await second.getByRole("tab", { name: "Fretboard" }).click();
  await add.click();
  await page.getByRole("checkbox", { name: "Two columns" }).check();
  await add.click();
  await expect
    .poll(async () =>
      Math.abs(
        (await first.boundingBox())!.y - (await second.boundingBox())!.y,
      ),
    )
    .toBeLessThan(2);
  await page.getByLabel("Rename Inspector widget").fill("Band");
  await page.getByLabel("Rename Inspector widget").press("Enter");
  await page
    .getByLabel("Move Inspector")
    .dragTo(page.getByLabel("Move Progression"));
  await expect(page.locator("main > .board .tile").first()).toHaveAttribute(
    "data-widget",
    "Inspector",
  );
  const tile = page.locator('[data-widget="Inspector"]');
  const handle = page.getByLabel("Resize Inspector");
  await handle.scrollIntoViewIfNeeded();
  const before = (await tile.boundingBox())!;
  const rect = (await handle.boundingBox())!;
  await page.mouse.move(rect.x + 5, rect.y + 5);
  await page.mouse.down();
  await page.mouse.move(rect.x - 300, rect.y + 90, { steps: 5 });
  await page.mouse.up();
  await page.reload();
  await expect(page.getByLabel("Rename Inspector widget")).toHaveValue("Band");
  expect((await tile.boundingBox())!.width).toBeLessThan(before.width - 200);
  await expect(page.getByLabel("Track 2 name")).toHaveValue("Lead");
  await expect(second.getByRole("tab", { name: "Fretboard" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(first.locator(".scroll")).toBeVisible();
  await second.getByLabel("Collapse 2 · Lead panel").click();
  await expect(fret).toHaveCount(0);
  await second.getByLabel("Expand 2 · Lead panel").click();
  await expect(fret).toHaveValue("7");
});
test("manual ChatGPT handoff previews without network", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByLabel("Message for GPT").fill("Set tempo to 108");
  await page.getByText("Copy ChatGPT prompt", { exact: true }).click();
  await page.getByLabel("ChatGPT reply").fill(
    JSON.stringify({
      answer: "Change tempo to 108",
      proposal: { changes: { tempo: 108 } },
    }),
  );
  await page.getByText("Load reply", { exact: true }).click();
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  expect(disk().tempo).toBe(90);
  await page.getByRole("button", { name: "Apply changes" }).click();
  await expect.poll(() => disk().tempo).toBe(108);
});
test("drag a selection across views as one shape", async ({ page }) => {
  const view = (name: string) =>
    page.getByRole("tab", { name, exact: true }).click();
  const drag = async (x: number, y: number, a: number, b: number) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(a, b, { steps: 6 });
    await page.mouse.up();
  };
  const high = (await page
    .getByLabel("c1 C#4", { exact: true })
    .boundingBox())!;
  const mid = (await page.getByLabel("c1 D3", { exact: true }).boundingBox())!;
  await drag(high.x + 15, high.y - 6, mid.x + 70, mid.y + 15);
  await expect(page.locator(".note.chosen")).toHaveCount(2);
  await drag(high.x + 30, high.y + 6, high.x + 30, high.y - 8);
  const pitches = () => disk().events[0].notes.map((n) => n.pitch);
  await expect.poll(pitches).toEqual([43, 51, 62]);
  await view("Tablature");
  await expect(page.locator(".steps .picked")).toHaveCount(2);
  await view("Sheet music");
  await expect(page.locator(".abcjs-notehead.picked")).toHaveCount(2);
  await view("Fretboard");
  await expect(page.locator(".neck .picked")).toHaveCount(2);
  const a = (await page.locator(".neck .picked").first().boundingBox())!;
  await drag(a.x + a.width / 2, a.y + 8, a.x + a.width * 1.5, a.y + 8);
  await expect.poll(pitches).toEqual([43, 52, 63]);
  await page.getByLabel("Undo").click();
  await expect.poll(pitches).toEqual([43, 51, 62]);
});
test("box select and drag in tab, fretboard and sheet music", async ({
  page,
}) => {
  const view = (name: string) =>
    page.getByRole("tab", { name, exact: true }).click();
  const drag = async (x: number, y: number, a: number, b: number) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(a, b, { steps: 5 });
    await page.mouse.up();
  };
  await view("Tablature");
  const tab = async (s: string, t = 0) =>
    (await page
      .getByLabel("Slot 1 " + (t ? "tick " + t + " " : "") + s + " fret", {
        exact: true,
      })
      .boundingBox())!;
  const a = await tab("G3"),
    b = await tab("A2"),
    empty = await tab("B3", 240);
  await drag(empty.x + 10, empty.y + 8, b.x + 12, b.y + 8);
  await expect(page.locator(".steps .picked")).toHaveCount(2);
  await drag(a.x + 10, a.y + 8, empty.x + 10, a.y + 8);
  await expect(
    page.getByText(/overlapping notes on the same string/),
  ).toBeVisible();
  const dest = await tab("B3");
  await drag(a.x + 10, a.y + 8, dest.x + 10, dest.y + 8);
  await expect
    .poll(() => disk().events[0].notes.map((n) => n.pitch))
    .toEqual([43, 55, 65]);
  await page.getByLabel("Undo").click();
  await view("Fretboard");
  const cell = async (s: number, f: number) =>
    (await page
      .locator('.neck [data-string="' + s + '"][data-fret="' + f + '"]')
      .boundingBox())!;
  const from = await cell(4, 7),
    to = await cell(1, 5);
  await drag(from.x + 8, from.y + 8, to.x + 8, to.y + 8);
  await expect(page.locator(".neck .picked")).toHaveCount(2);
  await view("Sheet music");
  const heads = page.locator(".abcjs-note").first().locator(".abcjs-notehead");
  await expect(heads).toHaveCount(3);
  const boxes = await heads.evaluateAll((els) =>
    els
      .map((el) => el.getBoundingClientRect().toJSON())
      .sort((a, b) => a.y - b.y),
  );
  const [h, m] = boxes;
  await drag(h.x - 5, h.y - 6, m.x + m.width + 5, m.y + m.height / 2);
  await expect(page.locator(".abcjs-notehead.picked")).toHaveCount(2);
  await drag(
    h.x + h.width / 2,
    h.y + h.height / 2,
    h.x + h.width / 2,
    h.y - 10,
  );
  await expect.poll(() => disk().events[0].notes[2].pitch).toBeGreaterThan(61);
  const pitches = disk().events[0].notes.map((n) => n.pitch);
  expect(pitches[2] - pitches[1]).toBe(11);
  expect(pitches[0]).toBe(43);
});
