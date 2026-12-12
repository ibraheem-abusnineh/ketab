/**
 * Visits access seam — ticket #8, ticket #14.
 *
 * Thin async wrappers around `store.visits.read()` /
 * `store.visits.write(record)` that preserve the legacy
 * `readVisitsData()` / `writeVisitsData(visitsData)` contract shape.
 *
 * - readVisitsData()  → visitsData object ({totalVisits, loginHistory})
 * - writeVisitsData(v, opts?) → boolean (true = local success; remote is
 *                              best-effort and silent per ADR-0002)
 *     opts.strict (ticket #11): when true, the wrapper re-throws
 *     StrictRemoteWriteError on remote failure so the strict-mode
 *     middleware can convert it into HTTP 502. Default behavior
 *     (no opts) is unchanged.
 *
 * Factory style matches `server/storage/usersAccess.js`. Tests build
 * their own with a stub store; the legacy server file calls
 * `createVisitsAccess()` once at module scope and uses the returned
 * {readVisitsData, writeVisitsData} directly.
 *
 * Ticket #14 also adds the per-day aggregate helpers
 * (`findOrCreateDayRecord`, `incrementLoginCount`, `incrementPageViews`,
 * `asiaAmmanDate`) used by the login and page-load writers to maintain
 * `loginHistory` as the per-user, per-day aggregate per ADR-0004. The
 * storage seam signature is unchanged — `writeVisitsData` is shape-agnostic.
 *
 * ADR-0001 (storage seam), ADR-0002 (best-effort error policy), ADR-0004
 * (loginHistory grain).
 */

const path = require('path');
const { createStore } = require('./store');
const { mergeVisitsData } = require('./visitsMerge');
const { createLocalAdapter } = require('./localAdapter');
const { createRemoteAdapter } = require('./remoteAdapter');

/**
 * Default visits data (ticket #14).
 *
 * `loginHistory` is a per-user, per-day aggregate per ADR-0004. The
 * empty array is the empty day-record list — semantically unchanged
 * from the legacy shape, but the meaning of each element is now
 * `{ nationalNumber, name, school, date, loginCount, pageViews, lastSeenAt }`.
 */
const DEFAULT_VISITS_DATA = { totalVisits: 0, loginHistory: [], courseActivity: [], contentRatings: [], contentViews: [], contentDurations: [] };

/**
 * Asia/Amman calendar day for a given instant. Accepts a `Date`
 * instance, an ISO 8601 string, or `undefined` (default: now).
 * Returns `YYYY-MM-DD`. Pure function. Ticket #14.
 */
function asiaAmmanDate(instant) {
  const d = instant === undefined ? new Date() : new Date(instant);
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Amman' });
}

/**
 * Find or create the day-record for `(nationalNumber, date)`. Mutates
 * the `visitsData` array only when no matching record exists; returns
 * the existing record if found, or appends and returns a new one.
 *
 * `date` is a calendar day string in `YYYY-MM-DD` form (Asia/Amman
 * per ADR-0004). The caller is responsible for computing it from the
 * `lastSeenAt` instant — `asiaAmmanDate(lastSeenAt)` does the right thing.
 *
 * Ticket #14.
 */
function findOrCreateDayRecord(visitsData, partial) {
  const { nationalNumber, name, school, date } = partial || {};
  if (!visitsData || !Array.isArray(visitsData.loginHistory)) {
    visitsData.loginHistory = [];
  }
  const existing = visitsData.loginHistory.find(
    (r) => r && r.nationalNumber === nationalNumber && r.date === date
  );
  if (existing) return existing;
  const fresh = {
    nationalNumber,
    name: name || '',
    school: school || '',
    date,
    loginCount: 0,
    pageViews: 0,
    lastSeenAt: null,
  };
  visitsData.loginHistory.push(fresh);
  return fresh;
}

/**
 * Find-or-create the day-record for `(nationalNumber, date)` and
 * increment `loginCount`. Updates `lastSeenAt` to `at` (default: now).
 * Returns the day-record. Ticket #14.
 */
function incrementLoginCount(visitsData, partial) {
  const { nationalNumber, name, school, date, at } = partial || {};
  const record = findOrCreateDayRecord(visitsData, { nationalNumber, name, school, date });
  record.loginCount += 1;
  record.lastSeenAt = at || new Date().toISOString();
  return record;
}

/**
 * Find-or-create the day-record for `(nationalNumber, date)` and
 * increment `pageViews`. Updates `lastSeenAt` to `at` (default: now).
 * Returns the day-record. Ticket #14.
 */
function incrementPageViews(visitsData, partial) {
  const { nationalNumber, name, school, date, at } = partial || {};
  const record = findOrCreateDayRecord(visitsData, { nationalNumber, name, school, date });
  record.pageViews += 1;
  record.lastSeenAt = at || new Date().toISOString();
  return record;
}


/** Courses that can be tracked. */
const COURSE_IDS = ['arabic', 'english', 'math', 'awareness'];

/** Ensure `visitsData.courseActivity` exists (legacy files lack it). */
function ensureCourseActivity(visitsData) {
  if (!visitsData || typeof visitsData !== 'object') return [];
  if (!Array.isArray(visitsData.courseActivity)) visitsData.courseActivity = [];
  return visitsData.courseActivity;
}

/**
 * Find-or-create the course record for `(nationalNumber, date, course)`.
 * Mutates `visitsData` only when the record is missing.
 */
function findOrCreateCourseRecord(visitsData, partial) {
  const { nationalNumber, name, school, date, course, at } = partial || {};
  const records = ensureCourseActivity(visitsData);
  const existing = records.find(
    (r) => r && r.nationalNumber === nationalNumber && r.date === date && r.course === course
  );
  if (existing) return existing;
  const fresh = {
    nationalNumber,
    name: name || '',
    school: school || '',
    date,
    course,
    logins: 0,
    seconds: 0,
    lastSeenAt: at || new Date().toISOString(),
  };
  records.push(fresh);
  return fresh;
}

/**
 * Record course usage: `logins` (one per course open — the learner's first
 * heartbeat in the section) and `seconds` (heartbeat time). The field keeps
 * its historical name; sign-ins are no longer credited to a course.
 * Returns the record, or null when the input is invalid.
 */
function incrementCourseActivity(visitsData, partial) {
  const { nationalNumber, name, school, date, course, seconds, logins, at } = partial || {};
  if (!nationalNumber || !date || !COURSE_IDS.includes(course)) return null;
  const addSeconds = Number(seconds) || 0;
  const addLogins = Number(logins) || 0;
  if (addSeconds <= 0 && addLogins <= 0) return null;

  const record = findOrCreateCourseRecord(visitsData, {
    nationalNumber,
    name,
    school,
    date,
    course,
    at,
  });
  record.logins = (Number(record.logins) || 0) + addLogins;
  record.seconds = (Number(record.seconds) || 0) + addSeconds;
  if (name) record.name = name;
  if (school) record.school = school;
  record.lastSeenAt = at || new Date().toISOString();
  return record;
}


/** Content kinds that can be rated. */
const CONTENT_TYPES = ['letter', 'number', 'awareness'];

/**
 * Ensure `visitsData.contentRatings` exists (legacy files lack it).
 * One vote per (user, contentType, contentId) — re-rating overwrites.
 */
function ensureContentRatings(visitsData) {
  if (!visitsData || typeof visitsData !== 'object') return [];
  if (!Array.isArray(visitsData.contentRatings)) visitsData.contentRatings = [];
  return visitsData.contentRatings;
}

/**
 * Record one content rating (1–5). Re-rating the same content by the same
 * user replaces the previous value instead of stacking votes.
 */
function setContentRating(visitsData, partial) {
  const { nationalNumber, name, contentType, contentId, rating, at } = partial || {};
  const stars = Number(rating);
  if (!contentType || !CONTENT_TYPES.includes(contentType)) return null;
  if (!contentId) return null;
  if (!Number.isFinite(stars) || stars < 1 || stars > 5) return null;

  const votes = ensureContentRatings(visitsData);
  const voter = nationalNumber || 'anonymous';
  const existing = votes.find(
    (vote) =>
      vote && vote.voter === voter && vote.contentType === contentType && vote.contentId === contentId
  );
  if (existing) {
    existing.rating = Math.round(stars);
    existing.at = at || new Date().toISOString();
    if (name) existing.name = name;
    return existing;
  }
  const fresh = {
    voter,
    nationalNumber: nationalNumber || '',
    name: name || '',
    contentType,
    contentId,
    rating: Math.round(stars),
    at: at || new Date().toISOString(),
  };
  votes.push(fresh);
  return fresh;
}


/** Ensure `visitsData.contentViews` exists (legacy files lack it). */
function ensureContentViews(visitsData) {
  if (!visitsData || typeof visitsData !== 'object') return [];
  if (!Array.isArray(visitsData.contentViews)) visitsData.contentViews = [];
  return visitsData.contentViews;
}

/**
 * Count one view of a content item, aggregated per (day, type, id).
 * `nationalNumber` is kept so views can be attributed to a user.
 */
function incrementContentView(visitsData, partial) {
  const { contentType, contentId, date, nationalNumber, name, at } = partial || {};
  if (!contentType || !CONTENT_TYPES.includes(contentType)) return null;
  if (!contentId || !date) return null;

  const views = ensureContentViews(visitsData);
  const existing = views.find(
    (row) => row && row.contentType === contentType && row.contentId === contentId && row.date === date
  );
  const voter = String(nationalNumber || '').trim() || 'anonymous';
  if (existing) {
    existing.views = (Number(existing.views) || 0) + 1;
    existing.lastSeenAt = at || new Date().toISOString();
    if (!Array.isArray(existing.viewers)) existing.viewers = [];
    // Only a named identity is a distinct viewer. Anonymous hits must not
    // overwrite the real viewer list, which would make the per-user
    // breakdown claim more unique users than actually exist.
    if (voter !== 'anonymous') existing.viewers = Array.from(new Set([...existing.viewers, voter]));
    else existing.anonymousViews = (Number(existing.anonymousViews) || 0) + 1;
    if (name) existing.name = name;
    return existing;
  }
  const fresh = {
    contentType,
    contentId,
    date,
    views: 1,
    viewers: voter === 'anonymous' ? [] : [voter],
    anonymousViews: voter === 'anonymous' ? 1 : 0,
    name: name || '',
    lastSeenAt: at || new Date().toISOString(),
  };
  views.push(fresh);
  return fresh;
}


/** Ensure `visitsData.contentDurations` exists (legacy files lack it). */
function ensureContentDurations(visitsData) {
  if (!visitsData || typeof visitsData !== 'object') return [];
  if (!Array.isArray(visitsData.contentDurations)) visitsData.contentDurations = [];
  return visitsData.contentDurations;
}

/**
 * Accumulate time spent on one content item, per (user, day, type, id).
 * `seconds` is capped by the caller (heartbeat payload).
 */
function incrementContentDuration(visitsData, partial) {
  const { contentType, contentId, date, nationalNumber, name, seconds, at } = partial || {};
  if (!contentType || !CONTENT_TYPES.includes(contentType)) return null;
  if (!contentId || !date) return null;
  const add = Math.round(Number(seconds) || 0);
  if (add <= 0) return null;

  const rows = ensureContentDurations(visitsData);
  const voter = nationalNumber || 'anonymous';
  const existing = rows.find(
    (row) =>
      row &&
      row.contentType === contentType &&
      row.contentId === contentId &&
      row.date === date &&
      row.voter === voter
  );
  if (existing) {
    existing.seconds = (Number(existing.seconds) || 0) + add;
    existing.lastSeenAt = at || new Date().toISOString();
    if (name) existing.name = name;
    return existing;
  }
  const fresh = {
    voter,
    nationalNumber: nationalNumber || '',
    name: name || '',
    contentType,
    contentId,
    date,
    seconds: add,
    lastSeenAt: at || new Date().toISOString(),
  };
  rows.push(fresh);
  return fresh;
}

function defaultStore() {
  const baseDir = path.join(__dirname, '..', 'data');
  const local = createLocalAdapter({ baseDir });
  const remote = createRemoteAdapter();
  return createStore({ local, remote });
}


function createVisitsAccess({ store: providedStore, storeFactory = defaultStore, defaultValue = DEFAULT_VISITS_DATA } = {}) {
  if (!providedStore && !storeFactory) {
    throw new Error('createVisitsAccess requires either store or storeFactory');
  }
  let store = providedStore || null;
  // One mutation at a time per access object. Node handles requests
  // concurrently, so two logins arriving together would otherwise both read
  // the same file, each increment, and each write — losing one increment.
  let queue = Promise.resolve();

  function getStore() {
    if (!store) store = storeFactory();
    return store;
  }

  /** Run a read-modify-write as one indivisible step. */
  function serialize(task) {
    const run = queue.then(task, task);
    // Keep the chain alive even when a task rejects.
    queue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  return {
    /**
     * Read, mutate and write the visits store as one indivisible step.
     *
     * Returns `{ ok, value }`: `ok` is false when the write failed, `value`
     * is whatever the mutator returned. Concurrent callers are serialised,
     * so two logins arriving together cannot overwrite each other.
     */
    async mutateVisitsData(mutator, opts = {}) {
      return serialize(async () => {
        const data = await this.readVisitsData();
        const value = await mutator(data);
        const written = await this.writeVisitsData(data, opts);
        return { ok: Boolean(written), value };
      });
    },

    async readVisitsData() {
      const data = await getStore().visits.read();
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        return data;
      }
      // Copy the default's array too: spreading `defaultValue` only shallow-
      // copies, so `loginHistory` would be shared across every caller that
      // falls back to the default and any push() would leak into the other
      // callers (observable in tests and before the visits file exists).
      return {
        ...defaultValue,
        loginHistory: Array.isArray(defaultValue.loginHistory)
          ? [...defaultValue.loginHistory]
          : [],
      };
    },

    async writeVisitsData(visitsData, opts = {}) {
      // Merge with what is stored so a counter can never go down, and so a
      // concurrent write cannot silently drop another login's increment.
      const stored = await getStore().visits.read();
      const toWrite = opts.resetVisits ? visitsData : mergeVisitsData(stored, visitsData);
      const result = await getStore().visits.write(toWrite, opts);
      if (!result || !result.ok) {
        if (result && result.error) {
          console.error('Visits store write failed:', result.error);
        }
        return false;
      }
      if (result.error) {
        // Remote write failed but local succeeded — log it, return true
        // (best-effort per ADR-0002; matches legacy behavior).
        console.error('GitHub write error (visits):', result.error);
      }
      return true;
    },
  };
}

module.exports = {
  COURSE_IDS,
  CONTENT_TYPES,
  incrementContentView,
  incrementContentDuration,
  ensureContentDurations,
  ensureContentViews,
  CONTENT_TYPES,
  setContentRating,
  ensureContentRatings,
  incrementCourseActivity,
  ensureCourseActivity,
  createVisitsAccess,
  DEFAULT_VISITS_DATA,
  findOrCreateDayRecord,
  incrementLoginCount,
  incrementPageViews,
  asiaAmmanDate,
};
