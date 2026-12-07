"use client";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="card" role="alert" style={{ marginTop: 16 }}>
      <h1>Something failed</h1>
      <p className="muted">The page could not be loaded. No action was taken. Nothing was published or charged.</p>
      {error.digest && <p className="small mono">Reference: {error.digest}</p>}
      <button type="button" onClick={reset}>Try again</button>
    </div>
  );
}
