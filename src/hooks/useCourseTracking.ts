import { useEffect } from 'react';
import { apiFetch } from '../utils/api';
import { getAuthState } from '../utils/auth';
import { CourseType, courseForPath, getCourseState } from '../utils/courseState';

/**
 * Sends a course-usage heartbeat while a learner is signed in.
 *
 * Every 30s (only while the tab is visible) it posts the elapsed seconds
 * together with the course section being browsed, so time is attributed to
 * whatever the learner is actually looking at. The section is read from the
 * URL at send time (`courseForPath`), not from `currentCourse` alone: that
 * value is the letters language choice and never changed on /numbers or
 * /awareness, which made math and awareness impossible to record.
 *
 * Pages that are not a course section (cover, profile, contributors, admin)
 * send nothing: reading the cover is not Arabic-course time.
 *
 * `open` is true on the first heartbeat in a section — entering a section is
 * one «فتح مقرر». Staying in the same section, or moving inside it (numbers →
 * number worksheet), does not count again; leaving to a non-course page and
 * coming back does.
 *
 * The server accumulates seconds and opens per (user, day, course) in
 * `visits.json → courseActivity`.
 */
const TICK_MS = 30000;
const MAX_SECONDS = 120;

export function useCourseTracking() {
  useEffect(() => {
    let lastSentAt = Date.now();
    /** The section of the previous heartbeat; null also after a non-course page. */
    let lastCourse: CourseType | null = null;
    let stopped = false;

    const send = () => {
      if (stopped || document.visibilityState !== 'visible') return;

      const auth = getAuthState();
      if (!auth.isAuthenticated || !auth.user?.nationalNumber) {
        lastSentAt = Date.now();
        lastCourse = null;
        return;
      }

      const now = Date.now();
      const course = courseForPath(window.location.pathname, getCourseState());

      if (!course) {
        // Not a course: advance the clock so the next section does not inherit
        // the time spent here, and forget the section so re-entry counts.
        lastSentAt = now;
        lastCourse = null;
        return;
      }

      const seconds = Math.min(MAX_SECONDS, Math.max(1, Math.round((now - lastSentAt) / 1000)));
      lastSentAt = now;
      const open = course !== lastCourse;
      lastCourse = course;

      apiFetch('/api/track-course', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nationalNumber: auth.user.nationalNumber,
          name: auth.user.name,
          school: auth.user.school,
          course,
          seconds,
          open,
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
