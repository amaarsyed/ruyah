import {
  isSameAyah,
  type PositionObserved,
  type RecitationPosition,
  type RuntimeState,
} from "@ruyah/protocol";
import type { CanonicalQuranResolver } from "@ruyah/quran";

export interface ReconcilerPolicy {
  /** Maximum backward timestamp skew tolerated before rejecting as stale (ms) */
  readonly maxClockSkewMs: number;
  /** Minimum consistent observations required to lock initial position */
  readonly minAcquireConfirmations: number;
  /** High-confidence threshold allowing immediate lock when Tilawa reports state="locked" */
  readonly immediateLockConfidence: number;
  /** Minimum consistent observations to commit a non-adjacent verse jump */
  readonly minJumpConfirmations: number;
  /** Minimum observations to confirm repeating a previous word or immediately preceding ayah */
  readonly minRepeatConfirmations: number;
  /** Minimum confidence to treat an observation as reliable when confidence is provided */
  readonly minReliableConfidence: number;
  /** Silence duration before moving TRACKING -> UNCERTAIN (holding last confirmed ayah) */
  readonly silenceHoldMs: number;
  /** Extended uncertainty duration before moving UNCERTAIN -> RESYNCHRONIZING */
  readonly resyncTimeoutMs: number;
}

export const DEFAULT_RECONCILER_POLICY: ReconcilerPolicy = {
  maxClockSkewMs: 150,
  minAcquireConfirmations: 2,
  // Calibrated to @tilawa/core v2 `confidence = fit * separation` (where minLockConfidence = 0.08)
  immediateLockConfidence: 0.08,
  minJumpConfirmations: 3,
  minRepeatConfirmations: 2,
  minReliableConfidence: 0.08,
  silenceHoldMs: 6_000,
  resyncTimeoutMs: 15_000,
};

export interface RejectedEventInfo {
  readonly sequence: number;
  readonly observedAtMs: number;
  readonly reason: "out_of_order_sequence" | "stale_timestamp" | "invalid_canonical_position";
}

export interface ReconciliationDecision {
  readonly accepted: boolean;
  readonly rejection?: RejectedEventInfo;
  readonly confirmedChanged: boolean;
  readonly verseChanged: boolean;
  readonly wordAdvanced: boolean;
  readonly confirmReason?: "initial_lock" | "sequential" | "repeat" | "jump_confirmed" | "recovery";
  readonly recommendedState: RuntimeState;
  readonly confirmedPosition: RecitationPosition | null;
  readonly observedPosition: RecitationPosition | null;
  readonly isHoldingLastConfirmed: boolean;
}

interface SpeculativeCandidate {
  surahId: number;
  ayahId: number;
  lastWordIndex: number | null;
  confirmations: number;
  firstObservedAtMs: number;
}

/**
 * Temporal state reconciliation engine.
 *
 * Strictly isolates `lastConfirmedPosition` (displayed Qur'an text) from
 * `latestObservedPosition` and `speculativeCandidate`, guaranteeing that
 * Ruyah holds the last verified ayah rather than flashing incorrect Qur'an text.
 */
export class TemporalReconciler {
  private readonly policy: ReconcilerPolicy;
  private lastConfirmed: RecitationPosition | null = null;
  private latestObserved: RecitationPosition | null = null;
  private speculative: SpeculativeCandidate | null = null;
  private lastAcceptedSequence = -1;
  private lastAcceptedObservedAtMs = -1;
  private lastConfirmedWallMs = 0;
  private _rejectedCount = 0;
  private _falseJumpPreventedCount = 0;
  private readonly recentRejections: RejectedEventInfo[] = [];

  constructor(
    private readonly quran: CanonicalQuranResolver,
    policy: Partial<ReconcilerPolicy> = {},
  ) {
    this.policy = { ...DEFAULT_RECONCILER_POLICY, ...policy };
  }

  get confirmedPosition(): RecitationPosition | null {
    return this.lastConfirmed;
  }

  get observedPosition(): RecitationPosition | null {
    return this.latestObserved;
  }

  get rejectedCount(): number {
    return this._rejectedCount;
  }

  get falseJumpPreventedCount(): number {
    return this._falseJumpPreventedCount;
  }

  get rejections(): readonly RejectedEventInfo[] {
    return this.recentRejections;
  }

  reset(): void {
    this.lastConfirmed = null;
    this.latestObserved = null;
    this.speculative = null;
    this.lastAcceptedSequence = -1;
    this.lastAcceptedObservedAtMs = -1;
    this.lastConfirmedWallMs = 0;
  }

  private recordRejection(info: RejectedEventInfo): ReconciliationDecision {
    this._rejectedCount++;
    if (this.recentRejections.length >= 100) {
      this.recentRejections.shift();
    }
    this.recentRejections.push(info);
    return {
      accepted: false,
      rejection: info,
      confirmedChanged: false,
      verseChanged: false,
      wordAdvanced: false,
      recommendedState: this.lastConfirmed ? "TRACKING" : "ACQUIRING_POSITION",
      confirmedPosition: this.lastConfirmed,
      observedPosition: this.latestObserved,
      isHoldingLastConfirmed: Boolean(this.lastConfirmed),
    };
  }

  private isConfidenceReliable(pos: RecitationPosition): boolean {
    if (pos.confidence === undefined) return true;
    return pos.confidence >= this.policy.minReliableConfidence;
  }

  private updateSpeculative(pos: RecitationPosition): number {
    if (
      this.speculative &&
      this.speculative.surahId === pos.surahId &&
      this.speculative.ayahId === pos.ayahId
    ) {
      this.speculative.confirmations++;
      this.speculative.lastWordIndex = pos.wordIndex;
      return this.speculative.confirmations;
    }
    if (this.speculative && this.lastConfirmed) {
      this._falseJumpPreventedCount++;
    }
    this.speculative = {
      surahId: pos.surahId,
      ayahId: pos.ayahId,
      lastWordIndex: pos.wordIndex,
      confirmations: 1,
      firstObservedAtMs: pos.observedAtMs,
    };
    return 1;
  }

  ingestObservation(
    event: PositionObserved,
    currentState: RuntimeState,
  ): ReconciliationDecision {
    const rawPos = event.position;

    // 1. Monotonic sequence check
    if (rawPos.sequence <= this.lastAcceptedSequence) {
      return this.recordRejection({
        sequence: rawPos.sequence,
        observedAtMs: rawPos.observedAtMs,
        reason: "out_of_order_sequence",
      });
    }

    // 2. Monotonic timestamp check (reject stale events beyond skew tolerance)
    if (
      this.lastAcceptedObservedAtMs >= 0 &&
      rawPos.observedAtMs < this.lastAcceptedObservedAtMs - this.policy.maxClockSkewMs
    ) {
      return this.recordRejection({
        sequence: rawPos.sequence,
        observedAtMs: rawPos.observedAtMs,
        reason: "stale_timestamp",
      });
    }

    // 3. Canonical bounds check
    const entry = this.quran.getAyahEntry(rawPos.surahId, rawPos.ayahId);
    if (!entry) {
      return this.recordRejection({
        sequence: rawPos.sequence,
        observedAtMs: rawPos.observedAtMs,
        reason: "invalid_canonical_position",
      });
    }

    const clampedWord = this.quran.clampWordIndex(rawPos.surahId, rawPos.ayahId, rawPos.wordIndex);
    const pos: RecitationPosition = {
      ...rawPos,
      wordIndex: clampedWord,
    };

    this.lastAcceptedSequence = pos.sequence;
    this.lastAcceptedObservedAtMs = Math.max(this.lastAcceptedObservedAtMs, pos.observedAtMs);
    this.latestObserved = pos;

    // 4. Ambiguous or low-confidence observation -> hold last confirmed ayah calmly
    if (event.trackerState === "ambiguous" || !this.isConfidenceReliable(pos)) {
      return {
        accepted: true,
        confirmedChanged: false,
        verseChanged: false,
        wordAdvanced: false,
        recommendedState: this.lastConfirmed ? "UNCERTAIN" : "ACQUIRING_POSITION",
        confirmedPosition: this.lastConfirmed,
        observedPosition: this.latestObserved,
        isHoldingLastConfirmed: Boolean(this.lastConfirmed),
      };
    }

    // 5. Initial acquisition (no confirmed position yet)
    if (!this.lastConfirmed) {
      const immediateLock =
        event.trackerState === "locked" &&
        (pos.confidence === undefined || pos.confidence >= this.policy.immediateLockConfidence);
      const count = this.updateSpeculative(pos);
      if (immediateLock || count >= this.policy.minAcquireConfirmations) {
        this.lastConfirmed = pos;
        this.speculative = null;
        this.lastConfirmedWallMs = event.timestampMs;
        return {
          accepted: true,
          confirmedChanged: true,
          verseChanged: true,
          wordAdvanced: pos.wordIndex !== null,
          confirmReason: "initial_lock",
          recommendedState: "TRACKING",
          confirmedPosition: this.lastConfirmed,
          observedPosition: this.latestObserved,
          isHoldingLastConfirmed: false,
        };
      }
      return {
        accepted: true,
        confirmedChanged: false,
        verseChanged: false,
        wordAdvanced: false,
        recommendedState: "ACQUIRING_POSITION",
        confirmedPosition: null,
        observedPosition: this.latestObserved,
        isHoldingLastConfirmed: false,
      };
    }

    // 6. Compare against lastConfirmed position
    const prev = this.lastConfirmed;
    const distance = this.quran.getAyahDistance(prev, pos);
    const wasRecovering = currentState === "UNCERTAIN" || currentState === "RESYNCHRONIZING";

    // Case A: Same ayah
    if (isSameAyah(prev, pos)) {
      this.speculative = null;
      const prevWord = prev.wordIndex ?? 0;
      const nextWord = pos.wordIndex ?? 0;

      // Forward or identical word progression
      if (nextWord >= prevWord) {
        const wordAdvanced = pos.wordIndex !== null && pos.wordIndex !== prev.wordIndex;
        this.lastConfirmed = pos;
        this.lastConfirmedWallMs = event.timestampMs;
        return {
          accepted: true,
          confirmedChanged: true,
          verseChanged: false,
          wordAdvanced,
          confirmReason: wasRecovering ? "recovery" : "sequential",
          recommendedState: "TRACKING",
          confirmedPosition: this.lastConfirmed,
          observedPosition: this.latestObserved,
          isHoldingLastConfirmed: false,
        };
      }

      // Repeated word (backward word jump within same ayah)
      const repeatCount = this.updateSpeculative(pos);
      const lockedHighConf =
        event.trackerState === "locked" &&
        pos.confidence !== undefined &&
        pos.confidence >= this.policy.immediateLockConfidence;
      if (lockedHighConf || repeatCount >= this.policy.minRepeatConfirmations) {
        this.lastConfirmed = pos;
        this.speculative = null;
        this.lastConfirmedWallMs = event.timestampMs;
        return {
          accepted: true,
          confirmedChanged: true,
          verseChanged: false,
          wordAdvanced: true,
          confirmReason: "repeat",
          recommendedState: "TRACKING",
          confirmedPosition: this.lastConfirmed,
          observedPosition: this.latestObserved,
          isHoldingLastConfirmed: false,
        };
      }

      return {
        accepted: true,
        confirmedChanged: false,
        verseChanged: false,
        wordAdvanced: false,
        recommendedState: "TRACKING",
        confirmedPosition: this.lastConfirmed,
        observedPosition: this.latestObserved,
        isHoldingLastConfirmed: true,
      };
    }

    // Case B: Immediate next ayah (including surah transition, e.g., 112:4 -> 113:1 or 8:75 -> 9:1)
    if (distance === 1) {
      const canAdvanceImmediately =
        event.trackerState === "locked" ||
        this.updateSpeculative(pos) >= this.policy.minAcquireConfirmations;
      if (canAdvanceImmediately) {
        this.lastConfirmed = pos;
        this.speculative = null;
        this.lastConfirmedWallMs = event.timestampMs;
        return {
          accepted: true,
          confirmedChanged: true,
          verseChanged: true,
          wordAdvanced: pos.wordIndex !== null,
          confirmReason: wasRecovering ? "recovery" : "sequential",
          recommendedState: "TRACKING",
          confirmedPosition: this.lastConfirmed,
          observedPosition: this.latestObserved,
          isHoldingLastConfirmed: false,
        };
      }
      return {
        accepted: true,
        confirmedChanged: false,
        verseChanged: false,
        wordAdvanced: false,
        recommendedState: "TRACKING",
        confirmedPosition: this.lastConfirmed,
        observedPosition: this.latestObserved,
        isHoldingLastConfirmed: true,
      };
    }

    // Case C: Repeating immediately preceding ayah (distance === -1)
    if (distance === -1) {
      const repeatCount = this.updateSpeculative(pos);
      if (repeatCount >= this.policy.minRepeatConfirmations) {
        this.lastConfirmed = pos;
        this.speculative = null;
        this.lastConfirmedWallMs = event.timestampMs;
        return {
          accepted: true,
          confirmedChanged: true,
          verseChanged: true,
          wordAdvanced: pos.wordIndex !== null,
          confirmReason: "repeat",
          recommendedState: "TRACKING",
          confirmedPosition: this.lastConfirmed,
          observedPosition: this.latestObserved,
          isHoldingLastConfirmed: false,
        };
      }
      return {
        accepted: true,
        confirmedChanged: false,
        verseChanged: false,
        wordAdvanced: false,
        recommendedState: "TRACKING",
        confirmedPosition: this.lastConfirmed,
        observedPosition: this.latestObserved,
        isHoldingLastConfirmed: true,
      };
    }

    // Case D: Unexpected non-adjacent verse jump (|distance| > 1)
    // Hold lastConfirmed until sustained multi-frame agreement confirms the jump.
    const jumpCount = this.updateSpeculative(pos);
    const requiredConfirmations =
      currentState === "RESYNCHRONIZING"
        ? this.policy.minAcquireConfirmations
        : this.policy.minJumpConfirmations;

    if (jumpCount >= requiredConfirmations) {
      this.lastConfirmed = pos;
      this.speculative = null;
      this.lastConfirmedWallMs = event.timestampMs;
      return {
        accepted: true,
        confirmedChanged: true,
        verseChanged: true,
        wordAdvanced: pos.wordIndex !== null,
        confirmReason: wasRecovering ? "recovery" : "jump_confirmed",
        recommendedState: "TRACKING",
        confirmedPosition: this.lastConfirmed,
        observedPosition: this.latestObserved,
        isHoldingLastConfirmed: false,
      };
    }

    return {
      accepted: true,
      confirmedChanged: false,
      verseChanged: false,
      wordAdvanced: false,
      recommendedState: "UNCERTAIN",
      confirmedPosition: this.lastConfirmed,
      observedPosition: this.latestObserved,
      isHoldingLastConfirmed: true,
    };
  }

  /**
   * Evaluates silence/inactivity timeout against monotonic wall time.
   * Never clears lastConfirmedPosition so the user never sees blank or wrong text on a pause.
   */
  evaluateInactivity(nowMs: number, currentState: RuntimeState): RuntimeState {
    if (!this.lastConfirmed || this.lastConfirmedWallMs === 0) {
      return currentState;
    }
    const elapsed = nowMs - this.lastConfirmedWallMs;
    if (currentState === "TRACKING" && elapsed >= this.policy.silenceHoldMs) {
      return "UNCERTAIN";
    }
    if (currentState === "UNCERTAIN" && elapsed >= this.policy.resyncTimeoutMs) {
      return "RESYNCHRONIZING";
    }
    return currentState;
  }
}
