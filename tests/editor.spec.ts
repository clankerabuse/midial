import { test, expect } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { seed } from "../src/music";
import { read, migrate } from "../src/session";
import { fromMidi } from "../src/midi";
const file = ".smoke-live/project.json",
  disk = () => read(readFileSync(file, "utf8"));
test.beforeEach(async ({ page }) => {
  writeFileSync(file, JSON.stringify(seed()));
  await page.goto("/");
  await expect(page.getByText("Live files", { exact: true })).toBeVisible();
  await expect(page.locator(".phrase")).toHaveCount(1);
  await expect(page.getByLabel("View for Guitar")).toHaveValue("Piano roll");
});
test("legacy guitar attacks migrate to a phrase, editing every view and undo uses the same clip", async ({
  page,
}) => {
  const tab = (name: string) =>
    page.getByLabel("View for Guitar").selectOption(name);
  expect(JSON.parse(readFileSync(file, "utf8")).schemaVersion).toBe(1);
  await tab("Tablature");
  const field = page.locator('input[data-string="3"][data-time="0"]');
  await field.fill("7");
  await field.press("Enter");
  await expect
    .poll(() =>
      disk().channels[0].clips[0].notes.some(
        (n) => n.offset === 0 && n.pitch === 62,
      ),
    )
    .toBe(true);
  await tab("Piano roll");
  await expect(
    page.getByRole("button", { name: "ch1-c1 D4", exact: true }),
  ).toHaveCount(2);
  await expect
    .poll(() =>
      fromMidi(readFileSync(".smoke-live/project.mid")).events[0].notes.some(
        (n) => n.pitch === 62,
      ),
    )
    .toBe(true);
  await tab("Tablature");
  await expect(field).toHaveValue("7");
  await field.fill("8");
  await field.press("Enter");
  await page.getByLabel("Undo", { exact: true }).click();
  await expect(field).toHaveValue("7");
});
test("tablature grid and staff stay synchronized with the clip note list", async ({
  page,
}) => {
  const tab = (name: string) =>
    page.getByLabel("View for Guitar").selectOption(name);
  await tab("Tablature");
  const cell = page.locator(".cell input").first();
  await cell.fill("3");
  await cell.press("Enter");
  await expect
    .poll(
      () =>
        disk().channels[0].clips[0].notes.find((n) => n.string === 5)?.pitch,
    )
    .toBe(67);
  await tab("Sheet music");
  await expect(page.locator(".abcjs-notehead").first()).toBeVisible();
  await tab("Note list");
  await expect(page.getByTitle("Hear G4").first()).toBeVisible();
  await tab("Piano roll");
  await expect(page.getByRole("button", { name: "ch1-c1 G4" })).toHaveCount(1);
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
test("a harness follows selection, edits one clip and gets a stale revision rejection", async ({
  page,
}) => {
  const session = () =>
    JSON.parse(readFileSync(".smoke-live/session.json", "utf8"));
  await page.locator(".phrase").first().click();
  await expect.poll(() => session().selectedClipId).toBe("ch1-c1");
  const base = session().revision,
    id = crypto.randomUUID();
  const send = (key: string) =>
    writeFileSync(
      ".smoke-live/edit.json",
      JSON.stringify({
        id: key,
        base,
        clips: { "ch1-c1": { name: "New harmony", velocity: 88 } },
      }),
    );
  send(id);
  await expect.poll(() => session().lastEdit?.id).toBe(id);
  expect(session().lastEdit.accepted).toBe(true);
  await expect(page.locator(".phrase").first()).toContainText("New harmony");
  expect(disk().channels[0].clips[0].velocity).toBe(88);
  const tempo = page.getByLabel("Tempo", { exact: true });
  await tempo.fill("101");
  await tempo.press("Enter");
  await expect.poll(() => disk().tempo).toBe(101);
  send(id + "-stale");
  await expect.poll(() => session().lastEdit?.id).toBe(id + "-stale");
  expect(session().lastEdit.error).toContain("Stale");
  expect(disk().tempo).toBe(101);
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
  expect(disk()).toEqual(migrate(seed()));
  await expect(page.getByLabel("Play", { exact: true })).toBeVisible();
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
