import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  Download,
  Heart,
  History,
  ListMusic,
  Play,
  Plus,
  Pencil,
  Trash2,
  Upload,
  HardDrive,
} from 'lucide-react';
import type { Language, LibraryBackup, Playlist, Track } from '../types/music';
import { getT } from '../i18n/translations';
import { getPlaylistStyleArtwork } from '../data/studioMixes';
import { MediaArtwork } from './MediaArtwork';
import { TrackListHeader, TrackRow } from './TrackRow';

export type LibraryTab = 'favorites' | 'history' | 'playlists' | 'local' | 'backup';

interface LibraryViewProps {
  activeTab: LibraryTab;
  selectedPlaylistId: string | null;
  favorites: Track[];
  history: Track[];
  playlists: Playlist[];
  localTracks: Track[];
  currentTrack: Track | null;
  isPlaying: boolean;
  favoriteIds: Set<string>;
  showAlbumColumn: boolean;
  lang: Language;
  onChangeTab: (tab: LibraryTab) => void;
  onSelectPlaylist: (id: string | null) => void;
  onPlayTrack: (track: Track, list?: Track[], options?: { isPlaylist?: boolean }) => void;
  onToggleFavorite: (track: Track) => void;
  onPlayNext: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onOpenAddPlaylist: (track: Track) => void;
  onCreatePlaylist: (name: string) => void;
  onDeletePlaylist: (id: string) => void;
  onRenamePlaylist: (id: string, name: string) => void;
  onRemoveFromPlaylist: (playlistId: string, trackId: string) => void;
  onBatchAddToPlaylist: (tracks: Track[]) => void;
  onBatchFavorite: (tracks: Track[]) => void;
  onImportLocalFiles: (files: FileList) => Promise<void>;
  onDeleteLocalTrack: (track: Track) => void;
  onExportBackup: () => void;
  onApplyBackup: (backup: LibraryBackup, mode: 'merge' | 'replace') => void;
  onOpenArtist: (track: Track) => void;
  onOpenAlbum: (track: Track) => void;
}

export function LibraryView({
  activeTab,
  selectedPlaylistId,
  favorites,
  history,
  playlists,
  localTracks,
  currentTrack,
  isPlaying,
  favoriteIds,
  showAlbumColumn,
  lang,
  onChangeTab,
  onSelectPlaylist,
  onPlayTrack,
  onToggleFavorite,
  onPlayNext,
  onAddToQueue,
  onOpenAddPlaylist,
  onCreatePlaylist,
  onDeletePlaylist,
  onRenamePlaylist,
  onRemoveFromPlaylist,
  onBatchAddToPlaylist,
  onBatchFavorite,
  onImportLocalFiles,
  onDeleteLocalTrack,
  onExportBackup,
  onApplyBackup,
  onOpenArtist,
  onOpenAlbum,
}: LibraryViewProps) {
  const t = getT(lang);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [editingPlaylistId, setEditingPlaylistId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [backupPreview, setBackupPreview] = useState<LibraryBackup | null>(null);
  const [backupError, setBackupError] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const localInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const activePlaylist = playlists.find((p) => p.id === selectedPlaylistId) || null;

  const currentList: Track[] =
    activeTab === 'favorites'
      ? favorites
      : activeTab === 'history'
        ? history
        : activeTab === 'local'
          ? localTracks
          : activePlaylist
            ? activePlaylist.tracks
            : [];

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedTracks = currentList.filter((tr) => selectedIds.has(tr.id));

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await onImportLocalFiles(e.dataTransfer.files);
    }
  };

  const handleBackupFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBackupError('');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as LibraryBackup;
      if (!parsed || !Array.isArray(parsed.favorites) || !Array.isArray(parsed.playlists)) {
        throw new Error('Invalid backup format');
      }
      setBackupPreview(parsed);
    } catch {
      setBackupError(
        lang === 'pt-BR'
          ? 'Arquivo de backup inválido. Selecione um JSON exportado pelo bitBasS.'
          : 'Invalid backup file. Select a JSON exported by bitBasS.'
      );
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-6 pb-10">
      {/* Header & Open Borderless Tabs */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-zinc-900/10 dark:border-white/10 pb-4">
        <h1
          className="font-bold tracking-tight text-zinc-950 dark:text-white"
          style={{ fontSize: 'clamp(1.4rem, 2vw, 2rem)' }}
        >
          {t.library.title}
        </h1>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 self-start max-w-full">
          {(
            [
              ['favorites', t.library.favorites, Heart],
              ['playlists', t.library.playlists, ListMusic],
              ['history', t.library.history, History],
              ['local', t.library.localFiles, HardDrive],
              ['backup', t.library.backup, Download],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                onChangeTab(id);
                setSelectedIds(new Set());
                setMultiSelectMode(false);
              }}
              className={`inline-flex items-center gap-1.5 pb-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === id
                  ? 'border-[var(--accent)] text-zinc-950 dark:text-white font-semibold'
                  : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              <Icon size={13} />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Multi-select action bar for track lists */}
      {(activeTab === 'favorites' ||
        activeTab === 'history' ||
        activeTab === 'local' ||
        (activeTab === 'playlists' && activePlaylist)) &&
        currentList.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  onPlayTrack(currentList[0], currentList, {
                    isPlaylist: activeTab === 'playlists',
                  })
                }
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-bold shadow-lg hover:scale-[1.02] active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
              >
                <Play size={13} fill="currentColor" />
                {t.home.playAll} ({currentList.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setMultiSelectMode(!multiSelectMode);
                  setSelectedIds(new Set());
                }}
                className={`px-4 py-2.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  multiSelectMode
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'bg-black/5 dark:bg-white/[0.08] hover:bg-black/10 dark:hover:bg-white/[0.15] text-zinc-800 dark:text-zinc-100'
                }`}
              >
                {multiSelectMode ? t.library.clearSelection : 'Selecionar várias'}
              </button>
            </div>

            {multiSelectMode && selectedTracks.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-mono tabular-nums text-zinc-500">
                  {selectedTracks.length} {t.library.selectedCount}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onPlayTrack(selectedTracks[0], selectedTracks, {
                      isPlaylist: activeTab === 'playlists',
                    })
                  }
                  className="px-3 py-1.5 rounded-md bg-zinc-200 dark:bg-zinc-800 text-xs font-medium text-zinc-900 dark:text-white"
                >
                  {t.library.playSelected}
                </button>
                <button
                  type="button"
                  onClick={() => onBatchFavorite(selectedTracks)}
                  className="px-3 py-1.5 rounded-md bg-zinc-200 dark:bg-zinc-800 text-xs font-medium text-zinc-900 dark:text-white"
                >
                  {t.library.favoriteSelected}
                </button>
                <button
                  type="button"
                  onClick={() => onBatchAddToPlaylist(selectedTracks)}
                  className="px-3 py-1.5 rounded-md bg-zinc-200 dark:bg-zinc-800 text-xs font-medium text-zinc-900 dark:text-white"
                >
                  {t.library.addToPlaylist}
                </button>
              </div>
            )}
          </div>
        )}

      {/* Playlists overview or detail (open containerless style) */}
      {activeTab === 'playlists' && (
        <div className="space-y-6">
          {/* Create playlist bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newPlaylistName.trim()) return;
              onCreatePlaylist(newPlaylistName.trim());
              setNewPlaylistName('');
            }}
            className="flex items-center gap-2.5 max-w-md"
          >
            <input
              type="text"
              value={newPlaylistName}
              onChange={(e) => setNewPlaylistName(e.target.value)}
              placeholder={t.batch.playlistNamePlaceholder}
              className="flex-1 px-4 py-2 text-sm rounded-full bg-black/[0.06] dark:bg-white/[0.08] text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
            />
            <button
              type="submit"
              disabled={!newPlaylistName.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-bold disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Plus size={14} />
              {t.library.createPlaylist}
            </button>
          </form>

          {/* Open playlist cards with artwork matched to musical style */}
          {playlists.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-5">
              {playlists.map((pl) => {
                const isSelected = selectedPlaylistId === pl.id;
                const { artwork, styleLabel } = getPlaylistStyleArtwork(pl, lang);
                return (
                  <div key={pl.id} className="group flex flex-col gap-2.5 min-w-0">
                    <div
                      className={`relative aspect-square w-full overflow-hidden rounded-xl shadow-lg transition-all duration-200 ${
                        isSelected
                          ? 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-transparent'
                          : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectPlaylist(isSelected ? null : pl.id)}
                        className="block w-full h-full text-left"
                      >
                        <MediaArtwork
                          src={artwork}
                          alt={`${pl.name} — ${styleLabel}`}
                          className="w-full h-full transition-transform duration-300 group-hover:scale-[1.04]"
                          rounded="rounded-xl"
                          iconSize={32}
                        />
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent"
                        />
                        <span className="absolute left-2.5 bottom-2.5 right-12 text-[11px] font-semibold uppercase tracking-wider text-white/90 drop-shadow truncate">
                          {styleLabel}
                        </span>
                      </button>

                      {pl.tracks.length > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onPlayTrack(pl.tracks[0], pl.tracks, { isPlaylist: true });
                          }}
                          title={t.home.playAll}
                          className="absolute right-2.5 bottom-2.5 w-10 h-10 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center shadow-xl opacity-0 translate-y-2 scale-95 group-hover:opacity-100 group-hover:translate-y-0 group-hover:scale-100 transition-all duration-200"
                        >
                          <Play size={16} fill="currentColor" />
                        </button>
                      )}
                    </div>

                    <div className="min-w-0 space-y-0.5 px-0.5">
                      {editingPlaylistId === pl.id ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (editingName.trim()) {
                              onRenamePlaylist(pl.id, editingName.trim());
                            }
                            setEditingPlaylistId(null);
                          }}
                          className="flex items-center gap-1.5"
                        >
                          <input
                            type="text"
                            value={editingName}
                            onChange={(e) => setEditingName(e.target.value)}
                            autoFocus
                            className="flex-1 min-w-0 px-2.5 py-1 text-xs rounded-full bg-black/[0.06] dark:bg-white/[0.08] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                          />
                          <button type="submit" className="text-xs font-semibold text-[var(--accent)] shrink-0">
                            OK
                          </button>
                        </form>
                      ) : (
                        <div className="flex items-start justify-between gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectPlaylist(isSelected ? null : pl.id)}
                            title={pl.name}
                            className={`text-left text-[14px] font-bold leading-snug line-clamp-1 transition-colors flex-1 min-w-0 ${
                              isSelected
                                ? 'text-[var(--accent)]'
                                : 'text-zinc-950 dark:text-white group-hover:text-[var(--accent)]'
                            }`}
                          >
                            {pl.name}
                          </button>

                          <div className="flex items-center gap-0.5 shrink-0 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPlaylistId(pl.id);
                                setEditingName(pl.name);
                              }}
                              title={t.library.renamePlaylist}
                              className="p-1 rounded-full text-zinc-500 hover:text-zinc-950 dark:hover:text-white transition-colors"
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeletePlaylist(pl.id)}
                              title={t.library.deletePlaylist}
                              className="p-1 rounded-full text-zinc-500 hover:text-red-500 transition-colors"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="text-xs text-zinc-600 dark:text-zinc-400 font-mono tabular-nums truncate">
                        {pl.tracks.length} {t.home.tracksLabel}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-12 text-center text-sm text-zinc-500 dark:text-zinc-400">
              {lang === 'pt-BR'
                ? 'Nenhuma playlist salva ainda. Crie uma acima ou peça para a bitBasS AI.'
                : 'No playlists saved yet. Create one above or ask bitBasS AI.'}
            </div>
          )}

          {activePlaylist && (
            <div className="space-y-3 pt-2">
              <h2 className="text-lg sm:text-xl font-bold tracking-tight text-zinc-950 dark:text-white">
                {activePlaylist.name}
              </h2>
              {activePlaylist.tracks.length > 0 ? (
                <div className="overflow-hidden">
                  <TrackListHeader showAlbum={showAlbumColumn} showIndex={false} lang={lang} />
                  <div className="divide-y divide-zinc-900/10 dark:divide-white/10 py-1">
                    {activePlaylist.tracks.map((track, idx) => (
                      <div key={`${track.id}_${idx}`} className="flex items-center gap-1">
                        <div className="flex-1 min-w-0">
                          <TrackRow
                            track={track}
                            index={idx}
                            isCurrent={currentTrack?.id === track.id}
                            isPlaying={isPlaying}
                            isFavorite={favoriteIds.has(track.id)}
                            showAlbum={showAlbumColumn}
                            showIndex={false}
                            selectable={multiSelectMode}
                            selected={selectedIds.has(track.id)}
                            onToggleSelect={toggleSelect}
                            onPlay={(tr) =>
                              onPlayTrack(tr, activePlaylist.tracks, { isPlaylist: true })
                            }
                            onToggleFavorite={onToggleFavorite}
                            onPlayNext={onPlayNext}
                            onAddToQueue={onAddToQueue}
                            onOpenAddPlaylist={onOpenAddPlaylist}
                            onOpenArtist={onOpenArtist}
                            onOpenAlbum={onOpenAlbum}
                            lang={lang}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemoveFromPlaylist(activePlaylist.id, track.id)}
                          title="Remover da playlist"
                          className="p-2 text-zinc-400 hover:text-red-500 shrink-0"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-zinc-500">Playlist vazia.</p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Local Files Tab */}
      {activeTab === 'local' && (
        <div className="space-y-5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`py-6 text-center transition-colors space-y-3 border-b border-zinc-900/10 dark:border-white/10 ${
              isDragging ? 'bg-[var(--accent-soft)] rounded-xl' : ''
            }`}
          >
            <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {t.library.dropLocalTitle}
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {t.library.emptyLocal}
            </p>
            <input
              ref={localInputRef}
              type="file"
              accept="audio/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void onImportLocalFiles(e.target.files);
                }
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => localInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-bold whitespace-nowrap"
            >
              <Upload size={14} />
              {t.library.dropLocalBtn}
            </button>
          </div>

          {localTracks.length > 0 && (
            <div className="overflow-hidden">
              <TrackListHeader showAlbum={showAlbumColumn} showIndex={false} lang={lang} />
              <div className="divide-y divide-zinc-900/10 dark:divide-white/10 py-1">
                {localTracks.map((track, idx) => (
                  <div key={track.id} className="flex items-center gap-1">
                    <div className="flex-1 min-w-0">
                      <TrackRow
                        track={track}
                        index={idx}
                        isCurrent={currentTrack?.id === track.id}
                        isPlaying={isPlaying}
                        isFavorite={favoriteIds.has(track.id)}
                        showAlbum={showAlbumColumn}
                        showIndex={false}
                        selectable={multiSelectMode}
                        selected={selectedIds.has(track.id)}
                        onToggleSelect={toggleSelect}
                        onPlay={(tr) => onPlayTrack(tr, localTracks)}
                        onToggleFavorite={onToggleFavorite}
                        onPlayNext={onPlayNext}
                        onAddToQueue={onAddToQueue}
                        onOpenAddPlaylist={onOpenAddPlaylist}
                        lang={lang}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteLocalTrack(track)}
                      title="Remover arquivo"
                      className="p-2 text-zinc-400 hover:text-red-500 shrink-0"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Favorites / History Tab Lists (open containerless style matching Home & DetailViews) */}
      {(activeTab === 'favorites' || activeTab === 'history') && (
        currentList.length > 0 ? (
          <div className="overflow-hidden">
            <TrackListHeader showAlbum={showAlbumColumn} showIndex={false} lang={lang} />
            <div className="divide-y divide-zinc-900/10 dark:divide-white/10 py-1">
              {currentList.map((track, idx) => (
                <TrackRow
                  key={`${track.id}_${idx}`}
                  track={track}
                  index={idx}
                  isCurrent={currentTrack?.id === track.id}
                  isPlaying={isPlaying}
                  isFavorite={favoriteIds.has(track.id)}
                  showAlbum={showAlbumColumn}
                  showIndex={false}
                  selectable={multiSelectMode}
                  selected={selectedIds.has(track.id)}
                  onToggleSelect={toggleSelect}
                  onPlay={(tr) => onPlayTrack(tr, currentList)}
                  onToggleFavorite={onToggleFavorite}
                  onPlayNext={onPlayNext}
                  onAddToQueue={onAddToQueue}
                  onOpenAddPlaylist={onOpenAddPlaylist}
                  onOpenArtist={onOpenArtist}
                  onOpenAlbum={onOpenAlbum}
                  lang={lang}
                />
              ))}
            </div>
          </div>
        ) : (
          <div className="py-16 text-center text-sm text-zinc-500 dark:text-zinc-400">
            {activeTab === 'favorites' ? t.library.emptyFavorites : t.library.emptyHistory}
          </div>
        )
      )}

      {/* Backup & Restore Tab (open borderless layout) */}
      {activeTab === 'backup' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-2">
          <div className="space-y-4 py-2">
            <h2 className="text-base font-bold text-zinc-950 dark:text-white">
              {t.library.exportBackup}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
              Exporte todas as suas playlists, músicas favoritas, histórico e perfil DSP em um arquivo JSON portátil.
            </p>
            <div className="text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-300">
              {favorites.length} {t.library.favorites.toLowerCase()} · {playlists.length} playlists · {history.length} histórico
            </div>
            <button
              type="button"
              onClick={onExportBackup}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-bold whitespace-nowrap"
            >
              <Download size={14} />
              {t.library.exportBackup}
            </button>
          </div>

          <div className="space-y-4 py-2">
            <h2 className="text-base font-bold text-zinc-950 dark:text-white">
              {t.library.importBackup}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
              Carregue um arquivo .json do bitBasS para visualizar os itens antes de mesclar ou substituir sua biblioteca.
            </p>
            <input
              ref={backupInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={handleBackupFileChange}
            />
            <button
              type="button"
              onClick={() => backupInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap"
            >
              <Upload size={14} />
              {t.library.importBackup}
            </button>
            {backupError && <p className="text-xs text-red-500">{backupError}</p>}

            {backupPreview && (
              <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                <div className="text-xs font-semibold text-zinc-900 dark:text-white">
                  {t.library.backupPreviewTitle}
                </div>
                <div className="text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-300">
                  {backupPreview.favorites.length} {t.library.favorites.toLowerCase()} ·{' '}
                  {backupPreview.playlists.length} playlists ·{' '}
                  {backupPreview.history?.length || 0} histórico
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onApplyBackup(backupPreview, 'merge');
                      setBackupPreview(null);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-semibold"
                  >
                    {t.library.mergeAction}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onApplyBackup(backupPreview, 'replace');
                      setBackupPreview(null);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-red-500/60 text-red-500 text-xs font-medium hover:bg-red-500/10"
                  >
                    {t.library.replaceAction}
                  </button>
                  <button
                    type="button"
                    onClick={() => setBackupPreview(null)}
                    className="px-3 py-1.5 rounded-lg text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
                  >
                    {t.library.cancel}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
