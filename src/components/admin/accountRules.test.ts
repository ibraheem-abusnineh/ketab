import {
  aggregateDaily,
  aggregateHourly,
  aggregateSchools,
  aggregateUsers,
  countRegisteredSchools,
  countRegisteredUsers,
  filterActivityEvents,
  isAdminUser,
} from './accountRules';

const account = (over: Partial<Parameters<typeof isAdminUser>[0]> = {}) => ({
  nationalNumber: '9000000001',
  name: 'طالب',
  role: 'parent',
  school: 'مدرسة اختبار',
  ...over,
});

describe('accountRules.isAdminUser', () => {
  test('flags the administration accounts', () => {
    expect(isAdminUser(account({ school: 'QRA' }))).toBe(true);
    expect(isAdminUser(account({ school: 'dev team' }))).toBe(true);
    expect(isAdminUser(account({ role: 'developer' }))).toBe(true);
    expect(isAdminUser(account({ role: 'qra-employ' }))).toBe(true);
  });

  test('a guest is a real visitor, not administration', () => {
    expect(isAdminUser(account({ role: 'guest', school: 'زيارة عامة' }))).toBe(false);
    expect(isAdminUser(account({ nationalNumber: 'GUEST_1_1' }))).toBe(false);
  });

  test('keeps real learners', () => {
    expect(isAdminUser(account())).toBe(false);
    expect(isAdminUser(account({ role: 'teacher' }))).toBe(false);
    expect(isAdminUser(account({ role: 'student' }))).toBe(false);
  });
});

describe('accountRules.countRegisteredUsers', () => {
  test('counts guests but excludes admin accounts', () => {
    const directory = [
      account({ nationalNumber: '1', role: 'parent' }),
      account({ nationalNumber: '2', role: 'teacher' }),
      account({ nationalNumber: '3', role: 'guest' }),
      account({ nationalNumber: 'GUEST_9_9', role: 'guest' }),
      account({ nationalNumber: '4', role: 'developer', school: 'dev team' }),
      account({ nationalNumber: '5', role: 'qra-employ', school: 'QRA' }),
    ];
    // 1 parent + 2 teacher + 3 guest + GUEST_9_9 = 4 real accounts;
    // the developer and qra-employ accounts are administration.
    expect(countRegisteredUsers(directory)).toBe(4);
  });
});

describe('accountRules.filterActivityEvents', () => {
  const directory = [
    account({ nationalNumber: '1', role: 'parent', school: 'مدرسة أ' }),
    account({ nationalNumber: '2', role: 'guest', school: 'زيارة عامة' }),
    account({ nationalNumber: '3', role: 'developer', school: 'dev team' }),
  ];

  test('drops admin accounts but KEEPS guests', () => {
    // Guests signed in with a name and phone instead of a national number;
    // they are real visitors and about two thirds of all logins.
    const events = [
      { nationalNumber: '1', school: 'مدرسة أ', timestamp: '2026-04-01T08:00:00Z' },
      { nationalNumber: '2', school: 'زيارة عامة', timestamp: '2026-04-01T09:00:00Z' },
      { nationalNumber: '3', school: 'dev team', timestamp: '2026-04-01T10:00:00Z' },
    ];
    const kept = filterActivityEvents(events, directory);
    expect(kept).toHaveLength(2);
    expect(kept.map((e) => e.nationalNumber)).toEqual(['1', '2']);
  });

  test('uses the directory, so a stale event school does not leak an admin account', () => {
    const dir = [account({ nationalNumber: '1', role: 'parent', school: 'مدرسة أ' })];
    const events = [{ nationalNumber: '1', school: 'dev team', timestamp: '2026-04-01T08:00:00Z' }];
    expect(filterActivityEvents(events, dir)).toHaveLength(1);
  });

  test('keeps unknown accounts so deleted users do not erase history', () => {
    const events = [
      { nationalNumber: 'GUEST_777_1', school: 'زيارة عامة', timestamp: '2026-04-01T08:00:00Z' },
      { nationalNumber: '9999', school: 'مدرسة أ', timestamp: '2026-04-01T09:00:00Z' },
    ];
    expect(filterActivityEvents(events, directory)).toHaveLength(2);
  });
});

describe('accountRules aggregates stay in sync', () => {
  const directory = [
    account({ nationalNumber: '1', role: 'parent', school: 'مدرسة أ' }),
    account({ nationalNumber: '2', role: 'parent', school: 'مدرسة أ' }),
    account({ nationalNumber: '3', role: 'parent', school: 'مدرسة ب' }),
  ];
  const events = [
    { nationalNumber: '1', school: 'مدرسة أ', timestamp: '2026-04-01T08:00:00Z' },
    { nationalNumber: '1', school: 'مدرسة أ', timestamp: '2026-04-01T09:00:00Z' },
    { nationalNumber: '2', school: 'مدرسة أ', timestamp: '2026-04-02T08:00:00Z' },
    { nationalNumber: '3', school: 'مدرسة ب', timestamp: '2026-04-02T09:00:00Z' },
  ];

  test('every aggregate reports the same login total', () => {
    const total = events.length;
    expect(aggregateDaily(events).reduce((s, r) => s + r.count, 0)).toBe(total);
    expect(aggregateHourly(events).reduce((s, r) => s + r.count, 0)).toBe(total);
    expect(aggregateSchools(events).reduce((s, r) => s + r.loginCount, 0)).toBe(total);
    expect(aggregateUsers(events, directory).reduce((s, r) => s + r.loginCount, 0)).toBe(total);
  });

  test('daily counts logins per day, not distinct users per day', () => {
    const daily = aggregateDaily(events);
    expect(daily).toEqual([
      { day: '2026-04-01', count: 2 },
      { day: '2026-04-02', count: 2 },
    ]);
  });

  test('hourly buckets in Asia/Amman', () => {
    // 08:00Z and 09:00Z are 11:00 and 12:00 in Asia/Amman.
    const hourly = aggregateHourly(events);
    expect(hourly).toEqual([
      { hour: 11, count: 2 },
      { hour: 12, count: 2 },
    ]);
  });

  test('school and user aggregates agree on distinct users', () => {
    const schools = aggregateSchools(events);
    const users = aggregateUsers(events, directory);
    expect(users).toHaveLength(3);
    // the «مدرسة » prefix is dropped for display
    expect(schools.find((s) => s.school === 'أ')?.uniqueUsers).toBe(2);
    expect(schools.reduce((s, r) => s + r.uniqueUsers, 0)).toBe(users.length);
  });

  test('spelling variants of one school collapse into one row', () => {
    const events = [
      { nationalNumber: '1', school: 'الأمل للصم', timestamp: '2026-04-01T08:00:00Z' },
      { nationalNumber: '2', school: 'مدرسة الأمل للصم', timestamp: '2026-04-01T09:00:00Z' },
    ];
    const schools = aggregateSchools(events);
    expect(schools).toHaveLength(1);
    expect(schools[0].loginCount).toBe(2);
    expect(schools[0].uniqueUsers).toBe(2);
  });

  test('guests are bucketed apart instead of counting as a school', () => {
    const events = [
      { nationalNumber: 'GUEST_1', school: 'زيارة عامة', timestamp: '2026-04-01T08:00:00Z' },
      { nationalNumber: '1', school: 'مدرسة أ', timestamp: '2026-04-01T09:00:00Z' },
    ];
    const schools = aggregateSchools(events);
    const guest = schools.find((s) => s.isGuestBucket);
    expect(guest).toBeTruthy();
    expect(guest?.school).toBe('زوار بلا مدرسة');
    expect(schools.filter((s) => !s.isGuestBucket)).toHaveLength(1);
  });
});

describe('a school is a name and a directorate', () => {
  const directory = [
    account({ nationalNumber: '1', school: 'الأمل للصم', directorate: 'مادبا' }),
    account({ nationalNumber: '2', school: 'الأمل للصم', directorate: 'ذيبان' }),
    account({ nationalNumber: '3', school: 'الأمل للصم', directorate: 'ذيبان' }),
    account({ nationalNumber: '4', school: 'مدرسة الأمل للصم', directorate: 'مادبا' }),
  ];

  test('the same name in two directorates counts as two schools', () => {
    expect(countRegisteredSchools(directory)).toBe(2);
  });

  test('spelling variants of one school still collapse', () => {
    // «مدرسة الأمل للصم» and «الأمل للصم» in مادبا are one school.
    expect(countRegisteredSchools(directory.slice(0, 1).concat(directory.slice(3)))).toBe(1);
  });

  test('an account with no directorate does not split its school in two', () => {
    expect(
      countRegisteredSchools([
        account({ school: 'الأمل للصم', directorate: 'مادبا' }),
        account({ school: 'مدرسة الأمل للصم', directorate: '' }),
      ])
    ).toBe(1);
  });

  test('rows that would read the same get the directorate appended', () => {
    const events = [
      { nationalNumber: '1', school: 'الأمل للصم', timestamp: '2026-04-01T08:00:00Z' },
      { nationalNumber: '2', school: 'الأمل للصم', timestamp: '2026-04-01T09:00:00Z' },
    ];
    const schools = aggregateSchools(events, directory);
    expect(schools).toHaveLength(2);
    expect(schools.map((s) => s.school).sort()).toEqual(['الأمل للصم — ذيبان', 'الأمل للصم — مادبا']);
  });
});
