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

export async function getActivePushSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.ready;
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
      error: 'Push alerts are almost ready — add VITE_VAPID_PUBLIC_KEY in GitHub Secrets.',
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      ok: false,
      error: 'Notifications were blocked. Turn them on in your phone Settings for DadRocks.FM.',
    };
  }

  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      });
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
      error: err instanceof Error ? err.message : 'Could not activate alerts on this phone.',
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
    // Ignore browser unsubscribe errors
  }
  await deletePushSubscription(client, endpoint).catch(() => {});
}