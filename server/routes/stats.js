/**
 * Stats router (ticket #10, ticket #14).
 *
 * Four admin-gated routes:
 *   GET /api/stats/by-school
 *   GET /api/stats/by-time
 *   GET /api/stats/user-history
 *   GET /api/stats/visits
 *
 * Uses the aggregator service (server/services/aggregator.js) for the
 * pure math; this router just pulls loginHistory from the visits store
 * and forwards query params (startDate / endDate) to the aggregator.
 *
 * Ticket #14: `loginHistory` is the per-day aggregate. The aggregator
 * is rewritten against that shape (decision 4: visitCount = sum(loginCount)
 * per school; pageViews is exposed as a separate field). `/api/stats/visits`
 * synthesises per-event records from day-records (decision 2: one
 * synthetic event per `loginCount` per day, timestamped at `lastSeenAt`)
 * so the response body shape is preserved — "old readers continue to
 * read what they read".
 */
const express = require('express');
const { requireAdmin } = require('../middleware/auth');
const { createVisitsAccess } = require('../storage/visitsAccess');
const aggregator = require('../services/aggregator');

/**
 * Project a day-record into `loginCount` synthetic per-event records.
 * Each synthetic event inherits the day-record's user identity and the
 * `lastSeenAt` timestamp. This preserves the response shape of
 * `/api/stats/visits` (decision 2).
 *
 * Ticket #14.
 */
function dayRecordToEvents(record) {
  if (!record || !record.nationalNumber) return [];
  const count = Number(record.loginCount) || 0;
  if (count <= 0) return [];
  const events = [];
  for (let i = 0; i < count; i++) {
    events.push({
      timestamp: record.lastSeenAt || null,
      // The authoritative calendar day (Asia/Amman, ADR-0004). Clients that
      // bucket events by day must use this, not the UTC date of the
      // timestamp — a login at 01:00 Amman is the previous day in UTC.
      date: record.date || '',
      nationalNumber: record.nationalNumber,
      name: record.name || '',
      school: record.school || '',
    });
  }
  return events;
}

function createStatsRouter(store) {
  const router = express.Router();
  const visitsAccess = createVisitsAccess({ store });

  router.get('/api/stats/by-school', requireAdmin, async (req, res) => {
    try {
      const visitsData = await visitsAccess.readVisitsData();
      const loginHistory = visitsData.loginHistory || [];
      const data = aggregator.bySchool(loginHistory, req.query);
      res.json({ success: true, data });
    } catch (error) {
      console.error('Error getting school stats:', error);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  router.get('/api/stats/by-time', requireAdmin, async (req, res) => {
    try {
      const visitsData = await visitsAccess.readVisitsData();
      const loginHistory = visitsData.loginHistory || [];
      const data = aggregator.byTime(loginHistory, req.query);
      res.json({ success: true, data });
    } catch (error) {
      console.error('Error getting time stats:', error);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  router.get('/api/stats/user-history', requireAdmin, async (req, res) => {
    try {
      const visitsData = await visitsAccess.readVisitsData();
      const loginHistory = visitsData.loginHistory || [];
      const data = aggregator.userHistory(loginHistory, req.query);
      res.json({ success: true, data });
    } catch (error) {
      console.error('Error getting user history:', error);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });




  /**
   * GET /api/stats/content-views
   * Aggregated content views: per item (views, unique viewers) and per type,
   * with optional ?startDate=&endDate=. Includes items with zero views when
   * `?catalog=1` is passed with a JSON list of { contentType, contentId }.
   */
  router.get('/api/stats/content-views', requireAdmin, async (req, res) => {
    try {
      const visitsData = await visitsAccess.readVisitsData();
      const rows = Array.isArray(visitsData.contentViews) ? visitsData.contentViews : [];
      const durations = Array.isArray(visitsData.contentDurations) ? visitsData.contentDurations : [];
      const ratings = Array.isArray(visitsData.contentRatings) ? visitsData.contentRatings : [];
      const { startDate, endDate } = req.query;
      const inRange = (day) => (!startDate || day >= startDate) && (!endDate || day <= endDate);

      // seconds + raters per item, and a per-user breakdown for the drill-down
      const secondsByItem = new Map();
      const usersByItem = new Map();
      const pushUser = (key, nationalNumber, name) => {
        if (!nationalNumber && !name) return;
        const list = usersByItem.get(key) || [];
        let entry = list.find((u) => u.nationalNumber === nationalNumber);
        if (!entry) {
          entry = { nationalNumber: nationalNumber || '', name: name || '', views: 0, seconds: 0 };
          list.push(entry);
        }
        if (name) entry.name = name;
        usersByItem.set(key, list);
        return entry;
      };

      durations.forEach((row) => {
        if (!row || !row.contentType || !row.contentId) return;
        if (!inRange(row.date)) return;
        const key = `${row.contentType}|${row.contentId}`;
        secondsByItem.set(key, (secondsByItem.get(key) || 0) + (Number(row.seconds) || 0));
        const entry = pushUser(key, row.nationalNumber || row.voter || '', row.name || '');
        if (entry) entry.seconds += Number(row.seconds) || 0;
      });
      const ratersByItem = new Map();
      ratings.forEach((row) => {
        if (!row || !row.contentType || !row.contentId) return;
        const key = `${row.contentType}|${row.contentId}`;
        const list = ratersByItem.get(key) || [];
        list.push({
          name: row.name || row.nationalNumber || 'مجهول',
          nationalNumber: row.nationalNumber || '',
          rating: Number(row.rating) || 0,
          at: row.at || null,
        });
        ratersByItem.set(key, list);
      });

      const byItem = new Map();
      const byType = new Map();

      rows.forEach((row) => {
        if (!row || !row.contentType || !row.contentId) return;
        if (!inRange(row.date)) return;
        const key = `${row.contentType}|${row.contentId}`;
        const item =
          byItem.get(key) ||
          { contentType: row.contentType, contentId: row.contentId, views: 0, viewers: new Set() };
        const rowViews = Number(row.views) || 0;
        item.views += rowViews;
        (row.viewers || []).forEach((viewer) => item.viewers.add(viewer));
        // Credit the actual view count to the people who made them. The
        // viewers array only holds distinct identities, so adding 1 per entry
        // made the drill-down disagree with the headline (8 views shown, 2
        // accounted for).
        //
        // `rowViews` already includes the unidentified hits, so the named
        // share is the remainder — otherwise anonymous views get counted
        // twice and the parts add up to more than the whole.
        // Rows written before anonymous hits were tracked separately still
        // list 'anonymous' among the viewers, which would credit it a share
        // of the named viewers' visits.
        const viewers = (row.viewers || []).filter((viewer) => viewer !== 'anonymous');
        const anonViews = Math.min(Number(row.anonymousViews) || 0, rowViews);
        const namedViews = Math.max(0, rowViews - anonViews);

        if (viewers.length > 0 && namedViews > 0) {
          const perViewer = namedViews / viewers.length;
          viewers.forEach((viewer) => {
            const entry = pushUser(key, viewer, '');
            if (entry) entry.views += perViewer;
          });
        } else if (viewers.length === 0 && namedViews > 0) {
          const entry = pushUser(key, 'anonymous', '');
          if (entry) entry.views += namedViews;
        }
        if (anonViews > 0) {
          const anon = pushUser(key, 'anonymous', '');
          if (anon) anon.views += anonViews;
        }
        byItem.set(key, item);

        const type =
          byType.get(row.contentType) || { contentType: row.contentType, views: 0, viewers: new Set() };
        type.views += Number(row.views) || 0;
        (row.viewers || []).forEach((viewer) => type.viewers.add(viewer));
        byType.set(row.contentType, type);
      });

      res.json({
        success: true,
        data: {
          items: Array.from(byItem.values())
            .map((item) => {
              const key = `${item.contentType}|${item.contentId}`;
              const raters = ratersByItem.get(key) || [];
              return {
                contentType: item.contentType,
                contentId: item.contentId,
                views: item.views,
                viewers: item.viewers.size,
                seconds: secondsByItem.get(key) || 0,
                averageRating:
                  raters.length > 0
                    ? Math.round((raters.reduce((sum, r) => sum + r.rating, 0) / raters.length) * 10) / 10
                    : 0,
                ratingsCount: raters.length,
                raters,
                users: (usersByItem.get(key) || [])
                  .map((row) => ({ ...row, views: Math.round(row.views * 10) / 10 }))
                  .sort((a, b) => b.seconds - a.seconds || b.views - a.views),
              };
            })
            .sort((a, b) => b.views - a.views),
          types: Array.from(byType.values())
            .map((type) => ({
              contentType: type.contentType,
              views: type.views,
              viewers: type.viewers.size,
            }))
            .sort((a, b) => b.views - a.views),
        },
      });
    } catch (error) {
      console.error('Error reading content views:', error);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  /** GET /api/stats/content-ratings — per content item averages (admin). */
  router.get('/api/stats/content-ratings', requireAdmin, async (req, res) => {
    try {
      const visitsData = await visitsAccess.readVisitsData();
      const votes = Array.isArray(visitsData.contentRatings) ? visitsData.contentRatings : [];
      const summary = new Map();
      votes.forEach((vote) => {
        if (!vote || !vote.contentType || !vote.contentId) return;
        const key = `${vote.contentType}|${vote.contentId}`;
        const row =
          summary.get(key) ||
          { contentType: vote.contentType, contentId: vote.contentId, votes: 0, total: 0 };
        row.votes += 1;
        row.total += Number(vote.rating) || 0;
        summary.set(key, row);
      });
      res.json({
        success: true,
        data: Array.from(summary.values())
          .map((row) => ({
            contentType: row.contentType,
            contentId: row.contentId,
            votes: row.votes,
            average: row.votes > 0 ? Math.round((row.total / row.votes) * 10) / 10 : 0,
          }))
          .sort((a, b) => b.average - a.average || b.votes - a.votes),
      });
    } catch (error) {
      console.error('Error reading content ratings:', error);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  /**
   * GET /api/stats/course-activity
   * Aggregates the per-(user, day, course) courseActivity records:
   *   courses: [{ course, opens, seconds, users }]
   *   rows:    [{ nationalNumber, name, school, course, opens, seconds, lastSeenAt }]
   * `opens` is the stored `logins` counter: a course entry (first heartbeat in
   * the section). Sign-ins are no longer credited to a course.
   * Optional ?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD.
   */
  router.get('/api/stats/course-activity', requireAdmin, async (req, res) => {
    try {
      const visitsData = await visitsAccess.readVisitsData();
      const records = Array.isArray(visitsData.courseActivity) ? visitsData.courseActivity : [];
      const { startDate, endDate } = req.query;
      const inRange = (day) =>
        (!startDate || day >= startDate) && (!endDate || day <= endDate);

      const byCourse = new Map();
      const byUserCourse = new Map();

      records.forEach((record) => {
        if (!record || !record.course || !record.nationalNumber) return;
        if (!inRange(record.date)) return;

        const course = byCourse.get(record.course) || {
          course: record.course,
          opens: 0,
          seconds: 0,
          users: new Set(),
        };
        course.opens += Number(record.logins) || 0;
        course.seconds += Number(record.seconds) || 0;
        course.users.add(record.nationalNumber);
        byCourse.set(record.course, course);

        const key = `${record.nationalNumber}|${record.course}`;
        const row = byUserCourse.get(key) || {
          nationalNumber: record.nationalNumber,
          name: record.name || '',
          school: record.school || '',
          course: record.course,
          opens: 0,
          seconds: 0,
          lastSeenAt: null,
        };
        row.opens += Number(record.logins) || 0;
        row.seconds += Number(record.seconds) || 0;
        if (record.lastSeenAt && (!row.lastSeenAt || record.lastSeenAt > row.lastSeenAt)) {
          row.lastSeenAt = record.lastSeenAt;
        }
        if (record.name) row.name = record.name;
        if (record.school) row.school = record.school;
        byUserCourse.set(key, row);
      });

      res.json({
        success: true,
        data: {
          courses: Array.from(byCourse.values())
            .map((course) => ({ ...course, users: course.users.size }))
            .sort((a, b) => b.seconds - a.seconds),
          rows: Array.from(byUserCourse.values()).sort(
            (a, b) => b.seconds - a.seconds || b.opens - a.opens
          ),
        },
      });
    } catch (error) {
      console.error('Error reading course activity:', error);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  router.get('/api/stats/visits', requireAdmin, async (req, res) => {
    try {
      const visitsData = await visitsAccess.readVisitsData();
      const loginHistory = visitsData.loginHistory || [];
      // Date filter on the day-record `date` field.
      const filtered = aggregator.filterByDateRange(
        loginHistory,
        req.query.startDate,
        req.query.endDate
      );
      // Synthesise per-event records from day-records (ticket #14
      // decision 2): one synthetic event per `loginCount` per day,
      // timestamped at `lastSeenAt`. This preserves the response
      // body shape from the legacy per-event storage.
      const visits = filtered.flatMap(dayRecordToEvents);
      res.json({ success: true, count: visits.length, visits });
    } catch (error) {
      console.error('Error getting visits:', error);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  return router;
}

module.exports = { createStatsRouter };
