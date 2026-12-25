import { useSyncExternalStore } from 'react';

interface InstallEvent extends Event { prompt(): Promise<unknown> }

/** Chrome fires this once, early, so it is caught here and kept until a screen wants it. */
let event: InstallEvent | null = null;
const listeners = new Set<() => void>();
const set = (e: InstallEvent | null) => { event = e; listeners.forEach((l) => l()); };
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); set(e as InstallEvent); });
window.addEventListener('appinstalled', () => set(null));

export function useInstallPrompt(): (() => void) | null {
  const current = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => event);
  return current && (() => { set(null); void current.prompt(); });
}

export function isInstalled(): boolean {
  return Boolean(window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone);
}

export function isAppleMobile(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}
