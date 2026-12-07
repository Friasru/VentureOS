"use client";
import { useEffect, useState } from "react";

const KEY = "ventureos-motion";

/** Per-viewer animation switch. The OS "reduce motion" setting always wins. */
export function MotionToggle() {
  const [off, setOff] = useState(false);
  const [system, setSystem] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setSystem(mq.matches);
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch {}
    const isOff = saved === "off";
    setOff(isOff);
    document.documentElement.dataset.motion = isOff ? "off" : "on";
  }, []);

  const toggle = () => {
    const next = !off;
    setOff(next);
    document.documentElement.dataset.motion = next ? "off" : "on";
    try {
      localStorage.setItem(KEY, next ? "off" : "on");
    } catch {}
  };

  if (system) return <span className="px-chip">Animations off (system setting)</span>;
  return (
    <button type="button" className="px-btn" aria-pressed={off} onClick={toggle}>
      Reduce motion: {off ? "On" : "Off"}
    </button>
  );
}
