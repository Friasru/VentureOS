import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { ready } from "@/server/db";
import { getSettings, pendingCount } from "@/server/repo";
import { Nav } from "@/components/Nav";
import { globalPauseAction } from "@/server/actions";
import { ConfirmButton } from "@/components/ConfirmButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "VentureOS", description: "Multi-venture operator cockpit" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await ready();
  const s = getSettings();
  const pending = pendingCount();
  return (
    <html lang="en">
      <body>
        <div className="shell">
          <aside className="side">
            <div className="brand">
              VentureOS<span>Operator cockpit</span>
            </div>
            <Nav pending={pending} />
          </aside>
          <div className="main">
            <header className="topbar">
              <span className="banner" title="Company cycles run automatically. Bounded non-publishing actions may run under policy; posts, releases, updates and listings wait for upload.">
                Autopilot active · final uploads need you
              </span>
              {s.global_paused ? <span className="banner bad">Global pause ON — new work stopped</span> : null}
              <span className="spacer" />
              <Link href="/approvals?status=pending" className="small">
                {pending} pending approval{pending === 1 ? "" : "s"}
              </Link>
              <form action={globalPauseAction} className="inline">
                <input type="hidden" name="paused" value={s.global_paused ? "0" : "1"} />
                <ConfirmButton
                  className={s.global_paused ? "ok" : "danger"}
                  message={s.global_paused ? "Resume all work?" : "Pause all new work? Existing history is kept and nothing is cancelled or reversed."}
                >
                  {s.global_paused ? "Resume all" : "Pause all"}
                </ConfirmButton>
              </form>
            </header>
            {children}
          </div>
        </div>
      </body>
    </html>
  );
}
