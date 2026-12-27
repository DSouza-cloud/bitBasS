import { useState } from 'react';
import { ArrowLeftRight, ListMusic, Play, Search, Trash2 } from 'lucide-react';
import type { BatchSearchItem, Language, Track } from '../types/music';
import { getT } from '../i18n/translations';
import { MediaArtwork } from './MediaArtwork';
import { formatTime } from './TrackRow';
import { apiFetch } from '../utils/api';

interface BatchSearchViewProps {
  lang: Language;
  onPlayTracks: (tracks: Track[]) => void;
  onSavePlaylist: (name: string, tracks: Track[]) => void;
}

export function BatchSearchView({
  lang,
  onPlayTracks,
  onSavePlaylist,
}: BatchSearchViewProps) {
  const t = getT(lang);
  const [rawText, setRawText] = useState('');
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<BatchSearchItem[]>([]);
  const [playlistName, setPlaylistName] = useState('');
  const [swappingIndex, setSwappingIndex] = useState<number | null>(null);
  const [savedNotice, setSavedNotice] = useState('');

  const handleResolve = async () => {
    const queries = rawText
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 25);

    if (queries.length === 0) return;

    setLoading(true);
    setSavedNotice('');
    try {
      const res = await apiFetch('/api/catalog/batch-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ queries }),
      });
      const data = await res.json();
      setItems(data.items || []);
    } finally {
      setLoading(false);
    }
  };

  const matchedTracks = items
    .map((item) => item.bestMatch)
    .filter((tr): tr is Track => Boolean(tr));

  const handleSwap = (rowIndex: number, alt: Track) => {
    setItems((prev) =>
      prev.map((item, i) => (i === rowIndex ? { ...item, bestMatch: alt } : item))
    );
    setSwappingIndex(null);
  };

  const handleSave = () => {
    if (matchedTracks.length === 0) return;
    const name = playlistName.trim() || `Mix bitBasS (${matchedTracks.length})`;
    onSavePlaylist(name, matchedTracks);
    setPlaylistName('');
    setSavedNotice(
      lang === 'pt-BR'
        ? `Playlist "${name}" salva na biblioteca.`
        : `Playlist "${name}" saved to library.`
    );
  };

  return (
    <div className="space-y-6 pb-10">
      <div className="space-y-1.5 border-b border-zinc-200 dark:border-zinc-800/80 pb-5">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white">
          {t.batch.title}
        </h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-2xl leading-relaxed">
          {t.batch.subtitle}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] gap-6 items-start">
        {/* Input area */}
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white/78 dark:bg-[#080C1B]/78 backdrop-blur-md p-4 space-y-3">
          <textarea
            rows={9}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={t.batch.placeholder}
            className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900/90 p-3 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-[var(--accent)] resize-y"
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResolve}
              disabled={loading || !rawText.trim()}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
            >
              <Search size={14} />
              {loading ? t.batch.searching : t.batch.searchBtn}
            </button>
            {rawText && (
              <button
                type="button"
                onClick={() => {
                  setRawText('');
                  setItems([]);
                  setSavedNotice('');
                }}
                className="px-3 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap"
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Resolved results */}
        <div className="space-y-4">
          {items.length > 0 && (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white/78 dark:bg-[#080C1B]/78 backdrop-blur-md p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-200 dark:border-zinc-800/80">
                <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 font-mono tabular-nums">
                  {matchedTracks.length} / {items.length} {t.batch.foundCount}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={matchedTracks.length === 0}
                    onClick={() => onPlayTracks(matchedTracks)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-semibold disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Play size={13} fill="currentColor" />
                    {t.batch.playAll}
                  </button>
                  <input
                    type="text"
                    value={playlistName}
                    onChange={(e) => setPlaylistName(e.target.value)}
                    placeholder={t.batch.playlistNamePlaceholder}
                    className="min-w-0 w-full sm:w-44 px-3 py-1.5 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-[var(--accent)]"
                  />
                  <button
                    type="button"
                    disabled={matchedTracks.length === 0}
                    onClick={handleSave}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <ListMusic size={14} />
                    {t.batch.savePlaylist}
                  </button>
                </div>
              </div>

              {savedNotice && (
                <p className="text-xs font-medium text-emerald-500">{savedNotice}</p>
              )}

              <div className="divide-y divide-zinc-200/70 dark:divide-zinc-800/60">
                {items.map((item, idx) => (
                  <div key={`${item.query}_${idx}`} className="py-3 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      {item.bestMatch ? (
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <MediaArtwork
                            src={item.bestMatch.artwork}
                            alt={item.bestMatch.title}
                            className="w-12 h-12"
                            rounded="rounded-lg"
                          />
                          <div className="min-w-0 space-y-0.5">
                            <div
                              title={item.bestMatch.title}
                              className="text-[15px] font-semibold leading-snug text-zinc-900 dark:text-zinc-50 line-clamp-2"
                            >
                              {item.bestMatch.title}
                            </div>
                            <div className="text-[13px] text-zinc-600 dark:text-zinc-300 truncate">
                              <span className="font-medium">{item.bestMatch.artist}</span>
                              {item.bestMatch.album ? (
                                <span className="text-zinc-500 dark:text-zinc-400">
                                  {' '}
                                  · {item.bestMatch.album}
                                </span>
                              ) : null}
                              <span className="text-zinc-400 dark:text-zinc-500">
                                {' '}
                                · Busca: "{item.query}"
                              </span>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="text-xs text-zinc-500">
                          {t.batch.noMatch}: "{item.query}"
                        </div>
                      )}

                      <div className="flex items-center gap-2 shrink-0">
                        {item.bestMatch && (
                          <span className="text-xs font-mono tabular-nums text-zinc-500">
                            {formatTime(item.bestMatch.duration)}
                          </span>
                        )}
                        {item.alternatives.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setSwappingIndex(swappingIndex === idx ? null : idx)
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white whitespace-nowrap"
                          >
                            <ArrowLeftRight size={12} />
                            {t.batch.swapMatch}
                          </button>
                        )}
                      </div>
                    </div>

                    {swappingIndex === idx && (
                      <div className="pl-12 pt-1 space-y-1.5">
                        {item.alternatives.map((alt) => (
                          <button
                            key={alt.id}
                            type="button"
                            onClick={() => handleSwap(idx, alt)}
                            className={`w-full flex items-center justify-between gap-3 p-2 rounded-lg text-left text-xs border transition-colors ${
                              item.bestMatch?.id === alt.id
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                                : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800/60'
                            }`}
                          >
                            <span className="truncate font-medium text-zinc-900 dark:text-zinc-100">
                              {alt.title} — {alt.artist}
                            </span>
                            <span className="font-mono tabular-nums text-zinc-500 shrink-0">
                              {alt.isFullTrack ? t.explore.fullTrackTag : t.explore.previewTag} ·{' '}
                              {formatTime(alt.duration)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {items.length === 0 && !loading && (
            <div className="py-16 text-center border border-dashed border-zinc-300 dark:border-zinc-800 rounded-xl text-xs text-zinc-500">
              Cole suas faixas à esquerda e clique em "{t.batch.searchBtn}".
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
