// Pure checks for a Night Reel 3D film spec written by an agent (format: the studio's slate3d/AUTHORING.md).
// VentureOS films are fiction only: its agents cannot verify sources, so the true-story format is not allowed.

export const FILM_CHANNELS = ["last_signal", "paper_lanterns", "static_hour", "quiet_room"] as const;
export const FILM_SHOTS = { min: 9, max: 16 } as const;
export const FILM_WORDS = { min: 110, max: 200 } as const;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const words = (s: string) => s.replace(/\*/g, "").split(/\s+/).filter(Boolean).length;

export interface FilmSpecCheck {
  spec: Obj | null;
  problems: string[];
  shots: number;
  narrationWords: number;
  narration: string;
}

/** Parse and check an agent's film spec. Does not modify it; `problems` is empty when it may go to the renderer. */
export function checkFilmSpec(raw: unknown): FilmSpecCheck {
  const out: FilmSpecCheck = { spec: null, problems: [], shots: 0, narrationWords: 0, narration: "" };
  let spec: unknown = raw;
  if (typeof raw === "string") {
    try {
      spec = JSON.parse(raw);
    } catch {
      out.problems.push("filmSpec is not valid JSON.");
      return out;
    }
  }
  if (!isObj(spec)) {
    out.problems.push("filmSpec must be a JSON object.");
    return out;
  }
  out.spec = spec;
  const p = out.problems;
  if (!FILM_CHANNELS.includes(spec.channel as (typeof FILM_CHANNELS)[number])) p.push(`channel must be one of ${FILM_CHANNELS.join(", ")} (fiction series only).`);
  if (spec.classification !== "fiction") p.push('classification must be "fiction".');
  if ("sources" in spec && Array.isArray(spec.sources) && spec.sources.length) p.push("Fiction films have no sources; remove them (true stories are not made here).");
  for (const k of ["title", "logline"]) if (typeof spec[k] !== "string" || !(spec[k] as string).trim()) p.push(`${k} is required.`);
  if (!spec.set) p.push("set is required (apartment, interrogation, sky, hangar_tank, airfield or sleep_lab).");
  if (!isObj(spec.cast) || !Object.keys(spec.cast).length) p.push("cast needs at least one character.");
  if (!isObj(spec.end) || typeof (spec.end as Obj).question !== "string") p.push("end.question is required.");
  const shots = Array.isArray(spec.shots) ? spec.shots : [];
  out.shots = shots.length;
  if (shots.length < FILM_SHOTS.min || shots.length > FILM_SHOTS.max) p.push(`Needs ${FILM_SHOTS.min}–${FILM_SHOTS.max} shots; has ${shots.length}.`);
  const vos: string[] = [];
  shots.forEach((sh, i) => {
    if (!isObj(sh)) {
      p.push(`Shot ${i + 1} is not an object.`);
      return;
    }
    if (!isObj(sh.cam)) p.push(`Shot ${i + 1} needs a cam.`);
    if (typeof sh.vo === "string") vos.push(sh.vo);
  });
  if (shots.length && !(isObj(shots[0]) && typeof (shots[0] as Obj).vo === "string" && ((shots[0] as Obj).vo as string).trim())) p.push("The hook must be spoken in the first shot (shot 1 needs vo).");
  out.narration = vos.join(" ");
  out.narrationWords = words(out.narration);
  if (out.narrationWords < FILM_WORDS.min || out.narrationWords > FILM_WORDS.max)
    p.push(`Narration must be ${FILM_WORDS.min}–${FILM_WORDS.max} words (40–90 s); has ${out.narrationWords}.`);
  return out;
}
