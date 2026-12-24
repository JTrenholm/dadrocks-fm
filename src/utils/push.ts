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

async function getReadyRegistration(timeoutMs = 5000): Promise<ServiceWorkerRegistration | null> {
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
    new Promise<null>((resolve) => window.setTimeout(() => resolve(null), timeoutMs)),
  ]);
  return ready ?? existing;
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
): Promise<{ ok: boolean; error?: string }> {
  if (!isPushSupported()) {
    return {
      ok: false,
      error: 'Push alerts require opening DadRocks.FM from your Home Screen.',
    };
  }

  const vapidKey = getVapidPublicKey();
  if (!vapidKey) {
    return {
      ok: false,
      error: 'Add VITE_VAPID_PUBLIC_KEY in GitHub Secrets and re-run Deploy.',
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      ok: false,
      error: 'Notifications were blocked. Allow them in your browser or phone Settings.',
    };
  }

  try {
    const reg = await getReadyRegistration(5000);
    if (!reg || !reg.pushManager) {
      return {
        ok: false,
        error: 'Service worker is still warming up — refresh once and tap Turn On again.',
      };
    }

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await Promise.race([
        reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidKey),
        }),
        new Promise<never>((_, reject) =>
          window.setTimeout(() => reject(new Error('Push registration timed out. Try refreshing.')), 8000)
        ),
      ]);
    }

    const json = sub.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
      return { ok: false, error: 'Could not read push keys from this browser.' };
    }

    await savePushSubscription(client, {
      memberId,
      endpoint: json.endpoint,
      p256dh: json.keys.p256dh,
      auth: json.keys.auth,
    });

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not activate alerts on this device.',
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