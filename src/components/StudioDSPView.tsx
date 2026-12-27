import { useEffect, useState } from 'react';
import { RotateCcw, ShieldCheck, Sliders, Volume2 } from 'lucide-react';
import type { DSPSettings, EQPresetId, Language } from '../types/music';
import { dspEngine, EQ_FREQUENCIES, EQ_PRESETS } from '../audio/dspEngine';
import { getT } from '../i18n/translations';
import { SpectrumVisualizer } from './SpectrumVisualizer';

interface StudioDSPViewProps {
  dsp: DSPSettings;
  onChangeDsp: (next: DSPSettings) => void;
  isPlaying: boolean;
  isYoutubeMode: boolean;
  currentTime?: number;
  trackGenre?: string;
  trackBpm?: number;
  lang: Language;
}

const PRESET_ORDER: EQPresetId[] = [
  'flat',
  'subbass',
  'club',
  'vocal',
  'acoustic',
  'rock',
  'latenight',
];

function formatFreq(hz: number): string {
  return hz >= 1000 ? `${hz / 1000}k` : `${hz}`;
}

export function StudioDSPView({
  dsp,
  onChangeDsp,
  isPlaying,
  isYoutubeMode,
  currentTime = 0,
  trackGenre,
  trackBpm,
  lang,
}: StudioDSPViewProps) {
  const t = getT(lang);
  const [limiterGr, setLimiterGr] = useState(0);

  useEffect(() => {
    if (!isPlaying || isYoutubeMode || !dsp.enabled || !dsp.limiterEnabled) {
      setLimiterGr(0);
      return;
    }
    const id = setInterval(() => {
      setLimiterGr(dspEngine.getLimiterReductionDb());
    }, 150);
    return () => clearInterval(id);
  }, [dsp.enabled, dsp.limiterEnabled, isPlaying, isYoutubeMode]);

  const selectPreset = (presetId: EQPresetId) => {
    const p = EQ_PRESETS[presetId];
    onChangeDsp({
      ...dsp,
      enabled: true,
      preset: presetId,
      preampDb: p.preampDb,
      subBassDb: p.subBassDb,
      bands: [...p.bands],
      limiterEnabled: p.limiterEnabled,
      autoHeadroom: p.autoHeadroom ?? true,
      subsonicFilter: p.subsonicFilter ?? true,
      stereoWidth: p.stereoWidth ?? 0,
    });
  };

  const updateBand = (index: number, val: number) => {
    const nextBands = [...dsp.bands];
    nextBands[index] = val;
    onChangeDsp({
      ...dsp,
      enabled: true,
      preset: 'custom',
      bands: nextBands,
    });
  };

  return (
    <div className="space-y-8 pb-10">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-zinc-200 dark:border-zinc-800/80 pb-6">
        <div className="space-y-1.5 max-w-2xl">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-white">
            {t.dsp.title}
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
            {t.dsp.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => selectPreset('flat')}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw size={14} />
            {t.dsp.resetFlat}
          </button>
          <button
            type="button"
            onClick={() => onChangeDsp({ ...dsp, enabled: !dsp.enabled })}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              dsp.enabled
                ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
            }`}
          >
            <Sliders size={14} />
            {dsp.enabled ? t.dsp.masterSwitch : t.dsp.bypassLabel}
          </button>
        </div>
      </div>

      {isYoutubeMode && (
        <div className="px-4 py-3 rounded-lg border border-zinc-300 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900/70 text-xs text-zinc-600 dark:text-zinc-400">
          {t.dsp.youtubeNotice}
        </div>
      )}

      {/* Real-time FFT Spectrum Analyzer */}
      <section className="rounded-xl border border-zinc-200 dark:border-white/12 bg-white/78 dark:bg-[#080C1B]/78 backdrop-blur-md p-5">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Analisador FFT em Tempo Real · 32 Hz – 16 kHz
          </span>
          <span className="text-xs font-mono tabular-nums text-[var(--accent)]">
            Sub-Bass {dsp.enabled ? `+${dsp.subBassDb.toFixed(1)} dB` : 'Bypass'}
          </span>
        </div>
        <SpectrumVisualizer
          isPlaying={isPlaying}
          isYoutubeMode={isYoutubeMode}
          subBassDb={dsp.enabled ? dsp.subBassDb : 0}
          height={165}
          bars={56}
          currentTime={currentTime}
          trackGenre={trackGenre}
          trackBpm={trackBpm}
        />
      </section>

      {/* Preset Strip */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {t.dsp.presetsLabel}
          </h2>
          {dsp.preset === 'custom' && (
            <span className="text-xs text-[var(--accent)] font-medium">
              {t.dsp.presetNames.custom}
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {PRESET_ORDER.map((id) => {
            const active = dsp.preset === id && dsp.enabled;
            return (
              <button
                key={id}
                type="button"
                onClick={() => selectPreset(id)}
                className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                    : 'bg-white/78 dark:bg-[#080C1B]/78 backdrop-blur-md border-zinc-200 dark:border-white/12 text-zinc-700 dark:text-zinc-300 hover:border-zinc-400 dark:hover:border-white/30'
                }`}
              >
                {t.dsp.presetNames[id]}
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Console: Sub-Bass Drive + 10-Band Graphic Equalizer */}
      <section className="grid grid-cols-1 lg:grid-cols-[290px_minmax(0,1fr)] gap-6 items-stretch">
        {/* Left: Sub-Bass Drive, Preamp, Limiter, Speed */}
        <div className="rounded-xl border border-zinc-200 dark:border-white/12 bg-white/78 dark:bg-[#080C1B]/78 backdrop-blur-md p-5 flex flex-col justify-between space-y-6">
          {/* Sub-Bass Drive */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label htmlFor="sub-bass-drive" className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {t.dsp.subBassLabel}
              </label>
              <span className="text-sm font-mono tabular-nums font-semibold text-[var(--accent)]">
                +{dsp.subBassDb.toFixed(1)} dB
              </span>
            </div>
            <input
              id="sub-bass-drive"
              type="range"
              min={0}
              max={12}
              step={0.5}
              value={dsp.subBassDb}
              onChange={(e) =>
                onChangeDsp({
                  ...dsp,
                  enabled: true,
                  preset: 'custom',
                  subBassDb: Number(e.target.value),
                })
              }
              className="studio-range w-full bg-zinc-200 dark:bg-zinc-800 rounded-full"
            />
            <div className="flex justify-between text-[11px] font-mono tabular-nums text-zinc-500">
              <span>0 dB</span>
              <span>+6 dB</span>
              <span>+12 dB</span>
            </div>
          </div>

          {/* Preamp Gain */}
          <div className="space-y-2.5 pt-4 border-t border-zinc-200 dark:border-zinc-800/80">
            <div className="flex items-center justify-between">
              <label htmlFor="preamp-gain" className="text-xs font-medium text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                <Volume2 size={14} />
                {t.dsp.preampLabel}
              </label>
              <span className="text-xs font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                {dsp.preampDb > 0 ? `+${dsp.preampDb.toFixed(1)}` : dsp.preampDb.toFixed(1)} dB
              </span>
            </div>
            <input
              id="preamp-gain"
              type="range"
              min={-12}
              max={6}
              step={0.5}
              value={dsp.preampDb}
              onChange={(e) =>
                onChangeDsp({
                  ...dsp,
                  enabled: true,
                  preset: 'custom',
                  preampDb: Number(e.target.value),
                })
              }
              className="studio-range w-full bg-zinc-200 dark:bg-zinc-800 rounded-full"
            />
          </div>

          {/* Playback Speed */}
          <div className="space-y-2.5 pt-4 border-t border-zinc-200 dark:border-zinc-800/80">
            <div className="flex items-center justify-between">
              <label htmlFor="playback-rate" className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                {t.dsp.speedLabel}
              </label>
              <span className="text-xs font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                {dsp.playbackRate.toFixed(2)}x
              </span>
            </div>
            <input
              id="playback-rate"
              type="range"
              min={0.75}
              max={1.5}
              step={0.05}
              value={dsp.playbackRate}
              onChange={(e) =>
                onChangeDsp({
                  ...dsp,
                  playbackRate: Number(e.target.value),
                })
              }
              className="studio-range w-full bg-zinc-200 dark:bg-zinc-800 rounded-full"
            />
            <div className="flex gap-1.5 pt-1">
              {[0.85, 1.0, 1.15, 1.25].map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => onChangeDsp({ ...dsp, playbackRate: rate })}
                  className={`flex-1 py-1 text-[11px] font-mono tabular-nums rounded border transition-colors ${
                    Math.abs(dsp.playbackRate - rate) < 0.01
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)] font-semibold'
                      : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  {rate.toFixed(2)}x
                </button>
              ))}
            </div>
          </div>

          {/* Stereo Width */}
          <div className="space-y-2 pt-4 border-t border-zinc-200 dark:border-zinc-800/80">
            <div className="flex items-center justify-between">
              <label htmlFor="stereo-width" className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                {t.dsp.stereoWidthLabel}
              </label>
              <span className="text-xs font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                {Math.round((dsp.stereoWidth ?? 0) * 100)}%
              </span>
            </div>
            <input
              id="stereo-width"
              type="range"
              min={0}
              max={0.5}
              step={0.02}
              value={dsp.stereoWidth ?? 0}
              onChange={(e) =>
                onChangeDsp({
                  ...dsp,
                  enabled: true,
                  preset: 'custom',
                  stereoWidth: Number(e.target.value),
                })
              }
              className="studio-range w-full bg-zinc-200 dark:bg-zinc-800 rounded-full"
            />
          </div>

          {/* Protection & Cleanliness Toggles */}
          <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800/80 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                <ShieldCheck size={14} className="text-[var(--accent)] shrink-0" />
                <span>{t.dsp.limiterLabel}</span>
                {dsp.enabled && dsp.limiterEnabled && (
                  <span className="text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    ({limiterGr < -0.1 ? `${limiterGr.toFixed(1)} dB` : '0.0 dB'})
                  </span>
                )}
              </span>
              <button
                type="button"
                onClick={() =>
                  onChangeDsp({ ...dsp, limiterEnabled: !dsp.limiterEnabled })
                }
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  dsp.limiterEnabled
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                }`}
              >
                {dsp.limiterEnabled ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                {t.dsp.autoHeadroomLabel}
              </span>
              <button
                type="button"
                onClick={() =>
                  onChangeDsp({ ...dsp, autoHeadroom: dsp.autoHeadroom === false })
                }
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  dsp.autoHeadroom !== false
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                }`}
              >
                {dsp.autoHeadroom !== false ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                {t.dsp.subsonicLabel}
              </span>
              <button
                type="button"
                onClick={() =>
                  onChangeDsp({ ...dsp, subsonicFilter: dsp.subsonicFilter === false })
                }
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  dsp.subsonicFilter !== false
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                }`}
              >
                {dsp.subsonicFilter !== false ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>
        </div>

        {/* Right: 10-Band Graphic Equalizer Faders */}
        <div className="rounded-xl border border-zinc-200 dark:border-white/12 bg-white/78 dark:bg-[#080C1B]/78 backdrop-blur-md p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Equalizador Gráfico · 10 Bandas
            </span>
            <span className="text-xs font-mono tabular-nums text-zinc-500">
              -12 dB · 0 dB · +12 dB
            </span>
          </div>

          <div className="grid grid-cols-5 sm:grid-cols-10 gap-2 sm:gap-3 items-center py-2">
            {EQ_FREQUENCIES.map((freq, idx) => {
              const val = dsp.bands[idx] ?? 0;
              return (
                <div key={freq} className="flex flex-col items-center gap-2">
                  <span className="text-[11px] font-mono tabular-nums text-zinc-600 dark:text-zinc-300 h-4">
                    {val > 0 ? `+${val.toFixed(0)}` : val.toFixed(0)}
                  </span>
                  <div className="relative flex items-center justify-center h-40 w-8">
                    <div className="absolute inset-y-2 w-1 rounded-full bg-zinc-200 dark:bg-zinc-800 pointer-events-none" />
                    <div
                      className="absolute w-2.5 h-2.5 rounded-full bg-[var(--accent)] pointer-events-none transition-transform duration-75"
                      style={{
                        bottom: `${((val + 12) / 24) * 86 + 7}%`,
                      }}
                    />
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={0.5}
                      value={val}
                      aria-label={`${formatFreq(freq)} Hz`}
                      onChange={(e) => updateBand(idx, Number(e.target.value))}
                      className="eq-vertical opacity-0 z-10"
                    />
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    {formatFreq(freq)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
