import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Disc3,
  GripVertical,
  Heart,
  Home,
  ListMusic,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Search,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { Language, PlaybackMode, RepeatMode, Track } from '../types/music';
import { getT } from '../i18n/translations';
import { HERO_STUDIO_IMAGE } from '../data/studioMixes';
import { MediaArtwork } from './MediaArtwork';
import { SpectrumVisualizer, type VisualizerStyle } from './SpectrumVisualizer';
import { formatTime, MiniMusicBarsArtwork } from './TrackRow';
import { BrandLogo } from './BrandLogo';

interface CinemaOverlayProps {
  track: Track;
  artistArtwork?: string;
  queue: Track[];
  queueIndex: number;
  mode: PlaybackMode;
  youtubeId: string | null;
  loadingVideo?: boolean;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  isFavorite: boolean;
  subBassDb: number;
  dspEnabled: boolean;
  lang: Language;
  onClose: () => void;
  onGoHome: () => void;
  onOpenSearch: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (sec: number) => void;
  onVolumeChange: (v: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleFavorite: (track: Track) => void;
  onSwitchMode: (mode: PlaybackMode) => void;
  onSelectQueueIndex: (idx: number) => void;
  onReorderQueue: (fromIndex: number, toIndex: number) => void;
  onCycleUpNext: (direction: 1 | -1) => void;
  onOpenDsp: () => void;
  onOpenArtist: (track: Track) => void;
  onOpenAlbum: (track: Track) => void;
}

export function CinemaOverlay({
  track,
  artistArtwork,
  queue,
  queueIndex,
  mode,
  youtubeId,
  loadingVideo = false,
  isPlaying,
  currentTime,
  duration,
  volume,
  muted,
  shuffle,
  repeat,
  isFavorite,
  subBassDb,
  dspEnabled,
  lang,
  onClose,
  onGoHome,
  onOpenSearch,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onCycleRepeat,
  onToggleFavorite,
  onSwitchMode,
  onSelectQueueIndex,
  onReorderQueue,
  onCycleUpNext,
  onOpenDsp,
  onOpenArtist,
  onOpenAlbum,
}: CinemaOverlayProps) {
  const t = getT(lang);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [isClosing, setIsClosing] = useState(false);
  const [showQueue, setShowQueue] = useState(false);
  const [showVisualizer, setShowVisualizer] = useState(false);
  const [showShareMenu, setShowShareMenu] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const shareMenuRef = useRef<HTMLDivElement | null>(null);
  const footerRef = useRef<HTMLElement | null>(null);
  const [dockHeight, setDockHeight] = useState(210);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const el = footerRef.current;
    if (!el) return;
    const update = () => {
      const h = el.getBoundingClientRect().height;
      if (h > 0) setDockHeight(Math.round(h));
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [showQueue, queue.length, queueIndex]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  const triggerClose = () => {
    if (isClosing) return;
    setIsClosing(true);
    closeTimerRef.current = setTimeout(() => {
      onClose();
    }, 185);
  };

  const triggerGoHome = () => {
    if (isClosing) return;
    setIsClosing(true);
    closeTimerRef.current = setTimeout(() => {
      onGoHome();
    }, 185);
  };
  const [bgFailed, setBgFailed] = useState(false);
  const [vizStyle, setVizStyle] = useState<VisualizerStyle>(() => {
    try {
      const saved = localStorage.getItem('bassto_viz_style');
      if (saved === 'bars' || saved === 'wave' || saved === 'mirror' || saved === 'radial') {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'bars';
  });

  const selectVizStyle = (style: VisualizerStyle) => {
    setVizStyle(style);
    try {
      localStorage.setItem('bassto_viz_style', style);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    setBgFailed(false);
  }, [track.artwork, artistArtwork]);

  useEffect(() => {
    if (!showShareMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (shareMenuRef.current && !shareMenuRef.current.contains(e.target as Node)) {
        setShowShareMenu(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [showShareMenu]);

  useEffect(() => {
    if (!shareFeedback) return;
    const id = setTimeout(() => setShareFeedback(null), 2400);
    return () => clearTimeout(id);
  }, [shareFeedback]);

  // Up-Next strip swipe/drag & roller state
  const [upNextOffsetX, setUpNextOffsetX] = useState(0);
  const [upNextSlideDir, setUpNextSlideDir] = useState<'next' | 'prev' | null>(null);
  const [upNextWheelStep, setUpNextWheelStep] = useState(3);
  const lastWheelRollRef = useRef(0);
  const upNextDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    didDrag: boolean;
  } | null>(null);

  const triggerCycleUpNext = (dir: 1 | -1) => {
    setUpNextSlideDir(dir === 1 ? 'next' : 'prev');
    setUpNextWheelStep((s) => (s + dir + 7) % 7);
    onCycleUpNext(dir);
  };

  // Translucent Queue pointer drag-and-drop state
  const [dragQueueState, setDragQueueState] = useState<{
    fromIdx: number;
    overIdx: number;
    offsetY: number;
  } | null>(null);
  const queueRowRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const dragSessionRef = useRef<{
    pointerId: number;
    fromIdx: number;
    startY: number;
    overIdx: number;
  } | null>(null);

  useEffect(() => {
    if (!dragQueueState) return;
    const onPointerMove = (e: PointerEvent) => {
      const sess = dragSessionRef.current;
      if (!sess || e.pointerId !== sess.pointerId) return;
      const dy = e.clientY - sess.startY;
      let overIdx = sess.fromIdx;
      let minDist = Infinity;
      queueRowRefs.current.forEach((el, idx) => {
        const rect = el.getBoundingClientRect();
        const centerY = rect.top + rect.height / 2;
        const dist = Math.abs(e.clientY - centerY);
        if (dist < minDist) {
          minDist = dist;
          overIdx = idx;
        }
      });
      sess.overIdx = overIdx;
      setDragQueueState({ fromIdx: sess.fromIdx, overIdx, offsetY: dy });
    };

    const finishDrag = (e: PointerEvent) => {
      const sess = dragSessionRef.current;
      if (!sess || e.pointerId !== sess.pointerId) return;
      const { fromIdx, overIdx } = sess;
      dragSessionRef.current = null;
      setDragQueueState(null);
      if (fromIdx !== overIdx) {
        onReorderQueue(fromIdx, overIdx);
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
    };
  }, [dragQueueState !== null, onReorderQueue]);

  const shareUrl =
    track.youtubeVideoId
      ? `https://www.youtube.com/watch?v=${track.youtubeVideoId}`
      : typeof window !== 'undefined'
        ? window.location.href
        : 'https://bitbass.app';
  const shareMessage =
    lang === 'pt-BR'
      ? `Ouvindo "${track.title}" de ${track.artist} no bitBasS`
      : `Listening to "${track.title}" by ${track.artist} on bitBasS`;
  const fullShareText = `${shareMessage} — ${shareUrl}`;

  const copyShareText = async (label: string) => {
    try {
      await navigator.clipboard.writeText(fullShareText);
      setShareFeedback(label);
    } catch {
      setShareFeedback(label);
    }
  };

  const showVideoFrame = mode === 'video' && (Boolean(youtubeId) || loadingVideo);
  const isYoutubeAudio = Boolean(youtubeId) && track.source !== 'audius' && track.source !== 'local';

  useEffect(() => {
    if (!showVideoFrame) {
      setControlsVisible(true);
      return;
    }
    let timer = setTimeout(() => setControlsVisible(false), 3200);
    const wake = () => {
      setControlsVisible(true);
      clearTimeout(timer);
      timer = setTimeout(() => setControlsVisible(false), 3200);
    };
    window.addEventListener('mousemove', wake);
    window.addEventListener('touchstart', wake, { passive: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener('mousemove', wake);
      window.removeEventListener('touchstart', wake);
    };
  }, [showVideoFrame]);

  const primaryBgCandidate = artistArtwork || track.artistArtwork || track.artwork;
  const bgSrc = primaryBgCandidate && !bgFailed ? primaryBgCandidate : HERO_STUDIO_IMAGE;
  const bloomSrc =
    track.artwork && track.artwork !== bgSrc ? track.artwork : bgSrc;
  const effectiveDuration = duration > 0 ? duration : track.duration || 0;
  const pct = effectiveDuration > 0 ? Math.min(100, (currentTime / effectiveDuration) * 100) : 0;

  return (
    <div
      className={`fixed inset-0 z-50 h-[100dvh] w-full max-w-full bg-[#03050D] text-white flex flex-col justify-between overflow-hidden select-none ${
        isClosing ? 'bitbass-cinema-exit' : 'bitbass-cinema-enter'
      }`}
    >
      {/* Full-bleed stylized blurred artist & track artwork backdrop */}
      <div aria-hidden="true" className="absolute inset-0 z-0 pointer-events-none overflow-hidden">
        <img
          key={bgSrc}
          src={bgSrc}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => {
            if (primaryBgCandidate && !bgFailed) setBgFailed(true);
          }}
          className={`absolute inset-0 w-full h-full object-cover transition-all duration-1000 ease-out ${
            isPlaying
              ? 'scale-[1.08] blur-[14px] saturate-[1.4] brightness-[0.66]'
              : 'scale-[1.06] blur-[18px] saturate-[1.25] brightness-[0.55]'
          }`}
        />
        <img
          key={`cinema_bloom_${bloomSrc}`}
          src={bloomSrc}
          alt=""
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover scale-125 -rotate-4 blur-[34px] saturate-140 opacity-35 mix-blend-screen"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 80% 60% at 30% 40%, var(--accent-soft) 0%, transparent 65%)',
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#04060F]/55 via-black/15 to-[#04060F]/80" />
      </div>

      {/* Top Navigation Bar (seamless gradient fade with borderless symmetrical controls) */}
      <header
        className={`relative z-30 flex flex-col px-3 sm:px-8 lg:px-12 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 sm:pt-4 sm:pb-4 transition-opacity duration-300 ${
          controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
        style={{
          background:
            'linear-gradient(to bottom, rgba(4,6,15,0.92) 0%, rgba(4,6,15,0.62) 55%, rgba(4,6,15,0) 100%)',
        }}
      >
        <div className="flex items-center justify-between gap-2 sm:gap-4 min-w-0">
          {/* Left Controls (borderless icons) */}
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <button
              type="button"
              onClick={triggerClose}
              title={t.detail.back}
              aria-label={t.detail.back}
              className="p-1 text-zinc-100 hover:text-white transition-all hover:scale-105 shrink-0"
            >
              <ChevronDown size={20} />
            </button>
            <button
              type="button"
              onClick={triggerGoHome}
              title={t.nav.home}
              aria-label={t.nav.home}
              className="p-1 text-zinc-200 hover:text-white transition-all hover:scale-105 shrink-0"
            >
              <Home size={19} />
            </button>
            <button
              type="button"
              onClick={onOpenSearch}
              title={t.nav.explore}
              aria-label={t.nav.explore}
              className="p-1 text-zinc-100 hover:text-[var(--accent)] transition-all hover:scale-105 shrink-0"
            >
              <Search size={19} />
            </button>
          </div>

          {/* Right Controls (borderless) + Official bitBasS Logo at top-right */}
          <div className="flex items-center gap-3 sm:gap-4 shrink-0">
            {!showVideoFrame && (
              <button
                type="button"
                onClick={() => setShowVisualizer((v) => !v)}
                title={lang === 'pt-BR' ? 'Visualizador de barras' : 'Bar visualizer'}
                aria-pressed={showVisualizer}
                className={`inline-flex items-center gap-1.5 p-1 text-xs font-semibold transition-all hover:scale-105 whitespace-nowrap ${
                  showVisualizer
                    ? 'text-[var(--accent)]'
                    : 'text-zinc-200 hover:text-white'
                }`}
              >
                <BarChart3 size={18} />
                <span className="hidden sm:inline">
                  {lang === 'pt-BR' ? 'Visualizador' : 'Visualizer'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={triggerGoHome}
              aria-label="bitBasS"
              className="dark inline-flex items-center py-0.5 opacity-95 hover:opacity-100 transition-opacity shrink-0"
            >
              <BrandLogo size="sm" />
            </button>
          </div>
        </div>

        {/* Centered Audio / Video mode switch lowered below the top bar */}
        <div className="flex items-center justify-center w-full pt-5 sm:pt-7 pb-1">
          <div className="inline-flex p-0.5 sm:p-1 rounded-full bg-black/50 border border-white/15 backdrop-blur-md shadow-lg">
            <button
              type="button"
              onClick={() => onSwitchMode('audio')}
              className={`px-3.5 sm:px-4 py-1 sm:py-1.5 text-[11px] sm:text-xs font-semibold rounded-full transition-colors whitespace-nowrap ${
                mode === 'audio'
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              {t.player.audioMode}
            </button>
            <button
              type="button"
              onClick={() => onSwitchMode('video')}
              className={`px-3.5 sm:px-4 py-1 sm:py-1.5 text-[11px] sm:text-xs font-semibold rounded-full transition-colors whitespace-nowrap ${
                mode === 'video'
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              {t.player.videoMode}
            </button>
          </div>
        </div>
      </header>

      {/* Main Responsive Stage (Edge-to-Edge, scroll-safe on compact mobile viewports) */}
      <div className="relative z-10 flex-1 min-h-0 flex flex-col px-3.5 sm:px-8 lg:px-14 py-1.5 sm:py-2 overflow-y-auto overflow-x-hidden">
        {showVideoFrame ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-4">
            {loadingVideo ? (
              <div className="w-full max-w-[1440px] aspect-video max-h-[62vh] rounded-2xl overflow-hidden border border-white/15 bg-black/90 shadow-2xl flex items-center justify-center text-sm text-zinc-300">
                {t.player.loadingVideo}
              </div>
            ) : (
              <div
                id="bassto-cinema-video-slot"
                className="w-full max-w-[1440px] aspect-video max-h-[62vh] rounded-2xl overflow-hidden border border-white/15 bg-black shadow-2xl"
              />
            )}
            <div className="w-full max-w-[1440px] flex flex-wrap items-center justify-between gap-4 px-1">
              <div className="min-w-0">
                <div className="text-sm sm:text-base font-bold text-white truncate">
                  {track.title}
                </div>
                <div className="text-xs text-zinc-300 truncate">{track.artist}</div>
              </div>
              <div className="flex items-center gap-6 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenArtist(track);
                  }}
                  className="inline-flex items-center gap-2 py-1 text-xs sm:text-sm font-bold text-zinc-100 hover:text-[var(--accent)] transition-colors"
                >
                  <User size={15} className="text-[var(--accent)] shrink-0" />
                  <span className="font-bold">{lang === 'pt-BR' ? 'Artista' : 'Artist'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAlbum(track);
                  }}
                  className="inline-flex items-center gap-2 py-1 text-xs sm:text-sm font-bold text-zinc-100 hover:text-[var(--accent)] transition-colors"
                >
                  <Disc3 size={15} className="text-[var(--accent)] shrink-0" />
                  <span className="font-bold">{lang === 'pt-BR' ? 'Álbum' : 'Album'}</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div
            className={`w-full grid grid-cols-1 items-center my-auto transition-all duration-500 ${
              showVisualizer
                ? 'lg:grid-cols-[minmax(260px,380px)_minmax(0,1fr)] gap-4 sm:gap-6 lg:gap-12'
                : 'lg:grid-cols-[minmax(380px,580px)_minmax(0,1fr)] gap-3.5 sm:gap-5 lg:gap-14 max-w-6xl mx-auto'
            }`}
          >
            {/* Left Stage: Stylized Floating Album Artwork */}
            <div className="flex justify-center lg:justify-start">
              <div className="relative group">
                <div
                  aria-hidden="true"
                  className={`absolute -inset-6 rounded-3xl blur-3xl transition-opacity duration-700 pointer-events-none ${
                    isPlaying ? 'opacity-70' : 'opacity-30'
                  }`}
                  style={{ background: 'var(--accent-soft)' }}
                />
                <div
                  className={`relative transition-transform duration-700 ease-out ${
                    isPlaying ? 'scale-100' : 'scale-[0.96]'
                  }`}
                >
                  <MediaArtwork
                    src={track.artwork}
                    alt={track.title}
                    className={`shadow-[0_30px_90px_rgba(0,0,0,0.65)] ring-1 ring-white/20 transition-all duration-500 ${
                      showVisualizer
                        ? 'w-40 h-40 sm:w-56 sm:h-56 lg:w-[clamp(260px,26vw,380px)] lg:h-[clamp(260px,26vw,380px)]'
                        : 'w-[min(66vw,290px)] h-[min(66vw,290px)] sm:w-[min(58vw,420px)] sm:h-[min(58vw,420px)] lg:w-[clamp(360px,52vh,560px)] lg:h-[clamp(360px,52vh,560px)]'
                    }`}
                    rounded="rounded-2xl"
                    iconSize={showVisualizer ? 56 : 96}
                  />
                </div>
              </div>
            </div>

            {/* Right Stage: Always-Visible Artist & Album Navigation, Typography & Studio Controls */}
            <div className="min-w-0 space-y-3 sm:space-y-5">
              {/* Quick Navigation Options: Artista (left) & Álbum (right) */}
              <div className="flex items-center justify-between lg:justify-start gap-6 max-w-[min(80vw,320px)] sm:max-w-[min(60vw,420px)] lg:max-w-none mx-auto lg:mx-0">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenArtist(track);
                  }}
                  className="inline-flex items-center gap-2 py-1 text-xs sm:text-sm font-bold text-zinc-200 hover:text-[var(--accent)] transition-colors min-w-0"
                >
                  <User size={15} className="text-[var(--accent)] shrink-0" />
                  <span className="font-bold">{lang === 'pt-BR' ? 'Artista' : 'Artist'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAlbum(track);
                  }}
                  className="inline-flex items-center gap-2 py-1 text-xs sm:text-sm font-bold text-zinc-200 hover:text-[var(--accent)] transition-colors min-w-0"
                >
                  <Disc3 size={15} className="text-[var(--accent)] shrink-0" />
                  <span className="font-bold">{lang === 'pt-BR' ? 'Álbum' : 'Album'}</span>
                </button>
              </div>

              <div className="space-y-2.5 text-center lg:text-left">
                <h1
                  title={track.title}
                  className="font-display font-bold tracking-tight text-white leading-[1.08] [text-wrap:balance] line-clamp-2"
                  style={{ fontSize: 'clamp(1.65rem, 3.2vw, 3.2rem)' }}
                >
                  {track.title}
                </h1>

                <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-2.5 gap-y-1 text-base sm:text-lg lg:text-xl text-zinc-200">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenArtist(track);
                    }}
                    className="font-semibold hover:text-[var(--accent)] hover:underline transition-colors"
                  >
                    {track.artist}
                  </button>
                  {track.album && (
                    <>
                      <span aria-hidden="true" className="text-zinc-500">·</span>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenAlbum(track);
                        }}
                        className="text-zinc-300/90 font-normal hover:text-[var(--accent)] hover:underline transition-colors"
                      >
                        {track.album}
                      </button>
                    </>
                  )}
                  {track.genre && (
                    <>
                      <span aria-hidden="true" className="text-zinc-500">·</span>
                      <span className="text-zinc-400 text-sm sm:text-base">{track.genre}</span>
                    </>
                  )}
                </div>

                {!showVisualizer && (
                  <div className="pt-2 flex flex-wrap items-center justify-center lg:justify-start gap-4">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenDsp();
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-mono tabular-nums text-[var(--accent)] hover:underline"
                    >
                      <Sliders size={13} />
                      {dspEnabled
                        ? `Sub-Bass +${subBassDb.toFixed(1)} dB`
                        : 'DSP Bypass'}
                    </button>
                  </div>
                )}
              </div>

              {/* Immersive Borderless Visualizer Stage (toggled on demand) */}
              {showVisualizer && (
                <div className="space-y-2.5 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 text-xs">
                      {(
                        [
                          ['bars', lang === 'pt-BR' ? 'Barras' : 'Bars'],
                          ['wave', lang === 'pt-BR' ? 'Onda' : 'Wave'],
                          ['mirror', lang === 'pt-BR' ? 'Espelho' : 'Mirror'],
                          ['radial', lang === 'pt-BR' ? 'Orbital' : 'Radial'],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => selectVizStyle(id)}
                          className={`pb-0.5 font-medium transition-colors border-b-2 ${
                            vizStyle === id
                              ? 'text-white border-[var(--accent)]'
                              : 'text-zinc-400 border-transparent hover:text-zinc-200'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenDsp();
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-mono tabular-nums text-[var(--accent)] hover:underline"
                    >
                      <Sliders size={13} />
                      {dspEnabled
                        ? `Sub-Bass +${subBassDb.toFixed(1)} dB`
                        : 'DSP Bypass'}
                    </button>
                  </div>

                  <div className="w-full">
                    <SpectrumVisualizer
                      isPlaying={isPlaying}
                      isYoutubeMode={isYoutubeAudio}
                      subBassDb={dspEnabled ? subBassDb : 0}
                      height={vizStyle === 'radial' ? 210 : 165}
                      bars={68}
                      variant={vizStyle}
                      currentTime={currentTime}
                      trackGenre={track.genre}
                      trackBpm={track.bpm}
                    />
                  </div>
                </div>
              )}

            </div>
          </div>
        )}

      </div>

      {/* Seamless Full-Height Translucent Queue Overlay (feathered edges & zero frame seam) */}
      {showQueue && (
        <div className="fixed inset-y-0 right-0 w-full sm:w-[440px] z-[25] pt-24 sm:pt-28 px-3 sm:pl-12 sm:pr-6 bg-gradient-to-b sm:bg-gradient-to-l from-[#070A18]/84 via-[#070B1A]/66 to-[#040714]/56 sm:to-transparent backdrop-blur-2xl sm:[mask-image:linear-gradient(to_right,transparent_0%,black_48px,black_100%)] flex flex-col bitbass-popover-enter">
          <div className="px-2 py-2.5 flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <div className="text-base font-bold text-white tracking-tight">
                {t.player.queue} ({queue.length})
              </div>
              <div className="text-[11px] font-medium text-zinc-300/80">
                {lang === 'pt-BR'
                  ? 'Arraste uma música para "A seguir"'
                  : 'Drag any song into "Up Next"'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowQueue(false)}
              aria-label={t.detail.back}
              className="p-1.5 text-zinc-300 hover:text-white transition-colors shrink-0"
            >
              <X size={18} />
            </button>
          </div>
          <div
            className="relative flex-1 min-h-0 flex flex-col"
            style={{ marginBottom: `${Math.max(168, dockHeight + 8)}px` }}
          >
            <div
              style={{
                maskImage:
                  'linear-gradient(to bottom, transparent 0%, black 18px, black calc(100% - 88px), transparent 100%)',
                WebkitMaskImage:
                  'linear-gradient(to bottom, transparent 0%, black 18px, black calc(100% - 88px), transparent 100%)',
              }}
              className="flex-1 overflow-y-auto pt-2 pb-24 space-y-1"
            >
              {queue.map((item, idx) => {
                const active = idx === queueIndex;
                const isUpNext = idx === queueIndex + 1;
                const isDragged = dragQueueState?.fromIdx === idx;
                const isDropTarget =
                  dragQueueState !== null &&
                  dragQueueState.overIdx === idx &&
                  dragQueueState.fromIdx !== idx;

                return (
                  <div
                    key={`${item.id}_${idx}`}
                    ref={(el) => {
                      if (el) queueRowRefs.current.set(idx, el);
                      else queueRowRefs.current.delete(idx);
                    }}
                    style={
                      isDragged
                        ? {
                            transform: `translateY(${dragQueueState.offsetY}px) scale(1.02)`,
                            zIndex: 30,
                          }
                        : undefined
                    }
                    className={`relative w-full flex items-center gap-2 px-2 py-2 rounded-xl transition-colors ${
                      isDragged
                        ? 'bg-white/15 shadow-xl ring-1 ring-[#00E5FF]/60'
                        : isDropTarget
                          ? 'bg-[var(--accent-soft)] ring-1 ring-[#00E5FF]/55'
                          : 'hover:bg-white/[0.06]'
                    }`}
                  >
                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        dragSessionRef.current = {
                          pointerId: e.pointerId,
                          fromIdx: idx,
                          startY: e.clientY,
                          overIdx: idx,
                        };
                        setDragQueueState({ fromIdx: idx, overIdx: idx, offsetY: 0 });
                      }}
                      aria-label={
                        lang === 'pt-BR' ? 'Arrastar para reordenar' : 'Drag to reorder'
                      }
                      className="p-1.5 text-zinc-400 hover:text-white cursor-grab active:cursor-grabbing touch-none shrink-0"
                    >
                      <GripVertical size={16} />
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelectQueueIndex(idx)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left"
                    >
                      {active ? (
                        <div className="w-11 h-11 shrink-0 flex items-center justify-center">
                          <MiniMusicBarsArtwork isPlaying={isPlaying} />
                        </div>
                      ) : (
                        <MediaArtwork
                          src={item.artwork}
                          alt={item.title}
                          className="w-11 h-11 shrink-0"
                          rounded="rounded-lg"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className={`text-[15px] font-bold truncate ${
                              active ? 'text-[var(--accent)]' : 'text-white'
                            }`}
                          >
                            {item.title}
                          </div>
                          {isUpNext && (
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#00E5FF] shrink-0">
                              {t.player.upNext}
                            </span>
                          )}
                        </div>
                        <div className="text-[13px] font-medium text-zinc-300 truncate">
                          {item.artist}
                        </div>
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Bottom Full-Width Transport Dock (immersive upward-feathered multi-stop fade) */}
      <footer
        ref={footerRef}
        className={`relative z-30 shrink-0 px-3 sm:px-8 lg:px-14 pb-[max(0.9rem,env(safe-area-inset-bottom))] pt-1 sm:pt-2 transition-opacity duration-300 ${
          controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 inset-x-0 bottom-0 -z-10"
          style={{
            background:
              'linear-gradient(to top, rgba(3,5,13,0.96) 0%, rgba(3,5,13,0.82) 34%, rgba(3,5,13,0.42) 68%, rgba(3,5,13,0) 100%)',
          }}
        />
        <div className="w-full space-y-2 sm:space-y-2.5">
          {/* Quick Up-Next Roller Strip anchored above the progress bar */}
          {!showVideoFrame && queue.length > 1 && queueIndex + 1 < queue.length && (
            <div
              onWheel={(e) => {
                const rawDelta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
                if (Math.abs(rawDelta) < 12) return;
                const now = Date.now();
                if (now - lastWheelRollRef.current < 220) return;
                lastWheelRollRef.current = now;
                triggerCycleUpNext(rawDelta > 0 ? 1 : -1);
              }}
              className="w-full mb-3.5 sm:mb-4 select-none"
            >
              <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[var(--accent)] leading-tight mb-1.5 pl-10 sm:pl-11">
                {t.player.upNext}
              </div>
              <div className="w-full flex items-center justify-between gap-2 sm:gap-3">
                {/* Roll Previous Button */}
                <button
                  type="button"
                  data-upnext-action="true"
                  onClick={() => triggerCycleUpNext(-1)}
                  title={
                    lang === 'pt-BR'
                      ? 'Rolar para sugestão anterior'
                      : 'Roll to previous suggestion'
                  }
                  aria-label={
                    lang === 'pt-BR'
                      ? 'Rolar para sugestão anterior'
                      : 'Roll to previous suggestion'
                  }
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/15 flex items-center justify-center text-zinc-200 hover:text-[var(--accent)] transition-all active:scale-90 shrink-0"
                >
                  <ChevronLeft size={16} />
                </button>

                {/* Draggable Center Track Preview */}
                <div
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectQueueIndex(queueIndex + 1);
                    } else if (e.key === 'ArrowRight') {
                      e.preventDefault();
                      triggerCycleUpNext(1);
                    } else if (e.key === 'ArrowLeft') {
                      e.preventDefault();
                      triggerCycleUpNext(-1);
                    }
                  }}
                  onPointerDown={(e) => {
                    if ((e.target as HTMLElement).closest('[data-upnext-action="true"]')) return;
                    upNextDragRef.current = {
                      pointerId: e.pointerId,
                      startX: e.clientX,
                      startY: e.clientY,
                      didDrag: false,
                    };
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // ignore
                    }
                  }}
                  onPointerMove={(e) => {
                    const st = upNextDragRef.current;
                    if (!st || e.pointerId !== st.pointerId) return;
                    const dx = e.clientX - st.startX;
                    const dy = e.clientY - st.startY;
                    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) {
                      st.didDrag = true;
                    }
                    if (Math.abs(dx) >= Math.abs(dy)) {
                      setUpNextOffsetX(Math.max(-96, Math.min(96, dx)));
                    }
                  }}
                  onPointerUp={(e) => {
                    const st = upNextDragRef.current;
                    if (!st || e.pointerId !== st.pointerId) return;
                    const dx = e.clientX - st.startX;
                    const dy = e.clientY - st.startY;
                    const wasDrag = st.didDrag;
                    upNextDragRef.current = null;
                    setUpNextOffsetX(0);
                    try {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    } catch {
                      // ignore
                    }

                    if (!wasDrag) {
                      onSelectQueueIndex(queueIndex + 1);
                      return;
                    }
                    if (Math.abs(dx) > 32 && Math.abs(dx) >= Math.abs(dy)) {
                      triggerCycleUpNext(dx < 0 ? 1 : -1);
                    } else if (dy < -36 && Math.abs(dy) > Math.abs(dx)) {
                      setShowQueue(true);
                    }
                  }}
                  onPointerCancel={() => {
                    upNextDragRef.current = null;
                    setUpNextOffsetX(0);
                  }}
                  className="flex-1 min-w-0 overflow-hidden py-0.5 cursor-grab active:cursor-grabbing touch-pan-y group"
                >
                  <div
                    key={queue[queueIndex + 1].id}
                    style={{
                      transform: upNextOffsetX !== 0 ? `translateX(${upNextOffsetX}px)` : undefined,
                      opacity:
                        upNextOffsetX !== 0 ? Math.max(0.45, 1 - Math.abs(upNextOffsetX) / 140) : 1,
                      transition:
                        upNextOffsetX === 0 ? 'transform 200ms ease, opacity 200ms ease' : 'none',
                    }}
                    className={`flex items-center justify-between gap-2.5 sm:gap-3 min-w-0 ${
                      upNextSlideDir === 'next'
                        ? 'bitbass-slide-next'
                        : upNextSlideDir === 'prev'
                          ? 'bitbass-slide-prev'
                          : ''
                    }`}
                  >
                    <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                      <MediaArtwork
                        src={queue[queueIndex + 1].artwork}
                        alt={queue[queueIndex + 1].title}
                        className="w-9 h-9 sm:w-10 sm:h-10 shrink-0"
                        rounded="rounded-md"
                      />
                      <div className="min-w-0">
                        <div className="text-[15px] sm:text-base font-bold text-white group-hover:text-[var(--accent)] transition-colors truncate">
                          {queue[queueIndex + 1].title}
                        </div>
                        <div className="text-xs sm:text-[13px] font-medium text-zinc-300 truncate">
                          {queue[queueIndex + 1].artist}
                        </div>
                      </div>
                    </div>
                    <SkipForward
                      size={16}
                      className="text-zinc-300 group-hover:text-[var(--accent)] transition-colors shrink-0"
                    />
                  </div>
                </div>

                {/* Roll Next Button */}
                <button
                  type="button"
                  data-upnext-action="true"
                  onClick={() => triggerCycleUpNext(1)}
                  title={
                    lang === 'pt-BR'
                      ? 'Rolar para próxima sugestão'
                      : 'Roll to next suggestion'
                  }
                  aria-label={
                    lang === 'pt-BR'
                      ? 'Rolar para próxima sugestão'
                      : 'Roll to next suggestion'
                  }
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/15 flex items-center justify-center text-zinc-200 hover:text-[var(--accent)] transition-all active:scale-90 shrink-0"
                >
                  <ChevronRight size={16} />
                </button>

                {/* Open Queue Drawer */}
                <button
                  type="button"
                  data-upnext-action="true"
                  onClick={() => setShowQueue((q) => !q)}
                  title={t.player.queue}
                  aria-label={t.player.queue}
                  aria-pressed={showQueue}
                  className={`w-8 h-8 rounded-full backdrop-blur-md flex items-center justify-center transition-colors shrink-0 ${
                    showQueue
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent)]/40'
                      : 'bg-white/5 hover:bg-white/15 text-zinc-300 hover:text-[var(--accent)]'
                  }`}
                >
                  <ListMusic size={16} />
                </button>
              </div>

              {/* Hardware Rotary Scroll-Wheel Indicator */}
              <div
                onPointerDown={(e) => {
                  upNextDragRef.current = {
                    pointerId: e.pointerId,
                    startX: e.clientX,
                    startY: e.clientY,
                    didDrag: false,
                  };
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                }}
                onPointerMove={(e) => {
                  const st = upNextDragRef.current;
                  if (!st || e.pointerId !== st.pointerId) return;
                  const dx = e.clientX - st.startX;
                  if (Math.abs(dx) > 6) st.didDrag = true;
                  setUpNextOffsetX(Math.max(-96, Math.min(96, dx)));
                }}
                onPointerUp={(e) => {
                  const st = upNextDragRef.current;
                  if (!st || e.pointerId !== st.pointerId) return;
                  const dx = e.clientX - st.startX;
                  upNextDragRef.current = null;
                  setUpNextOffsetX(0);
                  try {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                  if (Math.abs(dx) > 24) {
                    triggerCycleUpNext(dx < 0 ? 1 : -1);
                  }
                }}
                onPointerCancel={() => {
                  upNextDragRef.current = null;
                  setUpNextOffsetX(0);
                }}
                title={
                  lang === 'pt-BR'
                    ? 'Arraste ou role para alternar a próxima música'
                    : 'Drag or scroll to cycle next track'
                }
                className="mt-1.5 flex items-center justify-center gap-2 py-1 cursor-grab active:cursor-grabbing touch-pan-y"
              >
                <span className="text-[10px] text-zinc-400/80 tracking-tighter">‹</span>
                <div className="flex items-center gap-1.5">
                  {[0, 1, 2, 3, 4, 5, 6].map((slot) => {
                    const dist = Math.abs(slot - upNextWheelStep);
                    const isActive = dist === 0;
                    const isNear = dist === 1 || dist === 6;
                    return (
                      <span
                        key={slot}
                        className={`rounded-full transition-all duration-200 ${
                          isActive
                            ? 'w-3.5 h-1.5 bg-bitbass-gradient shadow-[0_0_8px_rgba(0,229,255,0.6)]'
                            : isNear
                              ? 'w-1 h-2 bg-white/45'
                              : 'w-[2px] h-1.5 bg-white/20'
                        }`}
                      />
                    );
                  })}
                </div>
                <span className="text-[10px] text-zinc-400/80 tracking-tighter">›</span>
              </div>
            </div>
          )}

          {/* Tactile Scrubber */}
          <div className="flex items-center gap-2.5 sm:gap-4">
            <span className="text-[11px] sm:text-xs font-mono tabular-nums text-zinc-300 w-10 sm:w-11 text-right">
              {formatTime(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={effectiveDuration || 100}
              step={0.5}
              value={Math.min(currentTime, effectiveDuration || 100)}
              onChange={(e) => onSeek(Number(e.target.value))}
              style={{
                background: `linear-gradient(to right, #9333EA 0%, #D946EF ${Math.min(pct, 35)}%, #2563EB ${Math.min(pct, 70)}%, #00E5FF ${pct}%, rgba(255,255,255,0.2) ${pct}%)`,
              }}
              className="studio-range flex-1 h-1.5 rounded-full"
            />
            <span className="text-[11px] sm:text-xs font-mono tabular-nums text-zinc-300 w-10 sm:w-11">
              {effectiveDuration > 0 ? formatTime(effectiveDuration) : '—'}
            </span>
          </div>

          {/* Primary Controls + Volume */}
          <div className="flex items-center justify-between gap-2 sm:gap-4">
            <div ref={shareMenuRef} className="relative flex items-center gap-0.5 sm:gap-1.5 sm:w-44">
              <button
                type="button"
                onClick={() => onToggleFavorite(track)}
                aria-label={isFavorite ? t.player.removeFavorite : t.player.addFavorite}
                className={`p-2 rounded-full transition-colors ${
                  isFavorite ? 'text-[var(--accent)] bg-white/10' : 'text-zinc-300 hover:text-white'
                }`}
              >
                <Heart size={18} fill={isFavorite ? 'currentColor' : 'none'} />
              </button>

              <button
                type="button"
                onClick={() => setShowShareMenu((s) => !s)}
                title={lang === 'pt-BR' ? 'Compartilhar faixa' : 'Share track'}
                aria-label={lang === 'pt-BR' ? 'Compartilhar faixa' : 'Share track'}
                className={`p-2 rounded-full transition-colors ${
                  showShareMenu
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'text-zinc-300 hover:text-white hover:bg-white/10'
                }`}
              >
                <Share2 size={18} />
              </button>

              {showShareMenu && (
                <div className="absolute left-0 bottom-12 z-40 w-64 rounded-2xl border border-white/15 bg-[#070B1A]/95 backdrop-blur-2xl p-2 shadow-2xl space-y-1 bitbass-popover-enter">
                  <div className="px-2.5 py-1.5 flex items-center justify-between border-b border-white/10 mb-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      {lang === 'pt-BR' ? 'Compartilhar em' : 'Share on'}
                    </span>
                    {shareFeedback && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-[var(--accent)]">
                        <Check size={12} />
                        {shareFeedback}
                      </span>
                    )}
                  </div>

                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(fullShareText)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setShowShareMenu(false)}
                    className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-medium text-zinc-100 hover:bg-white/10 transition-colors"
                  >
                    <span className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-[11px] font-bold">
                      W
                    </span>
                    <span>WhatsApp</span>
                  </a>

                  <a
                    href="https://www.instagram.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      void copyShareText(
                        lang === 'pt-BR' ? 'Copiado p/ Insta' : 'Copied'
                      );
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs font-medium text-zinc-100 hover:bg-white/10 transition-colors"
                  >
                    <span className="flex items-center gap-3">
                      <span className="w-6 h-6 rounded-full bg-pink-500/20 text-pink-400 flex items-center justify-center text-[11px] font-bold">
                        IG
                      </span>
                      <span>Instagram</span>
                    </span>
                    <span className="text-[10px] text-zinc-400">
                      {lang === 'pt-BR' ? 'Copia texto' : 'Copies text'}
                    </span>
                  </a>

                  <a
                    href={`https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareMessage)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setShowShareMenu(false)}
                    className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-medium text-zinc-100 hover:bg-white/10 transition-colors"
                  >
                    <span className="w-6 h-6 rounded-full bg-sky-500/20 text-sky-400 flex items-center justify-center text-[11px] font-bold">
                      TG
                    </span>
                    <span>Telegram</span>
                  </a>

                  <a
                    href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(fullShareText)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setShowShareMenu(false)}
                    className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-medium text-zinc-100 hover:bg-white/10 transition-colors"
                  >
                    <span className="w-6 h-6 rounded-full bg-white/15 text-white flex items-center justify-center text-[11px] font-bold">
                      X
                    </span>
                    <span>X / Twitter</span>
                  </a>

                  <a
                    href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}&quote=${encodeURIComponent(shareMessage)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setShowShareMenu(false)}
                    className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-medium text-zinc-100 hover:bg-white/10 transition-colors"
                  >
                    <span className="w-6 h-6 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center text-[11px] font-bold">
                      f
                    </span>
                    <span>Facebook</span>
                  </a>

                  <button
                    type="button"
                    onClick={() =>
                      void copyShareText(lang === 'pt-BR' ? 'Copiado!' : 'Copied!')
                    }
                    className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-medium text-zinc-100 hover:bg-white/10 transition-colors text-left"
                  >
                    <span className="w-6 h-6 rounded-full bg-white/10 text-zinc-200 flex items-center justify-center">
                      <Copy size={12} />
                    </span>
                    <span>{lang === 'pt-BR' ? 'Copiar link e faixa' : 'Copy link'}</span>
                  </button>

                  {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                    <button
                      type="button"
                      onClick={() => {
                        void navigator
                          .share({
                            title: `${track.title} — ${track.artist}`,
                            text: shareMessage,
                            url: shareUrl,
                          })
                          .catch(() => {});
                        setShowShareMenu(false);
                      }}
                      className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-medium text-[var(--accent)] hover:bg-white/10 transition-colors text-left"
                    >
                      <span className="w-6 h-6 rounded-full bg-[var(--accent-soft)] flex items-center justify-center">
                        <Share2 size={12} />
                      </span>
                      <span>{lang === 'pt-BR' ? 'Mais aplicativos...' : 'More apps...'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-center gap-2 sm:gap-6">
              <button
                type="button"
                onClick={onToggleShuffle}
                title={t.player.shuffle}
                className={`p-1.5 sm:p-2 rounded-full transition-colors ${
                  shuffle ? 'text-[var(--accent)]' : 'text-zinc-300 hover:text-white'
                }`}
              >
                <Shuffle size={17} className="sm:w-[18px] sm:h-[18px]" />
              </button>
              <button
                type="button"
                onClick={onPrev}
                aria-label="Anterior"
                className="p-2 sm:p-2.5 rounded-full text-zinc-100 hover:bg-white/10 transition-colors"
              >
                <SkipBack size={20} className="sm:w-[22px] sm:h-[22px]" />
              </button>
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Pausar' : 'Tocar'}
                className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-bitbass-gradient text-white flex items-center justify-center shadow-[0_10px_30px_rgba(37,99,235,0.45)] hover:scale-105 active:scale-95 transition-transform"
              >
                {isPlaying ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" />}
              </button>
              <button
                type="button"
                onClick={onNext}
                aria-label="Próxima"
                className="p-2 sm:p-2.5 rounded-full text-zinc-100 hover:bg-white/10 transition-colors"
              >
                <SkipForward size={20} className="sm:w-[22px] sm:h-[22px]" />
              </button>
              <button
                type="button"
                onClick={onCycleRepeat}
                title={
                  repeat === 'one'
                    ? t.player.repeatOne
                    : repeat === 'queue'
                      ? t.player.repeatQueue
                      : t.player.repeatOff
                }
                className={`p-2 rounded-full transition-colors ${
                  repeat !== 'off' ? 'text-[var(--accent)]' : 'text-zinc-300 hover:text-white'
                }`}
              >
                {repeat === 'one' ? <Repeat1 size={18} /> : <Repeat size={18} />}
              </button>
            </div>

            <div className="hidden sm:flex items-center justify-end gap-2 w-44">
              <button
                type="button"
                onClick={onToggleMute}
                className="p-1.5 text-zinc-300 hover:text-white"
              >
                {muted || volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={muted ? 0 : volume}
                onChange={(e) => onVolumeChange(Number(e.target.value))}
                style={{
                  background: `linear-gradient(to right, var(--accent) ${(muted ? 0 : volume) * 100}%, rgba(255,255,255,0.22) ${(muted ? 0 : volume) * 100}%)`,
                }}
                className="studio-range w-24 h-1 rounded-full"
              />
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
