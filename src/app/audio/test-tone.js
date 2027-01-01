// Simple stereo channel test chimes for checking split click/track cables before service.
import { audio } from './engine.js';

export function testChannel(side = 'left') {
  const c = audio();
  const t = c.currentTime + 0.03;
  const notes = side === 'left' ? [523.25, 659.25, 783.99] : [440, 554.37, 659.25];
  const panner = c.createStereoPanner();
  panner.pan.value = side === 'left' ? -1 : 1;
  panner.connect(c.destination);

  notes.forEach((freq, idx) => {
    const start = t + idx * 0.14;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = side === 'left' ? 'triangle' : 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(0.28, start + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, start + 0.36);
    o.connect(g).connect(panner);
    o.start(start);
    o.stop(start + 0.4);
  });

  setTimeout(() => {
    try { panner.disconnect(); } catch { /* ignored */ }
  }, 1200);
}
