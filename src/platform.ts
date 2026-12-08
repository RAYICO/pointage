/** Tout ce qui dépend du navigateur : notifications, détection iOS / app installée, service worker. */

export type NotifState = 'unsupported' | NotificationPermission;

export function notifState(): NotifState {
  return 'Notification' in window ? Notification.permission : 'unsupported';
}

/**
 * Demande la permission. À appeler directement dans un gestionnaire de tap
 * (iOS refuse la demande si elle ne vient pas d'un geste de l'utilisateur).
 */
export function requestNotifPermission(): Promise<NotifState> {
  if (!('Notification' in window)) return Promise.resolve('unsupported');
  try {
    return Notification.requestPermission().then((p) => p);
  } catch {
    return Promise.resolve(Notification.permission);
  }
}

export async function showNotification(title: string, body: string): Promise<void> {
  if (notifState() !== 'granted') return;
  const options: NotificationOptions = { body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'depart' };
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    if (reg) {
      await reg.showNotification(title, options);
      return;
    }
  } catch {
    /* on tente l'API simple ci-dessous */
  }
  try {
    new Notification(title, options);
  } catch {
    /* pas de notification possible ici */
  }
}

export function isIOS(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
}

/** Vrai si l'app est lancée depuis l'écran d'accueil */
export function isStandalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      /* hors ligne indisponible, l'app marche quand même */
    });
  });
}
