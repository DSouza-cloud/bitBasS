import { useEffect, useRef } from 'react';
import { dspEngine } from '../audio/dspEngine';

export type VisualizerStyle = 'bars' | 'wave' | 'mirror' | 'radial';

interface SpectrumVisualizerProps {
  isPlaying: boolean;
  isYoutubeMode: boolean;
  subBassDb: number;
  height?: number;
  bars?: number;
  compact?: boolean;
  variant?: VisualizerStyle;
  currentTime?: number;
  trackGenre?: string;
  trackBpm?: number;
}

function inferBpm(genre?: string, explicitBpm?: number): number {
  if (explicitBpm && explicitBpm >= 60 && explicitBpm <= 210) return explicitBpm;
  const g = (genre || '').toLowerCase();
  if (/drum\s*&?\s*bass|dnb|jungle/.test(g)) return 172;
  if (/dubstep|trap|hardstyle/.test(g)) return 140;
  if (/techno|trance|psy|rave/.test(g)) return 132;
  if (/house|electro|dance|edm|club|funk|baile|disco/.test(g)) return 124;
  if (/rock|metal|punk|alt/.test(g)) return 118;
  if (/pop|synth|indie/.test(g)) return 114;
  if (/hip[\s-]?hop|rap|r&b|urban|drill/.test(g)) return 94;
  if (/acoustic|folk|jazz|lo-?fi|ambient|chill|classical|soul/.test(g)) return 86;
  return 118;
}

function parseColorToRgb(color: string): [number, number, number] {
  const c = color.trim();
  if (c.startsWith('#')) {
    const hex = c.slice(1);
    if (hex.length === 3) {
      return [
        parseInt(hex[0] + hex[0], 16) || 0,
        parseInt(hex[1] + hex[1], 16) || 212,
        parseInt(hex[2] + hex[2], 16) || 255,
      ];
    }
    if (hex.length >= 6) {
      return [
        parseInt(hex.slice(0, 2), 16) || 0,
        parseInt(hex.slice(2, 4), 16) || 212,
        parseInt(hex.slice(4, 6), 16) || 255,
      ];
    }
  }
  const rgbMatch = c.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgbMatch) {
    return [
      Number(rgbMatch[1]) || 0,
      Number(rgbMatch[2]) || 212,
      Number(rgbMatch[3]) || 255,
    ];
  }
  return [0, 212, 255];
}

function rgbaStr(rgb: [number, number, number], alpha: number): string {
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a.toFixed(3)})`;
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  const clamped = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * clamped),
    Math.round(a[1] + (b[1] - a[1]) * clamped),
    Math.round(a[2] + (b[2] - a[2]) * clamped),
  ];
}

const TARGET_FRAME_MS = 1000 / 60;

export function SpectrumVisualizer({
  isPlaying,
  isYoutubeMode,
  subBassDb,
  height = 140,
  bars = 48,
  compact = false,
  variant = 'bars',
  currentTime = 0,
  trackGenre,
  trackBpm,
}: SpectrumVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({
    isPlaying,
    isYoutubeMode,
    subBassDb,
    bars,
    compact,
    variant,
    currentTime,
    trackGenre,
    trackBpm,
  });

  propsRef.current = {
    isPlaying,
    isYoutubeMode,
    subBassDb,
    bars,
    compact,
    variant,
    currentTime,
    trackGenre,
    trackBpm,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let rafId = 0;
    let freqData = new Uint8Array(1024);
    let timeData = new Uint8Array(2048);
    const peaks = new Float32Array(256);
    const smoothedLevels = new Float32Array(256);

    let lastDrawMs = 0;
    let lastFrameMs = performance.now();
    let smoothPlaybackSec = propsRef.current.currentTime || 0;
    let lastReportedTime = propsRef.current.currentTime || 0;
    let idlePhase = 0;
    let fadeClock = 0;
    let rollingBassAvg = 0.25;
    let beatImpulse = 0;

    // Cache layout size via ResizeObserver to avoid per-frame forced reflows
    let cssWidth = canvas.clientWidth || 300;
    let cssHeight = canvas.clientHeight || 120;
    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver((entries) => {
            for (const entry of entries) {
              if (entry.contentRect.width > 0 && entry.contentRect.height > 0) {
                cssWidth = entry.contentRect.width;
                cssHeight = entry.contentRect.height;
              }
            }
          })
        : null;
    resizeObserver?.observe(canvas);

    // Cache theme colors every 250ms instead of calling getComputedStyle every frame
    let lastThemeCheckMs = -Infinity;
    let cachedAccentRgb: [number, number, number] = [0, 212, 255];
    let cachedIsDark = true;

    const refreshThemeCache = (nowMs: number) => {
      if (nowMs - lastThemeCheckMs < 250) return;
      lastThemeCheckMs = nowMs;
      const root = document.documentElement;
      cachedIsDark = root.classList.contains('dark');
      const rawAccent = getComputedStyle(root).getPropertyValue('--accent').trim() || '#00d4ff';
      cachedAccentRgb = parseColorToRgb(rawAccent);
    };

    const draw = (nowMs: number) => {
      // Pause canvas GPU work when tab/screen is hidden
      if (document.hidden) {
        lastFrameMs = nowMs;
        rafId = requestAnimationFrame(draw);
        return;
      }

      // Pace cleanly to ~60fps so 90Hz/120Hz displays don't double GPU/battery load
      if (lastDrawMs > 0 && nowMs - lastDrawMs < TARGET_FRAME_MS - 1.2) {
        rafId = requestAnimationFrame(draw);
        return;
      }
      lastDrawMs = nowMs;

      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
      lastFrameMs = nowMs;

      const {
        isPlaying: playing,
        isYoutubeMode: ytMode,
        subBassDb: subDb,
        bars: barCount,
        compact: isCompact,
        variant: activeVariant,
        currentTime: reportedTime,
        trackGenre: genre,
        trackBpm: bpmProp,
      } = propsRef.current;

      // Cap DPR at 2 to maintain smooth 60fps on high-density mobile screens
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (cssWidth > 0 && cssHeight > 0) {
        const targetW = Math.floor(cssWidth * dpr);
        const targetH = Math.floor(cssHeight * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
      }

      const w = canvas.width;
      const h = canvas.height;
      if (w === 0 || h === 0) {
        rafId = requestAnimationFrame(draw);
        return;
      }
      ctx.clearRect(0, 0, w, h);

      // Keep smooth 60fps clock aligned with player's reported currentTime
      if (Math.abs(reportedTime - lastReportedTime) > 0.001) {
        if (Math.abs(smoothPlaybackSec - reportedTime) > 0.45) {
          smoothPlaybackSec = reportedTime;
        } else {
          smoothPlaybackSec += (reportedTime - smoothPlaybackSec) * 0.35;
        }
        lastReportedTime = reportedTime;
      } else if (playing) {
        smoothPlaybackSec += dt;
      }

      const analyser = dspEngine.getAnalyser();
      let hasSignal = false;
      let sampleRate = 44100;

      if (analyser && !ytMode && playing) {
        if (freqData.length !== analyser.frequencyBinCount) {
          freqData = new Uint8Array(analyser.frequencyBinCount);
        }
        if (timeData.length !== analyser.fftSize) {
          timeData = new Uint8Array(analyser.fftSize);
        }
        analyser.getByteFrequencyData(freqData);
        analyser.getByteTimeDomainData(timeData);
        sampleRate = analyser.context.sampleRate || 44100;

        for (let i = 0; i < Math.min(256, freqData.length); i++) {
          if (freqData[i] > 2) {
            hasSignal = true;
            break;
          }
        }
      }

      refreshThemeCache(nowMs);
      const accentRgb = cachedAccentRgb;
      const isDark = cachedIsDark;
      const baseMutedRgb: [number, number, number] = isDark ? [228, 228, 231] : [82, 82, 91];
      const highlightRgb = mixRgb(accentRgb, [255, 255, 255], isDark ? 0.34 : 0.22);

      idlePhase += playing ? dt * 3.8 : dt * 0.9;
      fadeClock += playing ? dt * 1.45 : dt * 0.55;

      // Compute beat impulse & rhythmic groove envelopes
      let kickEnv = 0;
      let snareEnv = 0;
      let hatEnv = 0;
      let phraseEnergy = 0.85;

      if (hasSignal && analyser) {
        const binHz = sampleRate / analyser.fftSize;
        const lowStart = Math.max(1, Math.floor(32 / binHz));
        const lowEnd = Math.min(freqData.length - 1, Math.ceil(145 / binHz));
        let sum = 0;
        let countBins = 0;
        for (let b = lowStart; b <= lowEnd; b++) {
          sum += freqData[b] / 255;
          countBins++;
        }
        const bassEnergy = countBins > 0 ? sum / countBins : 0;
        rollingBassAvg = rollingBassAvg * 0.9 + bassEnergy * 0.1;
        const ratio = bassEnergy / Math.max(0.06, rollingBassAvg);

        if (ratio > 1.07 && bassEnergy > 0.14) {
          const hit = Math.min(1, (ratio - 1.04) * 2.3 + bassEnergy * 0.35);
          beatImpulse = Math.max(beatImpulse * 0.65, hit);
        } else {
          beatImpulse = Math.max(bassEnergy * 0.48, beatImpulse * 0.84);
        }
      } else if (playing) {
        // Tempo-locked rhythmic beat synthesizer (for cross-origin YouTube streams or buffering)
        const bpm = inferBpm(genre, bpmProp);
        const beatTime = (smoothPlaybackSec * bpm) / 60;
        const beatFrac = ((beatTime % 1) + 1) % 1;
        const barBeat = ((Math.floor(beatTime) % 4) + 4) % 4;
        const barFrac = ((beatTime % 4) + 4) % 4;

        const primaryKick = Math.exp(-beatFrac * 8.2);
        const syncKick =
          barFrac > 2.45 && barFrac < 3.0
            ? Math.exp(-((barFrac - 2.5) * 2) * 8.5) * 0.72
            : 0;
        kickEnv = Math.max(primaryKick, syncKick);

        snareEnv =
          barBeat === 1 || barBeat === 3
            ? Math.exp(-beatFrac * 10.5)
            : Math.exp(-(((beatTime * 2) % 1 + 1) % 1) * 14) * 0.16;

        const sixteenthPos = ((beatTime * 4) % 1 + 1) % 1;
        const sixteenthIdx = Math.floor(beatTime * 4) % 4;
        const hatAccent = sixteenthIdx === 2 ? 0.95 : sixteenthIdx % 2 === 1 ? 0.52 : 0.72;
        hatEnv = Math.exp(-sixteenthPos * 11.5) * hatAccent;

        phraseEnergy = 0.78 + 0.22 * Math.sin((beatTime / 8) * Math.PI * 2);
        beatImpulse = Math.min(1, Math.max(kickEnv * 0.95, snareEnv * 0.72));
      } else {
        beatImpulse *= 0.85;
      }

      const minFreq = 32;
      const maxFreq = 14000;
      const subGainWeight = 1 + Math.max(0, subDb) * 0.032;

      const computeRawLevel = (i: number, count: number): number => {
        const norm = count > 1 ? i / (count - 1) : 0;

        if (hasSignal && analyser) {
          const fLow = minFreq * Math.pow(maxFreq / minFreq, norm);
          const fHigh =
            minFreq * Math.pow(maxFreq / minFreq, Math.min(1, (i + 1) / Math.max(1, count - 1)));
          const binHz = sampleRate / analyser.fftSize;
          const bStart = Math.max(1, Math.floor(fLow / binHz));
          const bEnd = Math.min(freqData.length - 1, Math.max(bStart, Math.ceil(fHigh / binHz)));

          let peakVal = 0;
          let sumVal = 0;
          for (let b = bStart; b <= bEnd; b++) {
            const v = freqData[b] / 255;
            sumVal += v;
            if (v > peakVal) peakVal = v;
          }
          const avg = sumVal / Math.max(1, bEnd - bStart + 1);
          const blended = avg * 0.45 + peakVal * 0.55;
          const perceptual = Math.pow(blended, 0.82);

          const isBassBand = norm < 0.28;
          const bassBoost = isBassBand ? subGainWeight + beatImpulse * 0.18 : 1 + beatImpulse * 0.07;
          const treblePresence = norm > 0.65 ? 1.18 : 1;
          return Math.min(1, Math.max(0.05, perceptual * bassBoost * treblePresence));
        }

        if (playing) {
          const bpm = inferBpm(genre, bpmProp);
          const beatTime = (smoothPlaybackSec * bpm) / 60;
          const subWeight = Math.exp(-Math.pow((norm - 0.08) / 0.18, 2));
          const lowMidWeight = Math.exp(-Math.pow((norm - 0.34) / 0.22, 2));
          const highMidWeight = Math.exp(-Math.pow((norm - 0.58) / 0.22, 2));
          const trebleWeight = Math.exp(-Math.pow((norm - 0.85) / 0.2, 2));

          const basslineMotion =
            0.35 +
            0.35 * Math.sin(beatTime * Math.PI * 2 + norm * 5.2) +
            0.3 * Math.cos(beatTime * Math.PI + norm * 3.1);
          const vocalSynthMotion =
            0.4 +
            0.35 * Math.sin(beatTime * Math.PI * 1.5 - norm * 6.5) +
            0.25 * Math.sin(beatTime * Math.PI * 3.0 + i * 0.45);

          const energy =
            subWeight * kickEnv * 0.92 * Math.min(1.35, subGainWeight) +
            lowMidWeight * (kickEnv * 0.45 + snareEnv * 0.52 + basslineMotion * 0.38) +
            highMidWeight * (snareEnv * 0.78 + vocalSynthMotion * 0.42) +
            trebleWeight * (hatEnv * 0.84 + snareEnv * 0.45);

          const ambientBed = 0.07 + 0.04 * Math.sin(idlePhase + i * 0.35);
          return Math.min(0.98, Math.max(0.06, ambientBed + energy * phraseEnergy));
        }

        return 0.05 + Math.sin(idlePhase + i * 0.28) * 0.018;
      };

      const getSmoothedLevel = (i: number, count: number): number => {
        const target = computeRawLevel(i, count);
        const prev = smoothedLevels[i] || 0.05;
        const alpha = target > prev ? 0.68 : 0.24;
        const next = prev + (target - prev) * alpha;
        smoothedLevels[i] = next;
        return next;
      };

      if (activeVariant === 'bars') {
        const barGap = Math.max(2 * dpr, Math.floor(w * 0.005));
        const barWidth = Math.max(2 * dpr, (w - barGap * (barCount - 1)) / barCount);

        for (let i = 0; i < barCount; i++) {
          const level = getSmoothedLevel(i, barCount);
          if (level > peaks[i]) peaks[i] = level;
          else peaks[i] = Math.max(level, peaks[i] - 0.015);

          const barH = Math.max(3 * dpr, level * (h - 14 * dpr));
          const x = i * (barWidth + barGap);
          const y = h - barH;

          // Smooth fade-in / fade-out envelope sweeping gently across the bars
          const fadeWave = 0.5 + 0.5 * Math.sin(fadeClock * 1.8 - i * 0.22);
          const colorBlend = Math.min(1, level * 0.85 + fadeWave * 0.55);
          const topRgb = mixRgb(baseMutedRgb, highlightRgb, colorBlend);
          const midRgb = mixRgb(baseMutedRgb, accentRgb, colorBlend * 0.85);
          const fadeAlpha = 0.36 + 0.64 * (0.45 * fadeWave + 0.55 * level);

          const barGrad = ctx.createLinearGradient(x, h, x, y);
          barGrad.addColorStop(0, rgbaStr(midRgb, fadeAlpha * 0.18));
          barGrad.addColorStop(0.55, rgbaStr(midRgb, fadeAlpha * 0.72));
          barGrad.addColorStop(1, rgbaStr(topRgb, Math.min(0.98, fadeAlpha + beatImpulse * 0.12)));

          const radius = Math.min(barWidth / 2, 3 * dpr);
          ctx.fillStyle = barGrad;
          ctx.beginPath();
          ctx.roundRect(x, y, barWidth, barH, [radius, radius, 0, 0]);
          ctx.fill();

          if (!isCompact && playing) {
            const peakY = Math.max(2 * dpr, h - peaks[i] * (h - 14 * dpr) - 4 * dpr);
            const peakFade = 0.25 + 0.7 * fadeWave * Math.min(1, peaks[i] * 1.4);
            ctx.fillStyle = rgbaStr(highlightRgb, peakFade);
            ctx.fillRect(x, peakY, barWidth, 2 * dpr);
          }
        }
      } else if (activeVariant === 'mirror') {
        const barGap = Math.max(2 * dpr, Math.floor(w * 0.005));
        const barWidth = Math.max(2 * dpr, (w - barGap * (barCount - 1)) / barCount);
        const midY = h / 2;

        const centerLineFade = 0.06 + (0.1 + beatImpulse * 0.14) * (0.5 + 0.5 * Math.sin(fadeClock * 1.6));
        ctx.fillStyle = rgbaStr(accentRgb, centerLineFade);
        ctx.fillRect(0, midY - 0.5 * dpr, w, 1 * dpr);

        for (let i = 0; i < barCount; i++) {
          const distFromCenter = Math.abs(i - (barCount - 1) / 2) / Math.max(1, (barCount - 1) / 2);
          const bandIdx = Math.min(barCount - 1, Math.floor(distFromCenter * (barCount - 1)));
          const level = getSmoothedLevel(bandIdx, barCount);
          const punchBoost = distFromCenter < 0.28 ? 1 + beatImpulse * 0.18 : 1;
          const halfH = Math.max(2 * dpr, Math.min(h * 0.47, level * punchBoost * (h * 0.44)));
          const x = i * (barWidth + barGap);

          const fadeWave = 0.5 + 0.5 * Math.sin(fadeClock * 1.9 - distFromCenter * 4.2);
          const tipRgb = mixRgb(baseMutedRgb, highlightRgb, Math.min(1, level * 0.9 + fadeWave * 0.55));
          const coreRgb = mixRgb(baseMutedRgb, accentRgb, 0.45 + fadeWave * 0.4);
          const fadeAlpha = 0.34 + 0.66 * (0.42 * fadeWave + 0.58 * level);

          const mirrorGrad = ctx.createLinearGradient(x, midY - halfH, x, midY + halfH);
          mirrorGrad.addColorStop(0, rgbaStr(tipRgb, Math.min(0.98, fadeAlpha)));
          mirrorGrad.addColorStop(0.5, rgbaStr(coreRgb, fadeAlpha * 0.2));
          mirrorGrad.addColorStop(1, rgbaStr(tipRgb, Math.min(0.98, fadeAlpha)));

          const radius = Math.min(barWidth / 2, 3 * dpr);
          ctx.fillStyle = mirrorGrad;
          ctx.beginPath();
          ctx.roundRect(x, midY - halfH, barWidth, halfH * 2, radius);
          ctx.fill();
        }
      } else if (activeVariant === 'wave') {
        const points = 84;
        const stepX = w / (points - 1);
        const midY = h * 0.54;
        const beatAmpScale = playing ? 0.72 + beatImpulse * 0.58 : 0.3;

        const computeWaveY = (i: number, mirrorSign = 1): number => {
          const norm = i / (points - 1);
          const env = getSmoothedLevel(Math.floor(norm * (barCount - 1)), barCount);
          const edgeWindow = Math.sin(norm * Math.PI);
          const bellWindow = 0.25 + 0.75 * Math.pow(edgeWindow, 0.65);

          let waveSample = 0;
          if (hasSignal && timeData.length > 0) {
            const sampleIdx = Math.min(
              timeData.length - 1,
              Math.floor(norm * (timeData.length - 1))
            );
            const pcm = (timeData[sampleIdx] - 128) / 128;
            waveSample =
              pcm * (h * 0.48) * beatAmpScale * bellWindow +
              Math.sin(smoothPlaybackSec * 14 + norm * Math.PI * 6) * env * (h * 0.16) * bellWindow;
          } else {
            const carrier =
              Math.sin(smoothPlaybackSec * 15 + norm * Math.PI * 5) * 0.65 +
              Math.cos(smoothPlaybackSec * 23 - norm * Math.PI * 9) * 0.35;
            waveSample = carrier * env * (h * 0.46) * beatAmpScale * bellWindow;
          }

          return Math.min(h - 6 * dpr, Math.max(6 * dpr, midY + waveSample * mirrorSign));
        };

        const auraPulse = 0.14 + (0.24 + beatImpulse * 0.22) * (0.5 + 0.5 * Math.sin(fadeClock * 1.5));

        // Beat-reactive filled aura under primary ridge with smooth fade-out
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let i = 0; i < points; i++) {
          const x = i * stepX;
          const y = computeWaveY(i, 1);
          if (i === 0) ctx.lineTo(x, y);
          else {
            const prevX = (i - 1) * stepX;
            const prevY = computeWaveY(i - 1, 1);
            ctx.quadraticCurveTo(prevX, prevY, (prevX + x) / 2, (prevY + y) / 2);
          }
        }
        ctx.lineTo(w, h);
        ctx.closePath();

        const auraGrad = ctx.createLinearGradient(0, 0, 0, h);
        auraGrad.addColorStop(0, rgbaStr(accentRgb, auraPulse));
        auraGrad.addColorStop(0.65, rgbaStr(accentRgb, auraPulse * 0.35));
        auraGrad.addColorStop(1, rgbaStr(accentRgb, 0));
        ctx.fillStyle = auraGrad;
        ctx.fill();

        // Gliding horizontal fade-in / fade-out gradient along primary neon waveform
        const sweep = (Math.sin(fadeClock * 1.35) + 1) * 0.5;
        const p1 = Math.max(0.08, Math.min(0.92, sweep));
        const strokeGrad = ctx.createLinearGradient(0, 0, w, 0);
        strokeGrad.addColorStop(0, rgbaStr(accentRgb, 0.24));
        strokeGrad.addColorStop(Math.max(0.02, p1 - 0.18), rgbaStr(accentRgb, 0.68));
        strokeGrad.addColorStop(p1, rgbaStr(highlightRgb, 0.98));
        strokeGrad.addColorStop(Math.min(0.98, p1 + 0.18), rgbaStr(accentRgb, 0.68));
        strokeGrad.addColorStop(1, rgbaStr(accentRgb, 0.24));

        ctx.beginPath();
        for (let i = 0; i < points; i++) {
          const x = i * stepX;
          const y = computeWaveY(i, 1);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = strokeGrad;
        ctx.lineWidth = (2.4 + beatImpulse * 1.4) * dpr;
        ctx.stroke();

        // Inverted beat-mirror harmonic ribbon fading in and out smoothly
        const mirrorFade = 0.2 + 0.45 * (0.5 + 0.5 * Math.cos(fadeClock * 1.7));
        const mirrorStrokeGrad = ctx.createLinearGradient(0, 0, w, 0);
        mirrorStrokeGrad.addColorStop(0, rgbaStr([255, 255, 255], 0.08));
        mirrorStrokeGrad.addColorStop(0.5, rgbaStr(highlightRgb, mirrorFade + beatImpulse * 0.25));
        mirrorStrokeGrad.addColorStop(1, rgbaStr([255, 255, 255], 0.08));

        ctx.beginPath();
        for (let i = 0; i < points; i++) {
          const x = i * stepX;
          const y = computeWaveY(i, -0.78);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = mirrorStrokeGrad;
        ctx.lineWidth = 1.5 * dpr;
        ctx.stroke();
      } else if (activeVariant === 'radial') {
        const cx = w / 2;
        const cy = h / 2;
        const baseR = Math.min(w, h) * (0.21 + beatImpulse * 0.04);
        const maxReach = Math.min(w, h) * 0.26;
        const spokes = 64;

        // Inner sub-bass shockwave ring with smooth breathing fade-in / fade-out
        const innerFade =
          0.22 + (0.55 + beatImpulse * 0.23) * (0.5 + 0.5 * Math.sin(fadeClock * 2.1));
        ctx.beginPath();
        ctx.arc(cx, cy, baseR * (0.86 + beatImpulse * 0.22), 0, Math.PI * 2);
        ctx.strokeStyle = rgbaStr(highlightRgb, innerFade);
        ctx.lineWidth = (2 + beatImpulse * 2) * dpr;
        ctx.stroke();

        // Outer subtle pulse ring fading smoothly in & out
        const outerFade = Math.max(
          0,
          (0.12 + beatImpulse * 0.28) * (0.5 + 0.5 * Math.cos(fadeClock * 2.4))
        );
        if (playing && outerFade > 0.03) {
          ctx.beginPath();
          ctx.arc(cx, cy, baseR + maxReach * (0.55 + beatImpulse * 0.42), 0, Math.PI * 2);
          ctx.strokeStyle = rgbaStr(accentRgb, outerFade);
          ctx.lineWidth = 1.25 * dpr;
          ctx.stroke();
        }

        const halfSpokes = spokes / 2;
        ctx.lineWidth = Math.max(2 * dpr, (baseR * 2 * Math.PI) / (spokes * 2.1));
        ctx.lineCap = 'round';

        for (let i = 0; i < spokes; i++) {
          const symIdx = i < halfSpokes ? i : spokes - 1 - i;
          const level = getSmoothedLevel(symIdx, halfSpokes);
          const angle = (i / spokes) * Math.PI * 2 - Math.PI / 2 + smoothPlaybackSec * 0.18;
          const innerR = baseR;
          const outerR = baseR + Math.max(4 * dpr, level * maxReach * (0.9 + beatImpulse * 0.25));

          const x1 = cx + Math.cos(angle) * innerR;
          const y1 = cy + Math.sin(angle) * innerR;
          const x2 = cx + Math.cos(angle) * outerR;
          const y2 = cy + Math.sin(angle) * outerR;

          const rotFade = 0.5 + 0.5 * Math.sin(fadeClock * 2.0 - (i / spokes) * Math.PI * 4);
          const spokeRgb = mixRgb(baseMutedRgb, highlightRgb, Math.min(1, level * 0.88 + rotFade * 0.52));
          const spokeAlpha = 0.3 + 0.7 * (0.45 * rotFade + 0.55 * level);

          const spokeGrad = ctx.createLinearGradient(x1, y1, x2, y2);
          spokeGrad.addColorStop(0, rgbaStr(accentRgb, spokeAlpha * 0.18));
          spokeGrad.addColorStop(1, rgbaStr(spokeRgb, Math.min(0.98, spokeAlpha)));

          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.strokeStyle = spokeGrad;
          ctx.stroke();
        }
      }

      if (!isCompact && activeVariant === 'bars') {
        ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.42)' : 'rgba(82, 82, 91, 0.45)';
        ctx.font = `${10 * dpr}px "JetBrains Mono", monospace`;
        const labels = ['32Hz', '125Hz', '500Hz', '2kHz', '8kHz', '16kHz'];
        labels.forEach((lbl, idx) => {
          const lx = (idx / (labels.length - 1)) * (w - 36 * dpr);
          ctx.fillText(lbl, lx, 12 * dpr);
        });
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      style={{ height: `${height}px` }}
      className="w-full block"
      aria-label="Audio frequency spectrum analyzer"
    />
  );
}
