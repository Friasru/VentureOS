"use client";
import { useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";

/** Paid task runs use an in-page confirmation instead of a browser-native popup. */
export function RunTaskButton({ paidMessage }: { paidMessage: string }) {
  const { pending } = useFormStatus();
  const [confirming, setConfirming] = useState(false);

  if (confirming) {
    return (
      <div className="paid-confirm" role="group" aria-label="Confirm paid Anthropic API run">
        <p className="small" role="status">{paidMessage}</p>
        <div className="row">
          <button
            type="submit"
            className="primary"
            disabled={pending}
            onClick={(e) => {
              const provider = (e.currentTarget.form?.elements.namedItem("provider") as HTMLSelectElement | null)?.value;
              if (provider !== "anthropic") {
                e.preventDefault();
                setConfirming(false);
              }
            }}
          >
            {pending ? "Working…" : "Confirm paid run"}
          </button>
          <button type="button" disabled={pending} onClick={() => setConfirming(false)}>Cancel</button>
        </div>
      </div>
    );
  }

  return (
    <button
      type="submit"
      className="primary"
      disabled={pending}
      onClick={(e) => {
        const provider = (e.currentTarget.form?.elements.namedItem("provider") as HTMLSelectElement | null)?.value;
        if (provider === "anthropic") {
          e.preventDefault();
          setConfirming(true);
        }
      }}
    >
      {pending ? "Working…" : "Run task"}
    </button>
  );
}

/** Submit button that asks for confirmation before consequential actions. */
export function ConfirmButton({ message, children, className, name, value, disabled }: { message?: string; children: ReactNode; className?: string; name?: string; value?: string; disabled?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name={name}
      value={value}
      className={className}
      disabled={pending || disabled}
      onClick={(e) => {
        if (message && !window.confirm(message)) e.preventDefault();
      }}
    >
      {pending ? "Working…" : children}
    </button>
  );
}
