"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** While any agent is queued or working, re-fetch the server page so desks show live status. */
export function LiveRefresh({ active, everyMs = 5000 }: { active: boolean; everyMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => router.refresh(), everyMs);
    return () => clearInterval(id);
  }, [active, everyMs, router]);
  return null;
}
