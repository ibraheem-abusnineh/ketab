import { useState, useEffect } from 'react';
import { numbersOrder } from '../data/numbersData';

export type CourseType = 'arabic' | 'english' | 'math' | 'awareness';

// Get the current course from localStorage or default to 'arabic'
export const getCourseState = (): CourseType => {
  const stored = localStorage.getItem('currentCourse');
  return (stored as CourseType) || 'arabic';
};

/**
 * The course section a learner is actually browsing, derived from the URL.
 * `null` means the page is not a course at all (cover, profile, contributors,
 * admin), where no course time or course open should be recorded.
 *
 * `currentCourse` is the *language* choice: it only changes on the letters
 * page (arabic/english) or when a locked course forces a fallback. Numbers and
 * awareness are separate sections reached by their own routes, so reading
 * `currentCourse` alone attributed all of their time to «العربية».
 *
 * Rules mirror `WorksheetRouter`, so the course reported always matches the
 * worksheet that is actually rendered:
 *   /numbers              → math
 *   /awareness            → awareness
 *   /letters              → arabic or english (the letters language choice)
 *   /worksheet/<number>   → math    (numbers 0–10)
 *   /worksheet/<A-Z>      → english
 *   /worksheet/<anything> → arabic
 *   anything else         → null (not a course section)
 */
export function courseForPath(pathname: string, current: CourseType): CourseType | null {
  const segments = String(pathname || '')
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '')
    .split('/')
    .filter(Boolean);
  const last = segments[segments.length - 1] || '';
  const parent = segments[segments.length - 2] || '';

  if (last === 'numbers') return 'math';
  if (last === 'awareness') return 'awareness';
  if (last === 'letters') return current === 'english' ? 'english' : 'arabic';

  if (parent === 'worksheet' && last) {
    let id = last;
    try {
      id = decodeURIComponent(last);
    } catch {
      /* keep the raw segment if it is not valid percent-encoding */
    }
    const parsed = parseInt(id, 10);
    // Same acceptance rule as WorksheetRouter: an integer in numbersOrder.
    if (!Number.isNaN(parsed) && numbersOrder.includes(parsed)) return 'math';
    if (/^[A-Z]$/.test(id)) return 'english';
    return 'arabic';
  }

  return null;
}

// Set the course in localStorage
export const setCourseState = (course: CourseType): void => {
  localStorage.setItem('currentCourse', course);
  // Dispatch an event so other components can react to the change
  window.dispatchEvent(new Event('courseChanged'));
};

// Hook to listen for course changes
export const useCourseState = () => {
  const [course, setCourse] = useState<CourseType>(getCourseState());

  useEffect(() => {
    const handleCourseChange = () => {
      setCourse(getCourseState());
    };

    window.addEventListener('courseChanged', handleCourseChange);
    return () => window.removeEventListener('courseChanged', handleCourseChange);
  }, []);

  const updateCourse = (newCourse: CourseType) => {
    setCourseState(newCourse);
    setCourse(newCourse);
  };

  return [course, updateCourse] as const;
};