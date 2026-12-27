import heroStudioImg from '../assets/images/bassto_hero_studio_1794568224073.jpg';
import mixAnalogImg from '../assets/images/bassto_mix_analog_1794568225425.jpg';
import mixLatenightImg from '../assets/images/bassto_mix_latenight_1794568224608.jpg';
import mixSubbassImg from '../assets/images/bassto_mix_subbass_1794568224182.jpg';
import playlistRockImg from '../assets/images/playlist_rock_1795276098552.jpg';
import playlistBrazilSambaImg from '../assets/images/playlist_brazil_samba_1795276097924.jpg';
import playlistHiphopFunkImg from '../assets/images/playlist_hiphop_funk_1795276098011.jpg';
import playlistLofiJazzImg from '../assets/images/playlist_lofi_jazz_1795276098362.jpg';
import type { Language, Playlist } from '../types/music';

export const HERO_STUDIO_IMAGE = heroStudioImg;

export interface StudioMix {
  id: string;
  titlePt: string;
  titleEn: string;
  subtitlePt: string;
  subtitleEn: string;
  genreQuery: string;
  artwork: string;
  gradient?: string;
  recommendedPreset: 'subbass' | 'club' | 'latenight' | 'acoustic';
}

export const STUDIO_MIXES: StudioMix[] = [
  {
    id: 'mix-top-brasil',
    titlePt: 'Top 50 Brasil',
    titleEn: 'Top 50 Brazil',
    subtitlePt: 'Os maiores sucessos nas paradas de streaming hoje',
    subtitleEn: 'Biggest streaming chart hits across Brazil right now',
    genreQuery: 'Top Brasil',
    artwork: mixAnalogImg,
    gradient: 'from-emerald-500 via-teal-600 to-cyan-800',
    recommendedPreset: 'club',
  },
  {
    id: 'mix-pagode-samba',
    titlePt: 'Pagode & Samba',
    titleEn: 'Pagode & Samba',
    subtitlePt: 'Thiaguinho, Menos é Mais, Péricles, Ferrugem e clássicos',
    subtitleEn: 'Thiaguinho, Menos é Mais, Péricles, Ferrugem & classics',
    genreQuery: 'Pagode',
    artwork: mixLatenightImg,
    gradient: 'from-amber-500 via-orange-600 to-rose-800',
    recommendedPreset: 'acoustic',
  },
  {
    id: 'mix-sertanejo',
    titlePt: 'Sertanejo Hits',
    titleEn: 'Sertanejo Hits',
    subtitlePt: 'Jorge & Mateus, Henrique & Juliano, Ana Castela e mais',
    subtitleEn: 'Jorge & Mateus, Henrique & Juliano and top hits',
    genreQuery: 'Sertanejo',
    artwork: heroStudioImg,
    gradient: 'from-yellow-500 via-amber-600 to-orange-900',
    recommendedPreset: 'acoustic',
  },
  {
    id: 'mix-pop-global',
    titlePt: 'Hits Pop Globais',
    titleEn: 'Global Pop Hits',
    subtitlePt: 'Os destaques internacionais que dominam os streamings',
    subtitleEn: 'International chart toppers dominating streaming',
    genreQuery: 'Pop',
    artwork: mixSubbassImg,
    gradient: 'from-fuchsia-500 via-purple-600 to-indigo-900',
    recommendedPreset: 'club',
  },
];

export interface GenreItem {
  id: string;
  labelPt: string;
  labelEn: string;
  query: string;
}

export const GENRES_CATALOG: GenreItem[] = [
  { id: 'Pagode', labelPt: 'Pagode & Samba', labelEn: 'Pagode & Samba', query: 'Pagode' },
  { id: 'Sertanejo', labelPt: 'Sertanejo', labelEn: 'Sertanejo', query: 'Sertanejo' },
  { id: 'Funk', labelPt: 'Funk Brasil', labelEn: 'Brazilian Funk', query: 'Funk' },
  { id: 'MPB', labelPt: 'MPB', labelEn: 'MPB', query: 'MPB' },
  { id: 'Pop', labelPt: 'Pop', labelEn: 'Pop', query: 'Pop' },
  { id: 'Hip-Hop/Rap', labelPt: 'Hip-Hop & Rap', labelEn: 'Hip-Hop & Rap', query: 'Hip-Hop/Rap' },
  { id: 'Rock', labelPt: 'Rock', labelEn: 'Rock', query: 'Rock' },
  { id: 'Electronic', labelPt: 'Eletrônica', labelEn: 'Electronic', query: 'Electronic' },
  { id: 'R&B/Soul', labelPt: 'R&B & Soul', labelEn: 'R&B & Soul', query: 'R&B/Soul' },
  { id: 'Trap', labelPt: 'Trap', labelEn: 'Trap', query: 'Trap' },
  { id: 'Alternative', labelPt: 'Indie & Alternativo', labelEn: 'Indie & Alternative', query: 'Alternative' },
  { id: 'Lo-Fi', labelPt: 'Lo-Fi Chill', labelEn: 'Lo-Fi Chill', query: 'Lo-Fi' },
  { id: 'Jazz', labelPt: 'Jazz', labelEn: 'Jazz', query: 'Jazz' },
  { id: 'Metal', labelPt: 'Metal', labelEn: 'Metal', query: 'Metal' },
  { id: 'Latin', labelPt: 'Latina', labelEn: 'Latin', query: 'Latin' },
  { id: 'House', labelPt: 'House & Club', labelEn: 'House & Club', query: 'House' },
];

const FALLBACK_STYLE_ARTWORKS = [
  mixSubbassImg,
  playlistBrazilSambaImg,
  playlistHiphopFunkImg,
  playlistRockImg,
  playlistLofiJazzImg,
  mixAnalogImg,
  mixLatenightImg,
  heroStudioImg,
];

function matchStyleArtwork(
  text: string,
  lang: Language
): { artwork: string; styleLabel: string } | null {
  const s = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (/\b(rock|metal|punk|grunge|hardcore|guitar|indie rock|classic rock)\b/.test(s)) {
    return { artwork: playlistRockImg, styleLabel: 'Rock' };
  }
  if (/\b(pagode|samba|mpb|bossa|axe|forro|brasil|brazil|carnaval|roda)\b/.test(s)) {
    return { artwork: playlistBrazilSambaImg, styleLabel: 'Pagode & Brasil' };
  }
  if (/\b(sertanejo|country|modao|folk|viola|caipira)\b/.test(s)) {
    return {
      artwork: heroStudioImg,
      styleLabel: lang === 'pt-BR' ? 'Sertanejo & Acústico' : 'Country & Acoustic',
    };
  }
  if (/\b(hip[\s-]?hop|rap|trap|funk|drill|baile|treino|workout|gym|urban|boom)\b/.test(s)) {
    return { artwork: playlistHiphopFunkImg, styleLabel: 'Hip-Hop & Funk' };
  }
  if (
    /\b(eletronica|electronic|electro|house|techno|edm|club|trance|dubstep|drum\s*&?\s*bass|dnb|bass|sub[\s-]?bass|rave|dj)\b/.test(
      s
    )
  ) {
    return {
      artwork: mixSubbassImg,
      styleLabel: lang === 'pt-BR' ? 'Eletrônica & Bass' : 'Electronic & Bass',
    };
  }
  if (/\b(lo[\s-]?fi|lofi|chill|jazz|study|estudo|ambient|ambiente|instrumental|relax)\b/.test(s)) {
    return { artwork: playlistLofiJazzImg, styleLabel: 'Lo-Fi & Jazz' };
  }
  if (/\b(r&b|rnb|soul|blues|late\s*night|noite|noturna|madrugada|romantic|acustico|acoustic)\b/.test(s)) {
    return { artwork: mixLatenightImg, styleLabel: 'R&B & Soul' };
  }
  if (/\b(pop|dance|hits|latin|latina|reggaeton|disco|top|festa|party)\b/.test(s)) {
    return { artwork: mixAnalogImg, styleLabel: 'Pop & Hits' };
  }
  if (/\b(alternative|alternativo|indie)\b/.test(s)) {
    return {
      artwork: playlistRockImg,
      styleLabel: lang === 'pt-BR' ? 'Indie & Alternativo' : 'Indie & Alternative',
    };
  }
  return null;
}

export function getPlaylistStyleArtwork(
  playlist: Playlist,
  lang: Language
): { artwork: string; styleLabel: string } {
  // 1. Explicit musical style in playlist title/description
  const metaMatch = matchStyleArtwork(`${playlist.name} ${playlist.description || ''}`, lang);
  if (metaMatch) return metaMatch;

  // 2. Dominant genre across tracks in the playlist
  if (playlist.tracks.length > 0) {
    const genreCounts = new Map<string, number>();
    for (const track of playlist.tracks) {
      const g = (track.genre || '').trim();
      if (!g || g.toLowerCase() === 'youtube' || g.toLowerCase() === 'local') continue;
      genreCounts.set(g, (genreCounts.get(g) || 0) + 1);
    }
    const sortedGenres = Array.from(genreCounts.entries()).sort((a, b) => b[1] - a[1]);
    for (const [genre] of sortedGenres) {
      const matched = matchStyleArtwork(genre, lang);
      if (matched) return matched;
    }

    // Check artist/album/title text if genres were generic
    const trackText = playlist.tracks
      .slice(0, 6)
      .map((tr) => `${tr.genre || ''} ${tr.album || ''} ${tr.title}`)
      .join(' ');
    const trackMatch = matchStyleArtwork(trackText, lang);
    if (trackMatch) return trackMatch;

    // Fallback to first track artwork if available
    const trackArt = playlist.tracks.find((tr) => Boolean(tr.artwork))?.artwork;
    if (trackArt) {
      return {
        artwork: trackArt,
        styleLabel: sortedGenres[0]?.[0] || (lang === 'pt-BR' ? 'Mix Pessoal' : 'Personal Mix'),
      };
    }
  }

  // 3. Deterministic rich style cover based on playlist name/id
  let hash = 0;
  const seed = playlist.name || playlist.id;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return {
    artwork: FALLBACK_STYLE_ARTWORKS[hash % FALLBACK_STYLE_ARTWORKS.length],
    styleLabel: lang === 'pt-BR' ? 'Playlist' : 'Playlist',
  };
}
