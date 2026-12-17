import React, { useEffect, useRef } from 'react';

const ADSENSE_CLIENT = (import.meta.env.VITE_ADSENSE_CLIENT_ID || '').trim();
const ADSENSE_SLOT = (import.meta.env.VITE_ADSENSE_SLOT_ID || '').trim();

export function getAdSenseStatus(): {
  configured: boolean;
  hasValidClient: boolean;
  hasValidSlot: boolean;
} {
  const hasValidClient = /^ca-pub-\d{10,20}$/.test(ADSENSE_CLIENT);
  const hasValidSlot = /^\d{6,20}$/.test(ADSENSE_SLOT);
  return {
    configured: hasValidClient && hasValidSlot,
    hasValidClient,
    hasValidSlot,
  };
}

export const AdBannerSlot: React.FC<{ className?: string }> = ({ className = '' }) => {
  const pushedRef = useRef(false);
  const { configured } = getAdSenseStatus();

  useEffect(() => {
    if (!configured) return;

    const scriptId = 'furquan-adsense-script';
    if (!document.getElementById(scriptId)) {
      const script = document.createElement('script');
      script.id = scriptId;
      script.async = true;
      script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(ADSENSE_CLIENT)}`;
      script.crossOrigin = 'anonymous';
      document.head.appendChild(script);
    }

    if (!pushedRef.current) {
      try {
        const w = window as unknown as { adsbygoogle?: unknown[] };
        w.adsbygoogle = w.adsbygoogle || [];
        w.adsbygoogle.push({});
        pushedRef.current = true;
      } catch {
        // AdSense script still loading or blocked by ad blocker
      }
    }
  }, [configured]);

  if (!configured) {
    return null;
  }

  return (
    <div className={`w-full border-t border-slate-800/80 bg-[#04070e] px-4 py-2 flex justify-center ${className}`}>
      <ins
        className="adsbygoogle block w-full max-w-3xl min-h-[60px]"
        data-ad-client={ADSENSE_CLIENT}
        data-ad-slot={ADSENSE_SLOT}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </div>
  );
};
