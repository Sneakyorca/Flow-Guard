"use client";

/**
 * The run's video. Mobile runs are tall (390 × 844), so the video sits centred on a quiet
 * stage instead of stretching edge to edge. `sample` labels the sample recording as such.
 */
export function ReplayPlayer({ videoUrl, poster, label = "390 × 844 · phone", sample = false }: { videoUrl: string; poster?: string; label?: string; sample?: boolean }) {
  return (
    <section className="panel player" aria-label={sample ? "Sample recording" : "Recording"}>
      <div className="player-bar">
        <span>{sample ? "Sample recording" : "Recording"}</span>
        <span className="mono">{label}</span>
      </div>
      <div className="player-stage">
        <video className="video" src={videoUrl} poster={poster} controls playsInline preload="metadata" aria-label={sample ? "Recording of a test shop where Pay now does nothing" : "Recording of this run"} />
      </div>
      {sample && <p className="player-note">A real recording of a test shop we built with a broken “Pay now” button. Your runs record your own site the same way.</p>}
    </section>
  );
}
