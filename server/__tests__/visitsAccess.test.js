/**
 * visitsAccess seam tests — ticket #8.
 *
 * Verifies:
 *   - readVisitsData() / writeVisitsData() call the store seam
 *     (store.visits.read() / store.visits.write()), satisfying the
 *     "every visits read/write goes through `store.visits.*`" criterion.
 *   - The legacy return shape is preserved:
 *       read → visitsData object {totalVisits, loginHistory} (default
 *               when missing)
 *       write → true on local success, false on local failure.
 *   - Local-failed writes return false; remote-failed writes still return
 *     true (best-effort per ADR-0002 — legacy semantics).
 *   - The default store construction wires the real local adapter against
 *     a temp directory (so we never read the live visits.json).
 *
 * Two test styles (mirroring usersAccess.test.js):
 *   1. Stubbed store via { store } dependency — pure unit tests.
 *   2. Real store + temp local adapter via { storeFactory } dependency —
 *      round-trip and "real adapter" integration tests.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

const { createStore } = require('../storage/store');
const { createLocalAdapter } = require('../storage/localAdapter');
const { createVisitsAccess, DEFAULT_VISITS_DATA } = require('../storage/visitsAccess');
const { mergeVisitsData } = require('../storage/visitsMerge');

function makeStubStore() {
  return {
    users: { read: jest.fn(), write: jest.fn() },
    visits: {
      read: jest.fn(async () => ({ totalVisits: 0, loginHistory: [] })),
      write: jest.fn(async () => ({ ok: true, source: 'local' })),
    },
    notifications: { read: jest.fn(), write: jest.fn() },
    courses: { read: jest.fn(), write: jest.fn() },
    admin: { read: jest.fn(), write: jest.fn() },
  };
}

describe('createVisitsAccess — stubbed store', () => {
  test('readVisitsData() calls store.visits.read() and returns its data', async () => {
    const stub = makeStubStore();
    stub.visits.read.mockResolvedValueOnce({ totalVisits: 7, loginHistory: [{ nationalNumber: 'A' }] });
    const { readVisitsData } = createVisitsAccess({ store: stub });

    const out = await readVisitsData();

    expect(stub.visits.read).toHaveBeenCalledTimes(1);
    expect(out).toEqual({ totalVisits: 7, loginHistory: [{ nationalNumber: 'A' }] });
  });

  test('readVisitsData() returns the default when the store returns null (legacy default)', async () => {
    const stub = makeStubStore();
    stub.visits.read.mockResolvedValueOnce(null);
    const { readVisitsData } = createVisitsAccess({ store: stub });

    const out = await readVisitsData();

    expect(out).toEqual(DEFAULT_VISITS_DATA);
  });

  test('readVisitsData() returns the default when the store returns a non-object (corrupt file)', async () => {
    const stub = makeStubStore();
    stub.visits.read.mockResolvedValueOnce('garbage');
    const { readVisitsData } = createVisitsAccess({ store: stub });

    const out = await readVisitsData();

    expect(out).toEqual(DEFAULT_VISITS_DATA);
  });

  test('writeVisitsData(record) calls store.visits.write() with the record', async () => {
    const stub = makeStubStore();
    const record = { totalVisits: 5, loginHistory: [{ nationalNumber: 'B' }] };
    const { writeVisitsData } = createVisitsAccess({ store: stub });

    const ok = await writeVisitsData(record);

    expect(stub.visits.write).toHaveBeenCalledTimes(1);
    expect(stub.visits.write).toHaveBeenCalledWith(record, {});
    expect(ok).toBe(true);
  });

  test('writeVisitsData() returns false when the local write fails', async () => {
    const stub = makeStubStore();
    stub.visits.write.mockResolvedValueOnce({ ok: false, source: 'none', error: new Error('disk full') });
    const { writeVisitsData } = createVisitsAccess({ store: stub });

    const ok = await writeVisitsData({ totalVisits: 1, loginHistory: [] });

    expect(ok).toBe(false);
  });

  test('writeVisitsData() returns true when the local write succeeds but the remote write fails (best-effort)', async () => {
    const stub = makeStubStore();
    stub.visits.write.mockResolvedValueOnce({
      ok: true,
      source: 'local',
      error: new Error('GH 500'),
    });
    const { writeVisitsData } = createVisitsAccess({ store: stub });

    const ok = await writeVisitsData({ totalVisits: 1, loginHistory: [] });

    expect(ok).toBe(true);
  });

  test('writeVisitsData(record, {strict: true}) forwards {strict: true} to the store', async () => {
    const stub = makeStubStore();
    const { writeVisitsData } = createVisitsAccess({ store: stub });
    await writeVisitsData({ totalVisits: 1 }, { strict: true });
    // The write is a merge: counters never go down, and a collection the
    // caller did not mention is carried over rather than erased.
    expect(stub.visits.write).toHaveBeenCalledWith(
      { totalVisits: 1, loginHistory: [] },
      { strict: true }
    );
  });

  test('writeVisitsData(record, {strict: true}) re-throws StrictRemoteWriteError', async () => {
    const stub = makeStubStore();
    const { StrictRemoteWriteError } = require('../storage/remoteAdapter');
    stub.visits.write.mockRejectedValueOnce(new StrictRemoteWriteError(new Error('GH 500')));
    const { writeVisitsData } = createVisitsAccess({ store: stub });
    await expect(writeVisitsData({ totalVisits: 1 }, { strict: true }))
      .rejects.toBeInstanceOf(StrictRemoteWriteError);
  });
});

 describe('createVisitsAccess — real store + temp local adapter', () => {
  let tmpRoot;

  beforeEach(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ketab-visitsaccess-'));
  });

  afterEach(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  function realStoreFactory() {
    return createStore({
      local: createLocalAdapter({ baseDir: tmpRoot }),
      // No remote adapter configured; tests only care about local round-trip
      remote: { isConfigured: () => false, read: async () => null, write: async () => ({ ok: true }) },
    });
  }

  test('round-trip: writeVisitsData → readVisitsData returns the same record', async () => {
    const { writeVisitsData, readVisitsData } = createVisitsAccess({ storeFactory: realStoreFactory });
    const record = { totalVisits: 12, loginHistory: [{ nationalNumber: 'X', timestamp: 't' }] };

    const ok = await writeVisitsData(record);
    expect(ok).toBe(true);

    const back = await readVisitsData();
    expect(back).toEqual(record);
  });

  test('readVisitsData() returns the default when the local file does not exist', async () => {
    const { readVisitsData } = createVisitsAccess({ storeFactory: realStoreFactory });

    const out = await readVisitsData();

    expect(out).toEqual(DEFAULT_VISITS_DATA);
  });

  test('writeVisitsData() returns false when the local adapter fails', async () => {
    const failLocal = {
      read: async () => null,
      write: async () => ({ ok: false, error: new Error('disk full') }),
    };
    const failStore = createStore({
      local: failLocal,
      remote: { isConfigured: () => false, read: async () => null, write: async () => ({ ok: true }) },
    });
    const { writeVisitsData } = createVisitsAccess({ store: failStore });

    const ok = await writeVisitsData({ totalVisits: 1, loginHistory: [] });

    expect(ok).toBe(false);
  });
});

describe('createVisitsAccess — storeFactory used when store is omitted', () => {
  test('throws when neither store nor storeFactory is provided', () => {
    expect(() => createVisitsAccess({ storeFactory: null })).toThrow(/requires either store or storeFactory/);
  });
});


describe('visitsAccess monotonic counters', () => {
  test('a stale write cannot lower the login total', () => {
    const stored = {
      totalVisits: 229,
      loginHistory: [
        {
          nationalNumber: '1',
          name: 'A',
          school: 'S',
          date: '2026-12-01',
          loginCount: 3,
          pageViews: 1,
          lastSeenAt: '2026-12-01T10:00:00Z',
        },
      ],
    };
    const stale = {
      totalVisits: 220,
      loginHistory: [
        {
          nationalNumber: '1',
          name: 'A',
          school: 'S',
          date: '2026-12-01',
          loginCount: 2,
          pageViews: 1,
          lastSeenAt: '2026-12-01T09:00:00Z',
        },
      ],
    };
    const merged = mergeVisitsData(stored, stale);
    expect(merged.totalVisits).toBe(229);
    expect(merged.loginHistory).toHaveLength(1);
    expect(merged.loginHistory[0].loginCount).toBe(3);
    expect(merged.loginHistory[0].lastSeenAt).toBe('2026-12-01T10:00:00Z');
  });

  test('a newer write wins, and a day-record is never lost', () => {
    const stored = {
      totalVisits: 5,
      loginHistory: [
        { nationalNumber: '1', date: '2026-12-01', loginCount: 1, pageViews: 0, lastSeenAt: null },
      ],
    };
    const next = {
      totalVisits: 7,
      loginHistory: [
        { nationalNumber: '1', date: '2026-12-01', loginCount: 4, pageViews: 0, lastSeenAt: null },
        { nationalNumber: '2', date: '2026-12-02', loginCount: 1, pageViews: 0, lastSeenAt: null },
      ],
    };
    const merged = mergeVisitsData(stored, next);
    expect(merged.totalVisits).toBe(7);
    expect(merged.loginHistory).toHaveLength(2);
    expect(merged.loginHistory.find((r) => r.nationalNumber === '1').loginCount).toBe(4);
  });

  test('content views and durations merge without losing counts', () => {
    const stored = {
      totalVisits: 1,
      loginHistory: [],
      contentViews: [
        { contentType: 'letter', contentId: 'ب', date: '2026-12-01', views: 5, viewers: ['1'] },
      ],
      contentDurations: [
        { contentType: 'letter', contentId: 'ب', date: '2026-12-01', voter: '1', seconds: 90 },
      ],
    };
    const next = {
      totalVisits: 1,
      loginHistory: [],
      contentViews: [
        { contentType: 'letter', contentId: 'ب', date: '2026-12-01', views: 3, viewers: ['2'] },
      ],
      contentDurations: [
        { contentType: 'letter', contentId: 'ب', date: '2026-12-01', voter: '1', seconds: 30 },
      ],
    };
    const merged = mergeVisitsData(stored, next);
    expect(merged.contentViews[0].views).toBe(5);
    expect(merged.contentDurations[0].seconds).toBe(90);
  });

  test('concurrent mutations do not lose an increment', async () => {
    // A stub store that hands every reader the same snapshot, the way a
    // naive read-modify-write does.
    let snapshot = { totalVisits: 0, loginHistory: [] };
    const store = {
      users: { read: jest.fn(), write: jest.fn() },
      visits: {
        read: jest.fn(async () => JSON.parse(JSON.stringify(snapshot))),
        write: jest.fn(async (data) => {
          snapshot = JSON.parse(JSON.stringify(data));
          return { ok: true, source: 'local' };
        }),
      },
      notifications: { read: jest.fn(), write: jest.fn() },
      courses: { read: jest.fn(), write: jest.fn() },
      admin: { read: jest.fn(), write: jest.fn() },
    };
    const access = createVisitsAccess({ store });
    await Promise.all(
      Array.from({ length: 10 }, () =>
        access.mutateVisitsData(async (data) => {
          data.totalVisits += 1;
        })
      )
    );
    expect(snapshot.totalVisits).toBe(10);
  });

  test('the reset path can zero the counters', async () => {
    let snapshot = { totalVisits: 9, loginHistory: [] };
    const store = {
      users: { read: jest.fn(), write: jest.fn() },
      visits: {
        read: jest.fn(async () => JSON.parse(JSON.stringify(snapshot))),
        write: jest.fn(async (data) => {
          snapshot = JSON.parse(JSON.stringify(data));
          return { ok: true, source: 'local' };
        }),
      },
      notifications: { read: jest.fn(), write: jest.fn() },
      courses: { read: jest.fn(), write: jest.fn() },
      admin: { read: jest.fn(), write: jest.fn() },
    };
    const access = createVisitsAccess({ store });
    await access.writeVisitsData({ totalVisits: 0, loginHistory: [] }, { resetVisits: true });
    expect(snapshot.totalVisits).toBe(0);
  });
});
