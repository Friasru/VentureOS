"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";

/** In-page two-step approval avoids browser-native confirm dialogs blocking the form. */
export function ApproveButton({ live = false, note, label = "Approve and run this exact action" }: { live?: boolean; note?: string; label?: string }) {
  const [confirming, setConfirming] = useState(false);
  const { pending } = useFormStatus();

  if (!confirming) {
    return (
      <button type="button" className="ok" onClick={() => setConfirming(true)} disabled={pending}>
        {label}
      </button>
    );
  }

  return (
    <div className="approval-confirm" role="group" aria-label="Confirm approval">
      <p className="small" role="status" style={live ? { color: "var(--warn)" } : undefined}>
        This approves the exact action shown above, once, and runs it now. {note}
      </p>
      <div className="row">
        <button type="submit" className="ok" disabled={pending}>
          {pending ? "Approving and running…" : live ? "Confirm: approve and run live" : "Confirm: approve and run"}
        </button>
        <button type="button" onClick={() => setConfirming(false)} disabled={pending}>
          Cancel
        </button>
      </div>
    </div>
  );
}
