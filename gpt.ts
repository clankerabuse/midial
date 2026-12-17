import { parseReply, promptFor } from "./src/chat.ts";
import type { Project } from "./src/music.ts";
type Message = { id: string; text: string; context: string; provider?: string };
export async function askGPT(
  score: Project,
  list: Message[],
  answers: Record<string, string>,
  signal: AbortSignal,
) {
  const current = list.at(-1)!;
  const recent = list
    .slice(0, -1)
    .filter((m) => m.provider === "api")
    .slice(-8)
    .map((m) => ({ question: m.text, answer: answers[m.id]?.slice(0, 3000) }));
  const input = promptFor(score, current.text, current.context, recent);
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + process.env.OPENAI_API_KEY,
    },
    signal: AbortSignal.any([signal, AbortSignal.timeout(120000)]),
    body: JSON.stringify({
      model: process.env.MIDIAL_GPT_MODEL || "gpt-4.1-mini",
      store: false,
      input,
      text: {
        format: {
          type: "json_schema",
          name: "midial",
          strict: true,
          schema: {
            type: "object",
            properties: {
              answer: { type: "string" },
              proposal: { type: "string" },
            },
            required: ["answer", "proposal"],
            additionalProperties: false,
          },
        },
      },
    }),
  });
  if (!response.ok)
    throw Error(
      "OpenAI API returned " +
        response.status +
        ". Check the server key, model and usage limits.",
    );
  const body = await response.json();
  const output = body.output
    ?.find((o: { type: string }) => o.type === "message")
    ?.content?.find((c: { type: string }) => c.type === "output_text");
  if (!output) throw Error("No structured reply received.");
  return parseReply(output.text);
}
