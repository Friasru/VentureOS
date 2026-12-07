// Pure text layout for rendered short videos. Shared by the renderer and the acceptance checks, so an agent's
// text is accepted only if it fits the screen the operator will review.

/** Opening card: 4 lines of 22 characters. Storyboard cards: 5 lines of 23 characters. */
export const HOOK_LAYOUT = { maxChars: 22, maxLines: 4 } as const;
export const SHOT_LAYOUT = { maxChars: 23, maxLines: 5 } as const;

export function wrapVideoText(value: string, maxChars: number): string[] {
  const words = value.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const raw of words) {
    // A single word longer than a line (a URL, say) is split so it never runs off the frame.
    const pieces = raw.length > maxChars ? (raw.match(new RegExp(`.{1,${maxChars}}`, "g")) ?? [raw]) : [raw];
    for (const word of pieces) {
      if (line && `${line} ${word}`.length > maxChars) {
        lines.push(line);
        line = word;
      } else line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** At most `maxLines` lines; when text is cut, the last line ends in an ellipsis instead of silently dropping words. */
export function fitVideoText(value: string, maxChars: number, maxLines: number): string[] {
  const lines = wrapVideoText(value, maxChars);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = `${kept[maxLines - 1].slice(0, maxChars - 1).trimEnd()}…`;
  return kept;
}

export const fitsVideoCard = (value: string, layout: { maxChars: number; maxLines: number }) => wrapVideoText(value, layout.maxChars).length <= layout.maxLines;
