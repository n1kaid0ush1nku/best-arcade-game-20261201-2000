// Every sound is synthesized with WebAudio: no audio files, nothing loaded. The context
// is created on the first user gesture (browsers block audio before one), and every effect
// is a short oscillator or filtered-noise envelope built and thrown away.

export function createAudio() {
  let context = null;
  let master = null;
  let beamOsc = null;
  let beamGain = null;
  let muted = false;

  /** Call from any user gesture; creating the context earlier is refused by the browser. */
  function ensure() {
    if (context !== null) {
      if (context.state === 'suspended') context.resume();
      return;
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = 0.4;
    master.connect(context.destination);
    // The beam's hum: one quiet sawtooth that stays alive and is only turned up or down.
    beamOsc = context.createOscillator();
    beamOsc.type = 'sawtooth';
    beamOsc.frequency.value = 58;
    beamGain = context.createGain();
    beamGain.gain.value = 0;
    const beamFilter = context.createBiquadFilter();
    beamFilter.type = 'lowpass';
    beamFilter.frequency.value = 320;
    beamOsc.connect(beamFilter);
    beamFilter.connect(beamGain);
    beamGain.connect(master);
    beamOsc.start();
  }

  function tone({ type, from, to, duration, volume, delay = 0 }) {
    if (context === null || muted) return;
    const start = context.currentTime + delay;
    const osc = context.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + duration);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  function noise({ duration, volume, frequency, delay = 0 }) {
    if (context === null || muted) return;
    const start = context.currentTime + delay;
    const length = Math.max(1, Math.floor(context.sampleRate * duration));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < length; index += 1) {
      data[index] = (Math.random() * 2 - 1) * (1 - index / length);
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = frequency;
    const gain = context.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(start);
  }

  return {
    ensure,
    /** The pickup blip climbs a semitone per combo step, so a hot streak sounds hot. */
    pickup(combo, gold) {
      const base = 520 * Math.pow(1.059463, combo - 1);
      tone({ type: 'sine', from: base, to: base * 1.5, duration: 0.14, volume: 0.5 });
      if (gold) tone({ type: 'triangle', from: base * 2, to: base * 3, duration: 0.22, volume: 0.35, delay: 0.05 });
    },
    /** A close call near a mine gets a sharper, brighter ping on top of the blip. */
    danger() {
      tone({ type: 'square', from: 1240, to: 1860, duration: 0.1, volume: 0.16 });
    },
    /** A mine hit: a low thump plus a burst of filtered noise. */
    explosion() {
      tone({ type: 'sine', from: 160, to: 34, duration: 0.5, volume: 0.8 });
      noise({ duration: 0.45, volume: 0.5, frequency: 900 });
    },
    /** Launch jingle: two rising notes when a run starts. */
    start() {
      tone({ type: 'triangle', from: 523, to: 523, duration: 0.12, volume: 0.35 });
      tone({ type: 'triangle', from: 784, to: 784, duration: 0.2, volume: 0.4, delay: 0.1 });
    },
    /** Wave clear: a rising three-note arpeggio. */
    waveClear() {
      tone({ type: 'triangle', from: 392, to: 392, duration: 0.16, volume: 0.4 });
      tone({ type: 'triangle', from: 523, to: 523, duration: 0.16, volume: 0.4, delay: 0.09 });
      tone({ type: 'triangle', from: 784, to: 784, duration: 0.3, volume: 0.45, delay: 0.18 });
    },
    /** Game over: three descending notes, low and slow. */
    gameOver() {
      tone({ type: 'triangle', from: 330, to: 330, duration: 0.25, volume: 0.4 });
      tone({ type: 'triangle', from: 262, to: 262, duration: 0.25, volume: 0.4, delay: 0.22 });
      tone({ type: 'triangle', from: 196, to: 175, duration: 0.55, volume: 0.45, delay: 0.44 });
    },
    /** The beam hum follows the beam: on while it is held, silent otherwise. */
    setBeam(on) {
      if (context === null || beamGain === null) return;
      const target = on && !muted ? 0.05 : 0;
      beamGain.gain.setTargetAtTime(target, context.currentTime, 0.05);
    },
    toggleMute() {
      muted = !muted;
      if (master !== null) master.gain.value = muted ? 0 : 0.4;
      return muted;
    },
  };
}
