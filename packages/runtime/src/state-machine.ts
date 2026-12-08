import type { RuntimeState } from "@ruyah/protocol";

export interface StateTransitionRecord {
  readonly from: RuntimeState;
  readonly to: RuntimeState;
  readonly reason: string;
  readonly timestampMs: number;
}

export const ALLOWED_TRANSITIONS: Readonly<Record<RuntimeState, readonly RuntimeState[]>> = {
  UNINITIALIZED: ["INITIALIZING", "ERROR"],
  INITIALIZING: ["READY", "ERROR"],
  READY: ["LISTENING", "INITIALIZING", "ERROR"],
  LISTENING: ["ACQUIRING_POSITION", "TRACKING", "PAUSED", "READY", "ERROR"],
  ACQUIRING_POSITION: ["TRACKING", "UNCERTAIN", "RESYNCHRONIZING", "PAUSED", "READY", "ERROR"],
  TRACKING: ["TRACKING", "UNCERTAIN", "RESYNCHRONIZING", "PAUSED", "READY", "ERROR"],
  UNCERTAIN: ["TRACKING", "RESYNCHRONIZING", "PAUSED", "READY", "ERROR"],
  RESYNCHRONIZING: ["ACQUIRING_POSITION", "TRACKING", "UNCERTAIN", "PAUSED", "READY", "ERROR"],
  PAUSED: ["LISTENING", "TRACKING", "READY", "ERROR"],
  ERROR: ["INITIALIZING", "READY", "UNINITIALIZED"],
};

export function canTransition(from: RuntimeState, to: RuntimeState): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export class RuntimeStateMachine {
  private current: RuntimeState = "UNINITIALIZED";
  private readonly history: StateTransitionRecord[] = [];
  private readonly maxHistory: number;

  constructor(maxHistory = 200) {
    this.maxHistory = maxHistory;
  }

  get state(): RuntimeState {
    return this.current;
  }

  get transitions(): readonly StateTransitionRecord[] {
    return this.history;
  }

  transition(to: RuntimeState, reason: string, timestampMs: number): boolean {
    if (this.current === to && to !== "TRACKING") {
      return true;
    }
    if (!canTransition(this.current, to)) {
      return false;
    }
    const record: StateTransitionRecord = {
      from: this.current,
      to,
      reason,
      timestampMs,
    };
    this.current = to;
    if (this.history.length >= this.maxHistory) {
      this.history.shift();
    }
    this.history.push(record);
    return true;
  }

  reset(): void {
    this.current = "UNINITIALIZED";
    this.history.length = 0;
  }
}
