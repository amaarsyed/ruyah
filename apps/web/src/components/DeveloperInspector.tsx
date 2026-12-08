import { useRuyahStore } from "../store/useRuyahStore";

/**
 * Internal ML inference & runtime observability panel.
 * Kept completely outside the normal immersive experience (toggle with Shift+D or ?debug=1).
 */
export function DeveloperInspector() {
  const {
    inspectorOpen,
    presentation,
    telemetry,
    rejectedEventsCount,
    recentEvents,
    inferenceSource,
    pauseSession,
    resumeSession,
    stepPlayback,
    exportTelemetryJson,
    setInspectorOpen,
  } = useRuyahStore();

  if (!inspectorOpen) return null;

  const handleExport = () => {
    const json = exportTelemetryJson();
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(json).catch(() => {});
    }
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ruyah-trace-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const audioBarPct = Math.min(100, Math.max(0, ((presentation.audioActivityDbfs + 80) / 80) * 100));

  return (
    <aside
      aria-label="Developer Telemetry Inspector"
      style={{
        position: "fixed",
        top: 16,
        right: 16,
        bottom: 16,
        width: 390,
        zIndex: 50,
        background: "rgba(11, 13, 17, 0.94)",
        border: "1px solid rgba(245, 241, 232, 0.14)",
        borderRadius: 18,
        padding: 16,
        display: "flex",
        flexDirection: "column",
        gap: 12,
        fontSize: 12,
        color: "#E5E7EB",
        overflow: "hidden",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <strong style={{ letterSpacing: "0.08em", color: "#4EC99A" }}>
          RUYAH INSPECTOR (Shift+D)
        </strong>
        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" className="seg-btn" onClick={handleExport}>
            Export Trace
          </button>
          <button type="button" className="seg-btn" onClick={() => setInspectorOpen(false)}>
            Close
          </button>
        </div>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 8,
          padding: 10,
          borderRadius: 12,
          background: "rgba(255,255,255,0.03)",
        }}
      >
        <div>
          <div style={{ color: "#9CA3AF" }}>Runtime FSM</div>
          <strong style={{ color: "#F5F1E8" }}>{presentation.runtimeState}</strong>
        </div>
        <div>
          <div style={{ color: "#9CA3AF" }}>Provider</div>
          <strong>{telemetry.executionProvider ?? "—"}</strong>
        </div>
        <div>
          <div style={{ color: "#9CA3AF" }}>Confirmed Pos</div>
          <strong>
            {presentation.confirmedPosition
              ? `${presentation.confirmedPosition.surahId}:${presentation.confirmedPosition.ayahId}#${presentation.confirmedPosition.wordIndex ?? "-"}`
              : "none"}
          </strong>
        </div>
        <div>
          <div style={{ color: "#9CA3AF" }}>Observed Pos</div>
          <strong>
            {presentation.observedPosition
              ? `${presentation.observedPosition.surahId}:${presentation.observedPosition.ayahId}#${presentation.observedPosition.wordIndex ?? "-"}`
              : "none"}
          </strong>
        </div>
        <div>
          <div style={{ color: "#9CA3AF" }}>Infer P50 / P95</div>
          <strong>
            {telemetry.inferenceLatency.p50Ms} / {telemetry.inferenceLatency.p95Ms} ms
          </strong>
        </div>
        <div>
          <div style={{ color: "#9CA3AF" }}>Audio Queue / Drops</div>
          <strong>
            {telemetry.audioQueueDepth} / {telemetry.droppedAudioFrames}
          </strong>
        </div>
        <div>
          <div style={{ color: "#9CA3AF" }}>XR FPS / Drops</div>
          <strong>
            {telemetry.xrEstimatedFps || "—"} fps / {telemetry.xrDroppedFrames}
          </strong>
        </div>
        <div>
          <div style={{ color: "#9CA3AF" }}>Rejected Events</div>
          <strong>{rejectedEventsCount}</strong>
        </div>
      </div>

      <div>
        <div style={{ display: "flex", justifyContent: "space-between", color: "#9CA3AF" }}>
          <span>Live Audio Activity</span>
          <span>{presentation.audioActivityDbfs.toFixed(1)} dBFS</span>
        </div>
        <div
          style={{
            height: 6,
            borderRadius: 99,
            background: "rgba(255,255,255,0.08)",
            marginTop: 4,
            overflow: "hidden",
          }}
        >
          <div
            style={{
              width: `${audioBarPct}%`,
              height: "100%",
              background: "#4EC99A",
            }}
          />
        </div>
      </div>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button type="button" className="seg-btn" onClick={pauseSession}>
          Pause
        </button>
        <button type="button" className="seg-btn" onClick={resumeSession}>
          Resume
        </button>
        {inferenceSource === "demo-playback" && (
          <button type="button" className="seg-btn" onClick={stepPlayback}>
            Step +1 Event
          </button>
        )}
      </div>

      <div style={{ color: "#9CA3AF" }}>
        Event Timeline ({recentEvents.length} recent · {telemetry.totalEvents} total)
      </div>
      <div
        style={{
          flex: 1,
          overflowY: "auto",
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
          fontSize: 11,
          display: "flex",
          flexDirection: "column",
          gap: 4,
          paddingRight: 4,
        }}
      >
        {[...recentEvents].reverse().map((ev, i) => (
          <div
            key={`${ev.sequence}-${i}`}
            style={{
              padding: "5px 8px",
              borderRadius: 6,
              background: "rgba(255,255,255,0.03)",
              borderLeft:
                ev.type === "VerseChanged" || ev.type === "PositionConfirmed"
                  ? "2px solid #4EC99A"
                  : ev.type === "RuntimeError" || ev.type === "TrackingLost"
                    ? "2px solid #D6A85C"
                    : "2px solid rgba(255,255,255,0.15)",
            }}
          >
            <div>
              <strong>{ev.type}</strong>{" "}
              <span style={{ color: "#9CA3AF" }}>#{ev.sequence}</span>
            </div>
            {ev.type === "PositionObserved" && (
              <div style={{ color: "#A8B0B8" }}>
                {ev.position.surahId}:{ev.position.ayahId} w={ev.position.wordIndex ?? "-"}{" "}
                state={ev.trackerState}
                {ev.position.confidence !== undefined
                  ? ` conf=${ev.position.confidence.toFixed(2)}`
                  : ""}
              </div>
            )}
            {ev.type === "PositionConfirmed" && (
              <div style={{ color: "#4EC99A" }}>
                {ev.position.surahId}:{ev.position.ayahId} w={ev.position.wordIndex ?? "-"} (
                {ev.reason})
              </div>
            )}
          </div>
        ))}
      </div>
    </aside>
  );
}
