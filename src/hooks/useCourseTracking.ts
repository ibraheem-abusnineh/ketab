import { useEffect } from 'react';
import { apiFetch } from '../utils/api';
import { getAuthState } from '../utils/auth';
import { getCourseState } from '../utils/courseState';

/**
 * Sends a course-usage heartbeat while a learner is signed in.
 *
 * Every 30s (only while the tab is visible) it posts the elapsed seconds
 * together with the current course, so time is attributed to whatever the
 * learner is actually browsing. The server accumulates it per
 * (user, day, course) in `visits.json → courseActivity`.
 */
const TICK_MS = 30000;
const MAX_SECONDS = 120;

export function useCourseTracking() {
  useEffect(() => {
    let lastSentAt = Date.now();
    let stopped = false;

    const send = () => {
      if (stopped || document.visibilityState !== 'visible') return;

      const auth = getAuthState();
      if (!auth.isAuthenticated || !auth.user?.nationalNumber) {
        lastSentAt = Date.now();
        return;
      }

      const now = Date.now();
      const seconds = Math.min(MAX_SECONDS, Math.max(1, Math.round((now - lastSentAt) / 1000)));
      lastSentAt = now;

      apiFetch('/api/track-course', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nationalNumber: auth.user.nationalNumber,
          name: auth.user.name,
          school: auth.user.school,
          course: getCourseState(),
          seconds,
        }),
      }).catch(() => {
        /* best-effort: tracking must never break the app */
      });
    };

    const interval = window.setInterval(send, TICK_MS);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        lastSentAt = Date.now();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      stopped = true;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
}
