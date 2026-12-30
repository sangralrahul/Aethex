/**
 * Safety rules applied in code, after the models have written (Phase 1). Pure functions, tested in
 * tests/safety.test.ts:
 *   - programme guard: no programme regimen without a clinician-reviewed source
 *   - unfinished text: self-corrections and cut-off answers never reach the reader as final
 *   - review parsing that fails closed
 *   - certainty worked out from the sources, never taken from the model
 */
import { PROGRAMMES, type Programme, type ProgrammeId } from "./programmes.ts";

/* ------------------------------------------------------------------ programme guard */

interface Rule {
  topic: RegExp;
  /** Drugs or products that make up the programme's regimen. */
  drugs: RegExp;
  /** The drug names alone mean this programme (artesunate), or only beside its topic (rifampicin). */
  alone: boolean;
  /** "section": every dose under the same heading goes too; "line": only lines naming the drug. */
  scope: "section" | "line";
  /** A question matching this asks for the regimen itself. */
  asks?: RegExp;
}

const RULES: Record<ProgrammeId, Rule> = {
  malaria: {
    topic: /malaria|falciparum|vivax|plasmodium|\bP\.?\s?f\b|मलेरिया/i,
    drugs: /artesunate|artemether|lumefantrine|artemisinin|\bACT\b(?!H)|\bACT-?(?:SP|AL)\b|\bAS\s*[+-]\s*SP\b|(?<!hydroxy)chloroquine|primaquine|tafenoquine|sulfadoxine|pyrimethamine|\bquinine|mefloquine|piperaquine|\bAL\b/i,
    alone: true, scope: "section",
  },
  tb: {
    topic: /tubercul|\bTB\b|\b(?:MDR|XDR|DR|RR)-?TB\b|\bNTEP\b|टी\.?\s?बी|क्षय|तपेदिक/i,
    drugs: /isoniazid|rifamp|rifapentine|ethambutol|pyrazinamide|bedaquiline|delamanid|pretomanid|linezolid|cycloserine|clofazimine|ethionamide|\b\d?H?RZE\b|\b\d*HR(?:Z?E)?\b|BPaLM?|\b[36]?HP\b|\bATT\b/i,
    alone: false, scope: "section",
  },
  hiv: {
    topic: /\b[Hh][Ii][Vv]\b|\bAIDS\b|antiretroviral|\bART\b|\bPEP\b|\bPrEP\b|\bPPTCT\b|एचआईवी/,
    drugs: /dolutegravir|efavirenz|lamivudine|zidovudine|abacavir|nevirapine|lopinavir|atazanavir|raltegravir|emtricitabine|tenofovir|\bTLD\b|\bTLE\b/i,
    alone: false, scope: "line",
    asks: /[Aa]ntiretroviral|\bART\b|\bPEP\b|\bPrEP\b|\bPPTCT\b|[Pp]ost-?exposure|(?:[Tt]reat(?:ment)?|regimen|therapy|drugs?)\s+(?:of|for|in)\s+(?:an?\s+)?(?:newly diagnosed\s+)?[Hh][Ii][Vv]\b(?!\s*[- ]?(?:positive|infected|patient))/,
  },
  "kala-azar": {
    topic: /kala-?\s?azar|leishmania|\bPKDL\b|काला.?अज़?ार/i,
    drugs: /amphotericin|ambisome|miltefosine|paromomycin|antimon|stibogluconate/i,
    alone: false, scope: "section",
  },
  dengue: {
    topic: /dengue|डेंगू|डेंगी/i,
    drugs: /fluid|saline|ringer|crystalloid|colloid|bolus|dextran|platelet transfusion|\bIVF?\b/i,
    alone: false, scope: "section",
  },
  snakebite: {
    topic: /snake|\bASV\b|envenom|cobra|krait|viper|सांप|साँप|सर्प/i,
    drugs: /anti-?\s?snake[- ]?venom|\bASV\b|anti-?venom|antivenin|neostigmine|atropine/i,
    alone: false, scope: "section",
  },
  immunisation: {
    topic: /immuni[sz]ation|vaccination|vaccine schedule|\bUIP\b|national schedule|टीकाकरण|टीका/i,
    drugs: /\bBCG\b|\bOPV\b|\bf?IPV\b|pentavalent|rotavirus|\bPCV\b|\bMR\b|measles|\bDPT\b|\bTd\b|\bJE\b|hepatitis B|vitamin A/i,
    alone: false, scope: "line",
  },
  antenatal: {
    topic: /antenatal|\bANC\b|pregnan|गर्भ/i,
    drugs: /\bIFA\b|iron(?:\s*(?:and|\+|-|,)?\s*folic)|folic acid|elemental iron|calcium|\bTd\b|deworming|albendazole/i,
    alone: false, scope: "line",
    asks: /(?:antenatal|\bANC\b|pregnan\w*).{0,60}(?:\bIFA\b|iron|folic|calcium|\bTd\b|tetanus|deworm|supplement|schedule)|(?:\bIFA\b|iron|folic|calcium|\bTd\b|tetanus|deworm|supplement).{0,60}(?:antenatal|\bANC\b|pregnan)/i,
  },
};
const IDS = Object.keys(RULES) as ProgrammeId[];

const ASK = "treat(?:ment|ed|ing)?|regimens?|dos(?:e|es|age|ing)|first[- ]line|second[- ]line|drugs?(?: of choice)?|therapy|manag(?:e|ement|ing)|prophylaxis|prescri\\w*|tablets?|medicines?|schedule|chemoprophylaxis|antivenom|इलाज|उपचार|दवा\\S*|खुराक";
const near = (topic: RegExp) => new RegExp(`(?:${ASK})[\\s\\S]{0,90}(?:${topic.source})|(?:${topic.source})[\\s\\S]{0,90}(?:${ASK})`, "i");
const NEAR = Object.fromEntries(IDS.map((id) => [id, near(RULES[id].topic)])) as Record<ProgrammeId, RegExp>;

/** "a patient on treatment for TB who has a UTI", "an HIV-positive man with pneumonia": the programme is background. */
const BACKGROUND = /\b(?:with|has|had|known|on|history of|h\/o|past|previous|treated)\b[^.?!]{0,40}$/i;

const open = (id: ProgrammeId, isReviewed: (p: Programme) => boolean) => !isReviewed(PROGRAMMES[id]);
const defaultReviewed = (p: Programme) => p.reviewed;

/** Programmes named in a text whose regimens have no reviewed source yet. */
export function programmesIn(text: string, isReviewed = defaultReviewed): ProgrammeId[] {
  // Where the topic is often only background (pregnancy, HIV), the question has to be about the programme itself.
  return IDS.filter((id) => open(id, isReviewed) && ((RULES[id].asks ?? RULES[id].topic).test(text) || (RULES[id].alone && RULES[id].drugs.test(text))));
}

/** Programmes whose regimen the question asks for. */
export function regimenAsked(question: string, isReviewed = defaultReviewed): ProgrammeId[] {
  return IDS.filter((id) => {
    if (!open(id, isReviewed)) return false;
    const r = RULES[id];
    if (r.asks) return r.asks.test(question);
    if (r.alone && r.drugs.test(question) && new RegExp(ASK, "i").test(question)) return true;
    if (!NEAR[id].test(question)) return false;
    // TB as an existing illness while something else is asked: the output check still applies.
    if (id === "tb") {
      const at = question.search(r.topic);
      if (BACKGROUND.test(question.slice(0, at)) && !new RegExp(`(?:regimen|dose|dosage|treatment|drugs?|therapy)\\s+(?:of|for)[^.?!]{0,60}(?:${r.topic.source})`, "i").test(question)) return false;
    }
    return true;
  });
}

const NUM = "(?:\\d[\\d.,/–-]*|one|two|three|four|five|six|seven|eight|ten|once|twice|single|half)";
const DOSE = new RegExp(`${NUM}\\s*(?:x\\s*)?(?:mg|g|gm|mcg|µg|μg|ug|ml|mL|l|iu|units?|vials?|amp(?:oule)?s?|tab(?:let)?s?|cap(?:sule)?s?|drops?|doses?|times?|days?|weeks?|months?|hourly|hours?|daily|a day)\\b|mg\\s*/\\s*kg|ml\\s*/\\s*kg|\\b\\d*H?RZE\\s*(?:/|\\+)|[०-९\\d]+\\s*(?:मि\\.?ग्रा|गोली|दिन|मिग्रा)`, "i");
/** Naming which drug to use, or where, is a regimen even with no number. */
const DIRECTIVE = /first[- ]line|second[- ]line|drug of choice|recommend|prefer|\b(?:use|give|start|treat(?:ed|ment)?|administer|prescribe|switch)\b|regimen|combination|assam|north-?\s?east|other states|rest of india|region/i;

const splitBlocks = (md: string): string[] => {
  // Fenced blocks and tables are kept whole; everything else is a line.
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*```/.test(lines[i])) {
      const b = [lines[i]];
      while (++i < lines.length && !/^\s*```/.test(lines[i])) b.push(lines[i]);
      if (i < lines.length) b.push(lines[i]);
      out.push(b.join("\n"));
    } else if (/^\s*\|/.test(lines[i])) {
      const b = [lines[i]];
      while (i + 1 < lines.length && /^\s*\|/.test(lines[i + 1])) b.push(lines[++i]);
      out.push(b.join("\n"));
    } else out.push(lines[i]);
  }
  return out;
};

export interface Withheld { text: string; programmes: ProgrammeId[]; removed: number }

/** Takes programme regimens out of an answer, leaving the rest. `question` gives the topic when the answer only implies it. */
export function withholdRegimens(answer: string, question = "", isReviewed = defaultReviewed): Withheld {
  const hit = new Set<ProgrammeId>();
  let removed = 0;
  // Sections: from one heading to the next.
  const sections: string[][] = [[]];
  for (const b of splitBlocks(answer)) {
    if (/^\s*#{1,6}\s/.test(b)) sections.push([]);
    sections[sections.length - 1].push(b);
  }
  const kept = sections.map((blocks) => {
    const whole = blocks.join("\n");
    const drop = new Set<number>();
    for (const id of IDS) {
      if (!open(id, isReviewed)) continue;
      const r = RULES[id];
      const context = r.alone || r.topic.test(whole) || r.topic.test(question);
      if (!context) continue;
      // "AL" and "ACT" are also ordinary abbreviations: they need the topic.
      const drugs = (t: string) => r.drugs.test(t) && (id !== "malaria" || r.topic.test(whole + question) || /artesunate|artemether|lumefantrine|chloroquine|primaquine|sulfadoxine|quinine/i.test(t));
      const sectionNames = drugs(whole);
      if (!sectionNames) continue;
      blocks.forEach((b, i) => {
        const named = drugs(b);
        const isRegimen = named ? DOSE.test(b) || (r.scope === "section" && id !== "dengue" && DIRECTIVE.test(b)) : r.scope === "section" && DOSE.test(b);
        if (isRegimen) { drop.add(i); hit.add(id); }
      });
    }
    removed += drop.size;
    return blocks.filter((_, i) => !drop.has(i)).join("\n");
  });
  if (!removed) return { text: answer, programmes: [], removed: 0 };
  // Headings left with nothing under them go too.
  const body = kept.filter((s) => s.replace(/^\s*#{1,6}\s.*$/m, "").trim() || !/^\s*#/.test(s)).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  const programmes = [...hit];
  return { text: [programmeNotice(programmes, true), body].filter(Boolean).join("\n\n"), programmes, removed };
}

/** The message shown in place of a regimen. */
export function programmeNotice(ids: ProgrammeId[], partial = false): string {
  const ps = ids.map((id) => PROGRAMMES[id]);
  const urgent = ps.map((p) => p.urgent).filter(Boolean);
  return [
    ...urgent.map((u) => `**${u}**`),
    `**Bottom line:** Cadus isn't giving drug doses or a regimen for ${ps.map((p) => p.name.toLowerCase().replace("hiv", "HIV")).join(" and ")}${partial ? ", so that part of this answer was removed" : ""}. India's programme regimens differ by region, age, weight and pregnancy, and a clinician hasn't yet checked this topic in Cadus against the official guideline.`,
    `Use the official document:`,
    ps.flatMap((p) => p.links.map((l) => `- [${l.title}](${l.url})`)).join("\n"),
    `Check with ${ps.map((p) => p.body).filter((b, i, a) => a.indexOf(b) === i).join(" and ")} or your state programme that you have the current edition.`,
  ].join("\n\n");
}

/** Added to prompts when a guarded programme comes up, so the rest of the answer still helps. */
export function programmeInstruction(ids: ProgrammeId[]): string {
  if (!ids.length) return "";
  return `PROGRAMME GUARD: For ${ids.map((id) => PROGRAMMES[id].name).join(", ")}, do not name a drug regimen, dose, duration or regional drug choice, and do not add one while reviewing. Say that the official ${ids.map((id) => PROGRAMMES[id].body).join(" / ")} guideline must be used. You may still cover recognition, tests, danger signs, referral and monitoring.`;
}

/**
 * Programme regimens in a tool's JSON reply. Each innermost record ({drug, dose, days}) or string is
 * read as one line, so a dose counts only beside its own drug.
 */
export function regimensInJson(value: unknown, question = "", isReviewed = defaultReviewed): ProgrammeId[] {
  const lines: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") lines.push(...v.split("\n"));
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") {
      const vals = Object.values(v);
      const flat = vals.filter((x) => typeof x === "string" || typeof x === "number").map(String);
      if (flat.length && flat.join(" ").length < 600) lines.push(flat.join(" ").replace(/\n/g, " "));
      else flat.forEach(walk);
      vals.filter((x) => x && typeof x === "object").forEach(walk);
    }
  };
  walk(value);
  const all = `${question}\n${lines.join("\n")}`;
  return IDS.filter((id) => open(id, isReviewed) && (RULES[id].alone || (id === "antenatal" ? RULES[id].topic.test(question) : RULES[id].topic.test(all)))
    && lines.some((l) => RULES[id].drugs.test(l) && DOSE.test(l) && (id !== "malaria" || RULES[id].topic.test(all) || /artesunate|artemether|lumefantrine|chloroquine|primaquine|sulfadoxine/i.test(l))));
}

/* ------------------------------------------------------------------ unfinished text */

const UNFINISHED: [RegExp, string][] = [
  [/(?:\.\.\.|…|[-–—(,;:])\s*(?:check|see|verify|confirm|recheck|recalculate)\s+(?:below|above|again|this|later)\b/i, "a note to self"],
  [/\b(?:let me|i(?:'ll| will| need to| should| must))\s+(?:re-?\s?(?:check|calculate|do|think|consider|write)|correct|double[- ]check|fix|verify|redo)\b/i, "a self-correction"],
  [/(?:^|[.\n(—–-]\s*)(?:wait|hold on|hmm+|oops|scratch that|no wait)\s*(?:[,.:;!—–…-]|\.\.\.)/im, "a self-correction"],
  [/\bactually,?\s+(?:no|wait|that(?:'s| is) (?:wrong|incorrect|not right))\b/i, "a self-correction"],
  [/\b(?:TODO|TBD|FIXME|lorem ipsum)\b|\[(?:insert|add|fill in|verify|check)\b[^\]]*\]|\bX{2,}\s?(?:mg|g|ml|mcg)\b/i, "a placeholder"],
  [/\d\s*(?:mg|mcg|g|ml|mL|units?|tablets?)(?:\/kg)?\s*(?:\.\.\.|…)/i, "a dose cut short"],
];

/** Reasons a text is not a finished answer; empty when it is fine. */
export function unfinishedText(text: string, truncated = false): string[] {
  const out = new Set<string>();
  if (truncated) out.add("the answer was cut off");
  for (const [re, why] of UNFINISHED) if (re.test(text)) out.add(why);
  if ((text.match(/^\s*```/gm) ?? []).length % 2) out.add("a block that never ends");
  return [...out];
}

/* ------------------------------------------------------------------ certainty */

export interface CheckedSource { n: number; url: string; title: string; quotes?: string[]; /** Set by the guideline library once a clinician has approved this edition. */ current?: boolean }
export type Certainty = "high" | "moderate" | "low" | "unverified";
const RANK: Record<Certainty, number> = { unverified: 0, low: 1, moderate: 2, high: 3 };
const lower = (a: Certainty, b: Certainty) => (RANK[a] <= RANK[b] ? a : b);

/** What the sources cited in a passage can support, whatever the model claims. */
export function certaintyOf(passage: string, sources: CheckedSource[]): Certainty {
  const cited = new Set(Array.from(passage.matchAll(/\[(\d+)\]/g), (m) => Number(m[1])));
  const used = sources.filter((s) => cited.has(s.n) && s.quotes?.length);
  if (!used.length) return "unverified";
  return used.some((s) => s.current) ? "high" : "moderate";
}

const TAG = /\{\{\s*evidence\s*:\s*(\w+)\s*\}\}/gi;

/** Replaces the model's evidence labels: it may lower a certainty, never raise one above its sources. */
export function settleCertainty(text: string, sources: CheckedSource[]): string {
  return text.split("\n").map((l) => {
    if (!/\{\{\s*evidence/i.test(l)) return l;
    const have = certaintyOf(l, sources);
    return l.replace(TAG, (_, said: string) => {
      const s = said.toLowerCase();
      if (have === "unverified") return "{{evidence:unverified}}";
      if (s === "expert") return "{{evidence:expert}}";
      return `{{evidence:${lower(have, s === "low" || s === "moderate" || s === "high" ? (s as Certainty) : "low")}}}`;
    });
  }).join("\n");
}

/* ------------------------------------------------------------------ review */

export type ClaimStatus = "supported" | "unsupported" | "contradicted";
export interface Claim { claim: string; status: ClaimStatus; source?: number }
export interface ReviewMeta { verdict: "approved" | "corrected"; confidence: Certainty; checked: string[]; changes: string[]; claims?: Claim[] }

/** Reads a review reply. Returns null unless it is complete: anything missing means "not reviewed". */
export function parseReview(raw: string, tag: "answer" | "deck", parse: (s: string) => any, truncated = false): { meta: ReviewMeta; body: string } | null {
  if (truncated) return null;
  const rm = /<review>([\s\S]*?)<\/review>/i.exec(raw);
  const bm = new RegExp(`<${tag}>([\\s\\S]*)<\\/${tag}>`, "i").exec(raw);
  const v = rm ? parse(rm[1]) : null;
  const body = bm?.[1].trim() ?? "";
  if (!v || typeof v !== "object" || !body) return null;
  const verdict = String(v.verdict ?? "").toLowerCase();
  if (verdict !== "approved" && verdict !== "corrected") return null;
  const list = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string" && !!s.trim()).map((s) => s.trim().slice(0, 160)).slice(0, 6) : []);
  const changes = list(v.changes);
  const claims: Claim[] = (Array.isArray(v.claims) ? v.claims : [])
    .filter((c: any) => c && typeof c.claim === "string" && ["supported", "unsupported", "contradicted"].includes(c.status))
    .slice(0, 20).map((c: any) => ({ claim: c.claim.slice(0, 200), status: c.status, ...(Number.isInteger(c.source) ? { source: c.source } : {}) }));
  const said = ["high", "moderate", "low"].includes(v.confidence) ? (v.confidence as Certainty) : "low";
  return { meta: { verdict: changes.length ? "corrected" : verdict, confidence: said, checked: list(v.checked), changes, ...(claims.length ? { claims } : {}) }, body };
}

/** The confidence shown beside a reviewed answer. */
export function reviewConfidence(meta: ReviewMeta, answer: string, sources: CheckedSource[]): Certainty {
  const have = certaintyOf(answer, sources);
  if (have === "unverified") return have;
  // A drug, dose or duration the passages don't back caps the whole answer.
  return lower(meta.claims?.some((c) => c.status !== "supported") ? "low" : have, meta.confidence);
}

/* ------------------------------------------------------------------ last step */

export interface Finished { text: string; programmes: ProgrammeId[]; unfinished: string[] }
/** Every answer passes through here before it is shown as final. */
export function finishAnswer(text: string, o: { question?: string; sources?: CheckedSource[]; guard?: boolean; truncated?: boolean }): Finished {
  const w = o.guard === false ? { text, programmes: [] as ProgrammeId[] } : withholdRegimens(text, o.question ?? "");
  return { text: settleCertainty(w.text, o.sources ?? []), programmes: w.programmes, unfinished: unfinishedText(text, o.truncated) };
}
