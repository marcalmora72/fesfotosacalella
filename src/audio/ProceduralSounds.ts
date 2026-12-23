/**
 * Sons sintetitzats en temps real amb Web Audio.
 *
 * Cap mostra externa: el mar, les gavines, els ocells, els grills, la pluja,
 * el vent, els trons, el murmuri dels carrers i el tren R1 es generen amb
 * soroll filtrat i oscil·ladors. Així no hi ha llicències de tercers, el joc
 * no pesa més i funciona sense xarxa.
 */

export type NoiseColor = 'white' | 'brown' | 'pink';

const noiseCache = new WeakMap<BaseAudioContext, Partial<Record<NoiseColor, AudioBuffer>>>();

/** Buffer de soroll en bucle (es comparteix per context). */
export function getNoiseBuffer(ctx: BaseAudioContext, color: NoiseColor, seconds = 4): AudioBuffer {
  let cache = noiseCache.get(ctx);
  if (!cache) {
    cache = {};
    noiseCache.set(ctx, cache);
  }
  const cached = cache[color];
  if (cached) return cached;

  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    if (color === 'white') {
      data[i] = white * 0.5;
    } else if (color === 'brown') {
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.5;
    } else {
      // Rosa (aproximació de Paul Kellet)
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
  }
  // Fosa suau a les vores perquè el bucle no faci clic
  const fade = Math.min(2048, length >> 4);
  for (let i = 0; i < fade; i++) {
    const k = i / fade;
    data[i] *= k;
    data[length - 1 - i] *= k;
  }
  cache[color] = buffer;
  return buffer;
}

/** Font de soroll en bucle, ja engegada (comença en un punt aleatori per no sonar sincronitzada). */
export function startNoise(ctx: BaseAudioContext, color: NoiseColor): AudioBufferSourceNode {
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx, color);
  src.loop = true;
  src.start(0, Math.random() * (src.buffer.duration - 0.1));
  return src;
}

export function makeFilter(
  ctx: BaseAudioContext,
  type: BiquadFilterType,
  frequency: number,
  q = 0.707
): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = frequency;
  f.Q.value = q;
  return f;
}

export function makeGain(ctx: BaseAudioContext, value = 1): GainNode {
  const g = ctx.createGain();
  g.gain.value = value;
  return g;
}

/** Encadena nodes i retorna l'últim. */
export function chain(...nodes: AudioNode[]): AudioNode {
  for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
  return nodes[nodes.length - 1];
}

const rand = (a: number, b: number): number => a + Math.random() * (b - a);

/** Envolupant curta (atac + caiguda exponencial) sobre un GainNode nou. */
function envelope(ctx: BaseAudioContext, t: number, peak: number, attack: number, decay: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  return g;
}

/** Gavina: 2–4 crits «quiiu» descendents amb una mica de vibrat. */
export function playGull(ctx: BaseAudioContext, out: AudioNode, when = ctx.currentTime): void {
  const calls = 2 + Math.floor(Math.random() * 3);
  const pitch = rand(0.85, 1.2);
  for (let c = 0; c < calls; c++) {
    const t = when + c * rand(0.38, 0.55);
    const dur = rand(0.28, 0.42);
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1050 * pitch, t);
    osc.frequency.linearRampToValueAtTime(1750 * pitch, t + 0.05);
    osc.frequency.exponentialRampToValueAtTime(880 * pitch, t + dur);
    const vib = ctx.createOscillator();
    vib.frequency.value = rand(22, 32);
    const vibDepth = makeGain(ctx, 45 * pitch);
    vib.connect(vibDepth).connect(osc.frequency);
    const bp = makeFilter(ctx, 'bandpass', 1600 * pitch, 2.2);
    const env = envelope(ctx, t, 0.5, 0.025, dur);
    chain(osc, bp, env, out);
    osc.start(t);
    vib.start(t);
    osc.stop(t + dur + 0.08);
    vib.stop(t + dur + 0.08);
  }
}

/** Ocell petit: una frase de 3–7 notes ràpides i agudes. */
export function playBirdPhrase(ctx: BaseAudioContext, out: AudioNode, when = ctx.currentTime): void {
  const notes = 3 + Math.floor(Math.random() * 5);
  const base = rand(2600, 4400);
  const shape = Math.random();
  let t = when;
  for (let n = 0; n < notes; n++) {
    const dur = rand(0.04, 0.1);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const f0 = base * rand(0.85, 1.2);
    const f1 = shape < 0.5 ? f0 * rand(1.15, 1.5) : f0 * rand(0.6, 0.85);
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const env = envelope(ctx, t, 0.22, 0.008, dur);
    chain(osc, env, out);
    osc.start(t);
    osc.stop(t + dur + 0.05);
    t += dur + rand(0.02, 0.08);
  }
}

/** Dringadissa de tasses i gots en una terrassa. */
export function playClink(ctx: BaseAudioContext, out: AudioNode, when = ctx.currentTime): void {
  const base = rand(2400, 3600);
  [1, 2.76, 5.4].forEach((ratio, i) => {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = base * ratio;
    const env = envelope(ctx, when, 0.12 / (i + 1), 0.002, rand(0.12, 0.3));
    chain(osc, env, out);
    osc.start(when);
    osc.stop(when + 0.4);
  });
}

/**
 * Obturador: dos cops secs (cortina que obre i que tanca). `gapSec` és el temps entre
 * tots dos, que creix amb la velocitat d'obturació (una llarga exposició se sent).
 */
export function playShutter(ctx: BaseAudioContext, out: AudioNode, when = ctx.currentTime, gapSec = 0.06): void {
  const click = (t: number, level: number, freq: number) => {
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer(ctx, 'white');
    const bp = makeFilter(ctx, 'bandpass', freq, 1.4);
    const env = envelope(ctx, t, level, 0.001, 0.035);
    chain(src, bp, env, out);
    src.start(t, Math.random() * 2);
    src.stop(t + 0.08);
  };
  click(when, 0.55, 3200);
  click(when + gapSec, 0.4, 2300);
}

/**
 * Clic metàl·lic d'un punt que cau al comptador. El to puja amb `progress` (0..1), més com més
 * gros és el premi (`size` 0..1), sense passar mai de poc més d'una quinta.
 */
export function playPointTick(ctx: BaseAudioContext, out: AudioNode, progress: number, size: number, when = ctx.currentTime): void {
  const base = 1650 * (1 + progress * (0.1 + 0.42 * size));
  for (const [ratio, level, decay] of [[1, 0.1, 0.05], [2.41, 0.045, 0.028]]) {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = base * ratio;
    chain(osc, envelope(ctx, when, level, 0.0015, decay), out);
    osc.start(when);
    osc.stop(when + decay + 0.03);
  }
}

/** Notes de campaneta, una darrere l'altra: final del comptador i acord d'equip nou. */
export function playChime(ctx: BaseAudioContext, out: AudioNode, notesHz: readonly number[], level: number, gapSec: number, when = ctx.currentTime): void {
  notesHz.forEach((freq, i) => {
    const t = when + i * gapSec;
    for (const [ratio, k, decay] of [[1, 1, 0.7], [2, 0.3, 0.4], [3.01, 0.1, 0.2]]) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq * ratio;
      chain(osc, envelope(ctx, t, level * k, 0.006, decay), out);
      osc.start(t);
      osc.stop(t + decay + 0.05);
    }
  });
}

/** Fita aconseguida: tres notes suaus ascendents (do, mi, sol), sense estridències. */
export function playMilestone(ctx: BaseAudioContext, out: AudioNode, when = ctx.currentTime): void {
  [523.25, 659.25, 783.99].forEach((freq, i) => {
    const t = when + i * 0.13;
    for (const [mult, level] of [[1, 0.1], [2, 0.025]] as const) {
      const osc = ctx.createOscillator();
      osc.frequency.value = freq * mult;
      osc.connect(envelope(ctx, t, level, 0.02, 0.75)).connect(out);
      osc.start(t);
      osc.stop(t + 0.85);
    }
  });
}

/** Passa sobre llamborda: cop curt de soroll greu. */
export function playFootstep(ctx: BaseAudioContext, out: AudioNode, when = ctx.currentTime, level = 0.3): void {
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx, 'white');
  const lp = makeFilter(ctx, 'lowpass', rand(700, 1300), 0.9);
  const env = envelope(ctx, when, level, 0.004, rand(0.05, 0.09));
  chain(src, lp, env, out);
  src.start(when, Math.random() * 2);
  src.stop(when + 0.15);
}

/** Cop de roda sobre la junta del carril («ta-tac»). */
export function playRailClack(ctx: BaseAudioContext, out: AudioNode, when = ctx.currentTime): void {
  for (const dt of [0, 0.11]) {
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer(ctx, 'white');
    const bp = makeFilter(ctx, 'bandpass', rand(650, 900), 1.4);
    const env = envelope(ctx, when + dt, 0.55, 0.003, 0.08);
    chain(src, bp, env, out);
    src.start(when + dt, Math.random() * 2);
    src.stop(when + dt + 0.12);
  }
}

/** Botzina del tren (dos tons). */
export function playTrainHorn(ctx: BaseAudioContext, out: AudioNode, when = ctx.currentTime): void {
  const dur = 1.3;
  [311, 392].forEach((f) => {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = f;
    const lp = makeFilter(ctx, 'lowpass', 1400, 0.8);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(0.18, when + 0.08);
    g.gain.setValueAtTime(0.18, when + dur - 0.2);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    chain(osc, lp, g, out);
    osc.start(when);
    osc.stop(when + dur + 0.05);
  });
}

/** Tro llunyà: retruny greu amb una cua llarga. */
export function playThunder(ctx: BaseAudioContext, out: AudioNode, when = ctx.currentTime): void {
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx, 'brown');
  src.loop = true;
  const lp = makeFilter(ctx, 'lowpass', rand(110, 220), 0.7);
  const g = ctx.createGain();
  const dur = rand(3, 5.5);
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(1.0, when + rand(0.08, 0.4));
  g.gain.exponentialRampToValueAtTime(0.35, when + dur * 0.35);
  g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  chain(src, lp, g, out);
  src.start(when, Math.random() * 2);
  src.stop(when + dur + 0.1);
}

/**
 * Bucle de grills (3 s): polsos d'un to agut a ~4,6 kHz agrupats en trins.
 * Es calcula un cop i es reprodueix en bucle.
 */
export function makeCricketBuffer(ctx: BaseAudioContext): AudioBuffer {
  const sr = ctx.sampleRate;
  const seconds = 3;
  const buffer = ctx.createBuffer(1, sr * seconds, sr);
  const data = buffer.getChannelData(0);
  const voices = [
    { f: 4600, period: 0.62, offset: 0.0, amp: 0.22 },
    { f: 4950, period: 0.75, offset: 0.27, amp: 0.15 },
    { f: 4300, period: 1.0, offset: 0.5, amp: 0.1 },
  ];
  for (const v of voices) {
    for (let start = v.offset; start < seconds - 0.2; start += v.period) {
      for (let p = 0; p < 3; p++) {
        const s0 = Math.floor((start + p * 0.045) * sr);
        const len = Math.floor(0.028 * sr);
        for (let i = 0; i < len && s0 + i < data.length; i++) {
          const env = Math.sin((Math.PI * i) / len);
          data[s0 + i] += Math.sin((2 * Math.PI * v.f * i) / sr) * env * v.amp;
        }
      }
    }
  }
  return buffer;
}

export type GearMountSound = 'twist' | 'lock' | 'release' | 'click';

/**
 * Peces de la càmera al taller: `twist` és el fregament de la baioneta mentre gira, `lock` el
 * «clac» del pestell quan l'objectiu queda encaixat, `release` el botó que l'allibera i `click`
 * la resta de peces (filtre, para-sol, flaix).
 */
export function playGearMount(ctx: BaseAudioContext, out: AudioNode, kind: GearMountSound, when = ctx.currentTime): void {
  const tick = (t: number, level: number, freq: number, decay: number, q = 3) => {
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer(ctx, 'white');
    chain(src, makeFilter(ctx, 'bandpass', freq, q), envelope(ctx, t, level, 0.001, decay), out);
    src.start(t, Math.random() * 2);
    src.stop(t + decay + 0.05);
  };
  const thunk = (t: number, level: number, freq: number, decay: number) => {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.55, t + decay);
    chain(osc, envelope(ctx, t, level, 0.001, decay), out);
    osc.start(t);
    osc.stop(t + decay + 0.05);
  };
  if (kind === 'twist') {
    for (let i = 0; i < 5; i++) tick(when + i * 0.045, 0.1 + i * 0.015, rand(1500, 1900), 0.04, 1.2);
  } else if (kind === 'lock') {
    tick(when, 0.6, 3600, 0.03);
    tick(when + 0.028, 0.75, 2100, 0.05);
    thunk(when + 0.028, 0.3, 210, 0.09);
  } else if (kind === 'release') {
    tick(when, 0.4, 2700, 0.03);
    thunk(when, 0.12, 280, 0.05);
  } else {
    tick(when, 0.4, 3000, 0.03);
  }
}
