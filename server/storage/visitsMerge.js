/**
 * Merging for the visits store.
 *
 * Every mutation of the visits store is a read-modify-write, and the store
 * is dual-written to a remote copy that is pulled back at boot. Without a
 * merge, a stale snapshot — from a failed remote write, or from a second
 * instance booting at the same time — overwrites newer data and the
 * "how many people entered" figure goes *down*.
 *
 * Kept in its own module so the boot sync can use it without importing
 * visitsAccess (which imports the store).
 */
/**
 * Merge a freshly-built visits payload with what is already stored, so a
 * write can never lower a counter.
 *
 * Every mutation here is read-modify-write. When two logins land at the
 * same moment — or when the remote store hands back a snapshot taken
 * before another write landed — the later write would overwrite the
 * earlier one and the "how many people entered" figure would go
 * *down*. Merging keeps every counter monotonic:
 *
 *   - `totalVisits` takes the larger of the two.
 *   - a day-record's `loginCount` takes the larger of the two.
 *   - content views/durations/ratings are unioned per key, taking the
 *     larger count.
 *
 * `resetVisits` opts out: the danger-zone reset must be able to zero
 * everything.
 */
function mergeVisitsData(stored, next) {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return next;
  if (!next || typeof next !== 'object' || Array.isArray(next)) return next;

  const merged = { ...next };

  if (stored.totalVisits !== undefined || next.totalVisits !== undefined) {
    const storedTotal = Number(stored.totalVisits) || 0;
    const nextTotal = Number(next.totalVisits) || 0;
    merged.totalVisits = Math.max(storedTotal, nextTotal);
  }

  // A key the caller did not mention is carried over untouched — writing the
  // whole entity must not erase a collection the caller never spoke about.
  ['loginHistory', 'contentViews', 'contentDurations', 'contentRatings'].forEach((key) => {
    if (next[key] === undefined && stored[key] !== undefined) {
      merged[key] = stored[key];
    }
  });

  // loginHistory: one record per (nationalNumber, date)
  const byKey = new Map();
  // A record is keyed by (nationalNumber, date). One without a date cannot
  // be matched, so it is kept as it is rather than dropped.
  const keyFor = (record, index) =>
    record && record.nationalNumber && record.date
      ? `${record.nationalNumber}|${record.date}`
      : `unkeyed|${index}|${record && record.nationalNumber ? record.nationalNumber : ''}`;

  (Array.isArray(stored.loginHistory) ? stored.loginHistory : []).forEach((record, index) => {
    if (!record) return;
    byKey.set(keyFor(record, index), { ...record });
  });
  (Array.isArray(next.loginHistory) ? next.loginHistory : []).forEach((record, index) => {
    if (!record) return;
    const key = keyFor(record, index);
    const existing = byKey.get(key);
    if (!existing || !record.nationalNumber || !record.date) {
      byKey.set(key, { ...record });
      return;
    }
    byKey.set(key, {
      ...existing,
      ...record,
      loginCount: Math.max(Number(existing.loginCount) || 0, Number(record.loginCount) || 0),
      pageViews: Math.max(Number(existing.pageViews) || 0, Number(record.pageViews) || 0),
      lastSeenAt:
        existing.lastSeenAt && record.lastSeenAt
          ? existing.lastSeenAt > record.lastSeenAt
            ? existing.lastSeenAt
            : record.lastSeenAt
          : record.lastSeenAt || existing.lastSeenAt || null,
    });
  });
  if (stored.loginHistory !== undefined || next.loginHistory !== undefined) {
    merged.loginHistory = Array.from(byKey.values());
  }

  // contentViews: per (type, id, day)
  if (stored.contentViews !== undefined || next.contentViews !== undefined) {
    merged.contentViews = mergeCountedRows(
      stored.contentViews,
      next.contentViews,
      (row) => `${row.contentType}|${row.contentId}|${row.date}`,
      ['views']
    );
  }
  // contentDurations: per (type, id, day, voter)
  if (stored.contentDurations !== undefined || next.contentDurations !== undefined) {
    merged.contentDurations = mergeCountedRows(
      stored.contentDurations,
      next.contentDurations,
      (row) => `${row.contentType}|${row.contentId}|${row.date}|${row.voter || row.nationalNumber || ''}`,
      ['seconds']
    );
  }
  // contentRatings: one vote per (type, id, voter) — keep the newer rating
  if (stored.contentRatings !== undefined || next.contentRatings !== undefined) {
    merged.contentRatings = mergeCountedRows(
      stored.contentRatings,
      next.contentRatings,
      (row) => `${row.contentType}|${row.contentId}|${row.nationalNumber || ''}`,
      []
    );
  }

  return merged;
}

/**
 * Union two arrays of rows by a key, keeping the larger counted field and
 * the newer timestamp. Rows only in one side are kept as they are.
 */
function mergeCountedRows(storedRows, nextRows, keyOf, countedFields) {
  const stored = Array.isArray(storedRows) ? storedRows : [];
  const next = Array.isArray(nextRows) ? nextRows : [];
  if (stored.length === 0) return next;
  if (next.length === 0) return stored;

  const byKey = new Map();
  stored.forEach((row) => {
    if (row) byKey.set(keyOf(row), { ...row });
  });
  next.forEach((row) => {
    if (!row) return;
    const key = keyOf(row);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { ...row });
      return;
    }
    const merged = { ...existing, ...row };
    countedFields.forEach((field) => {
      merged[field] = Math.max(Number(existing[field]) || 0, Number(row[field]) || 0);
    });
    if (existing.lastSeenAt && row.lastSeenAt) {
      merged.lastSeenAt = existing.lastSeenAt > row.lastSeenAt ? existing.lastSeenAt : row.lastSeenAt;
    }
    if (existing.at && row.at) {
      merged.at = existing.at > row.at ? existing.at : row.at;
    }
    byKey.set(key, merged);
  });
  return Array.from(byKey.values());
}

module.exports = { mergeVisitsData, mergeCountedRows };
