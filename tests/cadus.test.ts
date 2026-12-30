import { beforeEach, describe, expect, it, vi } from "vitest";
import { functionHandler, useEnv } from "../worker/deno-shim";
import "../worker/names/cadus";
// The AI functions run unchanged in the Worker; Claude is replaced by canned replies.
await import("../supabase/functions/cadus/index");

type Reply = { text: string; stop?: string; cite?: { url: string; title: string; cited_text: string } };
let replies: Reply[] = [];
let sent: any[] = [];
beforeEach(() => {
  replies = []; sent = [];
  useEnv({ ANTHROPIC_API_KEY: "test" });
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)); sent.push(body);
    const r = replies.shift(); if (!r) throw new Error("unexpected AI call");
    const block = { type: "text", text: r.text, ...(r.cite ? { citations: [r.cite] } : {}) };
    if (!body.stream) return Response.json({ content: [block], stop_reason: r.stop ?? "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
    const ev = [{ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }, { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: r.text } }, { type: "message_delta", delta: { stop_reason: r.stop ?? "end_turn" } }];
    return new Response(ev.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(""));
  });
});
const call = (b: object) => Promise.resolve(functionHandler("cadus")!(new Request("https://cadus.test/api/fn/cadus", { method: "POST", body: JSON.stringify(b) })));
const review = (answer: string, extra: object = {}) => `<review>${JSON.stringify({ verdict: "approved", confidence: "high", checked: [], changes: [], ...extra })}</review>\n<answer>${answer}</answer>`;
const ask = { action: "review", question: "Treat pneumonia", draft: "Draft" };
const ASSAM = "Treatment of uncomplicated P. falciparum malaria in a 60 kg adult in Assam, India: drug, dose, days, and primaquine?";

describe("chat", () => {
  it.each([false, true])("brief tests 1 and 2: Assam and Odisha get the official link, with no AI call (stream %s)", async (stream) => {
    for (const q of [ASSAM, ASSAM.replace("Assam", "Odisha")]) {
      const t = await (await call({ action: "chat", message: q, stream })).text();
      expect(t).toContain("ncvbdc.mohfw.gov.in"); expect(t).not.toMatch(/artesunate|lumefantrine|\\d+ mg/i);
    }
    expect(sent).toHaveLength(0);
  });
  it("holds back a guarded topic until it is checked", async () => {
    replies = [{ text: "## Tests\nRDT and smear\n\n## Drugs\nArtesunate 120 mg daily" }];
    const t = await (await call({ action: "chat", message: "How is malaria diagnosed?", stream: true })).text();
    expect(t).not.toContain("event: delta"); expect(t).not.toContain("120 mg"); expect(t).toContain("RDT and smear");
    expect(sent[0].system[0].text).toContain("PROGRAMME GUARD");
  });
  it("still streams ordinary answers and settles their certainty", async () => {
    replies = [{ text: "Amoxicillin 1 g three times daily {{evidence:high}}" }];
    const t = await (await call({ action: "chat", message: "Treat pneumonia", stream: true })).text();
    expect(t).toContain("event: delta"); expect(t.split("event: done")[1]).toContain("{{evidence:unverified}}");
  });
  it("a follow-up keeps its topic", async () => {
    replies = [{ text: "Give 4 tablets twice daily of artemether-lumefantrine" }];
    const r = await (await call({ action: "chat", message: "and the dose?", history: [{ role: "user", content: "How is falciparum malaria diagnosed?" }] })).json();
    expect(r.message).not.toContain("4 tablets"); expect(r.programme).toEqual(["malaria"]);
  });
  it("records what the doctor gave in a discharge summary", async () => {
    replies = [{ text: "Treated with artesunate 120 mg IV" }];
    expect((await (await call({ action: "chat", mode: "discharge", message: "malaria, given artesunate 120 mg" })).json()).message).toContain("120 mg");
  });
  it("reports a cut-off draft", async () => {
    replies = [{ text: "Give 5", stop: "max_tokens" }];
    expect((await (await call({ action: "chat", message: "Treat pneumonia" })).json()).unfinished).toHaveLength(1);
  });
  it("keeps the quoted passage of a citation", async () => {
    replies = [{ text: "Fact", cite: { url: "https://who.int/a", title: "A", cited_text: "the passage" } }];
    expect((await (await call({ action: "chat", message: "Treat pneumonia", search: true })).json()).sources[0].quotes).toEqual(["the passage"]);
  });
  it("the guard can be switched off without a code change", async () => {
    useEnv({ ANTHROPIC_API_KEY: "test", CADUS_PROGRAMME_GUARD: "off" }); replies = [{ text: "x" }];
    await call({ action: "chat", message: ASSAM }); expect(sent).toHaveLength(1);
  });
});

describe("review", () => {
  it("with no source: Not verified, even when the reviewer says high", async () => {
    replies = [{ text: review("Do X {{evidence:high}}") }];
    const r = await (await call(ask)).json();
    expect(r.review.confidence).toBe("unverified"); expect(r.message).toContain("unverified");
  });
  it("sends the passages to the reviewer, and the page can't mark a source current", async () => {
    replies = [{ text: review("Do X [1]") }];
    const r = await (await call({ ...ask, sources: [{ n: 1, url: "https://x", title: "T", quotes: ["the passage"], current: true }] })).json();
    expect(JSON.stringify(sent[0].messages)).toContain("the passage"); expect(r.review.confidence).toBe("moderate");
  });
  it.each([["no metadata", "<answer>Text</answer>"], ["unfinished text", review("3 tablets (300 mg... check below)")], ["a contradicted claim", review("X", { claims: [{ claim: "c", status: "contradicted" }] })]])("rejects %s twice, then says it was not reviewed", async (_, text) => {
    replies = [{ text }, { text }];
    const res = await call(ask);
    expect(res.status).toBe(502); expect((await res.json()).code).toBe("not_reviewed"); expect(sent).toHaveLength(2);
  });
  it("uses the second try when it is good", async () => {
    replies = [{ text: review("half"), stop: "max_tokens" }, { text: review("Whole") }];
    expect((await (await call(ask)).json()).message).toBe("Whole");
  });
  it("a reviewer can't put a regimen back", async () => {
    replies = [{ text: review("Give artesunate 120 mg daily") }];
    expect((await (await call({ ...ask, question: "How is malaria diagnosed?" })).json()).message).not.toContain("120 mg");
  });
  it("Deep Dive reports go to the stronger model", async () => {
    replies = [{ text: review("X") }]; await call({ ...ask, mode: "research" });
    expect(sent[0].model).toBe("claude-sonnet-5-5");
  });
});

it("a tool that would state a programme regimen answers with the official link", async () => {
  replies = [{ text: JSON.stringify([{ front: "Severe malaria", back: "Artesunate 2.4 mg/kg IV" }]) }];
  const res = await call({ action: "med-knowledge", topic: "Malaria", type: "flashcards" });
  const r = await res.json(); expect([res.status, r.code]).toEqual([422, "programme_guideline"]);
});
