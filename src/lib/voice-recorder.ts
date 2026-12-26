'use client';

const TARGET_SAMPLE_RATE = 16000;

function floatToPcm16(samples: Float32Array): Uint8Array {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    const sample = Math.max(-1, Math.min(1, samples[i] || 0));
    out[i] = sample < 0 ? Math.round(sample * 0x8000) : Math.round(sample * 0x7fff);
  }
  return new Uint8Array(out.buffer);
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function resampleTo16k(samples: Float32Array, fromRate: number): Float32Array {
  if (fromRate === TARGET_SAMPLE_RATE) return samples;
  const ratio = fromRate / TARGET_SAMPLE_RATE;
  const length = Math.floor(samples.length / ratio);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const position = i * ratio;
    const index = Math.floor(position);
    const fraction = position - index;
    const current = samples[index] || 0;
    const next = samples[index + 1] ?? current;
    out[i] = current + (next - current) * fraction;
  }
  return out;
}

/**
 * Captures microphone audio as 16 kHz mono PCM16 in memory. Call `stop()` to
 * release the audio graph and return the whole recording as base64 for a
 * single transcription upload.
 */
export class PcmCaptureRecorder {
  private context: AudioContext;
  private source: MediaStreamAudioSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private sink: GainNode | null = null;
  private chunks: Uint8Array[] = [];
  private sampleRate: number;
  private stopped = false;

  constructor(context: AudioContext) {
    this.context = context;
    this.sampleRate = context.sampleRate;
  }

  start(stream: MediaStream) {
    const source = this.context.createMediaStreamSource(stream);
    const processor = this.context.createScriptProcessor(4096, 1, 1);
    const sink = this.context.createGain();
    sink.gain.value = 0;

    processor.onaudioprocess = (event) => {
      if (this.stopped) return;
      const input = new Float32Array(event.inputBuffer.getChannelData(0));
      const resampled = resampleTo16k(input, this.sampleRate);
      this.chunks.push(floatToPcm16(resampled));
    };

    source.connect(processor);
    processor.connect(sink);
    sink.connect(this.context.destination);

    this.source = source;
    this.processor = processor;
    this.sink = sink;
    this.context.resume().catch(() => {});
  }

  /** Stops capture and returns the full recording as base64 PCM16 (16 kHz mono). */
  stop(): string {
    if (!this.stopped) {
      this.stopped = true;
      try {
        this.processor?.disconnect();
        this.source?.disconnect();
        this.sink?.disconnect();
      } catch {
        // ignore — context may already be closed
      }
      if (this.processor) this.processor.onaudioprocess = null;
      this.processor = null;
      this.source = null;
      this.sink = null;
    }

    const total = this.chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    // PCM16 is 2 bytes per sample — keep the total even.
    const evenTotal = total + (total % 2);
    const merged = new Uint8Array(evenTotal);
    let offset = 0;
    for (const chunk of this.chunks) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }
    this.chunks = [];
    return toBase64(merged);
  }
}
