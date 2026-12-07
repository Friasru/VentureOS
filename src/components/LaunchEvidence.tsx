// What the operator is approving to launch: the exact video, artwork or build, shown before the decision.
import * as repo from "@/server/repo";
import { evidenceProblem } from "@/server/workflow";
import { REQUIRED_BUILD_CHECKS } from "@/server/robloxBuild";
import type { StaticCheck } from "@/roblox/project";
import { Pill } from "@/components/ui";

const frame = { display: "block", width: "min(100%, 360px)", border: "2px solid var(--border)", background: "#10152B" } as const;

export function LaunchEvidence({ p }: { p: repo.Proposal }) {
  const payload = JSON.parse(p.payload) as Record<string, unknown>;
  const media = repo.mediaForTask(p.task_id).find((m) => m.sha256 === payload.mediaSha256) ?? null;
  const art = repo.productAssetForTask(p.task_id);
  const artBound = art && art.sha256 === payload.artworkSha256 ? art : null;
  const problem = evidenceProblem(p.task_id, payload);
  const build = typeof payload.buildSha256 === "string" ? repo.listRobloxBuilds(p.venture_id).find((b) => b.output_sha256 === payload.buildSha256) : undefined;
  const required = new Set<string>(REQUIRED_BUILD_CHECKS);
  const checks = build ? (JSON.parse(build.checks) as StaticCheck[]).filter((c) => required.has(c.name)) : [];

  return (
    <section className="card" aria-labelledby="evidence-h">
      <h2 id="evidence-h">Review the product</h2>
      {problem && <p style={{ color: "var(--warn)" }}>{problem}</p>}

      {media && (
        <>
          <p className="small muted">
            The exact video this approval launches · {media.width} × {media.height} · {media.duration_seconds.toFixed(1)} s · fingerprint{" "}
            <span className="mono">{media.sha256.slice(0, 12)}…</span>
          </p>
          <video controls playsInline preload="metadata" style={{ ...frame, maxHeight: 640 }}>
            <source src={`/api/media/${media.id}`} type="video/mp4" />
            Your browser does not support embedded video.
          </video>
          {payload.syntheticMedia === true && (
            <p className="small" style={{ marginTop: 8 }}>It is disclosed to YouTube as altered or synthetic content (AI-generated visuals or a synthetic voice).</p>
          )}
          {payload.pipelineTest === true && (
            <p className="small" style={{ color: "var(--warn)" }}>
              Pipeline test: the free demo agent re-used the studio&apos;s example film to test rendering. It can never be uploaded. Set a monthly AI cap so the agent writes real films.
            </p>
          )}
          {(media.stills_path || media.contact_path) && (
            <>
              <h3 style={{ marginTop: 12 }}>Screenshots</h3>
              <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
                {media.stills_path && (
                  <figure style={{ margin: 0 }}>
                    <img src={`/api/media/${media.id}?file=stills`} alt="One still per shot" style={{ width: "100%", border: "1px solid var(--border)" }} />
                    <figcaption className="small muted">One frame from every shot</figcaption>
                  </figure>
                )}
                {media.contact_path && (
                  <figure style={{ margin: 0 }}>
                    <img src={`/api/media/${media.id}?file=contact`} alt="Contact sheet of the finished film" style={{ width: "100%", border: "1px solid var(--border)" }} />
                    <figcaption className="small muted">Contact sheet of the finished film</figcaption>
                  </figure>
                )}
              </div>
            </>
          )}
        </>
      )}

      {artBound && (
        <>
          <p className="small muted">
            The exact artwork this approval launches · fingerprint <span className="mono">{artBound.sha256.slice(0, 12)}…</span>. The picture is an
            illustrative mockup, not a photo of a real product.
          </p>
          <img src={`/api/product-assets/${artBound.id}?file=preview`} alt="Illustrative product mockup" style={{ ...frame, background: "transparent", borderRadius: 8 }} />
          <p className="small"><a href={`/api/product-assets/${artBound.id}?file=print`}>Download the print file</a></p>
        </>
      )}

      {p.action_type === "publish_game_update" && (
        <>
          <p className="small">
            Build {build ? <span className="mono">{build.output_sha256?.slice(0, 12)}…</span> : "none bound"} ·{" "}
            <Pill value={build?.status ?? "unverified"} label={build ? `build ${build.status}` : "no passed build"} />
          </p>
          {checks.length > 0 && (
            <ul className="check-list small">
              {checks.map((c) => (
                <li key={c.name}>
                  <Pill value={c.result} /> {c.name}
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {(p.action_type === "publish_game_update" || p.action_type === "enable_purchase" || p.action_type === "publish_game") && (
        <p className="small" style={{ color: "var(--warn)" }}>
          No gameplay screenshots or video yet: VentureOS cannot capture a Roblox game from the server. Play the build in Roblox Studio before approving.
        </p>
      )}

      {!media && !artBound && !["publish_game_update", "enable_purchase", "publish_game"].includes(p.action_type) && (
        <p className="small muted">This proposal has no rendered video or artwork to review. Check the action details above.</p>
      )}
    </section>
  );
}
