"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  ["/", "Overview", "⌂"],
  ["/company", "Company loop", "◎"],
  ["/ventures", "Ventures", "▦"],
  ["/work", "Work & agents", "▣"],
  ["/trends", "Trends & ideas", "✦"],
  ["/approvals", "Approvals", "✓"],
  ["/performance", "Performance", "↗"],
  ["/activity", "Activity", "◷"],
  ["/settings", "Settings", "⚙"],
] as const;

export function Nav({ pending }: { pending: number }) {
  const path = usePathname();
  return (
    <nav className="nav" aria-label="Main">
      {ITEMS.map(([href, label, icon]) => {
        const current = href === "/" ? path === "/" : path.startsWith(href);
        return (
          <Link key={href} href={href} aria-current={current ? "page" : undefined}>
            <span className="nav-label"><span className="nav-icon" aria-hidden="true">{icon}</span>{label}</span>
            {href === "/approvals" && pending > 0 ? <span className="count" aria-label={`${pending} pending`}>{pending}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
