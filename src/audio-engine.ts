export type AudioStatus = "locked" | "ready" | "muted" | "unsupported" | "error";
export type GameSound = "move" | "rotate" | "lock" | "drop" | "clear" | "tetris" | "start" | "over" | "test";

type AudioWindow = Window & typeof globalThis & {
  webkitAudioContext?: typeof AudioContext;
};

class GameAudioEngine {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private muted = false;
  private currentStatus: AudioStatus = "locked";
  private listeners = new Set<(status: AudioStatus) => void>();

  subscribe(listener: (status: AudioStatus) => void) {
    this.listeners.add(listener);
    listener(this.currentStatus);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private updateStatus(status: AudioStatus) {
    this.currentStatus = status;
    this.listeners.forEach((listener) => listener(status));
  }

  private createContext() {
    if (this.context) return true;
    const AudioContextConstructor = window.AudioContext || (window as AudioWindow).webkitAudioContext;
    if (!AudioContextConstructor) {
      this.updateStatus("unsupported");
      return false;
    }

    this.context = new AudioContextConstructor({ latencyHint: "interactive" });
    this.master = this.context.createGain();
    this.master.gain.value = 0.52;
    this.compressor = this.context.createDynamicsCompressor();
    this.compressor.threshold.value = -18;
    this.compressor.knee.value = 14;
    this.compressor.ratio.value = 5;
    this.compressor.attack.value = 0.003;
    this.compressor.release.value = 0.18;
    this.master.connect(this.compressor);
    this.compressor.connect(this.context.destination);
    this.context.addEventListener("statechange", () => {
      if (this.muted) this.updateStatus("muted");
      else if (this.context?.state === "running") this.updateStatus("ready");
      else if (this.context?.state === "closed") this.updateStatus("error");
      else this.updateStatus("locked");
    });
    return true;
  }

  async unlock() {
    try {
      if (!this.createContext() || !this.context || !this.master) return false;

      const buffer = this.context.createBuffer(1, 1, this.context.sampleRate);
      const source = this.context.createBufferSource();
      source.buffer = buffer;
      source.connect(this.master);
      source.start(0);

      if (this.context.state !== "running") await this.context.resume();
      const ready = this.context.state === "running";
      this.updateStatus(this.muted ? "muted" : ready ? "ready" : "locked");
      return ready;
    } catch {
      this.updateStatus("error");
      return false;
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.master && this.context) {
      this.master.gain.cancelScheduledValues(this.context.currentTime);
      this.master.gain.setTargetAtTime(muted ? 0 : 0.52, this.context.currentTime, 0.015);
    }
    this.updateStatus(muted ? "muted" : this.context?.state === "running" ? "ready" : "locked");
  }

  isMuted() {
    return this.muted;
  }

  async resumeFromGesture() {
    if (this.muted) return false;
    return this.unlock();
  }

  play(sound: GameSound) {
    if (this.muted || this.currentStatus !== "ready" || !this.context || !this.master) return;
    const sequences: Record<GameSound, Array<[number, number, OscillatorType, number, number, number]>> = {
      move: [[155, 0.035, "square", 0.13, 32, 0]],
      rotate: [[280, 0.07, "triangle", 0.24, 160, 0], [430, 0.055, "sine", 0.12, 70, 35]],
      lock: [[105, 0.095, "sine", 0.38, -58, 0]],
      drop: [[230, 0.14, "sawtooth", 0.22, -170, 0]],
      clear: [[340, 0.16, "triangle", 0.28, 80, 0], [460, 0.17, "triangle", 0.26, 100, 55]],
      tetris: [[392, 0.2, "triangle", 0.3, 70, 0], [523, 0.22, "triangle", 0.3, 80, 65], [659, 0.25, "triangle", 0.32, 90, 130], [784, 0.28, "sine", 0.28, 80, 195]],
      start: [[262, 0.18, "triangle", 0.28, 55, 0], [392, 0.2, "triangle", 0.3, 65, 80], [523, 0.22, "sine", 0.3, 75, 160]],
      over: [[330, 0.24, "sawtooth", 0.19, -70, 0], [247, 0.26, "triangle", 0.2, -55, 130], [165, 0.34, "sine", 0.24, -45, 260]],
      test: [[440, 0.16, "triangle", 0.3, 100, 0], [660, 0.2, "sine", 0.28, 80, 85]],
    };
    sequences[sound].forEach(([frequency, duration, type, volume, slide, delay]) => {
      window.setTimeout(() => this.tone(frequency, duration, type, volume, slide), delay);
    });
  }

  private tone(frequency: number, duration: number, type: OscillatorType, volume: number, slide: number) {
    if (!this.context || !this.master || this.context.state !== "running" || this.muted) return;
    const now = this.context.currentTime;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(35, frequency + slide), now + duration);
    gain.gain.setValueAtTime(Math.max(0.001, volume), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    oscillator.connect(gain);
    gain.connect(this.master);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
  }
}

export const gameAudio = new GameAudioEngine();
