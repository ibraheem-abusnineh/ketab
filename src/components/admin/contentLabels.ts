/**
 * One vocabulary for content items in the admin reports.
 *
 * A tracked item is identified by (contentType, contentId):
 *   letter    contentId = 'ب'        (Arabic letter)  or  'en:G' (English letter)
 *   number    contentId = '7'
 *   awareness contentId = '/awareness/addiction.mp4'
 *
 * The reports used to show the raw id in «المحتوى» — a file path for
 * awareness clips and a bare "G (EN)" for English letters — while «النوع»
 * said only "حرف". That made it impossible to tell which course a row
 * belonged to. These helpers give every item a course and an Arabic name
 * for its exercise.
 */
import { AWARENESS_VIDEOS } from '../../data/awarenessVideos';

export type ContentCourse = 'arabic' | 'english' | 'math' | 'awareness';

export const CONTENT_COURSE_LABELS: Record<ContentCourse, string> = {
  arabic: 'العربية',
  english: 'الإنجليزية',
  math: 'الأرقام',
  awareness: 'التوعية',
};

/** The course an item belongs to. */
export function contentCourse(contentType: string, contentId: string): ContentCourse {
  if (contentType === 'number') return 'math';
  if (contentType === 'awareness') return 'awareness';
  if (String(contentId || '').startsWith('en:')) return 'english';
  return 'arabic';
}

/** The Arabic title of an awareness clip, matched on its file path. */
export function awarenessTitle(contentId: string): string {
  const found = AWARENESS_VIDEOS.find((video) => video.src === contentId);
  return found ? found.titleAr : '';
}

/** The exercise itself, in Arabic — e.g. «حرف عربي», «رقم», «مقطع: الإدمان». */
export function contentExercise(contentType: string, contentId: string): string {
  if (contentType === 'number') return 'رقم';
  if (contentType === 'awareness') {
    const title = awarenessTitle(contentId);
    return title ? `مقطع: ${title}` : 'مقطع توعية';
  }
  return contentCourse(contentType, contentId) === 'english' ? 'حرف إنجليزي' : 'حرف عربي';
}

/** The specific item — the letter, the number, or nothing for a clip. */
export function contentItem(contentType: string, contentId: string): string {
  if (contentType === 'awareness') return awarenessTitle(contentId) || 'مقطع توعية';
  return String(contentId || '').replace(/^en:/, '');
}

/**
 * The label for the «النوع» column: the exercise plus the item it is, so a
 * row is identifiable without decoding the raw id.
 */
export function contentExerciseWithItem(contentType: string, contentId: string): string {
  if (contentType === 'awareness') {
    const title = awarenessTitle(contentId);
    return title ? `مقطع: ${title}` : 'مقطع توعية';
  }
  const item = contentItem(contentType, contentId);
  return item ? `${contentExercise(contentType, contentId)} «${item}»` : contentExercise(contentType, contentId);
}
