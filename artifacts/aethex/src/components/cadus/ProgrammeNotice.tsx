import { ShieldAlert } from "lucide-react";
import { PROGRAMMES, type ProgrammeId } from "../../../../../supabase/functions/_shared/programmes";

/** Tools with typed-in regimens for India's national programmes that no clinician has checked against a stored source yet. */
const TOOL_PROGRAMMES: Record<string, ProgrammeId[]> = {
  fevers: ["malaria"], tb: ["tb"], hiv: ["hiv", "tb"], needlestick: ["hiv"], dengue: ["dengue"], poison: ["snakebite"],
  emergency: ["snakebite"], dosecard: ["snakebite"], vaccines: ["immunisation"], antenatal: ["antenatal", "immunisation"],
  anaemia: ["antenatal"], anaemiapreg: ["antenatal"], drugs: ["malaria", "tb", "snakebite", "antenatal"], paeds: ["immunisation"],
};

export function ProgrammeNotice({ view }: { view: string }) {
  const open = (TOOL_PROGRAMMES[view] ?? []).map((id) => PROGRAMMES[id]).filter((p) => !p.reviewed);
  if (!open.length) return null;
  return (
    <div className="cx-rvwarn cx-prog" role="note" data-programme-notice={view}>
      <ShieldAlert size={15} />
      <span>
        <b>Needs clinician review.</b> The {open.map((p) => p.name).join(", ")} doses and schedules in this tool haven't been checked against the current official guideline. Use the official document:{" "}
        {open.flatMap((p) => p.links).map((l, i) => <span key={l.url}>{i > 0 && " · "}<a href={l.url} target="_blank" rel="noopener noreferrer">{l.title}</a></span>)}
      </span>
    </div>
  );
}
