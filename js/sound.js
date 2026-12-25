// A chest being hit, made from scratch: a dropping low note for the ribcage and a short slap of noise.

import { STORE } from './config.js';
import { load, save } from './storage.js';

let context;
let slap;
export let soundOn = load(STORE.sound) !== 'off';

export function toggleSound() {
  soundOn = !soundOn;
  save(STORE.sound, soundOn ? 'on' : 'off');
  return soundOn;
}

/** Browsers only allow sound from a tap, so call this in one if the thud itself comes later. False if there is none. */
export function prime() {
  try {
    context ??= new AudioContext();
    context.resume().catch(() => {});
    return true;
  } catch {
    return false; // some hardened browsers have no Web Audio
  }
}

/** strength 0..1, and how many seconds from now. */
export function thud(strength = 0.6, delay = 0) {
  if (!soundOn || !prime()) return;
  if (!slap) {
    slap = context.createBuffer(1, context.sampleRate * 0.06, context.sampleRate);
    const samples = slap.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length) ** 4;
  }
  const at = context.currentTime + delay;

  const note = new OscillatorNode(context, { type: 'sine', frequency: 190 });
  const body = new GainNode(context, { gain: 0 });
  note.frequency.setValueAtTime(170 + 50 * strength, at);
  note.frequency.exponentialRampToValueAtTime(48, at + 0.16);
  body.gain.setValueAtTime(0.9 * strength, at);
  body.gain.exponentialRampToValueAtTime(0.001, at + 0.32);
  note.connect(body).connect(context.destination);
  note.start(at);
  note.stop(at + 0.34);

  const skin = new AudioBufferSourceNode(context, { buffer: slap });
  const tone = new BiquadFilterNode(context, { type: 'bandpass', frequency: 850, Q: 0.8 });
  skin.connect(tone).connect(new GainNode(context, { gain: 0.8 * strength })).connect(context.destination);
  skin.start(at);
}
