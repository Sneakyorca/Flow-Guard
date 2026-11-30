// Inside the workspace the sidebar stays put; only the page area shows this placeholder
// while the server loads flows and runs. Shaped like the real page (title, one chart panel,
// a table), so nothing jumps when it arrives.
export default function AppLoading() {
  return (
    <div role="status" aria-live="polite" aria-label="Loading">
      <div className="loading-bar" aria-hidden="true" style={{ marginBottom: 24 }}><i /></div>
      <div className="skel" style={{ width: 200, height: 28, marginBottom: 10 }} />
      <div className="skel" style={{ width: "min(360px, 80%)", height: 14, marginBottom: 28 }} />
      <div className="panel skel-panel" aria-hidden="true">
        <div className="skel" style={{ width: 160, height: 16 }} />
        <div className="skel-bars">{Array.from({ length: 24 }, (_, i) => <i key={i} style={{ height: `${55 + ((i * 37) % 40)}%` }} />)}</div>
      </div>
      <div className="panel" style={{ marginTop: 16, padding: 16 }} aria-hidden="true">
        {Array.from({ length: 4 }, (_, i) => <div key={i} className="skel" style={{ height: 40, marginBottom: i < 3 ? 12 : 0 }} />)}
      </div>
      <span className="sr-only">Loading your workspace…</span>
    </div>
  );
}
