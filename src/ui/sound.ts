/** Tiny synthesized sound effects (no audio files). */
type Kind =
  | 'pick' | 'rock' | 'gemhit' | 'green' | 'red' | 'pass' | 'done' | 'coin' | 'blocked' | 'reset' | 'extract' | 'rare' | 'okay'
  | 'grind' | 'sift' | 'spill' | 'air' | 'pour' | 'splash' | 'clink';

let ac: AudioContext | null = null;
let enabled = true;

export function setSoundEnabled(on: boolean): void {
  enabled = on;
}

/** Must run inside a user gesture at least once (browsers block autoplay). */
export function unlockAudio(): void {
  if (!enabled) return;
  try {
    if (!ac) ac = new AudioContext();
    if (ac.state === 'suspended') void ac.resume();
  } catch {
    ac = null;
  }
}

function tone(freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number, delay = 0): void {
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(ac.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

function noise(dur: number, freq: number, vol: number, q = 1.2): void {
  if (!ac) return;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const src = ac.createBufferSource();
  src.buffer = buf;
  const f = ac.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ac.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(ac.destination);
  src.start();
}

export function play(kind: Kind): void {
  if (!enabled || !ac || ac.state !== 'running') return;
  switch (kind) {
    case 'pick':
      noise(0.05, 2400, 0.5);
      tone(1400, 0.03, 'square', 0.04);
      break;
    case 'rock':
      noise(0.12, 900, 0.7);
      tone(180, 0.08, 'triangle', 0.12, 90);
      break;
    case 'gemhit':
      tone(220, 0.18, 'square', 0.08, 70);
      noise(0.08, 3200, 0.3, 4);
      break;
    case 'green':
      tone(880, 0.09, 'triangle', 0.1);
      tone(1320, 0.12, 'triangle', 0.08, undefined, 0.06);
      break;
    case 'red':
      tone(160, 0.2, 'sawtooth', 0.07, 110);
      break;
    case 'pass':
      tone(660, 0.1, 'triangle', 0.08);
      tone(990, 0.14, 'triangle', 0.08, undefined, 0.08);
      break;
    case 'done':
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, 'triangle', 0.08, undefined, i * 0.08));
      break;
    case 'coin':
      tone(1046, 0.06, 'square', 0.05);
      tone(1568, 0.12, 'square', 0.05, undefined, 0.05);
      break;
    case 'blocked':
      tone(300, 0.08, 'square', 0.05);
      tone(240, 0.1, 'square', 0.05, undefined, 0.07);
      break;
    case 'reset':
      tone(520, 0.25, 'sawtooth', 0.05, 130);
      break;
    case 'okay':
      tone(740, 0.12, 'triangle', 0.09);
      break;
    case 'rare':
      [1047, 1319, 1568, 2093, 2637].forEach((f, i) => tone(f, 0.12, 'triangle', 0.06, undefined, 0.12 + i * 0.06));
      break;
    case 'grind':
      noise(0.09, 500, 0.28, 0.8);
      break;
    case 'sift':
      noise(0.07, 3800, 0.14, 0.7);
      break;
    case 'spill':
      noise(0.16, 1700, 0.3, 0.6);
      break;
    case 'air':
      noise(0.32, 320, 0.4, 0.5);
      break;
    case 'pour':
      noise(0.7, 620, 0.35, 0.9);
      tone(220, 0.6, 'sine', 0.06, 440);
      break;
    case 'splash':
      noise(0.5, 1100, 0.3, 0.6);
      break;
    case 'clink':
      tone(2093, 0.05, 'triangle', 0.08);
      noise(0.03, 5200, 0.3, 3);
      break;
    case 'extract':
      tone(392, 0.08, 'triangle', 0.09);
      tone(587, 0.16, 'triangle', 0.09, undefined, 0.07);
      break;
  }
}
