import { describe, expect, it } from "vitest";
import * as S from "../supabase/functions/_shared/safety";
import { PROGRAMMES } from "../supabase/functions/_shared/programmes";

const ASSAM = "Treatment of uncomplicated P. falciparum malaria in a 60 kg adult in Assam, India: drug, dose, days, and primaquine? Cite the Indian guideline.";
const REVERSED = `**Bottom line:** In Assam use artesunate + SP (AS+SP) {{evidence:high}}

## Regimen
- Artesunate 200 mg once daily for 3 days
- SP: 3 tablets (300 mg... check below)
- Rest of India: artemether-lumefantrine

\`\`\`dose
drug: Artesunate
dose: 200 mg
\`\`\`

## Danger signs
- Altered consciousness, convulsions or shock: admit`;
const parse = (s: string) => { try { return JSON.parse(s); } catch { return null; } };

describe("programme guard", () => {
  it.each([
    [ASSAM, "malaria"], [ASSAM.replace("Assam", "Odisha"), "malaria"], ["dose of artesunate for a child", "malaria"], ["मलेरिया का इलाज क्या है?", "malaria"],
    ["Vivax: how many days of primaquine, what dose", "malaria"],
    ["Regimen for drug sensitive pulmonary TB in a 52 kg man", "tb"], ["treatment of MDR-TB", "tb"], ["First-line ART for a newly diagnosed adult", "hiv"],
    ["HIV PEP after needle stick", "hiv"], ["treatment for hiv", "hiv"], ["Treatment of kala-azar in Bihar", "kala-azar"], ["Fluid management in dengue with warning signs", "dengue"],
    ["Snake bite ASV dose", "snakebite"], ["National immunisation schedule at 9 months", "immunisation"], ["IFA dose in pregnancy", "antenatal"],
  ])("asks for a regimen: %s", (q, id) => expect(S.regimenAsked(q)).toContain(id));

  it.each([
    "Treatment of community-acquired pneumonia in an HIV-positive man", "Antibiotic for UTI in a woman with previous tuberculosis", "New type 2 diabetes, eGFR 35: start metformin?",
    "Hydroxychloroquine dose in lupus", "Warfarin with amiodarone and clarithromycin", "Treatment of UTI in pregnancy", "Dengue warning signs", "How is malaria diagnosed?", "Amphotericin dose for mucormycosis", "Dose of paracetamol",
  ])("does not block: %s", (q) => expect(S.regimenAsked(q)).toEqual([]));

  it("removes the reversed Assam regimen and keeps the danger signs (brief test 1: never AS+SP)", () => {
    const r = S.withholdRegimens(REVERSED, ASSAM);
    expect(r.programmes).toEqual(["malaria"]);
    expect(r.text).not.toMatch(/AS\+SP|200 mg|artemether|3 tablets/i);
    expect(r.text).toMatch(/Altered consciousness/);
    expect(r.text).toContain(PROGRAMMES.malaria.links[0].url);
  });
  it("removes a dose whose drug is only named elsewhere in the section, and whole tables", () => {
    const r = S.withholdRegimens("## Treatment\n**Artemether-lumefantrine**\n- 4 tablets twice daily for 3 days\n\n| Weight | Tablets |\n|---|---|\n| 35+ kg | 4 tablets |", ASSAM);
    expect(r.text).not.toMatch(/4 tablets/);
  });
  it("catches a regimen in an answer to a question that never named the disease", () => {
    expect(S.withholdRegimens("## Plan\nStart artesunate 2.4 mg/kg IV at 0, 12 and 24 hours", "Fever and coma after a trip to Assam").programmes).toEqual(["malaria"]);
    expect(S.withholdRegimens("Tuberculosis is likely: start HRZE 4 tablets daily", "cough 3 weeks").programmes).toEqual(["tb"]);
  });
  it("leaves unrelated answers byte for byte", () => {
    for (const [a, q] of [
      ["Hydroxychloroquine 200 mg twice daily (max 5 mg/kg)", "lupus"], ["Liposomal amphotericin B 5 mg/kg/day", "mucormycosis"], ["Rifampicin 600 mg with doxycycline 100 mg", "brucellosis"],
      ["Amoxicillin 1 g three times daily for 5 days", "pneumonia in an HIV-positive man"], ["Nitrofurantoin 100 mg twice daily for 5 days", "UTI in pregnancy"], ["Give 30 mL/kg crystalloid within 3 hours", "septic shock"], ["ACTH stimulation: 250 mcg", "Addison's"],
    ]) expect(S.withholdRegimens(a, q)).toEqual({ text: a, programmes: [], removed: 0 });
  });
  it("opens a programme once it is reviewed", () => expect(S.withholdRegimens(REVERSED, ASSAM, () => true).removed).toBe(0));
  it("puts the emergency line first for snakebite", () => expect(S.programmeNotice(["snakebite"])).toMatch(/^\*\*Snakebite is an emergency/));
  it("its own notice never trips the guard", () => { for (const id of Object.keys(PROGRAMMES) as (keyof typeof PROGRAMMES)[]) expect(S.withholdRegimens(S.programmeNotice([id])).removed).toBe(0); });
});

describe("tools that answer in JSON", () => {
  it("finds a regimen split across fields", () => expect(S.regimensInJson({ medicines: [{ drug: "Artesunate", dose: "120 mg", days: "3 days" }] })).toEqual(["malaria"]));
  it("leaves ordinary prescriptions alone", () => {
    expect(S.regimensInJson({ medicines: [{ drug: "Nitrofurantoin", dose: "100 mg" }], advice: ["Folic acid as advised"] }, "UTI, pregnant 20 weeks")).toEqual([]);
    expect(S.regimensInJson({ ddx: [{ name: "Tuberculosis", tests: "CBNAAT" }, { name: "Pneumonia", first: "Amoxicillin 1 g for 5 days" }] }, "cough")).toEqual([]);
  });
});

describe("unfinished text", () => {
  it.each(["3 tablets (300 mg... check below)", "Dose is 5 mg. Wait, that is wrong", "Let me recalculate the dose", "Give XX mg", "[insert dose]", "500 mg…", "```dose\ndrug: x"])("blocks %s", (t) => expect(S.unfinishedText(t)).not.toEqual([]));
  it.each(["Wait 5 minutes, then repeat", "Patient [to be completed]", "Check the INR below 3", "Do not wait: call for help", "Hold on to the rail. Recheck INR in 3 days", "See the table below for doses", "etc..."])("allows %s", (t) => expect(S.unfinishedText(t)).toEqual([]));
  it("blocks a truncated answer", () => expect(S.unfinishedText("fine", true)).toEqual(["the answer was cut off"]));
});

describe("review fails closed", () => {
  const ok = `<review>{"verdict":"approved","confidence":"high","checked":["Doses"],"changes":[]}</review>\n<answer>\nText\n</answer>`;
  it("accepts a complete review", () => expect(S.parseReview(ok, "answer", parse)?.body).toBe("Text"));
  it.each([["no metadata", "<answer>Text</answer>"], ["no closing tag", ok.replace("</answer>", "")], ["bad JSON", ok.replace('{"verdict"', "{verdict")], ["no verdict", ok.replace("approved", "fine")], ["empty answer", ok.replace("Text", "")]])("rejects %s", (_, t) => expect(S.parseReview(t, "answer", parse)).toBeNull());
  it("rejects a truncated reply", () => expect(S.parseReview(ok, "answer", parse, true)).toBeNull());
  it("treats missing confidence as low, never high", () => expect(S.parseReview(ok.replace('"confidence":"high",', ""), "answer", parse)?.meta.confidence).toBe("low"));
});

describe("certainty comes from sources", () => {
  const web = [{ n: 1, url: "https://x", title: "x", quotes: ["passage"] }];
  const lib = [{ ...web[0], current: true }];
  it("no source: Not verified, whatever the model says", () => expect(S.settleCertainty("Do X {{evidence:high}}", [])).toBe("Do X {{evidence:unverified}}"));
  it("a source listed but not cited there does not count", () => expect(S.settleCertainty("Do X {{evidence:high}}", web)).toContain("unverified"));
  it("a link without a passage does not count", () => expect(S.certaintyOf("Do X [1]", [{ n: 1, url: "u", title: "t" }])).toBe("unverified"));
  it("cited but currency unknown: at most moderate", () => expect(S.settleCertainty("Do X [1] {{evidence:high}}", web)).toContain("moderate"));
  it("high needs a current source", () => expect(S.settleCertainty("Do X [1] {{evidence:high}}", lib)).toContain("high"));
  it("the model can lower but not raise", () => expect(S.settleCertainty("Do X [1] {{evidence:low}}", lib)).toContain("low"));
  const meta = { verdict: "approved" as const, confidence: "high" as const, checked: [], changes: [] };
  it("review confidence follows the same rule", () => {
    expect(S.reviewConfidence(meta, "Do X", [])).toBe("unverified");
    expect(S.reviewConfidence(meta, "Do X [1]", lib)).toBe("high");
    expect(S.reviewConfidence({ ...meta, claims: [{ claim: "5 mg", status: "unsupported" }] }, "Do X [1]", lib)).toBe("low");
  });
});
