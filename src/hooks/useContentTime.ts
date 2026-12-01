import { useEffect } from 'react';
import { apiFetch } from '../utils/api';

const TICK_MS = 30000;

/**
 * Sends time spent on a single content item while its page is open.
 * Mirrors useCourseTracking: every 30s, only while the tab is visible, it
 * posts the elapsed seconds so the admin can show "how long per content".
 */
export function useContentTime(
  contentType: 'letter' | 'number' | 'awareness',
  contentId: string | number | null | undefined
) {
  const id = contentId === null || contentId === undefined ? '' : String(contentId).trim();

  useEffect(() => {
    if (!id) return undefined;
    let last = Date.now();

    const send = () => {
      if (document.visibilityState !== 'visible') {
        last = Date.now();
        return;
      }
      const now = Date.now();
      const seconds = Math.min(120, Math.max(1, Math.round((now - last) / 1000)));
      last = now;

      let auth: { user?: { nationalNumber?: string; name?: string } } = {};
      try {
        auth = JSON.parse(localStorage.getItem('ketab_auth') || '{}');
      } catch {
        auth = {};
      }

      apiFetch('/api/track-content-time', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contentType,
          contentId: id,
          seconds,
          nationalNumber: auth?.user?.nationalNumber || '',
          name: auth?.user?.name || '',
        }),
      }).catch(() => {
        /* best-effort */
      });
    };

    const interval = window.setInterval(send, TICK_MS);
    return () => {
      window.clearInterval(interval);
      send(); // flush the last partial interval
    };
  }, [contentType, id]);
}

export default useContentTime;
