export interface AudioChunkFrame {
  readonly samples: Float32Array;
  readonly sampleRate: number;
  readonly capturedAtMs: number;
  readonly rmsDbfs: number;
}

export interface AudioQueueStats {
  readonly depth: number;
  readonly capacity: number;
  readonly droppedFrames: number;
  readonly totalPushed: number;
}

/**
 * Bounded FIFO ring buffer with explicit drop-oldest backpressure policy.
 * Prevents unbounded memory growth if inference falls behind real-time capture.
 */
export class BoundedAudioFrameQueue {
  private readonly buffer: Array<AudioChunkFrame | undefined>;
  private head = 0;
  private tail = 0;
  private count = 0;
  private _droppedFrames = 0;
  private _totalPushed = 0;

  constructor(readonly capacity: number = 32) {
    if (!Number.isInteger(capacity) || capacity < 1) {
      throw new Error(`Queue capacity must be >= 1, got ${capacity}`);
    }
    this.buffer = new Array<AudioChunkFrame | undefined>(capacity);
  }

  push(frame: AudioChunkFrame): { dropped: boolean } {
    this._totalPushed++;
    let dropped = false;
    if (this.count === this.capacity) {
      // Drop oldest frame under backpressure so latency stays bounded
      this.buffer[this.head] = undefined;
      this.head = (this.head + 1) % this.capacity;
      this.count--;
      this._droppedFrames++;
      dropped = true;
    }
    this.buffer[this.tail] = frame;
    this.tail = (this.tail + 1) % this.capacity;
    this.count++;
    return { dropped };
  }

  shift(): AudioChunkFrame | undefined {
    if (this.count === 0) return undefined;
    const item = this.buffer[this.head];
    this.buffer[this.head] = undefined;
    this.head = (this.head + 1) % this.capacity;
    this.count--;
    return item;
  }

  clear(): void {
    this.buffer.fill(undefined);
    this.head = 0;
    this.tail = 0;
    this.count = 0;
  }

  getStats(): AudioQueueStats {
    return {
      depth: this.count,
      capacity: this.capacity,
      droppedFrames: this._droppedFrames,
      totalPushed: this._totalPushed,
    };
  }
}

/**
 * Lock-free single-producer / single-consumer SharedArrayBuffer float ring buffer
 * for cross-origin-isolated AudioWorklet → Inference Worker transfer without copying.
 */
export class SharedPcmRingBuffer {
  private readonly control: Int32Array;
  private readonly pcm: Float32Array;
  readonly capacitySamples: number;

  static create(capacitySamples: number): SharedPcmRingBuffer {
    if (typeof SharedArrayBuffer === "undefined") {
      throw new Error("SharedArrayBuffer is unavailable in this environment");
    }
    // Header: [writeIdx, readIdx, droppedSamples] (3 * 4 bytes, padded to 16 bytes)
    const sab = new SharedArrayBuffer(16 + capacitySamples * Float32Array.BYTES_PER_ELEMENT);
    return new SharedPcmRingBuffer(sab, capacitySamples);
  }

  constructor(
    readonly buffer: SharedArrayBuffer,
    capacitySamples: number,
  ) {
    this.capacitySamples = capacitySamples;
    this.control = new Int32Array(buffer, 0, 3);
    this.pcm = new Float32Array(buffer, 16, capacitySamples);
  }

  write(samples: Float32Array): number {
    let writeIdx = Atomics.load(this.control, 0);
    const readIdx = Atomics.load(this.control, 1);
    const available =
      readIdx > writeIdx
        ? readIdx - writeIdx - 1
        : this.capacitySamples - (writeIdx - readIdx) - 1;

    const toWrite = Math.min(samples.length, available);
    const dropped = samples.length - toWrite;
    if (dropped > 0) {
      Atomics.add(this.control, 2, dropped);
    }

    for (let i = 0; i < toWrite; i++) {
      this.pcm[writeIdx] = samples[i] ?? 0;
      writeIdx = (writeIdx + 1) % this.capacitySamples;
    }
    Atomics.store(this.control, 0, writeIdx);
    return toWrite;
  }

  read(maxSamples: number): Float32Array {
    const writeIdx = Atomics.load(this.control, 0);
    let readIdx = Atomics.load(this.control, 1);
    const available =
      writeIdx >= readIdx ? writeIdx - readIdx : this.capacitySamples - (readIdx - writeIdx);
    const toRead = Math.min(maxSamples, available);
    const out = new Float32Array(toRead);
    for (let i = 0; i < toRead; i++) {
      out[i] = this.pcm[readIdx] ?? 0;
      readIdx = (readIdx + 1) % this.capacitySamples;
    }
    Atomics.store(this.control, 1, readIdx);
    return out;
  }

  get droppedSamples(): number {
    return Atomics.load(this.control, 2);
  }
}
