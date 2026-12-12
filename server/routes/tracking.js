/**
 * Tracking router (ticket #10, ticket #14).
 *
 * Public POST /api/track-visit. Public GET /api/visit-count.
 *
 * Both endpoints go through the visits storage seam (ADR-0001): the
 * shared `store` passed in by the composer is the same instance the
 * other domain routers use, so writes from one route are visible to
 * reads from another (and to the boot sync on next process start).
 *
 * Ticket #14: `POST /api/track-visit` now extends to also update the
 * per-day aggregate for the visitor when `req.body` carries
 * `nationalNumber`, `name`, `school`, and a `date` (`YYYY-MM-DD`).
 * Anonymous page-loads (no nationalNumber in the body) still increment
 * `totalVisits` but skip the day-record step (legacy behaviour
 * preserved per ADR-0005: a separate ticket will introduce the
 * guest-user record path on first anonymous page-load).
 */
const express = require('express');
const {
  createVisitsAccess,
  incrementPageViews,
  incrementCourseActivity,
  setContentRating,
  incrementContentView,
  incrementContentDuration,
  CONTENT_TYPES,
  COURSE_IDS,
  asiaAmmanDate,
} = require('../storage/visitsAccess');
const { StrictRemoteWriteError } = require('../storage/remoteAdapter');

/**
 * Parse `req.query.strict === 'true'` once at the top of every mutating
 * route. Forwarded to the store seam so remote-write failures can be
 * surfaced as HTTP 502 (ticket #11). Default behavior is unchanged.
 */
function strictFromQuery(req) {
  return { strict: req.query.strict === 'true' };
}

function createTrackingRouter(store) {
  const router = express.Router();
  const visitsAccess = createVisitsAccess({ store });

   // POST /api/track-visit — increment total visits and (optionally)
   // the per-day pageViews counter for the named visitor.
  router.post('/api/track-visit', async (req, res, next) => {
    try {
      const body = req.body || {};
      // One indivisible read-modify-write: page loads arrive in bursts, and
      // two of them must not overwrite each other's increment.
      const { ok: trackedOk, value: trackedTotal } = await visitsAccess.mutateVisitsData(
        async (visitsData) => {
          visitsData.totalVisits += 1;

          // Ticket #14: extend the page-load endpoint to write the per-day
          // aggregate when the body identifies the visitor. Anonymous
          // page-loads (no nationalNumber in the body) skip the day-record
          // step — `totalVisits` is incremented either way.
          if (body.nationalNumber && body.date) {
            incrementPageViews(visitsData, {
              nationalNumber: body.nationalNumber,
              name: body.name || '',
              school: body.school || '',
              date: body.date,
              at: new Date().toISOString(),
            });
          }
          return visitsData.totalVisits;
        },
        strictFromQuery(req)
      );

      if (trackedOk) {
        console.log(`Visit tracked. Total visits: ${trackedTotal}`);
        res.json({ success: true, totalVisits: trackedTotal });
      } else {
        res.status(500).json({ success: false, error: 'Failed to save visit data' });
      }
    } catch (error) {
     if (error instanceof StrictRemoteWriteError) return next(error);
      console.error('Error tracking visit:', error);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });


  // POST /api/track-course — course time/usage heartbeat (public).
  // Body: { nationalNumber, name, school, course, seconds, open? }
  //
  // `open: true` means this heartbeat is the first one in the section, i.e.
  // the learner just entered the course. It increments the row's `logins`
  // counter, which is therefore "times the course was opened" (the field
  // keeps its historical name; sign-ins are no longer credited to a course).
  router.post('/api/track-course', async (req, res, next) => {
    try {
      const body = req.body || {};
      const course = String(body.course || '').toLowerCase();
      const seconds = Math.max(0, Math.min(120, Number(body.seconds) || 0));
      const legacyLogins = Math.max(0, Math.min(1, Number(body.logins) || 0));
      const opened = body.open === true ? 1 : 0;
      const opens = Math.min(1, legacyLogins + opened);

      if (!body.nationalNumber || !COURSE_IDS.includes(course) || (seconds <= 0 && opens <= 0)) {
        return res.status(400).json({ success: false, error: 'Invalid course activity payload' });
      }

      const now = new Date();
      const { ok: writeOk, value: record } = await visitsAccess.mutateVisitsData(
        async (visitsData) =>
          incrementCourseActivity(visitsData, {
            nationalNumber: body.nationalNumber,
            name: body.name || '',
            school: body.school || '',
            date: asiaAmmanDate(now),
            course,
            seconds,
            logins: opens,
            at: now.toISOString(),
          }),
        strictFromQuery(req)
      );

      if (!record) {
        return res.status(400).json({ success: false, error: 'Could not record course activity' });
      }
      if (writeOk) {
        return res.json({ success: true, record });
      }
      return res.status(500).json({ success: false, error: 'Failed to save course activity' });
    } catch (error) {
      if (error instanceof StrictRemoteWriteError) return next(error);
      console.error('Error tracking course activity:', error);
      return res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });



  // POST /api/track-content — count one view of a content item (public).
  // Body: { contentType: 'letter'|'number'|'awareness', contentId, nationalNumber?, name? }
  router.post('/api/track-content', async (req, res, next) => {
    try {
      const body = req.body || {};
      const now = new Date();
      const { ok: writeOk, value: record } = await visitsAccess.mutateVisitsData(
        async (visitsData) =>
          incrementContentView(visitsData, {
            contentType: String(body.contentType || '').toLowerCase(),
            contentId: String(body.contentId || '').trim(),
            date: asiaAmmanDate(now),
            nationalNumber: String(body.nationalNumber || '').trim(),
            name: body.name || '',
            at: now.toISOString(),
          }),
        strictFromQuery(req)
      );

      if (!record) {
        return res.status(400).json({
          success: false,
          error: 'Invalid content view payload (contentType and contentId are required)',
        });
      }
      if (writeOk) {
        return res.json({ success: true, views: record.views });
      }
      return res.status(500).json({ success: false, error: 'Failed to save the content view' });
    } catch (error) {
      if (error instanceof StrictRemoteWriteError) return next(error);
      console.error('Error tracking content view:', error);
      return res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });


  // POST /api/track-content-time — time spent on one content item (public).
  // Body: { contentType, contentId, seconds, nationalNumber?, name? }
  router.post('/api/track-content-time', async (req, res, next) => {
    try {
      const body = req.body || {};
      const seconds = Math.max(0, Math.min(120, Number(body.seconds) || 0));
      const now = new Date();
      const { ok: writeOk, value: record } = await visitsAccess.mutateVisitsData(
        async (visitsData) =>
          incrementContentDuration(visitsData, {
            contentType: String(body.contentType || '').toLowerCase(),
            contentId: String(body.contentId || '').trim(),
            date: asiaAmmanDate(now),
            nationalNumber: String(body.nationalNumber || '').trim(),
            name: body.name || '',
            seconds,
            at: now.toISOString(),
          }),
        strictFromQuery(req)
      );
      if (!record) {
        return res.status(400).json({ success: false, error: 'Invalid content time payload' });
      }
      if (writeOk) {
        return res.json({ success: true, seconds: record.seconds });
      }
      return res.status(500).json({ success: false, error: 'Failed to save the content time' });
    } catch (error) {
      if (error instanceof StrictRemoteWriteError) return next(error);
      console.error('Error tracking content time:', error);
      return res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // POST /api/content-rating — 1–5 star rating for one content item (public).
  // Body: { nationalNumber?, name?, contentType, contentId, rating }
  router.post('/api/content-rating', async (req, res, next) => {
    try {
      const body = req.body || {};
      const { ok: ratingOk, value: rating } = await visitsAccess.mutateVisitsData(
        async (visitsData) =>
          setContentRating(visitsData, {
            nationalNumber: String(body.nationalNumber || '').trim(),
            name: body.name || '',
            contentType: String(body.contentType || '').toLowerCase(),
            contentId: String(body.contentId || '').trim(),
            rating: body.rating,
            at: new Date().toISOString(),
          }),
        strictFromQuery(req)
      );

      if (!rating) {
        return res.status(400).json({
          success: false,
          error: 'Invalid rating payload (contentType, contentId and rating 1-5 are required)',
        });
      }
      if (!ratingOk) {
        return res.status(500).json({ success: false, error: 'Failed to save the rating' });
      }
      return res.json({ success: true, rating });
    } catch (error) {
      if (error instanceof StrictRemoteWriteError) return next(error);
      console.error('Error saving content rating:', error);
      return res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // GET /api/content-rating/summary — public averages per content item.
  router.get('/api/content-rating/summary', async (req, res) => {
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
        data: Array.from(summary.values()).map((row) => ({
          contentType: row.contentType,
          contentId: row.contentId,
          votes: row.votes,
          average: row.votes > 0 ? Math.round((row.total / row.votes) * 10) / 10 : 0,
        })),
      });
    } catch (error) {
      console.error('Error reading content ratings:', error);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // GET /api/visit-count — public read of the counter.
  router.get('/api/visit-count', async (req, res) => {
    try {
      const visitsData = await visitsAccess.readVisitsData();
      res.json({ totalVisits: visitsData.totalVisits });
    } catch (error) {
      console.error('Error getting visit count:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
}

module.exports = { createTrackingRouter };
