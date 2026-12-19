import { EventEmitter } from "node:events";
import { spawn } from "node:child_process";
import { PassThrough } from "node:stream";
import { expect, test, vi } from "vitest";
import { PlanChat } from "../codex.ts";
import { replySchema } from "./chat";

vi.mock("node:child_process", () => ({ spawn: vi.fn() }));
vi.mock("node:fs", () => ({ mkdirSync: vi.fn(), existsSync: () => false }));

function fixture(pause = false) {
  const stdin = new PassThrough(),
    stdout = new PassThrough();
  const child = Object.assign(new EventEmitter(), {
    stdin,
    stdout,
    stderr: new PassThrough(),
    kill: () => {
      stdout.end();
      child.emit("exit");
    },
  });
  vi.mocked(spawn).mockReturnValue(
    child as unknown as ReturnType<typeof spawn>,
  );
  const notify = vi.fn();
  const service = new PlanChat(notify);
  const calls = new Map<string, unknown>();
  const send = (value: object) => stdout.write(JSON.stringify(value) + "\n");
  const reply = {
    answer: "Bring the pulse down.",
    proposal: '{"changes":{"tempo":92}}',
  };
  const responses: Record<string, unknown> = {
    "account/read": { account: { type: "apiKey" } },
    "account/login/start": {
      loginId: "login",
      authUrl: "https://auth.openai.com/login",
    },
    "thread/start": { thread: { id: "t" } },
    "turn/start": { turn: { id: "u" } },
  };
  stdin.on("data", (line) => {
    const { id, method, params } = JSON.parse(line.toString());
    calls.set(method, params);
    if (id == null) return;
    send({ id, result: responses[method] ?? {} });
    if (method === "turn/interrupt") {
      send({
        method: "turn/completed",
        params: { threadId: params.threadId, turn: { status: "interrupted" } },
      });
    }
    if (method === "turn/start" && !pause) {
      send({
        method: "item/completed",
        params: {
          threadId: "t",
          item: { type: "agentMessage", text: JSON.stringify(reply) },
        },
      });
      send({
        method: "item/completed",
        params: {
          threadId: "unrelated",
          item: { type: "agentMessage", text: "ignored" },
        },
      });
      send({
        method: "turn/completed",
        params: { threadId: "t", turn: { status: "completed" } },
      });
    }
  });
  return { service, notify, calls, send, responses, reply };
}

test("ChatGPT login and an isolated, structured MIDI turn over Codex stdio", async () => {
  const { service, notify, calls, send, responses, reply } = fixture();
  try {
    expect(await service.login()).toBe("https://auth.openai.com/login");
    expect(calls.get("account/login/start")).toMatchObject({ type: "chatgpt" });
    responses["account/read"] = {
      account: {
        type: "chatgpt",
        planType: "plus",
        email: "private@example.org",
      },
    };
    send({
      method: "account/login/completed",
      params: { loginId: "login", success: true },
    });
    await vi.waitFor(() =>
      expect(notify).toHaveBeenCalledWith({ connected: true, plan: "plus" }),
    );
    expect(await service.ask("Slow down")).toEqual(reply);
    expect(calls.get("thread/start")).toMatchObject({
      ephemeral: true,
      sandbox: "read-only",
      approvalPolicy: "never",
    });
    expect(calls.get("turn/start")).toMatchObject({
      threadId: "t",
      input: [{ type: "text", text: "Slow down" }],
      outputSchema: replySchema,
      sandboxPolicy: { type: "readOnly", networkAccess: false },
    });
    expect(calls.get("thread/unsubscribe")).toEqual({ threadId: "t" });
  } finally {
    service.close();
  }
});

test("plan chat rejects API-key sessions and untrusted sign-in destinations", async () => {
  const { service, calls, responses } = fixture();
  try {
    await expect(service.ask("Slow down")).rejects.toThrow(
      "Sign in with ChatGPT",
    );
    expect(calls.has("thread/start")).toBe(false);
    responses["account/login/start"] = {
      loginId: "login",
      authUrl: "https://example.org/",
    };
    await expect(service.login()).rejects.toThrow("Invalid sign-in link");
  } finally {
    service.close();
  }
});

test("only visible, supported picker settings reach a Codex turn", async () => {
  const { service, calls, responses } = fixture();
  try {
    responses["account/read"] = {
      account: { type: "chatgpt", planType: "plus" },
    };
    responses["model/list"] = {
      data: [
        { model: "hidden", hidden: true },
        {
          model: "studio",
          displayName: "Studio",
          isDefault: true,
          defaultReasoningEffort: "medium",
          supportedReasoningEfforts: [
            { reasoningEffort: "medium", description: "Balanced" },
            { reasoningEffort: "high", description: "Think longer" },
          ],
          serviceTiers: [
            { id: "priority", name: "Fast", description: "Increased usage" },
          ],
        },
      ],
      nextCursor: null,
    };
    const models = await service.models();
    expect(models).toHaveLength(1);
    expect(models[0].levels.map((l) => l.effort)).toEqual(["medium", "high"]);
    expect(calls.get("model/list")).toMatchObject({ includeHidden: false });
    for (const choice of [
      { model: "hidden" },
      { model: "studio", effort: "max" },
      { model: "studio", serviceTier: "unsupported" },
    ]) {
      await expect(service.ask("Slow down", choice)).rejects.toThrow(
        "unavailable",
      );
    }
    expect(calls.has("thread/start")).toBe(false);
    await service.ask("Slow down", {
      model: "studio",
      effort: "high",
      serviceTier: "priority",
    });
    expect(calls.get("thread/start")).toMatchObject({ model: "studio" });
    expect(calls.get("turn/start")).toMatchObject({
      model: "studio",
      effort: "high",
      serviceTierForTurn: "priority",
    });
    await service.ask("Slow down", { model: "studio", serviceTier: null });
    expect(calls.get("turn/start")).toMatchObject({
      serviceTierForTurn: "default",
    });
    await service.ask("Slow down");
    for (const field of ["model", "effort", "serviceTierForTurn"])
      expect(calls.get("turn/start")).not.toHaveProperty(field);
  } finally {
    service.close();
  }
});

test("Stop interrupts the current turn and drops any partial MIDI reply", async () => {
  const { service, calls, responses } = fixture(true);
  try {
    responses["account/read"] = { account: { type: "chatgpt" } };
    const done = expect(service.ask("Create a part")).rejects.toThrow(
      "Reply stopped",
    );
    await vi.waitFor(() => expect(calls.has("turn/start")).toBe(true));
    await service.interrupt();
    await done;
    expect(calls.get("turn/interrupt")).toEqual({ threadId: "t", turnId: "u" });
    expect(calls.get("thread/unsubscribe")).toEqual({ threadId: "t" });
  } finally {
    service.close();
  }
});
