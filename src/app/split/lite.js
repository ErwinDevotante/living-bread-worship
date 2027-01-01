// Lightweight, phone-safe 4-stem separator (vocals, drums, bass, other).
// Uses streaming STFT with harmonic/percussive contrast + mid/side + frequency masking.
// Zero model download and ~30 MB peak RAM, so it runs fast and safely on iPhone Safari.
import { hann, makeFFT } from './fft.js';

export const LITE_RATE = 44100;
const N = 2048;
const HOP = 512;
const BINS = N / 2 + 1;
const H = N / 2;

const fft = makeFFT(N);
const win = hann(N);
const norm = 1 / Math.sqrt(N);

function freqBin(hz, sr) {
  return Math.max(0, Math.min(BINS - 1, Math.round((hz * N) / sr)));
}

/**
 * Separates stereo audio (L, R) into 4 stems (drums, bass, other, vocals)
 * in pure streaming mode with minimal memory footprint.
 */
export async function separateLite({ L, R, sampleRate = LITE_RATE, onBlock, onProgress = () => {} }) {
  const len = L.length;
  const parts = 4; // [drums, bass, other, vocals]
  const totalFrames = Math.ceil((len + N) / HOP);

  // Reusable FFT buffers (single frame, tiny footprint)
  const reL = new Float32Array(N), imL = new Float32Array(N);
  const reR = new Float32Array(N), imR = new Float32Array(N);
  const reS = new Float32Array(N), imS = new Float32Array(N);

  const magL = new Float32Array(BINS), magR = new Float32Array(BINS), magM = new Float32Array(BINS), magS = new Float32Array(BINS);
  const prevMag = new Float32Array(BINS);
  const smoothT = new Float32Array(BINS); // temporal smoothing for harmonic energy
  const smoothF = new Float32Array(BINS); // frequency smoothing for percussive energy

  // Masks for the 4 stems
  const mDrums = new Float32Array(BINS);
  const mBass = new Float32Array(BINS);
  const mVocals = new Float32Array(BINS);
  const mOther = new Float32Array(BINS);

  // Small ring-style overlap-add buffers (only ~2 seconds worth of audio at a time)
  const FLUSH_STEP = HOP * 16; // 8192 samples (~0.18s)
  const BUF_LEN = FLUSH_STEP + N;
  const olaL = Array.from({ length: parts }, () => new Float32Array(BUF_LEN));
  const olaR = Array.from({ length: parts }, () => new Float32Array(BUF_LEN));
  const env = new Float32Array(BUF_LEN);

  // Precompute frequency band weights
  const bBassLo = freqBin(25, sampleRate);
  const bBassHi = freqBin(240, sampleRate);
  const bBassFade = freqBin(340, sampleRate);
  const bVoxLo = freqBin(170, sampleRate);
  const bVoxLoFull = freqBin(320, sampleRate);
  const bVoxHiFull = freqBin(4800, sampleRate);
  const bVoxHi = freqBin(9000, sampleRate);
  const bDrumLo = freqBin(60, sampleRate);

  const voxWeight = new Float32Array(BINS);
  const bassWeight = new Float32Array(BINS);
  for (let k = 0; k < BINS; k++) {
    // Smooth bass band weight
    if (k >= bBassLo && k <= bBassHi) bassWeight[k] = 1;
    else if (k > bBassHi && k < bBassFade) bassWeight[k] = 0.5 * (1 + Math.cos(Math.PI * (k - bBassHi) / (bBassFade - bBassHi)));
    // Smooth vocal presence band weight
    if (k >= bVoxLoFull && k <= bVoxHiFull) voxWeight[k] = 1;
    else if (k > bVoxLo && k < bVoxLoFull) voxWeight[k] = 0.5 * (1 - Math.cos(Math.PI * (k - bVoxLo) / (bVoxLoFull - bVoxLo)));
    else if (k > bVoxHiFull && k < bVoxHi) voxWeight[k] = 0.5 * (1 + Math.cos(Math.PI * (k - bVoxHiFull) / (bVoxHi - bVoxHiFull)));
  }

  let written = 0;
  let bufStart = -H;

  // Helper: inverse FFT of masked spectrum into overlap-add buffer
  function synthStem(p, mask, pos, monoLow) {
    for (let k = 0; k < BINS; k++) {
      const m = mask[k];
      if (monoLow && k < bBassHi) {
        // Keep bass/kick centered for tighter low end
        const mr = (reL[k] + reR[k]) * 0.5 * m;
        const mi = (imL[k] + imR[k]) * 0.5 * m;
        reS[k] = mr; imS[k] = -mi;
        if (k > 0 && k < H) { reS[N - k] = mr; imS[N - k] = mi; }
      } else {
        reS[k] = reL[k] * m; imS[k] = -imL[k] * m;
        if (k > 0 && k < H) { reS[N - k] = reL[k] * m; imS[N - k] = imL[k] * m; }
      }
    }
    fft(reS, imS);
    const oL = olaL[p];
    for (let i = 0; i < N; i++) {
      const j = pos + i;
      if (j < BUF_LEN) oL[j] += reS[i] * win[i] * norm;
    }

    for (let k = 0; k < BINS; k++) {
      const m = mask[k];
      if (monoLow && k < bBassHi) {
        const mr = (reL[k] + reR[k]) * 0.5 * m;
        const mi = (imL[k] + imR[k]) * 0.5 * m;
        reS[k] = mr; imS[k] = -mi;
        if (k > 0 && k < H) { reS[N - k] = mr; imS[N - k] = mi; }
      } else {
        reS[k] = reR[k] * m; imS[k] = -imR[k] * m;
        if (k > 0 && k < H) { reS[N - k] = reR[k] * m; imS[N - k] = imR[k] * m; }
      }
    }
    fft(reS, imS);
    const oR = olaR[p];
    for (let i = 0; i < N; i++) {
      const j = pos + i;
      if (j < BUF_LEN) oR[j] += reS[i] * win[i] * norm;
    }
  }

  for (let f = 0; f < totalFrames; f++) {
    const start = f * HOP - H;
    const localPos = f * HOP - bufStart;

    // Load windowed left/right frames
    for (let i = 0; i < N; i++) {
      const idx = start + i;
      const w = win[i] * norm;
      if (idx >= 0 && idx < len) {
        reL[i] = L[idx] * w; imL[i] = 0;
        reR[i] = R[idx] * w; imR[i] = 0;
      } else {
        reL[i] = 0; imL[i] = 0;
        reR[i] = 0; imR[i] = 0;
      }
    }
    fft(reL, imL);
    fft(reR, imR);

    // Compute magnitudes: L, R, Mid, Side
    for (let k = 0; k < BINS; k++) {
      const l = Math.hypot(reL[k], imL[k]);
      const r = Math.hypot(reR[k], imR[k]);
      const mr = (reL[k] + reR[k]) * 0.5, mi = (imL[k] + imR[k]) * 0.5;
      const sr = (reL[k] - reR[k]) * 0.5, si = (imL[k] - imR[k]) * 0.5;
      magL[k] = l;
      magR[k] = r;
      magM[k] = Math.hypot(mr, mi);
      magS[k] = Math.hypot(sr, si);
      smoothT[k] = smoothT[k] * 0.72 + magM[k] * 0.28;
    }

    // Frequency smoothing across neighbor bins to highlight broadband percussive hits
    for (let k = 0; k < BINS; k++) {
      let acc = magM[k] * 0.4;
      let wsum = 0.4;
      if (k > 0) { acc += magM[k - 1] * 0.2; wsum += 0.2; }
      if (k < BINS - 1) { acc += magM[k + 1] * 0.2; wsum += 0.2; }
      if (k > 1) { acc += magM[k - 2] * 0.1; wsum += 0.1; }
      if (k < BINS - 2) { acc += magM[k + 2] * 0.1; wsum += 0.1; }
      smoothF[k] = acc / wsum;
    }

    // Soft Wiener-like separation masks (always sum to 1.0 -> clean reconstruction, zero phase glitch)
    for (let k = 0; k < BINS; k++) {
      const m = magM[k] + 1e-8;
      const s = magS[k];
      const total = m + s;
      const centerRatio = Math.max(0, Math.min(1, (m - s * 0.75) / total));

      // Percussive energy: sudden onset jump + broadband spread
      const flux = Math.max(0, magM[k] - prevMag[k]);
      const pRaw = k >= bDrumLo ? (flux * 1.6 + Math.max(0, smoothF[k] - smoothT[k] * 0.85)) : 0;
      const hRaw = smoothT[k] + 1e-8;
      const pScore = (pRaw * pRaw) / (pRaw * pRaw + hRaw * hRaw * 0.9 + 1e-12);
      const hScore = 1 - pScore;

      // Bass: low-end harmonic energy
      const eBass = bassWeight[k] * (0.4 + 0.6 * centerRatio) * (0.35 + 0.65 * hScore);
      // Drums: percussive transients across kit range
      const eDrums = pScore * (k >= bDrumLo ? 1.0 : 0.25);
      // Vocals: centered harmonic mid-range
      const eVox = voxWeight[k] * (centerRatio * centerRatio) * hScore * 1.15;
      // Other: stereo sides, keys, guitars, ambient harmonic content
      const sideBias = Math.min(1, (s * 1.35) / total + 0.25);
      const eOther = Math.max(0.05, sideBias * hScore * (1 - 0.55 * bassWeight[k]));

      const normSum = eDrums + eBass + eOther + eVox + 1e-9;
      mDrums[k] = eDrums / normSum;
      mBass[k] = eBass / normSum;
      mOther[k] = eOther / normSum;
      mVocals[k] = eVox / normSum;

      prevMag[k] = magM[k];
    }

    // Overlap-add each stem
    synthStem(0, mDrums, localPos, true);
    synthStem(1, mBass, localPos, true);
    synthStem(2, mOther, localPos, false);
    synthStem(3, mVocals, localPos, false);
    for (let i = 0; i < N; i++) {
      const j = localPos + i;
      if (j < BUF_LEN) env[j] += win[i] * win[i];
    }

    // Flush completed samples in small streaming blocks
    if (localPos >= FLUSH_STEP) {
      const ready = Math.min(FLUSH_STEP, len - written);
      if (ready > 0) {
        const skip = bufStart < 0 ? Math.min(-bufStart, ready) : 0;
        const emit = ready - skip;
        if (emit > 0) {
          for (let p = 0; p < parts; p++) {
            const outL = new Float32Array(emit);
            const outR = new Float32Array(emit);
            const oL = olaL[p], oR = olaR[p];
            for (let i = 0; i < emit; i++) {
              const e = env[skip + i] || 1;
              outL[i] = Math.max(-1, Math.min(1, oL[skip + i] / e));
              outR[i] = Math.max(-1, Math.min(1, oR[skip + i] / e));
            }
            await onBlock(p, outL, outR);
          }
          written += emit;
          onProgress(Math.min(0.99, written / len));
        }
        for (let p = 0; p < parts; p++) {
          olaL[p].copyWithin(0, ready); olaL[p].fill(0, BUF_LEN - ready);
          olaR[p].copyWithin(0, ready); olaR[p].fill(0, BUF_LEN - ready);
        }
        env.copyWithin(0, ready); env.fill(0, BUF_LEN - ready);
        bufStart += ready;
      }
      // Yield briefly to keep UI responsive on mobile Safari
      if ((f & 63) === 0) await new Promise(r => setTimeout(r, 0));
    }
  }

  // Flush final tail
  const rem = len - written;
  if (rem > 0) {
    const skip = bufStart < 0 ? -bufStart : 0;
    for (let p = 0; p < parts; p++) {
      const outL = new Float32Array(rem);
      const outR = new Float32Array(rem);
      const oL = olaL[p], oR = olaR[p];
      for (let i = 0; i < rem; i++) {
        const j = skip + i;
        const e = j < BUF_LEN ? (env[j] || 1) : 1;
        outL[i] = j < BUF_LEN ? Math.max(-1, Math.min(1, oL[j] / e)) : 0;
        outR[i] = j < BUF_LEN ? Math.max(-1, Math.min(1, oR[j] / e)) : 0;
      }
      await onBlock(p, outL, outR);
    }
  }
  onProgress(1);
}
