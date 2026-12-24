import { useEffect, useState } from 'react';

export type AndroidBrowser = 'chrome' | 'samsung' | 'brave' | 'other' | null;

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true
    );
  });
  const [isIOS, setIsIOS] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [isInAppBrowser, setIsInAppBrowser] = useState(false);
  const [androidBrowser, setAndroidBrowser] = useState<AndroidBrowser>(null);

  useEffect(() => {
    const checkStandalone = () => {
      const standalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true;
      setIsInstalled(standalone);
    };

    checkStandalone();
    const nav = window.navigator as Navigator & {
      standalone?: boolean;
      brave?: { isBrave?: () => Promise<boolean> };
    };
    const ua = nav.userAgent.toLowerCase();
    const iosDevice =
      /iphone|ipad|ipod/.test(ua) ||
      (/macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    const isAndroid = /android/.test(ua);

    setIsIOS(iosDevice);
    setIsMobile(iosDevice || isAndroid || /mobile/.test(ua));
    setIsInAppBrowser(/fban|fbav|instagram|snapchat|line\/|tiktok|wv\)/.test(ua));

    if (isAndroid) {
      if (/samsungbrowser/.test(ua)) {
        setAndroidBrowser('samsung');
      } else if (/edga|firefox|opr\/|opera|duckduckgo|ucbrowser|miui/.test(ua)) {
        setAndroidBrowser('other');
      } else if (/chrome/.test(ua)) {
        setAndroidBrowser('chrome');
      } else {
        setAndroidBrowser('other');
      }

      if (nav.brave && typeof nav.brave.isBrave === 'function') {
        void nav.brave
          .isBrave()
          .then((brave) => {
            if (brave) setAndroidBrowser('brave');
          })
          .catch(() => {});
      }
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    const mq = window.matchMedia('(display-mode: standalone)');
    mq.addEventListener?.('change', checkStandalone);
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      mq.removeEventListener?.('change', checkStandalone);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isMobile,
    isInAppBrowser,
    androidBrowser,
    install,
  };
}