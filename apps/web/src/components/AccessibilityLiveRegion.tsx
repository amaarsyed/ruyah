import type { PresentationState } from "@ruyah/protocol";

export function AccessibilityLiveRegion({
  presentation,
}: {
  readonly presentation: PresentationState;
}) {
  const ayah = presentation.currentAyah;
  const announcement = ayah
    ? `${ayah.surahNameTransliteration}, ayah ${ayah.ayahId}. ${ayah.translationText}`
    : presentation.runtimeState === "LISTENING"
      ? "Listening for Qur'an recitation."
      : "";

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      style={{
        position: "absolute",
        width: 1,
        height: 1,
        overflow: "hidden",
        clip: "rect(0 0 0 0)",
        whiteSpace: "nowrap",
      }}
    >
      {announcement}
    </div>
  );
}
