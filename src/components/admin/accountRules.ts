/**
 * One definition of "a login", "an active user" and "a school" for every
 * admin surface.
 *
 * The statistics page and the reports page each used to derive their own
 * numbers from different endpoints, which is how the same figure ended up
 * disagreeing between the two (221 vs 144 logins, 804 vs 806 users,
 * 9 vs 12 schools). Everything below is derived from the *same* input —
 * the per-login event list plus the user directory — so a number shown in
 * two places is the same number by construction.
 *
 * Rules encoded here:
 *   - one event === one login.
 *   - administration accounts (QRA, dev team, developer, qra-employ) are
 *     excluded from every figure. Guest accounts are NOT: they are real
 *     visitors who signed in with a name and a phone number, and they make
 *     up most of the traffic.
 *   - "school" is the account's school, normalised so spelling variants of
 *     the same school collapse into one row. Guests, who never named a
 *     school, are bucketed apart instead of being counted as one.
 */
import { normalizeDirectorate, normalizeSchoolName } from '../../data/schoolDirectory';

/** Schools whose accounts are internal, not real learners. */
export const INTERNAL_SCHOOLS = ['QRA', 'dev team', 'زيارة عامة'];

/** Roles that exist for testing/administration, not for learners. */
export const INTERNAL_ROLES = ['developer', 'qra-employ', 'guest'];

export interface AccountLike {
  nationalNumber?: string;
  name?: string;
  role?: string;
  school?: string;
  phone?: string;
  directorate?: string;
}

export interface LoginEventLike {
  nationalNumber: string;
  name?: string;
  school?: string;
  timestamp?: string | null;
  /** Authoritative Asia/Amman calendar day (YYYY-MM-DD) when the server sent it. */
  date?: string;
}

/**
 * The Asia/Amman calendar day for a timestamp.
 *
 * Slicing the ISO string gives the UTC day, which is a different day for
 * every login between 00:00 and 03:00 Amman. That made the daily chart
 * disagree with the KPI beside it.
 */
export function ammanDay(timestamp: string): string {
  const instant = new Date(timestamp);
  if (Number.isNaN(instant.getTime())) return '';
  return instant.toLocaleDateString('en-CA', { timeZone: 'Asia/Amman' });
}

/** Schools whose accounts are administration, not learners. */
export const ADMIN_SCHOOLS = ['QRA', 'dev team'];

/**
 * Administration accounts only.
 *
 * Guests are deliberately NOT admin: they are real visitors who signed in
 * with a name and phone number instead of a national number (about two
 * thirds of all logins). Excluding them made the platform look almost
 * unused, so they count in every activity figure.
 */
export const isAdminUser = (user: AccountLike): boolean => {
  const school = (user.school || '').trim();
  const role = (user.role || '').trim();
  return ADMIN_SCHOOLS.includes(school) || role === 'developer' || role === 'qra-employ';
};

/** Accounts that count toward "users on the platform". */
export const countRegisteredUsers = (directory: AccountLike[]): number =>
  directory.filter((user) => !isAdminUser(user)).length;

/**
 * Drop logins belonging to administration accounts.
 *
 * Role and school come from the directory (authoritative); the event's own
 * school string is only a fallback, because events are written at login
 * time and can carry a stale school.
 */
export function filterActivityEvents<T extends LoginEventLike>(
  events: T[],
  directory: AccountLike[]
): T[] {
  const byNumber = new Map(directory.map((user) => [user.nationalNumber || '', user]));
  return events.filter((event) => {
    const account = byNumber.get(event.nationalNumber);
    if (account) return !isAdminUser(account);
    // Unknown account (deleted from the directory) — keep it so history is
    // not silently erased, unless the event itself says it was admin traffic.
    const school = (event.school || '').trim();
    return !ADMIN_SCHOOLS.includes(school);
  });
}

export interface SchoolAggregate {
  school: string;
  /** The school's directorate — part of its identity (names repeat). */
  directorate?: string;
  loginCount: number;
  uniqueUsers: number;
  /** True for the guest bucket — real visitors who never named a school. */
  isGuestBucket?: boolean;
}

/**
 * Guests sign in with a name and a phone instead of a national number, so
 * the server files them under this placeholder school. It is not a school,
 * so it is bucketed apart and excluded from the school counts — otherwise
 * it would top the "most active schools" chart and inflate the totals.
 */
export const GUEST_SCHOOL_BUCKET = 'زوار بلا مدرسة';
export const GUEST_SCHOOL_NAMES = ['زيارة عامة'];

/**
 * Normalised grouping key for a school.
 *
 * The name alone is not an identity: the official list has «الأمل للصم» in
 * مادبا and again in ذيبان, and «الأمل الثانوية المختلطة للصم» in السلط and
 * الكورة. Grouping by name merged those pairs (13 schools counted as 11),
 * so the directorate is part of the key whenever it is known.
 */
export function schoolKey(name: string, directorate?: string): string {
  const school = normalizeSchoolName(name || '').trim();
  const dir = normalizeDirectorate(directorate || '').trim();
  return dir ? `${school}|${dir}` : school;
}

/**
 * Logins and distinct users per school, most active first.
 *
 * Pass the directory so each login can be resolved to its school and
 * directorate: same-named schools in different directorates stay apart,
 * and a stale school string on a login event cannot invent a school.
 */
export function aggregateSchools(
  events: LoginEventLike[],
  directory: AccountLike[] = []
): SchoolAggregate[] {
  const accounts = new Map(directory.map((user) => [user.nationalNumber || '', user]));
  const map = new Map<
    string,
    {
      label: string;
      directorate: string;
      counts: Map<string, number>;
      loginCount: number;
      users: Set<string>;
    }
  >();
  events.forEach((event) => {
    const account = accounts.get(event.nationalNumber);
    const raw = (account?.school || event.school || 'غير معروف').trim() || 'غير معروف';
    const isGuest = GUEST_SCHOOL_NAMES.includes(raw);
    const label = isGuest ? GUEST_SCHOOL_BUCKET : raw.replace(/^مدرسة\s+/, '');
    const directorate = normalizeDirectorate(account?.directorate || '');
    // Spelling variants of one school must land on one row, so group by the
    // normalised identity but keep the friendliest original as the label.
    const key = isGuest ? GUEST_SCHOOL_BUCKET : schoolKey(raw, directorate) || label;
    const entry =
      map.get(key) || {
        label,
        directorate: account?.directorate || '',
        counts: new Map<string, number>(),
        loginCount: 0,
        users: new Set<string>(),
      };
    entry.loginCount += 1;
    entry.users.add(event.nationalNumber);
    entry.counts.set(label, (entry.counts.get(label) || 0) + 1);
    // The most-used spelling wins the label.
    if ((entry.counts.get(label) || 0) > (entry.counts.get(entry.label) || 0)) {
      entry.label = label;
    }
    map.set(key, entry);
  });
  const rows = Array.from(map.entries()).map(([key, value]) => ({
    school: value.label,
    directorate: value.directorate,
    loginCount: value.loginCount,
    uniqueUsers: value.users.size,
    isGuestBucket: key === GUEST_SCHOOL_BUCKET,
  }));
  return disambiguateSchools(rows);
}

/**
 * Two schools can share a name. Append the directorate to the label of any
 * row whose name is not unique, so neither chart shows two identical rows.
 */
export function disambiguateSchools<T extends SchoolAggregate>(rows: T[]): T[] {
  const seen = new Map<string, number>();
  rows.forEach((row) => seen.set(row.school, (seen.get(row.school) || 0) + 1));
  const labelled = rows.map((row) =>
    (seen.get(row.school) || 0) > 1 && row.directorate
      ? { ...row, school: `${row.school} — ${row.directorate}` }
      : row
  );
  return labelled.sort((a, b) => b.loginCount - a.loginCount);
}

export interface UserAggregate {
  nationalNumber: string;
  name: string;
  school: string;
  loginCount: number;
  lastLogin: string | null;
}

/** Logins and last activity per user, most active first. */
export function aggregateUsers(
  events: LoginEventLike[],
  directory: AccountLike[] = []
): UserAggregate[] {
  const byNumber = new Map(directory.map((user) => [user.nationalNumber || '', user]));
  const map = new Map<string, UserAggregate>();
  events.forEach((event) => {
    const entry =
      map.get(event.nationalNumber) ||
      ({
        nationalNumber: event.nationalNumber,
        loginCount: 0,
        lastLogin: null,
        name: event.name || '',
        school: event.school || '',
      } as UserAggregate);
    entry.loginCount += 1;
    if (event.timestamp && (!entry.lastLogin || event.timestamp > entry.lastLogin)) {
      entry.lastLogin = event.timestamp;
    }
    map.set(event.nationalNumber, entry);
  });
  return Array.from(map.values())
    .map((entry) => {
      const account = byNumber.get(entry.nationalNumber);
      return {
        ...entry,
        name: account?.name || entry.name || entry.nationalNumber,
        school: account?.school || entry.school || '',
      };
    })
    .sort((a, b) => b.loginCount - a.loginCount);
}

/**
 * Schools that hold at least one learner account.
 *
 * A school is name + directorate: the official list repeats two names in
 * different directorates, and merging them undercounted the platform by
 * two schools. Accounts that do not carry a directorate still count once;
 * when every other account of that name agrees on one directorate it is
 * reused, so a partially-filled directory cannot split one school in two.
 */
export function countRegisteredSchools(directory: AccountLike[]): number {
  const knownDirectors = new Map<string, Set<string>>();
  const learnerSchools = (user: AccountLike): string => {
    if (isAdminUser(user)) return '';
    const raw = (user.school || '').trim();
    if (!raw || GUEST_SCHOOL_NAMES.includes(raw)) return ''; // never named a school
    return raw;
  };
  directory.forEach((user) => {
    const raw = learnerSchools(user);
    if (!raw) return;
    const dir = normalizeDirectorate(user.directorate || '');
    if (!dir) return;
    const name = normalizeSchoolName(raw);
    const set = knownDirectors.get(name) || new Set<string>();
    set.add(dir);
    knownDirectors.set(name, set);
  });

  const schools = new Set<string>();
  directory.forEach((user) => {
    const raw = learnerSchools(user);
    if (!raw) return;
    const own = normalizeDirectorate(user.directorate || '');
    const known = knownDirectors.get(normalizeSchoolName(raw));
    const directorate = own || (known && known.size === 1 ? Array.from(known)[0] : '');
    const school = schoolKey(raw, directorate);
    if (school) schools.add(school);
  });
  return schools.size;
}

/** Schools that actually had logins, excluding the guest bucket. */
export function countActiveSchools(schools: SchoolAggregate[]): number {
  return schools.filter((school) => !school.isGuestBucket).length;
}

export interface DayAggregate {
  day: string;
  count: number;
}

/**
 * Logins per calendar day.
 *
 * One event is one login, so several logins by the same person on the same
 * day each count. (An earlier version de-duplicated by user+day here, which
 * made this chart's total smaller than the KPI on the very same page.)
 */
export function aggregateDaily(events: LoginEventLike[]): DayAggregate[] {
  const counts = new Map<string, number>();
  events.forEach((event) => {
    if (!event.timestamp) return;
    const day = event.date || ammanDay(event.timestamp);
    if (!day) return;
    counts.set(day, (counts.get(day) || 0) + 1);
  });
  return Array.from(counts.entries())
    .map(([day, count]) => ({ day, count }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

export interface HourAggregate {
  hour: number;
  count: number;
}

/**
 * Logins per hour of day, in Asia/Amman.
 *
 * The timezone is applied explicitly: the server used to bucket by the
 * host's local clock, which put every login in the wrong hour.
 */
export function aggregateHourly(events: LoginEventLike[]): HourAggregate[] {
  const counts = new Map<number, number>();
  events.forEach((event) => {
    if (!event.timestamp) return;
    const instant = new Date(event.timestamp);
    if (Number.isNaN(instant.getTime())) return;
    const amman = new Date(
      instant.toLocaleString('en-US', { timeZone: 'Asia/Amman' })
    );
    const hour = amman.getHours();
    counts.set(hour, (counts.get(hour) || 0) + 1);
  });
  return Array.from(counts.entries())
    .map(([hour, count]) => ({ hour, count }))
    .sort((a, b) => a.hour - b.hour);
}


/**
 * Logins per day, including days with no activity so the mean is taken
 * over the real length of the period rather than only the days that
 * happened to have traffic.
 *
 * Both dashboard pages divide total logins by this array's length, so they
 * must build it the same way or their averages differ for one period.
 */
export function dailySpan(
  events: LoginEventLike[],
  startDate?: string,
  endDate?: string
): DayAggregate[] {
  const byDay = new Map(aggregateDaily(events).map((row) => [row.day, row.count]));
  const days = Array.from(byDay.keys()).sort();
  const from = startDate || days[0];
  const to = endDate || days[days.length - 1];
  if (!from || !to) return [];

  const out: DayAggregate[] = [];
  const cursor = new Date(`${from}T00:00:00Z`);
  const last = new Date(`${to}T00:00:00Z`);
  if (Number.isNaN(cursor.getTime()) || Number.isNaN(last.getTime())) return [];
  while (cursor <= last) {
    const day = cursor.toISOString().slice(0, 10);
    out.push({ day, count: byDay.get(day) || 0 });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return out;
}
