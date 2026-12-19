import { test, expect } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { starter as demo } from "../src/session";
import { read } from "../src/session";

const file = ".smoke-live/project.json",
  score = () => read(readFileSync(file, "utf8"));
test.beforeEach(async ({ page }) => {
  writeFileSync(file, JSON.stringify(demo()));
  await page.goto("/");
  await expect(page.getByLabel("Project title")).toHaveValue("Night Drive");
  await expect(page.getByText("Live files", { exact: true })).toBeVisible();
});

test("ChatGPT plan mode sends without API billing and proposals are explicit and undoable", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("button", { name: "Sign in with ChatGPT" }).click();
  await expect(page.getByText("ChatGPT · test", { exact: true })).toBeVisible();
  await page.getByLabel("Message for GPT").fill("Rework the first clip");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("Apply changes", { exact: true })).toBeVisible();
  expect(
    JSON.parse(readFileSync(".smoke-live/requests.json", "utf8")).at(-1)
      .provider,
  ).toBe("plan");
  expect(score().tempo).toBe(108);
  await page.getByText("Apply changes", { exact: true }).click();
  await expect.poll(() => score().tempo).toBe(103);
  await page.getByLabel("Undo", { exact: true }).click();
  await expect.poll(() => score().tempo).toBe(108);
  await page.getByText("Sign out", { exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Sign in with ChatGPT" }),
  ).toBeVisible();
});
test("ChatGPT picker follows the model, remembers effort and sends the selected speed", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const open = button("Model and thinking");
  const models = page.getByLabel("Model", { exact: true });
  const slider = page.getByRole("slider", { name: "Thinking level" });
  const speed = page.getByLabel("Response speed");
  await page.evaluate(() =>
    localStorage.setItem(
      "midial-chat-model",
      JSON.stringify({ model: "retired" }),
    ),
  );
  await button("Chat").click();
  await button("Sign in with ChatGPT").click();
  await expect(page.getByText(/Saved settings unavailable/)).toBeVisible();
  await open.click();
  await expect(models).toHaveValue("");
  await expect(slider).toHaveAttribute("aria-valuetext", "Medium");
  await models.selectOption("mini");
  await expect(slider).toHaveAttribute("max", "1");
  await expect(slider).toHaveAttribute("aria-valuetext", "Light");
  await expect(speed).toHaveCount(0);
  await slider.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuetext", "High");
  await button("Reset model settings").click();
  await expect(slider).toHaveValue("1");
  await models.selectOption("studio");
  await slider.press("End");
  await speed.selectOption("priority");
  await expect(slider).toHaveAttribute("aria-valuetext", "Extra high");
  await page.keyboard.press("Escape");
  await expect(open).toBeVisible();
  await expect(slider).toHaveCount(0);
  await page.reload();
  await button("Chat").click();
  await open.click();
  await expect(models).toHaveValue("studio");
  await expect(slider).toHaveValue("3");
  await expect(speed).toHaveValue("priority");
  await open.click();
  await page.getByLabel("Message for GPT").fill("Change my bass line");
  await button("Send").click();
  await expect(button("Apply changes")).toBeVisible();
  const request = JSON.parse(
    readFileSync(".smoke-live/requests.json", "utf8"),
  ).at(-1);
  expect(request.settings).toEqual({
    model: "studio",
    effort: "xhigh",
    serviceTier: "priority",
  });
  await button("Sign out").click();
  await expect(open).toHaveCount(0);
});

test("blank session draws a variable-length clip after a gap and edits notes locally", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("New").click();
  await button("Blank project").click();
  await expect(page.locator(".phrase")).toHaveCount(0);
  const lane = page.locator("[data-lane='0']");
  const rect = (await lane.boundingBox())!,
    bar = (await button("Go to bar 1").boundingBox())!.width;
  await page.mouse.move(rect.x + 2.25 * bar, rect.y + 40);
  await page.mouse.down();
  await page.mouse.move(rect.x + 5.5 * bar, rect.y + 40, { steps: 5 });
  await page.mouse.up();
  await expect
    .poll(() => score().channels[0].clips[0])
    .toMatchObject({ start: 3840, duration: 7680 });
  const r = (await page.locator(".scroll").boundingBox())!;
  await page.getByTitle("Draw notes", { exact: true }).click();
  await page.mouse.click(r.x + 80, r.y + 61);
  await expect.poll(() => score().channels[0].clips[0].notes.length).toBe(1);
  await page.getByLabel("View for Channel 1").selectOption("Note list");
  for (const [field, value] of [
    ["Pitch", "63"],
    ["Start", "20"],
    ["Length", "180"],
    ["Velocity", "82"],
  ]) {
    const el = page.getByLabel(field + " for note 1", { exact: true });
    await el.fill(value);
    await el.press("Enter");
  }
  await expect
    .poll(() => score().channels[0].clips[0].notes[0])
    .toMatchObject({ pitch: 63, offset: 20, length: 180, velocity: 82 });
  await button("Undo").click();
  await expect
    .poll(() => score().channels[0].clips[0].notes[0].velocity)
    .toBeUndefined();
  await page.getByLabel("View for Channel 1").selectOption("Piano roll");
  await page.getByTitle("Erase notes", { exact: true }).click();
  await page.locator(".grid .note").first().click();
  await expect.poll(() => score().channels[0].clips[0].notes.length).toBe(0);
});
test("create a clip at bar 401 without rest clips and save the instrument and view", async ({
  page,
}) => {
  await page.getByText("Add channel", { exact: true }).click();
  const title = page.getByLabel("Channel 6 name");
  await title.fill("Echo");
  await title.press("Enter");
  await page.getByLabel("Sound for Echo").selectOption("Glass bells");
  const at = page.getByLabel("Go to bar", { exact: true });
  await at.fill("401");
  await at.press("Enter");
  const bar = page.getByRole("button", { name: "Go to bar 401", exact: true });
  await expect(bar).toBeInViewport();
  const rect = (await bar.boundingBox())!,
    lane = (await page.locator("[data-lane='5']").boundingBox())!;
  await page.mouse.dblclick(rect.x + 15, lane.y + 45);
  await expect.poll(() => score().channels[5].clips[0]?.start).toBe(400 * 1920);
  await page.getByLabel("View for Echo").selectOption("Tablature");
  await expect(
    page.locator('[data-lane="5"] .cell input').first(),
  ).toBeVisible();
  await expect
    .poll(() => score().channels[5])
    .toMatchObject({ name: "Echo", sound: "Glass bells", view: "Tablature" });
  await page.reload();
  await page.getByLabel("Channel 6 name").scrollIntoViewIfNeeded();
  await expect(page.getByLabel("View for Echo")).toHaveValue("Tablature");
  await expect(page.getByLabel("View for Electric Keys")).toHaveValue(
    "Piano roll",
  );
  expect(score().channels[5].clips).toHaveLength(1);
});
test("drag a clip across channels, resize, duplicate, split and undo without shifting neighbours", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const c = score().channels[0].clips[0],
    next = score().channels[0].clips[1];
  await button("Add channel").click();
  const lane = page.locator("[data-lane='5']");
  await page.getByLabel("Channel 6 name").scrollIntoViewIfNeeded();
  await page.getByTitle("Collapse or expand all channels").click();
  await page.locator(".timeline-scroll").evaluate((el) => (el.scrollTop = 0));
  const first = page.locator("[data-lane='0'] .phrase").first();
  const b = (await first.boundingBox())!,
    bar = (await button("Go to bar 1").boundingBox())!.width;
  const target = (await page.locator("[data-lane='3']").boundingBox())!;
  await page.mouse.move(b.x + 16, b.y + 15);
  await page.mouse.down();
  await page.mouse.move(b.x + 16, target.y + 20, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => score().channels[3].clips[0]?.id).toBe(c.id);
  expect(score().channels[0].clips[0]).toEqual(next);
  await button("Undo").click();
  await expect.poll(() => score().channels[0].clips[0].id).toBe(c.id);
  await page.getByLabel("Channel 6 name").scrollIntoViewIfNeeded();
  await lane.dblclick({ position: { x: bar + 8, y: 34 } });
  const v = lane.locator(".phrase").first();
  await expect(v).toBeVisible();
  const pos = (await v.boundingBox())!;
  await page.mouse.move(pos.x + pos.width - 3, pos.y + 13);
  await page.mouse.down();
  await page.mouse.move(pos.x + pos.width - 3 + bar * 2, pos.y + 13, {
    steps: 4,
  });
  await page.mouse.up();
  await expect.poll(() => score().channels[5].clips[0]?.duration).toBe(5760);
  await button("Duplicate clip").click();
  await button("Split clip").click();
  await expect.poll(() => score().channels[5].clips.length).toBe(3);
  await button("Delete clip").click();
  await expect.poll(() => score().channels[5].clips.length).toBe(2);
  await button("Undo").click();
  await expect.poll(() => score().channels[5].clips.length).toBe(3);
});
test("transport schedules simultaneous instruments and supports solo without losing notes", async ({
  page,
}) => {
  await page.evaluate(() => {
    const start = OscillatorNode.prototype.start;
    const tones: number[] = [];
    Object.assign(window, { tones });
    OscillatorNode.prototype.start = function (t) {
      tones.push(Math.round(this.frequency.value));
      start.call(this, t);
    };
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Play").click();
  await expect
    .poll(() => page.evaluate(() => (window as any).tones.length))
    .toBeGreaterThan(3);
  await button("Stop").click();
  await page.evaluate(() => {
    (window as any).tones.length = 0;
    const values: number[] = [];
    Object.assign(window, { values });
    const original = AudioParam.prototype.setTargetAtTime;
    AudioParam.prototype.setTargetAtTime = function (target, time, smoothing) {
      if (smoothing === 0.006) values.push(target);
      return original.call(this, target, time, smoothing);
    };
  });
  await page.getByTitle("Solo Electric Keys").click();
  await expect.poll(() => score().channels[0].solo).toBe(true);
  await button("Play").click();
  await expect
    .poll(() => page.evaluate(() => (window as any).tones.length))
    .toBeGreaterThan(0);
  await button("Stop").click();
  expect(
    await page.evaluate(() =>
      (window as any).values
        .slice(0, 10)
        .filter((_: number, i: number) => i % 2 === 0),
    ),
  ).toEqual([score().channels[0].volume! / 100, 0, 0, 0, 0]);
});
test("clip moves reject collisions and never ripple into a neighbor", async ({
  page,
}) => {
  const initial = score();
  const first = page.locator(".phrase").first();
  await first.click();
  await first.press("ArrowRight");
  await expect(page.getByRole("alert")).toContainText("overlap");
  expect(score()).toEqual(initial);
});
test("mobile keeps the editor reachable, with the channel header pinned during horizontal scroll", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const field = page.getByLabel("Channel 1 name");
  const left = (await field.boundingBox())!.x;
  await page
    .locator(".timeline-scroll")
    .evaluate((el) => (el.scrollLeft = 450));
  await expect(page.getByLabel("View for Electric Keys")).toBeInViewport();
  expect((await field.boundingBox())!.x).toBe(left);
  await expect(page.getByLabel("Clip name").first()).toBeInViewport();
});
test("channel settings allow independent routed layers with no feedback loops", async ({
  page,
}) => {
  await page.getByLabel("Channel 2 options").click();
  await page.getByText("Channel settings", { exact: true }).click();
  await page.getByLabel("MIDI input", { exact: true }).selectOption("0");
  const transpose = page.getByLabel("Input transpose");
  await transpose.fill("12");
  await transpose.press("Enter");
  await expect.poll(() => score().channels[1].input?.transpose).toBe(12);
  await page.getByLabel("Close", { exact: true }).click();
  await page.getByLabel("Channel 1 options").click();
  await page.getByText("Channel settings", { exact: true }).click();
  await page.getByLabel("MIDI input", { exact: true }).selectOption("1");
  await expect(page.getByRole("alert")).toContainText("loop");
});

test("editable clip and instrument settings survive MIDI export, preview and re-import", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Export").click();
  const downloaded = page.waitForEvent("download");
  await button("MIDI").click();
  const file = await downloaded;
  await button("Import").click();
  await page.getByLabel("Import file").setInputFiles({
    name: "test.mid",
    mimeType: "audio/midi",
    buffer: readFileSync(await file.path()),
  });
  await expect(page.getByRole("dialog").locator("pre")).toContainText(
    "Drum Kit",
  );
  await button("Replace current project").click();
  await expect.poll(() => score().title).toBe("test.mid");
  expect(score().channels).toHaveLength(5);
  expect(score().channels[4].sound).toBe("Studio kit");
  await button("Undo").click();
  await expect.poll(() => score().title).toBe("Night Drive");
});
test("changing the selected channel view keeps playback running", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.getByLabel("View for Electric Keys").selectOption("Tablature");
  await expect(
    page.getByRole("button", { name: "Assign strings" }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Pause", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  const pitches = score().channels[0].clips[0].notes.map((n) => n.pitch);
  await page.getByRole("button", { name: "Assign strings" }).first().click();
  await expect
    .poll(() =>
      score().channels[0].clips[0].notes.some((n) => n.string !== undefined),
    )
    .toBe(true);
  expect(score().channels[0].clips[0].notes.map((n) => n.pitch)).toEqual(
    pitches,
  );
});
test("keyboard moves and resizes the note inside its clip and leaves the neighbor alone", async ({
  page,
}) => {
  const original = score().channels[0].clips[1];
  const note = page.locator(".grid .note").first();
  const before = score().channels[0].clips[0].notes[0];
  await note.click();
  await note.press("ArrowUp");
  await note.press("Shift+ArrowRight");
  await expect
    .poll(() => score().channels[0].clips[0].notes[0])
    .toMatchObject({ pitch: before.pitch + 1, length: before.length! + 120 });
  expect(score().channels[0].clips[1]).toEqual(original);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect
    .poll(() => score().channels[0].clips[0].notes[0].length)
    .toBe(before.length);
});
