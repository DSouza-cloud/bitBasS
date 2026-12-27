import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Heart,
  Maximize2,
  Music2,
  Pause,
  Play,
  Share2,
  Trash2,
} from 'lucide-react';
import type { Language, PlaybackMode, Track } from '../types/music';
import { getT } from '../i18n/translations';
import { MediaArtwork } from './MediaArtwork';
import { SpectrumVisualizer } from './SpectrumVisualizer';

interface PlayerBarProps {
  currentTrack: Track | null;
  isPlaying: boolean;
  isFavorite: boolean;
  currentTime?: number;
  duration?: number;
  lang: Language;
  onTogglePlay: () => void;
  onToggleFavorite: (track: Track) => void;
  onOpenCinema: () => void;
}

export function PlayerBar({
  currentTrack,
  isPlaying,
  isFavorite,
  currentTime = 0,
  duration = 0,
  lang,
  onTogglePlay,
  onToggleFavorite,
  onOpenCinema,
}: PlayerBarProps) {
  const t = getT(lang);
  const [showShareMenu, setShowShareMenu] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const shareMenuRef = useRef<HTMLDivElement | null>(null);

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
    setShowShareMenu(false);
  }, [currentTrack?.id]);

  useEffect(() => {
    if (!shareFeedback) return;
    const id = setTimeout(() => setShareFeedback(null), 2200);
    return () => clearTimeout(id);
  }, [shareFeedback]);

  const shareUrl = currentTrack?.youtubeVideoId
    ? `https://www.youtube.com/watch?v=${currentTrack.youtubeVideoId}`
    : typeof window !== 'undefined'
      ? window.location.href
      : 'https://bitbass.app';
  const shareMessage = currentTrack
    ? lang === 'pt-BR'
      ? `Ouvindo "${currentTrack.title}" de ${currentTrack.artist} no bitBasS`
      : `Listening to "${currentTrack.title}" by ${currentTrack.artist} on bitBasS`
    : '';
  const fullShareText = `${shareMessage} — ${shareUrl}`;

  const copyShareText = async (label: string) => {
    try {
      await navigator.clipboard.writeText(fullShareText);
      setShareFeedback(label);
    } catch {
      setShareFeedback(label);
    }
  };

  const effectiveDuration = duration > 0 ? duration : currentTrack?.duration || 0;
  const progressPct =
    currentTrack && effectiveDuration > 0
      ? Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100))
      : 0;

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 px-2.5 sm:px-6 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-14 sm:pt-16">
      {/* Smooth fading shadow scrim behind the mini player */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-full bg-gradient-to-t from-[#F5F7FC] via-[#F5F7FC]/82 to-transparent dark:from-[#04060F] dark:via-[#04060F]/84 dark:to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/14 via-black/4 to-transparent dark:from-black/75 dark:via-black/35 dark:to-transparent"
      />

      <footer className="pointer-events-auto relative w-full max-w-2xl mx-auto rounded-2xl border border-zinc-300/75 dark:border-white/14 bg-white/88 dark:bg-[#060917]/90 backdrop-blur-xl px-2.5 sm:px-3.5 py-2 sm:py-2.5 flex items-center justify-between gap-2 sm:gap-3 shadow-[0_14px_40px_rgba(0,0,0,0.20)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.75)]">
        {currentTrack ? (
          <button
            type="button"
            onClick={onOpenCinema}
            title={t.player.cinemaMode}
            className="flex items-center gap-3 min-w-0 flex-1 text-left group focus-visible:outline-2 focus-visible:outline-[var(--accent)] rounded-xl"
          >
            <MediaArtwork
              src={currentTrack.artwork}
              alt={currentTrack.title}
              className="w-11 h-11 shrink-0"
              rounded="rounded-xl"
            />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-[var(--accent)] transition-colors truncate">
                {currentTrack.title}
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                {currentTrack.artist}
              </div>
            </div>
          </button>
        ) : (
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-11 h-11 rounded-xl border border-zinc-300/70 dark:border-white/10 bg-zinc-100/70 dark:bg-zinc-900/70 flex items-center justify-center text-zinc-400 shrink-0">
              <Music2 size={18} />
            </div>
            <div className="text-xs text-zinc-500 truncate">{t.player.emptyTrack}</div>
          </div>
        )}

        <div ref={shareMenuRef} className="relative flex items-center gap-0.5 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => currentTrack && onToggleFavorite(currentTrack)}
            disabled={!currentTrack}
            title={isFavorite ? t.player.removeFavorite : t.player.addFavorite}
            aria-label={isFavorite ? t.player.removeFavorite : t.player.addFavorite}
            className={`p-2 rounded-full transition-colors disabled:opacity-35 ${
              isFavorite
                ? 'text-[var(--accent)]'
                : 'text-zinc-600 dark:text-zinc-300 hover:text-[var(--accent)]'
            }`}
          >
            <Heart size={18} fill={isFavorite ? 'currentColor' : 'none'} />
          </button>

          <button
            type="button"
            onClick={() => currentTrack && setShowShareMenu((s) => !s)}
            disabled={!currentTrack}
            title={lang === 'pt-BR' ? 'Compartilhar faixa' : 'Share track'}
            aria-label={lang === 'pt-BR' ? 'Compartilhar faixa' : 'Share track'}
            className={`p-2 rounded-full transition-colors disabled:opacity-35 ${
              showShareMenu
                ? 'text-[var(--accent)]'
                : 'text-zinc-600 dark:text-zinc-300 hover:text-[var(--accent)]'
            }`}
          >
            <Share2 size={18} />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            disabled={!currentTrack}
            aria-label={
              lang === 'pt-BR'
                ? isPlaying
                  ? 'Pausar'
                  : 'Reproduzir'
                : isPlaying
                  ? 'Pause'
                  : 'Play'
            }
            className="w-10 h-10 rounded-full bg-bitbass-gradient text-white flex items-center justify-center shrink-0 hover:opacity-95 disabled:opacity-40 transition-transform active:scale-95 ml-0.5 shadow-[0_4px_16px_rgba(37,99,235,0.4)]"
          >
            {isPlaying ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
          </button>

          {showShareMenu && currentTrack && (
            <div className="absolute right-0 bottom-14 z-40 w-64 rounded-2xl border border-zinc-200/80 dark:border-white/15 bg-white/95 dark:bg-[#070B1A]/95 backdrop-blur-2xl p-2 shadow-2xl space-y-1 text-zinc-900 dark:text-zinc-100">
              <div className="px-2.5 py-1.5 flex items-center justify-between border-b border-zinc-200/80 dark:border-white/10 mb-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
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
                className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
              >
                <span className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-500 flex items-center justify-center text-[11px] font-bold">
                  W
                </span>
                <span>WhatsApp</span>
              </a>

              <a
                href="https://www.instagram.com/"
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  void copyShareText(lang === 'pt-BR' ? 'Copiado p/ Insta' : 'Copied');
                }}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
              >
                <span className="flex items-center gap-3">
                  <span className="w-6 h-6 rounded-full bg-pink-500/20 text-pink-500 flex items-center justify-center text-[11px] font-bold">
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
                className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
              >
                <span className="w-6 h-6 rounded-full bg-sky-500/20 text-sky-500 flex items-center justify-center text-[11px] font-bold">
                  TG
                </span>
                <span>Telegram</span>
              </a>

              <a
                href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(fullShareText)}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setShowShareMenu(false)}
                className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
              >
                <span className="w-6 h-6 rounded-full bg-black/10 dark:bg-white/15 flex items-center justify-center text-[11px] font-bold">
                  X
                </span>
                <span>X / Twitter</span>
              </a>

              <a
                href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}&quote=${encodeURIComponent(shareMessage)}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setShowShareMenu(false)}
                className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
              >
                <span className="w-6 h-6 rounded-full bg-blue-500/20 text-blue-500 flex items-center justify-center text-[11px] font-bold">
                  f
                </span>
                <span>Facebook</span>
              </a>

              <button
                type="button"
                onClick={() =>
                  void copyShareText(lang === 'pt-BR' ? 'Copiado!' : 'Copied!')
                }
                className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10 transition-colors text-left"
              >
                <span className="w-6 h-6 rounded-full bg-black/10 dark:bg-white/10 flex items-center justify-center">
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
                        title: `${currentTrack.title} — ${currentTrack.artist}`,
                        text: shareMessage,
                        url: shareUrl,
                      })
                      .catch(() => {});
                    setShowShareMenu(false);
                  }}
                  className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-medium text-[var(--accent)] hover:bg-black/5 dark:hover:bg-white/10 transition-colors text-left"
                >
                  <span className="w-6 h-6 rounded-full bg-[var(--accent-soft)] flex items-center justify-center">
                    <Share2 size={12} />
                  </span>
                  <span>{lang === 'pt-BR' ? 'Mais opções do aparelho' : 'More share options'}</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Thin music progress bar fitted cleanly inside the mini-player container */}
        {currentTrack && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[15px] overflow-hidden"
          >
            <div className="absolute inset-x-0 bottom-0 h-[2px] bg-black/8 dark:bg-white/10">
              <div
                className="h-full bg-bitbass-gradient rounded-r-full transition-[width] duration-200 ease-linear"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}
      </footer>
    </div>
  );
}

interface RightNowPlayingPanelProps {
  currentTrack: Track | null;
  queue: Track[];
  queueIndex: number;
  mode: PlaybackMode;
  youtubeId: string | null;
  loadingVideo: boolean;
  isPlaying: boolean;
  currentTime?: number;
  subBassDb: number;
  autoplayRadio: boolean;
  lang: Language;
  onSelectQueueIndex: (idx: number) => void;
  onRemoveQueueIndex: (idx: number) => void;
  onClearQueue: () => void;
  onToggleAutoplay: () => void;
  onSwitchMode: (mode: PlaybackMode) => void;
  onOpenCinema: () => void;
  onOpenDsp: () => void;
  onUpdateSubBass: (db: number) => void;
  panelTab: 'now' | 'queue';
  onChangePanelTab: (tab: 'now' | 'queue') => void;
}

export function RightNowPlayingPanel({
  currentTrack,
  queue,
  queueIndex,
  mode,
  youtubeId,
  loadingVideo,
  isPlaying,
  currentTime = 0,
  subBassDb,
  autoplayRadio,
  lang,
  onSelectQueueIndex,
  onRemoveQueueIndex,
  onClearQueue,
  onToggleAutoplay,
  onSwitchMode,
  onOpenCinema,
  onOpenDsp,
  onUpdateSubBass,
  panelTab,
  onChangePanelTab,
}: RightNowPlayingPanelProps) {
  const t = getT(lang);

  return (
    <aside className="hidden xl:flex w-80 shrink-0 flex-col border-l border-zinc-200/80 dark:border-white/10 bg-white/78 dark:bg-[#060917]/78 backdrop-blur-xl">
      {/* Panel Tab Switcher */}
      <div className="p-3 border-b border-zinc-200 dark:border-zinc-800/80 flex items-center justify-between gap-2">
        <div className="inline-flex w-full p-1 rounded-lg bg-zinc-200/70 dark:bg-zinc-900">
          <button
            type="button"
            onClick={() => onChangePanelTab('now')}
            className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
              panelTab === 'now'
                ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white'
                : 'text-zinc-500'
            }`}
          >
            {t.player.nowPlaying}
          </button>
          <button
            type="button"
            onClick={() => onChangePanelTab('queue')}
            className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
              panelTab === 'queue'
                ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white'
                : 'text-zinc-500'
            }`}
          >
            {t.player.queue} ({queue.length})
          </button>
        </div>
      </div>

      {panelTab === 'now' ? (
        <div className="p-4 flex-1 overflow-y-auto space-y-5">
          {currentTrack ? (
            <>
              {mode === 'video' ? (
                <div className="space-y-2">
                  <div className="aspect-video w-full rounded-xl overflow-hidden bg-black border border-zinc-800 relative">
                    {loadingVideo ? (
                      <div className="w-full h-full flex items-center justify-center text-xs text-zinc-400">
                        {t.player.loadingVideo}
                      </div>
                    ) : youtubeId ? (
                      <div id="bassto-panel-video-slot" className="w-full h-full" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xs text-zinc-400 p-4 text-center">
                        Vídeo indisponível para esta faixa.
                      </div>
                    )}
                  </div>
                  <div className="flex justify-between items-center">
                    <button
                      type="button"
                      onClick={() => onSwitchMode('audio')}
                      className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
                    >
                      Voltar para Áudio
                    </button>
                    <button
                      type="button"
                      onClick={onOpenCinema}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)]"
                    >
                      <Maximize2 size={12} />
                      {t.player.cinemaMode}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="relative group">
                    <MediaArtwork
                      src={currentTrack.artwork}
                      alt={currentTrack.title}
                      className="w-full aspect-square"
                      rounded="rounded-xl"
                      iconSize={44}
                    />
                    <button
                      type="button"
                      onClick={onOpenCinema}
                      className="absolute right-2.5 bottom-2.5 px-2.5 py-1.5 rounded-lg bg-black/75 text-white text-[11px] font-medium opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1"
                    >
                      <Maximize2 size={12} />
                      Cinema
                    </button>
                  </div>

                  {/* Mini reactive spectrum */}
                  <div className="rounded-lg border border-zinc-200/80 dark:border-zinc-800/80 bg-zinc-50/75 dark:bg-[#13161D]/75 p-2.5">
                    <SpectrumVisualizer
                      isPlaying={isPlaying}
                      isYoutubeMode={Boolean(youtubeId) && currentTrack.source !== 'audius' && currentTrack.source !== 'local'}
                      subBassDb={subBassDb}
                      height={54}
                      bars={28}
                      compact={true}
                      currentTime={currentTime}
                      trackGenre={currentTrack.genre}
                      trackBpm={currentTrack.bpm}
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <h3 className="text-base font-bold text-zinc-900 dark:text-white leading-snug">
                  {currentTrack.title}
                </h3>
                <p className="text-xs text-zinc-600 dark:text-zinc-300">
                  {currentTrack.artist}
                  {currentTrack.genre ? ` · ${currentTrack.genre}` : ''}
                </p>
              </div>

              {/* Quick Sub-Bass Dial */}
              <div className="rounded-xl border border-zinc-200/80 dark:border-zinc-800/80 bg-zinc-50/75 dark:bg-[#13161D]/75 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                    Sub-Bass Drive
                  </span>
                  <span className="text-xs font-mono tabular-nums text-[var(--accent)] font-semibold">
                    +{subBassDb.toFixed(1)} dB
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={12}
                  step={0.5}
                  value={subBassDb}
                  onChange={(e) => onUpdateSubBass(Number(e.target.value))}
                  className="studio-range w-full bg-zinc-300 dark:bg-zinc-800 rounded-full"
                />
                <button
                  type="button"
                  onClick={onOpenDsp}
                  className="w-full py-1.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-400 hover:text-[var(--accent)] border-t border-zinc-200 dark:border-zinc-800 pt-2 transition-colors"
                >
                  {t.home.heroCtaDsp} →
                </button>
              </div>
            </>
          ) : (
            <div className="py-20 text-center space-y-1.5">
              <p className="text-sm font-medium text-zinc-600 dark:text-zinc-300">
                {t.player.emptyTrack}
              </p>
              <p className="text-xs text-zinc-500">{t.player.selectHint}</p>
            </div>
          )}
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800/80 flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                {t.player.autoplayRadio}
              </div>
              <div className="text-[11px] text-zinc-500">{t.player.autoplayHint}</div>
            </div>
            <button
              type="button"
              onClick={onToggleAutoplay}
              className={`px-2.5 py-1 rounded text-[11px] font-semibold shrink-0 ${
                autoplayRadio
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500'
              }`}
            >
              {autoplayRadio ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {queue.length > 0 ? (
              queue.map((tr, idx) => {
                const active = idx === queueIndex;
                return (
                  <div
                    key={`${tr.id}_${idx}`}
                    className={`flex items-center gap-2.5 p-2 rounded-lg transition-colors ${
                      active
                        ? 'bg-[var(--accent-soft)]'
                        : 'hover:bg-zinc-100 dark:hover:bg-zinc-800/50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectQueueIndex(idx)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                    >
                      <MediaArtwork
                        src={tr.artwork}
                        alt={tr.title}
                        className="w-9 h-9"
                        rounded="rounded"
                      />
                      <div className="min-w-0">
                        <div
                          className={`text-[13px] font-semibold truncate ${
                            active ? 'text-[var(--accent)]' : 'text-zinc-900 dark:text-zinc-100'
                          }`}
                        >
                          {tr.title}
                        </div>
                        <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">{tr.artist}</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveQueueIndex(idx)}
                      className="p-1 text-zinc-400 hover:text-red-500 shrink-0"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })
            ) : (
              <p className="py-12 text-center text-xs text-zinc-500">{t.player.emptyQueue}</p>
            )}
          </div>

          {queue.length > 0 && (
            <div className="p-3 border-t border-zinc-200 dark:border-zinc-800/80">
              <button
                type="button"
                onClick={onClearQueue}
                className="w-full py-1.5 text-xs font-medium text-zinc-500 hover:text-red-500 transition-colors"
              >
                {t.player.clearQueue}
              </button>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
