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
 *   - internal/guest accounts (QRA, dev team, زيارة عامة, developer,
 *     qra-employ, guest, GUEST_*) are excluded from every figure except
 *     the raw users list.
 *   - "school" is the account's school, normalised so spelling variants of
 *     the same school collapse into one row.
 */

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
}

/**
 * True when the account must not be counted in any statistic.
 * Mirrors the server's own exclusion list so /api/users and the
 * aggregates agree.
 */
export const isInternalUser = (user: AccountLike): boolean => {
  const school = (user.school || '').trim();
  const role = (user.role || '').trim();
  const number = (user.nationalNumber || '').trim();
  if (INTERNAL_SCHOOLS.includes(school)) return true;
  if (INTERNAL_ROLES.includes(role)) return true;
  if (number.startsWith('GUEST_')) return true;
  return false;
};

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
 * Drop logins belonging to internal/guest accounts.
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
  loginCount: number;
  uniqueUsers: number;
}

/** Logins and distinct users per school, most active first. */
export function aggregateSchools(events: LoginEventLike[]): SchoolAggregate[] {
  const map = new Map<string, { loginCount: number; users: Set<string> }>();
  events.forEach((event) => {
    const name = (event.school || 'غير معروف').trim() || 'غير معروف';
    const entry = map.get(name) || { loginCount: 0, users: new Set<string>() };
    entry.loginCount += 1;
    entry.users.add(event.nationalNumber);
    map.set(name, entry);
  });
  return Array.from(map.entries())
    .map(([school, value]) => ({
      school,
      loginCount: value.loginCount,
      uniqueUsers: value.users.size,
    }))
    .sort((a, b) => b.loginCount - a.loginCount);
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

/** Schools that hold at least one learner account, spelling variants merged. */
export function countRegisteredSchools(
  directory: AccountLike[],
  normalize: (name: string) => string
): number {
  const names = new Set<string>();
  directory.forEach((user) => {
    if (isAdminUser(user)) return;
    const school = normalize(user.school || '').trim();
    if (school) names.add(school);
  });
  return names.size;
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
    const day = event.timestamp.slice(0, 10);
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

/** Total logins across a filtered event list. */
export const countLogins = (events: LoginEventLike[]): number => events.length;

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
