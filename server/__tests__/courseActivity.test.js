/**
 * Tests for POST /api/track-course (course heartbeat).
 *
 * The heartbeat reports time in a section, and `open` marks the first
 * heartbeat in that section — one «فتح مقرر». The stored counter keeps its
 * historical name `logins`; the read side calls it `opens`.
 */
const express = require('express');
const { createTrackingRouter } = require('../routes/tracking');
const { startApp, request, makeStubStore } = require('./__httpHelper');

function mount(store) {
  const app = express();
  app.use(express.json());
  app.use(createTrackingRouter(store));
  return app;
}

async function courseRows(store) {
  const visits = await store.visits.read();
  return visits.courseActivity || [];
}

describe('POST /api/track-course', () => {
  let ctx;
  afterEach(() => {
    if (ctx && ctx.server) ctx.server.close();
    ctx = null;
  });

  test('records seconds and one open for the first heartbeat in a section', async () => {
    const store = makeStubStore();
    ctx = await startApp(mount(store));

    const res = await request(ctx.baseUrl, 'POST', '/api/track-course', {
      nationalNumber: '1',
      name: 'سارة',
      school: 'مدرسة',
      course: 'math',
      seconds: 30,
      open: true,
    });

    expect(res.status).toBe(200);
    const rows = await courseRows(store);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ course: 'math', logins: 1, seconds: 30 });
  });

  test('does not count another open while the learner stays in the section', async () => {
    const store = makeStubStore();
    ctx = await startApp(mount(store));

    const body = { nationalNumber: '1', course: 'math', seconds: 30 };
    await request(ctx.baseUrl, 'POST', '/api/track-course', { ...body, open: true });
    await request(ctx.baseUrl, 'POST', '/api/track-course', { ...body, open: false });
    await request(ctx.baseUrl, 'POST', '/api/track-course', { ...body, open: false });

    const rows = await courseRows(store);
    expect(rows).toHaveLength(1);
    expect(rows[0].logins).toBe(1);
    expect(rows[0].seconds).toBe(90);
  });

  test('counts a second open after the learner leaves and comes back', async () => {
    const store = makeStubStore();
    ctx = await startApp(mount(store));

    const body = { nationalNumber: '1', course: 'awareness', seconds: 30 };
    await request(ctx.baseUrl, 'POST', '/api/track-course', { ...body, open: true });
    await request(ctx.baseUrl, 'POST', '/api/track-course', { ...body, open: true });

    const rows = await courseRows(store);
    expect(rows[0].logins).toBe(2);
    expect(rows[0].seconds).toBe(60);
  });

  test('accepts an open with no elapsed time', async () => {
    const store = makeStubStore();
    ctx = await startApp(mount(store));

    const res = await request(ctx.baseUrl, 'POST', '/api/track-course', {
      nationalNumber: '1',
      course: 'english',
      seconds: 0,
      open: true,
    });

    expect(res.status).toBe(200);
    expect((await courseRows(store))[0]).toMatchObject({ course: 'english', logins: 1, seconds: 0 });
  });

  test('still accepts the legacy logins flag', async () => {
    const store = makeStubStore();
    ctx = await startApp(mount(store));

    await request(ctx.baseUrl, 'POST', '/api/track-course', {
      nationalNumber: '1',
      course: 'arabic',
      seconds: 12,
      logins: 1,
    });

    expect((await courseRows(store))[0].logins).toBe(1);
  });

  test('rejects a payload with no time and no open', async () => {
    const store = makeStubStore();
    ctx = await startApp(mount(store));

    const res = await request(ctx.baseUrl, 'POST', '/api/track-course', {
      nationalNumber: '1',
      course: 'math',
      seconds: 0,
      open: false,
    });

    expect(res.status).toBe(400);
    expect(await courseRows(store)).toEqual([]);
  });

  test('rejects an unknown course', async () => {
    const store = makeStubStore();
    ctx = await startApp(mount(store));

    const res = await request(ctx.baseUrl, 'POST', '/api/track-course', {
      nationalNumber: '1',
      course: 'science',
      seconds: 30,
      open: true,
    });

    expect(res.status).toBe(400);
  });
});
