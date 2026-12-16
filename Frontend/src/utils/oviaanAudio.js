/**
 * Real-time PCM Audio Engine for Gemini Live API.
 * - Captures microphone audio and downsamples to 16kHz, 16-bit mono PCM (base64).
 * - Decodes and gaplessly plays 24kHz, 16-bit mono PCM chunks from Gemini Live.
 */

const TARGET_INPUT_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;

const downsampleTo16k = (float32Buffer, sourceRate) => {
  if (sourceRate === TARGET_INPUT_RATE) {
    const out = new Int16Array(float32Buffer.length);
    for (let i = 0; i < float32Buffer.length; i++) {
      const s = Math.max(-1, Math.min(1, float32Buffer[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  const ratio = sourceRate / TARGET_INPUT_RATE;
  const newLength = Math.round(float32Buffer.length / ratio);
  const result = new Int16Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;

  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < float32Buffer.length; i++) {
      accum += float32Buffer[i];
      count++;
    }
    const sample = count > 0 ? accum / count : 0;
    const clamped = Math.max(-1, Math.min(1, sample));
    result[offsetResult] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }

  return result;
};

const int16ToBase64 = (int16Array) => {
  const bytes = new Uint8Array(int16Array.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
};

const base64ToInt16 = (base64) => {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Int16Array(bytes.buffer);
};

export class OviaanAudioEngine {
  constructor() {
    this.inputCtx = null;
    this.mediaStream = null;
    this.sourceNode = null;
    this.processorNode = null;
    this.muteGain = null;

    this.outputCtx = null;
    this.nextPlayTime = 0;
    this.activeSources = new Set();
    this.isMicMuted = false;
  }

  async ensureOutputContext() {
    if (!this.outputCtx || this.outputCtx.state === 'closed') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.outputCtx = new AudioCtx({ sampleRate: OUTPUT_SAMPLE_RATE });
    }
    if (this.outputCtx.state === 'suspended') {
      await this.outputCtx.resume();
    }
    return this.outputCtx;
  }

  async startMic({ onChunk, onLevel }) {
    if (this.mediaStream) return;

    await this.ensureOutputContext();

    this.mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.inputCtx = new AudioCtx();
    if (this.inputCtx.state === 'suspended') {
      await this.inputCtx.resume();
    }

    this.sourceNode = this.inputCtx.createMediaStreamSource(this.mediaStream);
    this.processorNode = this.inputCtx.createScriptProcessor(4096, 1, 1);
    this.muteGain = this.inputCtx.createGain();
    this.muteGain.gain.value = 0;

    this.processorNode.onaudioprocess = (event) => {
      if (this.isMicMuted) return;
      const inputData = event.inputBuffer.getChannelData(0);

      if (onLevel) {
        let sum = 0;
        for (let i = 0; i < inputData.length; i++) {
          sum += inputData[i] * inputData[i];
        }
        const rms = Math.sqrt(sum / inputData.length);
        onLevel(Math.min(1, rms * 5));
      }

      const pcm16 = downsampleTo16k(inputData, this.inputCtx.sampleRate);
      if (pcm16.length > 0 && onChunk) {
        onChunk(int16ToBase64(pcm16));
      }
    };

    this.sourceNode.connect(this.processorNode);
    this.processorNode.connect(this.muteGain);
    this.muteGain.connect(this.inputCtx.destination);
  }

  setMuted(muted) {
    this.isMicMuted = Boolean(muted);
  }

  stopMic() {
    if (this.processorNode) {
      try {
        this.processorNode.disconnect();
      } catch (e) {}
      this.processorNode.onaudioprocess = null;
      this.processorNode = null;
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch (e) {}
      this.sourceNode = null;
    }
    if (this.muteGain) {
      try {
        this.muteGain.disconnect();
      } catch (e) {}
      this.muteGain = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }
    if (this.inputCtx && this.inputCtx.state !== 'closed') {
      this.inputCtx.close().catch(() => {});
      this.inputCtx = null;
    }
  }

  async enqueuePcm24k(base64Chunk, onPlayingChange) {
    if (!base64Chunk) return;
    const ctx = await this.ensureOutputContext();
    if (ctx.state !== 'running') return;
    const int16 = base64ToInt16(base64Chunk);
    if (!int16.length) return;

    const float32 = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) {
      float32[i] = int16[i] / 32768;
    }

    const audioBuffer = ctx.createBuffer(1, float32.length, OUTPUT_SAMPLE_RATE);
    audioBuffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.01, this.nextPlayTime);
    this.nextPlayTime = startAt + audioBuffer.duration;

    this.activeSources.add(source);
    if (onPlayingChange) onPlayingChange(true);

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0 && onPlayingChange) {
        onPlayingChange(false);
      }
    };

    source.start(startAt);
  }

  clearPlaybackQueue(onPlayingChange) {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch (e) {}
    }
    this.activeSources.clear();
    if (this.outputCtx) {
      this.nextPlayTime = this.outputCtx.currentTime;
    } else {
      this.nextPlayTime = 0;
    }
    if (onPlayingChange) onPlayingChange(false);
  }

  destroy() {
    this.stopMic();
    this.clearPlaybackQueue();
    if (this.outputCtx && this.outputCtx.state !== 'closed') {
      this.outputCtx.close().catch(() => {});
      this.outputCtx = null;
    }
  }
}
