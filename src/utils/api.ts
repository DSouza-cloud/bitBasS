import { Capacitor } from '@capacitor/core';
import {
  getActiveAudiusNode,
  handleNativeApiRequest,
  isNativeCatalogRoute,
} from './nativeCatalog';

function getConfiguredApiBase(): string {
  const raw = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (!raw || !/^https?:\/\//i.test(raw)) return '';
  return raw;
}

function isStandaloneApkRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  if (Capacitor.isNativePlatform()) return true;
  if (window.location.protocol === 'file:' || window.location.protocol === 'capacitor:') {
    return true;
  }
  // Capacitor Android WebView serves on https://localhost (port === '')
  if (window.location.hostname === 'localhost' && !window.location.port) {
    return true;
  }
  return false;
}

export function getApiBaseUrl(): string {
  return getConfiguredApiBase();
}

export function resolveApiUrl(path: string): string {
  if (!path) return path;
  if (/^(https?:|blob:|data:|file:)/i.test(path)) return path;

  const isStandalone = isStandaloneApkRuntime();
  const envBase = getConfiguredApiBase();

  if (isStandalone && !envBase) {
    if (path.startsWith('/api/stream/audius/')) {
      const idPart = path.slice('/api/stream/audius/'.length).split('?')[0];
      return `${getActiveAudiusNode()}/v1/tracks/${idPart}/stream?app_name=bitBasS`;
    }
    if (path.startsWith('/api/stream/itunes')) {
      try {
        const parsed = new URL(path, 'https://localhost');
        const target = parsed.searchParams.get('url');
        if (target) return target;
      } catch {
        // fallback below
      }
    }
  }

  if (!envBase) return path;
  return `${envBase}${path.startsWith('/') ? path : `/${path}`}`;
}

export async function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  const isStandalone = isStandaloneApkRuntime();
  const envBase = getConfiguredApiBase();

  if (isStandalone) {
    if (!envBase) {
      if (isNativeCatalogRoute(input)) {
        const nativeRes = await handleNativeApiRequest(input, init);
        if (nativeRes) return nativeRes;
      }
      return new Response(
        JSON.stringify({
          error:
            'O bitBasS AI requer um servidor backend publicado com a chave GEMINI_API_KEY configurada.',
        }),
        { status: 503, headers: { 'Content-Type': 'application/json' } }
      );
    }

    try {
      const remoteRes = await fetch(resolveApiUrl(input), init);
      const ct = remoteRes.headers.get('content-type') || '';
      if (ct.includes('application/json') && (remoteRes.ok || !isNativeCatalogRoute(input))) {
        return remoteRes;
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') throw err;
    }

    if (isNativeCatalogRoute(input)) {
      const nativeRes = await handleNativeApiRequest(input, init);
      if (nativeRes) return nativeRes;
    }

    return new Response(
      JSON.stringify({
        error: 'Servidor backend indisponível no momento.',
      }),
      { status: 503, headers: { 'Content-Type': 'application/json' } }
    );
  }

  try {
    const res = await fetch(resolveApiUrl(input), init);
    const ct = res.headers.get('content-type') || '';
    if ((!res.ok || !ct.includes('application/json')) && isNativeCatalogRoute(input)) {
      const nativeRes = await handleNativeApiRequest(input, init);
      if (nativeRes) return nativeRes;
    }
    return res;
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err;
    if (isNativeCatalogRoute(input)) {
      const nativeRes = await handleNativeApiRequest(input, init);
      if (nativeRes) return nativeRes;
    }
    throw err;
  }
}
