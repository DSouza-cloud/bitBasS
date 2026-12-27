import type { DSPSettings, EQPresetId } from '../types/music';

export const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;

export const EQ_PRESETS: Record<EQPresetId, Omit<DSPSettings, 'enabled' | 'playbackRate'>> = {
  flat: {
    preset: 'flat',
    preampDb: 0,
    subBassDb: 0,
    bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    limiterEnabled: false,
    autoHeadroom: true,
    subsonicFilter: true,
    stereoWidth: 0,
  },
  subbass: {
    preset: 'subbass',
    preampDb: -1.5,
    subBassDb: 4.5,
    bands: [3.5, 2.5, 1, 0, 0, 0, 0.5, 1.5, 2, 1.5],
    limiterEnabled: true,
    autoHeadroom: true,
    subsonicFilter: true,
    stereoWidth: 0.12,
  },
  club: {
    preset: 'club',
    preampDb: -1.5,
    subBassDb: 3.5,
    bands: [3, 2.5, 1, 0, -0.5, 0, 1.5, 2.5, 3.5, 3],
    limiterEnabled: true,
    autoHeadroom: true,
    subsonicFilter: true,
    stereoWidth: 0.18,
  },
  vocal: {
    preset: 'vocal',
    preampDb: 0,
    subBassDb: 0,
    bands: [-2, -1.5, -0.5, 1, 2.5, 3.5, 3, 2, 1, 0],
    limiterEnabled: false,
    autoHeadroom: true,
    subsonicFilter: true,
    stereoWidth: 0.08,
  },
  acoustic: {
    preset: 'acoustic',
    preampDb: 0,
    subBassDb: 1,
    bands: [1.5, 1, 0.5, 0, 0.5, 1, 1.5, 2, 2.5, 1.5],
    limiterEnabled: false,
    autoHeadroom: true,
    subsonicFilter: true,
    stereoWidth: 0.15,
  },
  rock: {
    preset: 'rock',
    preampDb: -1,
    subBassDb: 2.5,
    bands: [3, 2, 1, -0.5, -1, 0.5, 2, 3, 3.5, 2.5],
    limiterEnabled: true,
    autoHeadroom: true,
    subsonicFilter: true,
    stereoWidth: 0.1,
  },
  latenight: {
    preset: 'latenight',
    preampDb: -1,
    subBassDb: 2,
    bands: [2.5, 1.5, 0.5, 0, 0.5, 1, 0.5, -1, -2, -3],
    limiterEnabled: true,
    autoHeadroom: true,
    subsonicFilter: true,
    stereoWidth: 0,
  },
  custom: {
    preset: 'custom',
    preampDb: 0,
    subBassDb: 2.5,
    bands: [2.5, 1.5, 0.5, 0, 0, 0, 1, 1.5, 2, 1],
    limiterEnabled: true,
    autoHeadroom: true,
    subsonicFilter: true,
    stereoWidth: 0,
  },
};

export const DEFAULT_DSP_SETTINGS: DSPSettings = {
  enabled: true,
  ...EQ_PRESETS.flat,
  playbackRate: 1,
};

export class BassToDSPEngine {
  private ctx: AudioContext | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private subsonicFilter: BiquadFilterNode | null = null;
  private preamp: GainNode | null = null;
  private subBassFilter: BiquadFilterNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private msLToL: GainNode | null = null;
  private msRToL: GainNode | null = null;
  private msRToR: GainNode | null = null;
  private msLToR: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private boundElement: HTMLAudioElement | null = null;
  private currentSettings: DSPSettings = DEFAULT_DSP_SETTINGS;
  private keepAliveOsc: OscillatorNode | null = null;
  private keepAliveGain: GainNode | null = null;

  public init(audioEl: HTMLAudioElement) {
    if (this.boundElement === audioEl && this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx({ latencyHint: 'playback' });
      } catch {
        this.ctx = new AudioCtx();
      }
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    if (!this.source && this.boundElement !== audioEl) {
      this.boundElement = audioEl;
      this.source = this.ctx.createMediaElementSource(audioEl);

      this.subsonicFilter = this.ctx.createBiquadFilter();
      this.subsonicFilter.type = 'highpass';
      this.subsonicFilter.frequency.value = 24;
      this.subsonicFilter.Q.value = 0.707;

      this.preamp = this.ctx.createGain();

      // Focused 45Hz peaking stage avoids double-stacking a second lowshelf on top of 32Hz
      this.subBassFilter = this.ctx.createBiquadFilter();
      this.subBassFilter.type = 'peaking';
      this.subBassFilter.frequency.value = 45;
      this.subBassFilter.Q.value = 1.1;
      this.subBassFilter.gain.value = 0;

      this.eqFilters = EQ_FREQUENCIES.map((freq, idx) => {
        const filter = this.ctx!.createBiquadFilter();
        if (idx === 0) filter.type = 'lowshelf';
        else if (idx === EQ_FREQUENCIES.length - 1) filter.type = 'highshelf';
        else {
          filter.type = 'peaking';
          filter.Q.value = 1.4;
        }
        filter.frequency.value = freq;
        filter.gain.value = 0;
        return filter;
      });

      // Clean Mid/Side stereo width stage (unity passthrough when stereoWidth = 0)
      const splitter = this.ctx.createChannelSplitter(2);
      const merger = this.ctx.createChannelMerger(2);
      this.msLToL = this.ctx.createGain();
      this.msRToL = this.ctx.createGain();
      this.msRToR = this.ctx.createGain();
      this.msLToR = this.ctx.createGain();
      this.msLToL.gain.value = 1;
      this.msRToL.gain.value = 0;
      this.msRToR.gain.value = 1;
      this.msLToR.gain.value = 0;

      // True-peak transparent limiter: only engages on peaks above -0.5 dBFS
      this.limiter = this.ctx.createDynamicsCompressor();
      this.limiter.threshold.value = -0.5;
      this.limiter.knee.value = 0;
      this.limiter.ratio.value = 20;
      this.limiter.attack.value = 0.001;
      this.limiter.release.value = 0.08;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.analyser.smoothingTimeConstant = 0.42;
      this.analyser.minDecibels = -85;
      this.analyser.maxDecibels = -12;

      // Chain: source -> subsonic -> preamp -> subBass -> eq[0..9] -> M/S width -> limiter -> analyser -> destination
      let prev: AudioNode = this.source;
      prev.connect(this.subsonicFilter);
      prev = this.subsonicFilter;
      prev.connect(this.preamp);
      prev = this.preamp;
      prev.connect(this.subBassFilter);
      prev = this.subBassFilter;
      for (const f of this.eqFilters) {
        prev.connect(f);
        prev = f;
      }

      prev.connect(splitter);
      splitter.connect(this.msLToL, 0);
      splitter.connect(this.msLToR, 0);
      splitter.connect(this.msRToR, 1);
      splitter.connect(this.msRToL, 1);
      this.msLToL.connect(merger, 0, 0);
      this.msRToL.connect(merger, 0, 0);
      this.msRToR.connect(merger, 0, 1);
      this.msLToR.connect(merger, 0, 1);

      merger.connect(this.limiter);
      this.limiter.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    }

    this.applySettings(this.currentSettings);
  }

  public resume() {
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setKeepAlive(active: boolean) {
    if (!this.ctx) return;
    if (active) {
      this.resume();
      if (!this.keepAliveOsc) {
        try {
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.frequency.value = 20;
          gain.gain.value = 0.00001;
          osc.connect(gain);
          gain.connect(this.ctx.destination);
          osc.start();
          this.keepAliveOsc = osc;
          this.keepAliveGain = gain;
        } catch {
          // ignore
        }
      }
    } else if (this.keepAliveOsc) {
      try {
        this.keepAliveOsc.stop();
        this.keepAliveOsc.disconnect();
        this.keepAliveGain?.disconnect();
      } catch {
        // ignore
      }
      this.keepAliveOsc = null;
      this.keepAliveGain = null;
    }
  }

  public applySettings(settings: DSPSettings) {
    this.currentSettings = settings;
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const active = settings.enabled;
    const subsonicOn = active && settings.subsonicFilter !== false;

    if (this.subsonicFilter) {
      // Setting highpass to 5 Hz effectively bypasses it without click/pop artifacts
      this.subsonicFilter.frequency.setTargetAtTime(subsonicOn ? 24 : 5, now, 0.02);
    }

    if (this.preamp) {
      let db = active ? settings.preampDb : 0;
      if (active && settings.autoHeadroom !== false) {
        const peakBand = Math.max(0, ...settings.bands.map((b) => Number(b) || 0));
        const maxBoost = Math.max(peakBand, Number(settings.subBassDb) || 0);
        if (maxBoost > 0) {
          const headroomDb = -Math.min(9, Number((maxBoost * 0.65).toFixed(2)));
          db = Math.min(db, headroomDb);
        }
      }
      const gainVal = Math.pow(10, db / 20);
      this.preamp.gain.setTargetAtTime(gainVal, now, 0.02);
    }

    if (this.subBassFilter) {
      this.subBassFilter.gain.setTargetAtTime(active ? settings.subBassDb : 0, now, 0.02);
    }

    this.eqFilters.forEach((filter, i) => {
      const gain = active ? (settings.bands[i] ?? 0) : 0;
      filter.gain.setTargetAtTime(gain, now, 0.02);
    });

    if (this.msLToL && this.msRToL && this.msRToR && this.msLToR) {
      const width = active ? Math.max(0, Math.min(0.5, Number(settings.stereoWidth ?? 0))) : 0;
      const k = 1 + width;
      const same = 0.5 * (1 + k);
      const cross = 0.5 * (1 - k);
      this.msLToL.gain.setTargetAtTime(same, now, 0.02);
      this.msRToR.gain.setTargetAtTime(same, now, 0.02);
      this.msRToL.gain.setTargetAtTime(cross, now, 0.02);
      this.msLToR.gain.setTargetAtTime(cross, now, 0.02);
    }

    if (this.limiter) {
      const limActive = active && settings.limiterEnabled;
      this.limiter.threshold.setTargetAtTime(limActive ? -0.5 : 0, now, 0.02);
      this.limiter.knee.setTargetAtTime(0, now, 0.02);
      this.limiter.ratio.setTargetAtTime(limActive ? 20 : 1, now, 0.02);
      this.limiter.attack.setTargetAtTime(0.001, now, 0.02);
      this.limiter.release.setTargetAtTime(0.08, now, 0.02);
    }
  }

  public getLimiterReductionDb(): number {
    if (!this.limiter || !this.currentSettings.enabled || !this.currentSettings.limiterEnabled) {
      return 0;
    }
    return Number((this.limiter.reduction || 0).toFixed(1));
  }

  public getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }
}

export const dspEngine = new BassToDSPEngine();

// IndexedDB persistence for user-imported local audio files
const DB_NAME = 'bassto_local_audio';
const STORE_NAME = 'files';

function openLocalDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveLocalAudioBlob(id: string, file: Blob): Promise<void> {
  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(file, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getLocalAudioUrl(id: string): Promise<string | null> {
  try {
    const db = await openLocalDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => {
        if (req.result instanceof Blob) {
          resolve(URL.createObjectURL(req.result));
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function deleteLocalAudioBlob(id: string): Promise<void> {
  try {
    const db = await openLocalDb();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
  } catch {
    // ignore
  }
}
