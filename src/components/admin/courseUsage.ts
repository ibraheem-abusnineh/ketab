/**
 * Course-usage rows for the admin report.
 *
 * One row per course, always. A course nobody has opened yet reads `0`
 * instead of disappearing: a missing row looks like a missing column, while
 * «0» is data — nobody used it in this period. The directorate table keeps
 * its zero-activity rows for the same reason (T-27).
 *
 * Time comes from the 30-second learner heartbeat, attributed through
 * `courseForPath` (the route being browsed), so /numbers counts as math and
 * /awareness as awareness even though `currentCourse` still says «العربية».
 */
import { CONTENT_COURSE_LABELS, ContentCourse } from './contentLabels';

/** The shape `/api/stats/course-activity` returns per (learner, course). */
export interface CourseUsageRow {
  nationalNumber: string;
  course: string;
  /** Course entries: the learner's first heartbeat in the section. */
  opens: number;
  seconds: number;
}

/** One row of «كم مرة فُتح كل مقرر؟». */
export interface CourseUsageTotal {
  course: string;
  opens: number;
  seconds: number;
  users: number;
}

/** Every course the platform tracks, in the canonical report order. */
export const COURSE_ORDER: ContentCourse[] = ['arabic', 'english', 'math', 'awareness'];

export function buildCourseTotals(rows: CourseUsageRow[]): CourseUsageTotal[] {
  const totals = new Map<string, { opens: number; seconds: number; users: Set<string> }>();

  COURSE_ORDER.forEach((course) => {
    totals.set(course, { opens: 0, seconds: 0, users: new Set<string>() });
  });

  rows.forEach((row) => {
    const entry =
      totals.get(row.course) || { opens: 0, seconds: 0, users: new Set<string>() };
    entry.opens += Number(row.opens) || 0;
    entry.seconds += Number(row.seconds) || 0;
    if (row.nationalNumber) entry.users.add(row.nationalNumber);
    totals.set(row.course, entry);
  });

  return Array.from(totals.entries())
    .map(([course, entry]) => ({
      course,
      opens: entry.opens,
      seconds: entry.seconds,
      users: entry.users.size,
    }))
    .sort((a, b) => b.seconds - a.seconds || b.opens - a.opens);
}

/** The Arabic label for a course, from the one shared admin vocabulary. */
export function courseLabel(course: string): string {
  return CONTENT_COURSE_LABELS[course as ContentCourse] || course;
}
