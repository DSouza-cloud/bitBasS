import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export type NativeMediaAction = 'play' | 'pause' | 'next' | 'prev' | 'seek';

export interface NativeMediaStatePayload {
  title: string;
  artist: string;
  album: string;
  artwork?: string;
  duration: number;
  position: number;
  isPlaying: boolean;
}

export interface NativeMediaActionEvent {
  action: NativeMediaAction;
  seekSec?: number;
}

interface BitBassMediaPluginInterface {
  updateState(options: NativeMediaStatePayload): Promise<void>;
  stop(): Promise<void>;
  addListener(
    eventName: 'mediaAction',
    listenerFunc: (event: NativeMediaActionEvent) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'appBackground',
    listenerFunc: (event: { background: boolean }) => void
  ): Promise<PluginListenerHandle>;
}

const BitBassMedia = registerPlugin<BitBassMediaPluginInterface>('BitBassMedia');

export function isNativeAndroidMediaSupported(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function syncNativeMediaState(payload: NativeMediaStatePayload): Promise<void> {
  if (!isNativeAndroidMediaSupported()) return;
  try {
    await BitBassMedia.updateState(payload);
  } catch {
    // ignore on unsupported environments
  }
}

export async function stopNativeMediaService(): Promise<void> {
  if (!isNativeAndroidMediaSupported()) return;
  try {
    await BitBassMedia.stop();
  } catch {
    // ignore
  }
}

export async function subscribeNativeMediaActions(
  handler: (event: NativeMediaActionEvent) => void
): Promise<() => void> {
  if (!isNativeAndroidMediaSupported()) return () => {};
  try {
    const handle = await BitBassMedia.addListener('mediaAction', handler);
    return () => {
      void handle.remove();
    };
  } catch {
    return () => {};
  }
}

export async function subscribeNativeAppBackground(
  handler: (background: boolean) => void
): Promise<() => void> {
  if (!isNativeAndroidMediaSupported()) return () => {};
  try {
    const handle = await BitBassMedia.addListener('appBackground', (ev) => {
      handler(Boolean(ev?.background));
    });
    return () => {
      void handle.remove();
    };
  } catch {
    return () => {};
  }
}
