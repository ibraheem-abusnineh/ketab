import React, { useEffect, useState } from 'react';
import { apiFetch } from '../utils/api';

interface Props {
  contentType: 'letter' | 'number' | 'awareness';
  contentId: string;
  /** Optional Arabic title shown above the stars. */
  title?: string;
}

const KEY_PREFIX = 'ketab_rating';

/**
 * 1–5 star rating for one content item. The vote is stored on the server
 * (so it can be reported on) and remembered locally so the UI shows the
 * user's own choice after a reload.
 */
const ContentRating: React.FC<Props> = ({ contentType, contentId, title }) => {
  const storageKey = `${KEY_PREFIX}:${contentType}:${contentId}`;
  const [mine, setMine] = useState<number>(0);
  const [average, setAverage] = useState<number>(0);
  const [votes, setVotes] = useState<number>(0);
  const [sending, setSending] = useState(false);
  const [thanks, setThanks] = useState(false);

  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(storageKey) || 0);
      if (saved >= 1 && saved <= 5) setMine(saved);
    } catch {
      /* ignore */
    }
  }, [storageKey]);

  useEffect(() => {
    let active = true;
    apiFetch('/api/content-rating/summary')
      .then((response) => response.json())
      .then((data) => {
        if (!active || !Array.isArray(data?.data)) return;
        const row = data.data.find(
          (item: { contentType: string; contentId: string }) =>
            item.contentType === contentType && item.contentId === contentId
        );
        if (row) {
          setAverage(row.average);
          setVotes(row.votes);
        }
      })
      .catch(() => {
        /* best-effort */
      });
    return () => {
      active = false;
    };
  }, [contentType, contentId]);

  const rate = async (value: number) => {
    if (sending) return;
    setSending(true);
    setMine(value);
    try {
      localStorage.setItem(storageKey, String(value));
    } catch {
      /* ignore */
    }
    try {
      const auth = (() => {
        try {
          return JSON.parse(localStorage.getItem('ketab_auth') || '{}');
        } catch {
          return {};
        }
      })();
      const response = await apiFetch('/api/content-rating', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nationalNumber: auth?.user?.nationalNumber || '',
          name: auth?.user?.name || '',
          contentType,
          contentId,
          rating: value,
        }),
      });
      const data = await response.json();
      if (data?.success) {
        setThanks(true);
        window.setTimeout(() => setThanks(false), 2500);
        const summary = await apiFetch('/api/content-rating/summary')
          .then((r) => r.json())
          .catch(() => null);
        const row = summary?.data?.find(
          (item: { contentType: string; contentId: string }) =>
            item.contentType === contentType && item.contentId === contentId
        );
        if (row) {
          setAverage(row.average);
          setVotes(row.votes);
        }
      }
    } catch {
      /* best-effort */
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col items-center gap-1 mb-4" dir="rtl">
      {title && <div className="text-[0.95em] text-[#5a2428] font-semibold">{title}</div>}
      <div className="flex items-center gap-1" role="group" aria-label="تقييم المحتوى">
        {[1, 2, 3, 4, 5].map((value) => {
          const active = value <= mine;
          return (
            <button
              key={value}
              type="button"
              disabled={sending}
              onClick={() => rate(value)}
              aria-label={`${value} من 5`}
              className={`text-[1.5em] leading-none transition-transform duration-150 hover:scale-110 ${
                active ? 'text-[#c9971f]' : 'text-[#d8cfcc]'
              } ${sending ? 'opacity-60' : ''}`}
            >
              ★
            </button>
          );
        })}
      </div>
      <div className="text-[0.78em] text-[#7a6a6d]">
        {thanks
          ? 'شكرًا لتقييمك'
          : votes > 0
          ? `متوسط التقييم ${average} من 5 (${votes} تقييم)`
          : 'كن أول من يقيّم هذا المحتوى'}
      </div>
    </div>
  );
};

export default ContentRating;
