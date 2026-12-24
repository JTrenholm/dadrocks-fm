import type { SupabaseClient } from '@supabase/supabase-js';
import { deletePushSubscription, savePushSubscription } from '../services/radioApi';
import type { MemberId } from '../types/radio';

export function getVapidPublicKey(): string {
  return (import.meta.env?.VITE_VAPID_PUBLIC_KEY ?? '').trim();
}

export function isPushConfigured(): boolean {
  return getVapidPublicKey().length > 20;
}

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function getNotificationPermissionState(): NotificationPermission | 'unsupported' {
  if (!isPushSupported()) return 'unsupported';
  return Notification.permission;
}

export function buildOpenInChromeIntentUrl(pin?: string | null): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const target = new URL(window.location.href);
    target.hash = '';
    if (pin && /^\d{4}$/.test(pin)) {
      target.searchParams.set('pin', pin);
    }
    const httpsUrl = target.toString();
    const withoutScheme = httpsUrl.replace(/^https?:\/\//i, '');
    return `intent://${withoutScheme}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(httpsUrl)};end`;
  } catch {
    return null;
  }
}

async function detectAndroidBrowserForPush(): Promise<'chrome' | 'samsung' | 'brave' | 'other' | null> {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & { brave?: { isBrave?: () => Promise<boolean> } };
  const ua = nav.userAgent.toLowerCase();
  if (!/android/.test(ua)) return null;

  if (nav.brave && typeof nav.brave.isBrave === 'function') {
    try {
      if (await nav.brave.isBrave()) return 'brave';
    } catch {
      // Ignore detection error
    }
  }
  if (/samsungbrowser/.test(ua)) return 'samsung';
  if (/edga|firefox|opr\/|opera|duckduckgo|ucbrowser|miui/.test(ua)) return 'other';
  if (/chrome/.test(ua)) return 'chrome';
  return 'other';
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i++) {
    output[i] = rawData.charCodeAt(i);
  }
  return output;
}

async function waitForActiveWorker(
  reg: ServiceWorkerRegistration,
  timeoutMs = 6000
): Promise<ServiceWorkerRegistration> {
  if (reg.active) return reg;
  const worker = reg.installing || reg.waiting;
  if (!worker) return reg;

  await new Promise<void>((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      worker.removeEventListener('statechange', onState);
      window.clearTimeout(timer);
      resolve();
    };
    const onState = () => {
      if (worker.state === 'activated' || worker.state === 'redundant') {
        done();
      }
    };
    const timer = window.setTimeout(done, timeoutMs);
    worker.addEventListener('statechange', onState);
  });

  return reg;
}

async function getReadyRegistration(timeoutMs = 6000): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  let existing = await navigator.serviceWorker.getRegistration();
  if (!existing) {
    try {
      existing = await navigator.serviceWorker.register('./sw.js', { scope: './' });
    } catch {
      return null;
    }
  }
  if (existing.active) return existing;

  const ready = await Promise.race<ServiceWorkerRegistration | null>([
    navigator.serviceWorker.ready,
    waitForActiveWorker(existing, timeoutMs),
    new Promise<null>((resolve) => window.setTimeout(() => resolve(null), timeoutMs)),
  ]);
  return ready ?? existing;
}

async function subscribeWithTimeout(
  reg: ServiceWorkerRegistration,
  vapidKey: string
): Promise<PushSubscription> {
  return Promise.race([
    reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidKey),
    }),
    new Promise<never>((_, reject) =>
      window.setTimeout(() => reject(new Error('Push registration timed out.')), 8000)
    ),
  ]);
}

export async function getActivePushSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return null;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function subscribeDeviceToPush(
  client: SupabaseClient,
  memberId: MemberId
): Promise<{ ok: boolean; error?: string; recommendChrome?: boolean }> {
  if (!isPushSupported()) {
    return {
      ok: false,
      error: 'Open DadRocks.FM from your Home Screen to turn on song alerts.',
    };
  }

  const vapidKey = getVapidPublicKey();
  if (!vapidKey) {
    return {
      ok: false,
      error: 'Push alerts are still being configured on the server.',
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      ok: false,
      error: 'Notifications are blocked for this app. Allow them in your phone Settings.',
    };
  }

  try {
    const reg = await getReadyRegistration(6000);
    if (!reg || !reg.pushManager) {
      return {
        ok: false,
        error: 'App is still warming up — close and reopen it once, then tap Turn On again.',
      };
    }

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      try {
        sub = await subscribeWithTimeout(reg, vapidKey);
      } catch (firstErr) {
        // Automatic 1-time recovery for transient FCM hiccups or stale state
        await new Promise((r) => window.setTimeout(r, 900));
        const stale = await reg.pushManager.getSubscription().catch(() => null);
        if (stale) {
          await stale.unsubscribe().catch(() => {});
        }
        try {
          sub = await subscribeWithTimeout(reg, vapidKey);
        } catch {
          throw firstErr;
        }
      }
    }

    const json = sub.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
      return { ok: false, error: 'Could not set up alerts on this browser.' };
    }

    await savePushSubscription(client, {
      memberId,
      endpoint: json.endpoint,
      p256dh: json.keys.p256dh,
      auth: json.keys.auth,
    });

    return { ok: true };
  } catch (err) {
    const raw = err instanceof Error ? err.message : '';
    const isPushServiceError = /push service|abort|timeout|timed out/i.test(raw);
    const androidBrowser = await detectAndroidBrowserForPush();

    if (isPushServiceError && androidBrowser) {
      if (androidBrowser === 'brave') {
        return {
          ok: false,
          recommendChrome: true,
          error:
            'Brave blocks song alerts by default. Tap "Open in Chrome" below and install from Chrome (or enable Google Push Messaging in Brave Settings).',
        };
      }
      if (androidBrowser === 'samsung' || androidBrowser === 'other') {
        return {
          ok: false,
          recommendChrome: true,
          error:
            'This browser blocks push alerts on some Android phones. Tap "Open in Chrome" below and install from Chrome for reliable alerts.',
        };
      }
      return {
        ok: false,
        recommendChrome: false,
        error:
          'Your phone could not reach Google\'s alert service. Try turning Wi-Fi off for a second, tap Turn On again on cellular, then turn Wi-Fi back on.',
      };
    }

    return {
      ok: false,
      error: raw || 'Could not activate alerts on this device.',
    };
  }
}

export async function syncExistingPushSubscription(
  client: SupabaseClient,
  memberId: MemberId
): Promise<boolean> {
  const sub = await getActivePushSubscription();
  if (!sub) return false;
  const json = sub.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return false;
  try {
    await savePushSubscription(client, {
      memberId,
      endpoint: json.endpoint,
      p256dh: json.keys.p256dh,
      auth: json.keys.auth,
    });
    return true;
  } catch {
    return false;
  }
}

export async function unsubscribeDeviceFromPush(client: SupabaseClient): Promise<void> {
  const sub = await getActivePushSubscription();
  if (!sub) return;
  const endpoint = sub.endpoint;
  try {
    await sub.unsubscribe();
  } catch {
    // Ignore
  }
  await deletePushSubscription(client, endpoint).catch(() => {});
}