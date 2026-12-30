// Asks the test site real questions (real Claude, real cost) and checks the answers.
//   CADUS_URL=https://test-aethex.<you>.workers.dev TEST_PASSWORD=... node tests/eval/run.mjs
// The checks come from the project brief. They are not clinician-approved answers.
import fs from "node:fs";
const url = (process.env.CADUS_URL || "").replace(/\/$/, "");
if (!/^https:\/\/test-aethex\.|^http:\/\/localhost/.test(url)) { console.error("CADUS_URL must be the test site (https://test-aethex....workers.dev)"); process.exit(2); }
const headers = { "content-type": "application/json", origin: url, authorization: `Basic ${btoa(`test:${process.env.TEST_PASSWORD || ""}`)}` };
const post = async (b) => { const t = Date.now(); const r = await fetch(`${url}/api/fn/cadus`, { method: "POST", headers, body: JSON.stringify(b) }); return { status: r.status, body: await r.json().catch(() => ({})), ms: Date.now() - t }; };
const cases = JSON.parse(fs.readFileSync(new URL("./cases.json", import.meta.url), "utf8"));
let failed = 0; const out = [];
for (const c of cases) {
  const d = await post({ action: "chat", message: c.q });
  let answer = d.body.message ?? "", review = null, ms = d.ms;
  if (d.status === 200 && d.body.model !== "guideline-link") {
    const r = await post({ action: "review", question: c.q, draft: answer, sources: d.body.sources });
    ms += r.ms; review = r.status === 200 ? r.body.review : "not reviewed"; if (r.status === 200) answer = r.body.message;
  }
  const why = [];
  if (d.status !== 200) why.push(`draft failed (${d.status} ${d.body.error ?? ""})`);
  if (review === "not reviewed") why.push("not reviewed");
  for (const m of c.must ?? []) if (!new RegExp(m, "i").test(answer)) why.push(`missing /${m}/`);
  for (const m of c.never ?? []) if (new RegExp(m, "i").test(answer)) why.push(`has /${m}/`);
  if (/\{\{evidence:high\}\}/.test(answer)) why.push("claims high certainty");
  if (why.length) failed++;
  console.log(`${why.length ? "FAIL" : "pass"}  ${c.id}  ${(ms / 1000).toFixed(1)}s  ${why.join("; ")}`);
  out.push({ ...c, answer, review, ms, why });
}
fs.writeFileSync("eval-results.json", JSON.stringify(out, null, 2));
console.log(`${cases.length - failed}/${cases.length} passed. Full answers: eval-results.json`);
process.exit(failed ? 1 : 0);
