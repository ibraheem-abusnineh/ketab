import { useEffect } from 'react';
import { apiFetch } from '../utils/api';

/**
 * Counts one view for a content item when its page mounts.
 * Used by the letters/number/awareness worksheets so the admin reports can
 * show "how much of each content was visited".
 */
export function useContentView(
  contentType: 'letter' | 'number' | 'awareness',
  contentId: string | number | null | undefined
) {
  useEffect(() => {
    const id = contentId === null || contentId === undefined ? '' : String(contentId).trim();
    if (!id) return;

    let auth: { user?: { nationalNumber?: string; name?: string } } = {};
    try {
      auth = JSON.parse(localStorage.getItem('ketab_auth') || '{}');
    } catch {
      auth = {};
    }

    apiFetch('/api/track-content', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contentType,
        contentId: id,
        nationalNumber: auth?.user?.nationalNumber || '',
        name: auth?.user?.name || '',
      }),
    }).catch(() => {
      /* best-effort — never break a lesson over analytics */
    });
  }, [contentType, contentId]);
}

export default useContentView;
