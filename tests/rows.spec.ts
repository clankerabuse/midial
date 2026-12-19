import { test, expect } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import {
  newSession,
  channel,
  createClip,
  validate,
  visibleViews,
} from "../src/session";
const fretboardEnabled = visibleViews.includes("Fretboard");
const file = ".smoke-live/project.json";
test.beforeEach(async ({ page }) => {
  const song = newSession();
  const keys = song.channels[0];
  keys.name = "Keys";
  const k = createClip(keys, 0, 7680);
  k.name = "Keep time";
  k.notes = Array.from({ length: 8 }, (_, i) => ({
    pitch: 60 + i,
    offset: 960 * i,
    length: 960,
  }));
  const g = channel(1);
  song.channels.push(g);
  g.name = "Guitar";
  g.view = "Fretboard";
  g.sound = "Nylon guitar";
  const first = createClip(g, 0, 1920);
  first.name = "First";
  first.notes = [
    { pitch: 43, string: 0, fret: 5, length: 480 },
    { pitch: 45, string: 0, fret: 7, offset: 480, length: 960 },
  ];
  const next = createClip(g, 3840, 1920);
  next.name = "Third bar";
  next.notes = [{ pitch: 52, string: 0, fret: 14, length: 1440 }];
  writeFileSync(file, JSON.stringify(validate(song)));
  await page.goto("/");
  await expect(page.getByText("Live files", { exact: true })).toBeVisible();
  await expect(page.getByLabel("View for Guitar")).toHaveValue(
    fretboardEnabled ? "Fretboard" : "Piano roll",
  );
});

if (!fretboardEnabled) {
  test("saved fretboard preferences open in piano roll without rewriting the project", async ({
    page,
  }) => {
    const before = readFileSync(file, "utf8");
    await expect(
      page.locator('option[value="Fretboard"],.neck,.fret-tools'),
    ).toHaveCount(0);
    const guitar = page.locator('[data-channel-index="1"]');
    await expect(guitar.locator(".grid")).toHaveCount(2);
    await expect(guitar.locator(".grid .note")).toHaveCount(3);
    expect(readFileSync(file, "utf8")).toBe(before);
    const picker = page.getByLabel("View for Guitar");
    await expect(picker.locator("option")).toHaveText([
      "Piano roll",
      "Tablature",
      "Sheet music",
      "Note list",
    ]);
    await picker.selectOption("Tablature");
    await expect(guitar.locator(".steps").first()).toBeVisible();
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(picker).toHaveValue("Piano roll");
    await expect(page.locator(".neck")).toHaveCount(0);
    await expect
      .poll(() => JSON.parse(readFileSync(file, "utf8")))
      .toEqual(JSON.parse(before));
  });
  test("the fallback roll follows playback, gaps and the next clip", async ({
    page,
  }) => {
    const guitar = page.locator('[data-channel-index="1"]');
    const sounding = guitar.locator(".note[data-sounding]");
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect(sounding).toHaveCount(1);
    await expect(sounding).toHaveText("A2");
    await page
      .getByRole("button", { name: "Go to bar 3", exact: true })
      .press("Enter");
    await expect(sounding).toHaveText("E3");
    await page
      .getByRole("button", { name: "Go to bar 2", exact: true })
      .press("Enter");
    await expect(sounding).toHaveCount(0);
    await expect(
      page.locator('[data-channel-index="0"] .note[data-sounding]'),
    ).toHaveCount(1);
    await expect(page.locator("[data-playhead]")).toHaveCount(1);
  });
}
test("a channel's dimensions and fold state persist independently of musical undo", async ({
  page,
}) => {
  const keys = page.locator('[data-channel-index="0"] .channel-head'),
    guitar = page.locator('[data-channel-index="1"] .channel-head');
  const before = (await keys.boundingBox())!,
    other = (await guitar.boundingBox())!;
  const body = readFileSync(file, "utf8");
  for (const [axis, x, y] of [
    ["width", 90, 0],
    ["height", 0, 68],
  ] as const) {
    const grip = page.getByRole("button", {
      name: axis === "width" ? "Resize channel headers" : "Resize Keys height",
      exact: true,
    });
    const r = (await grip.boundingBox())!;
    const a = r.x + r.width / 2,
      b = r.y + r.height / 2;
    await page.mouse.move(a, b);
    await page.mouse.down();
    await page.mouse.move(a + x, b + y, { steps: 6 });
    await page.mouse.up();
  }
  await expect
    .poll(async () => Math.round((await keys.boundingBox())!.width))
    .toBe(Math.round(before.width) + 90);
  expect(Math.round((await keys.boundingBox())!.height)).toBe(
    Math.round(before.height) + 68,
  );
  expect((await guitar.boundingBox())!.width).toBe(other.width + 90);
  expect((await guitar.boundingBox())!.height).toBe(other.height);
  await page.getByLabel("Collapse Guitar", { exact: true }).click();
  await page.reload();
  await expect(page.getByLabel("Expand Guitar", { exact: true })).toBeVisible();
  await expect
    .poll(async () => Math.round((await keys.boundingBox())!.width))
    .toBe(Math.round(before.width) + 90);
  await page.getByLabel("Resize Keys height").dblclick();
  await expect
    .poll(async () => Math.round((await keys.boundingBox())!.height))
    .toBe(Math.round(before.height));
  expect(readFileSync(file, "utf8")).toBe(body);
});
test("zoomed piano rolls scroll to the playback position and stay editable", async ({
  page,
}) => {
  const keys = page.locator('[data-channel-index="0"]');
  const guitar = page.locator('[data-channel-index="1"]');
  const clock = page.locator("[data-playhead]");
  await expect(clock).toHaveCount(1);
  await expect(
    page.locator(".cursor,.fret-playhead,.fret-clock,.ruler,.inline-editor"),
  ).toHaveCount(0);
  const x = async (el: import("@playwright/test").Locator) =>
    (await el.boundingBox())!.x;
  const start = page.getByRole("button", { name: "Go to bar 3", exact: true });
  const pitch = keys.locator(".grid .note").nth(4);
  const guitarRegion = guitar.locator(".clip-body").last();
  const aligned = async () => {
    const at = await x(start);
    expect(Math.abs((await x(pitch)) - at)).toBeLessThan(1);
    expect(Math.abs((await x(guitarRegion)) - at)).toBeLessThan(1);
    expect(
      Math.abs((await x(guitar.locator(".phrase").last())) - at),
    ).toBeLessThan(1);
  };
  await aligned();
  const width = (await pitch.boundingBox())!.width;
  await page.getByTitle("Zoom timeline in").click();
  await aligned();
  expect((await pitch.boundingBox())!.width).toBeGreaterThan(width * 1.9);
  await start.press("Enter");
  await page.getByTitle("Zoom timeline in").click();
  await expect
    .poll(() =>
      page.locator(".timeline-scroll").evaluate((el) => el.scrollLeft),
    )
    .toBeGreaterThan(0);
  await aligned();
  expect(Math.abs((await x(clock)) - (await x(guitarRegion)))).toBeLessThan(1);
  await expect(clock).toBeInViewport();
  await expect(page.getByLabel("View for Guitar")).toHaveValue(
    fretboardEnabled ? "Fretboard" : "Piano roll",
  );
});
test("the keys and guitar template uses piano roll and tablature on the shared ruler", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole("button", { name: "New", exact: true }).click();
  await expect(page.getByRole("dialog")).not.toContainText(/fretboard/i);
  await page.getByRole("button", { name: /Keys & Guitar ·/ }).click();
  await expect(page.getByLabel("View for Guitar")).toHaveValue("Tablature");
  const tabs = page.locator('[data-channel-index="1"] .steps').first();
  await expect(tabs).toBeInViewport();
  await page
    .getByRole("button", { name: "Go to bar 4", exact: true })
    .press("Enter");
  await expect(tabs.locator('.now [data-string="0"]')).toHaveValue("2");
  await expect(
    page.locator(".grid .note[data-sounding]").first(),
  ).toBeVisible();
});
test("editing an adjacent clip and zooming it keeps the whole arrangement aligned", async ({
  page,
}) => {
  await page.getByRole("button", { name: "New", exact: true }).click();
  await page.getByRole("button", { name: /Keys & Guitar ·/ }).click();
  const score = () => JSON.parse(readFileSync(file, "utf8"));
  await expect.poll(() => score().title).toBe("Keys & Guitar");
  const [one, two] = score().channels[0].clips;
  const keys = page.locator('[data-channel-index="0"]');
  const guitar = page.locator('[data-channel-index="1"]');
  const body = keys.locator('[data-editor-body="' + two.id + '"]');
  const second = keys.locator(".phrase").nth(1);
  await expect(keys.locator(".grid")).toHaveCount(2);
  await expect(keys.locator(".phrase svg")).toHaveCount(0);
  const a = (await second.boundingBox())!,
    b = (await body.boundingBox())!;
  expect(b.x).toBe(a.x);
  expect(b.width).toBe(a.width);
  expect(b.y).toBe(a.y + a.height);
  const n = body.locator(".note").first();
  await n.click();
  await n.press("ArrowUp");
  await expect
    .poll(() => score().channels[0].clips[1].notes[0].pitch)
    .toBe(two.notes[0].pitch + 1);
  expect(score().channels[0].clips[0]).toEqual(one);
  await expect(keys.getByLabel("Clip name")).toHaveValue(two.name);
  await second.dblclick();
  const fifth = page.getByRole("button", { name: "Go to bar 5", exact: true });
  const header = keys.locator(".channel-head");
  const edge = async () => {
    const r = (await header.boundingBox())!;
    return r.x + r.width;
  };
  await expect
    .poll(async () => Math.abs((await fifth.boundingBox())!.x - (await edge())))
    .toBeLessThan(1);
  const g = guitar.locator(".phrase").nth(1);
  await expect
    .poll(async () => (await g.boundingBox())!.width)
    .toBeCloseTo(a.width * 2, 0);
  expect(
    Math.abs((await g.boundingBox())!.x - (await body.boundingBox())!.x),
  ).toBeLessThan(1);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(() => score().channels[0].clips[1]).toEqual(two);
});

// Retain the neck regression cases for when the view is enabled again.
if (fretboardEnabled) {
  test("inline editors follow the same clock, silence, next clip and high fret page", async ({
    page,
  }) => {
    const keys = page.locator('[data-channel-index="0"]'),
      guitar = page.locator('[data-channel-index="1"]');
    const low = guitar.getByLabel("D2 fret", { exact: true });
    await expect(keys.locator(".grid")).toBeAttached();
    await expect(low).toBeInViewport();
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect(page.locator("[data-playhead]")).toHaveCount(1);
    await expect(guitar.locator(".fret-cell[data-sounding]")).toHaveCount(1);
    await expect(low).toHaveValue("7");
    await expect(
      guitar.locator(".neck").first().locator('[data-sounding][data-fret="7"]'),
    ).toBeVisible();
    await expect(
      guitar.locator(".neck").last().locator("[data-sounding]"),
    ).toHaveCount(0);
    await expect(keys.locator(".note[data-sounding]")).toHaveCount(1);
    await expect(low).toHaveValue("×");
    await page
      .getByRole("button", { name: "Go to bar 3", exact: true })
      .press("Enter");
    await expect(guitar.getByLabel("Clip name")).toHaveValue("Third bar");
    await expect(low).toHaveValue("14");
    await expect(
      page.getByRole("button", { name: "Pause", exact: true }),
    ).toBeVisible();
    await expect(
      guitar.locator(".neck").last().locator('[data-fret="14"][data-sounding]'),
    ).toBeVisible();
    await expect(guitar.locator(".neck").first().locator(".hit")).toHaveCount(
      0,
    );
    await expect(keys.getByLabel("Clip name")).toHaveValue("Keep time");
    await page
      .getByRole("button", { name: "Go to bar 2", exact: true })
      .press("Enter");
    await expect(guitar.locator(".hit")).toHaveCount(0);
    await expect(page.locator("[data-playhead]")).toHaveCount(1);
    await page.getByRole("button", { name: "Stop", exact: true }).click();
    await expect(low).toHaveValue("5");
  });
  test("fretboards can monitor routed notes without duplicating source clips", async ({
    page,
  }) => {
    await page
      .getByRole("button", { name: "Add channel", exact: true })
      .click();
    await page.getByLabel("View for Channel 3").selectOption("Fretboard");
    await page.getByLabel("Channel 3 options").click();
    await page.getByText("Channel settings", { exact: true }).click();
    await page.getByLabel("MIDI input", { exact: true }).selectOption("0");
    await page.getByLabel("Close", { exact: true }).click();
    const row = page.locator('[data-channel-index="2"]');
    await expect(row.locator(".monitor-source")).toHaveText("Input · Keys");
    await page
      .getByRole("button", { name: "Go to bar 2", exact: true })
      .press("Enter");
    await expect(row.locator(".sounding-pitches")).toHaveText("D4");
    await expect(row.locator(".hit")).toHaveCount(1);
    await expect(row.locator(".fret-cell[data-sounding]")).toHaveCount(1);
    await expect(row.locator(".hit")).toBeDisabled();
    await expect
      .poll(
        () => JSON.parse(readFileSync(file, "utf8")).channels[2]?.input?.from,
      )
      .toBe(0);
    expect(JSON.parse(readFileSync(file, "utf8")).channels[2].clips).toEqual(
      [],
    );
  });
  test("a neck fills each clip, edits its own voicing and only illuminates sounding notes", async ({
    page,
  }) => {
    const row = page.locator('[data-channel-index="1"]');
    const bodies = row.locator(".clip-body");
    await expect(bodies).toHaveCount(2);
    await expect(
      row.locator(
        ".channel-head .neck,.string-notes,.string-labels,.fret-note",
      ),
    ).toHaveCount(0);
    for (const body of await bodies.all()) {
      const neck = body.locator(".neck");
      await expect(neck.locator(".guitar-string")).toHaveCount(6);
      const outer = (await body.boundingBox())!,
        inner = (await neck.boundingBox())!;
      for (const key of ["x", "y", "width", "height"] as const)
        expect(Math.abs(outer[key] - inner[key])).toBeLessThan(1);
    }
    const song = () => JSON.parse(readFileSync(file, "utf8")).channels[1].clips;
    const before = song();
    const second = bodies.nth(1);
    await second.locator('[data-string="5"][data-fret="0"]').click();
    await expect.poll(() => song()[1].notes.length).toBe(2);
    expect(song()[0]).toEqual(before[0]);
    await page
      .getByRole("button", { name: "Go to bar 3", exact: true })
      .press("Enter");
    await expect(second.locator("[data-sounding]")).toHaveCount(2);
    await expect(second.locator('[data-string="5"][data-sounding]')).toHaveText(
      "E",
    );
    await expect(bodies.first().locator("[data-sounding]")).toHaveCount(0);
    await page
      .getByRole("button", { name: "Go to bar 2", exact: true })
      .press("Enter");
    await expect(row.locator("[data-sounding]")).toHaveCount(0);
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect.poll(song).toEqual(before);
  });
  test("zooming past one viewport keeps the entire live neck on screen", async ({
    page,
  }) => {
    const row = page.locator('[data-channel-index="1"]');
    await row.locator(".phrase").first().dblclick();
    await page.getByTitle("Zoom timeline in").click();
    await page
      .locator(".timeline-scroll")
      .evaluate((el) => (el.scrollLeft = el.clientWidth * 0.48));
    const neck = row.locator(".neck").first();
    await expect(neck).toBeInViewport({ ratio: 0.99 });
    const marker = neck.locator(".fret-scale");
    const rect = (await marker.boundingBox())!;
    await marker.click({ position: { x: rect.width * 0.1, y: 5 } });
    await expect(neck.locator(".fret-cell[data-sounding]")).toBeInViewport({
      ratio: 1,
    });
  });
}
