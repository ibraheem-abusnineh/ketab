import React, { useCallback, useEffect, useMemo, useState } from 'react';
import '../report.css';
import { buildQuery, getJson, UsersResponse, VisitsResponse } from '../api';
import { DailyPoint } from '../types';
import { Loading } from '../ui';
import { axisDay } from '../charts/chartUtils';
import {
  normalizeDirectorate,
  normalizeSchoolName,
  schoolDirectory,
} from '../../../data/schoolDirectory';
import {
  aggregateDaily,
  aggregateSchools,
  SchoolAggregate,
  aggregateUsers,
  countActiveSchools,
  countRegisteredSchools,
  dailySpan,
  disambiguateSchools,
  filterActivityEvents,
  GUEST_SCHOOL_NAMES,
  isAdminUser,
  schoolKey,
} from '../accountRules';
import {
  CONTENT_COURSE_LABELS,
  ContentCourse,
  contentCourse,
  contentExerciseWithItem,
} from '../contentLabels';

/* ------------------------------------------------------------------ */
/* types + helpers                                                     */
/* ------------------------------------------------------------------ */

interface SchoolReport {
  school: string;
  directorate?: string;
  loginCount: number;
  uniqueUsers: number;
  isGuestBucket?: boolean;
}

interface UserReport {
  nationalNumber: string;
  name: string;
  school: string;
  role?: string;
  loginCount: number;
  lastLogin: string | null;
}

interface DirectoryUser {
  nationalNumber: string;
  name: string;
  role: string;
  school: string;
  phone: string;
  directorate?: string;
}

type Role = 'ex' | 'ad';
type TabId = 'ov' | 'fd' | 'dir' | 'co' | 'cv' | 'fb' | 'us' | 'lg' | 'dq' | 'ch' | 'rc';

const MAROON = '#8B2F3C';

const TAB_LABELS: Record<TabId, string> = {
  ov: 'نظرة عامة',
  fd: 'المدارس',
  dir: 'المديريات',
  co: 'المقررات',
  cv: 'المحتوى والتقييمات',
  fb: 'الملاحظات والاستفسارات',
  us: 'المستخدمون',
  lg: 'سجل الدخول',
  dq: 'جودة البيانات',
  ch: 'سجل التعديلات',
  rc: 'مركز التقارير',
};

const TABS: Record<Role, TabId[]> = {
  ex: ['ov', 'fd', 'dir', 'co', 'cv', 'fb'],
  ad: ['us', 'lg', 'dq', 'ch', 'rc'],
};

const ROLE_LABELS: Record<string, string> = {
  parent: 'ولي أمر',
  teacher: 'معلّم',
  supervisor: 'مشرف',
  student: 'طالب',
  developer: 'مطوّر',
  guest: 'زائر',
  'qra-employ': 'موظف الجمعية',
};

const n = (value: number): string => (Number.isFinite(value) ? value.toLocaleString('en-US') : '0');

function toDayString(date: Date): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatArabicDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('ar-JO-u-nu-latn', { year: 'numeric', month: 'long', day: 'numeric' });
}

function formatArabicDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('ar-JO-u-nu-latn', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Amman',
  });
}

function escapeHtml(text: string | null | undefined): string {
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/* ------------------------------------------------------------------ */
/* printable report (full A4 document)                                 */
/* ------------------------------------------------------------------ */

const PRINT_COLORS = [MAROON, '#d9b800', '#3f6b55', '#3d617e', '#b07a83', '#7d6a58', '#8f9c88', '#c2a25e'];

function renderPrintDonut(rows: SchoolReport[]): string {
  const visible = rows.slice(0, 8).filter((row) => row.loginCount > 0);
  const total = visible.reduce((sum, row) => sum + row.loginCount, 0);
  if (total === 0) return '';
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const segments = visible
    .map((row, index) => {
      const fraction = row.loginCount / total;
      const dash = Math.max(fraction * circumference - 1.5, 0);
      const segment = `<circle cx="80" cy="80" r="${radius}" fill="none" stroke="${
        PRINT_COLORS[index % PRINT_COLORS.length]
      }" stroke-width="20" stroke-dasharray="${dash.toFixed(2)} ${(circumference - dash).toFixed(
        2
      )}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 80 80)" />`;
      offset += fraction * circumference;
      return segment;
    })
    .join('');

  return `<svg viewBox="0 0 160 160" width="160" height="160" role="img" aria-label="نسبة المدارس">
    <circle cx="80" cy="80" r="${radius}" fill="none" stroke="#efe6e2" stroke-width="20" />
    ${segments}
    <text x="80" y="77" text-anchor="middle" font-family="Amiri, serif" font-size="20" font-weight="700" fill="#2a1d20">${total.toLocaleString(
      'en-US'
    )}</text>
    <text x="80" y="93" text-anchor="middle" font-family="Tahoma" font-size="9" fill="#7a6a6d">مرّات الدخول</text>
  </svg>`;
}

function renderPrintLine(rows: DailyPoint[], logins: number[]): string {
  if (rows.length === 0) return '';
  const width = 680;
  const height = 150;
  const pad = { top: 12, right: 10, bottom: 22, left: 34 };
  const series = [rows.map((row) => row.count), logins];
  const max = Math.max(...series[0], ...series[1], 1);
  const plotWidth = width - pad.left - pad.right;
  const plotHeight = height - pad.top - pad.bottom;
  const xFor = (index: number) =>
    pad.left + (rows.length === 1 ? plotWidth / 2 : (index / (rows.length - 1)) * plotWidth);
  const yFor = (value: number) => pad.top + plotHeight - (value / max) * plotHeight;
  const path = (values: number[]) => values.map((value, index) => `${xFor(index)},${yFor(value)}`).join(' ');
  const grid = [0, 0.25, 0.5, 0.75, 1]
    .map((fraction) => {
      const y = pad.top + plotHeight - fraction * plotHeight;
      return `<line x1="${pad.left}" x2="${width - pad.right}" y1="${y}" y2="${y}" stroke="#efe6e2" stroke-width="1" />`;
    })
    .join('');
  const labelIndexes = [0, Math.floor((rows.length - 1) / 2), rows.length - 1].filter(
    (value, index, array) => array.indexOf(value) === index
  );
  const labels = labelIndexes
    .map(
      (index) =>
        `<text x="${xFor(index)}" y="${height - 6}" text-anchor="${
          index === 0 ? 'start' : index === rows.length - 1 ? 'end' : 'middle'
        }" font-family="Tahoma" font-size="9" fill="#7a6a6d">${axisDay(rows[index].day)}</text>`
    )
    .join('');

  return `<svg viewBox="0 0 ${width} ${height}" width="100%" height="${height}" role="img" aria-label="الدخول اليومي">
    ${grid}
    <polyline points="${path(series[0])}" fill="none" stroke="${MAROON}" stroke-width="2.4" />
    <polyline points="${path(series[1])}" fill="none" stroke="#d9b800" stroke-width="2.4" />
    ${labels}
  </svg>
  <div class="legend-dots">
    <span><i style="background:${MAROON}"></i>أشخاص دخلوا يوميًا</span>
    <span><i style="background:#d9b800"></i>مرّات الدخول</span>
  </div>`;
}

/* ------------------------------------------------------------------ */
/* small presentational pieces (mirror the template's helpers)         */
/* ------------------------------------------------------------------ */

const Badge: React.FC<{ tone: 'ok' | 'wn' | 'er' | 'gr'; children: React.ReactNode }> = ({ tone, children }) => (
  <span className={`bd ${tone}`}>{children}</span>
);

const Kpi: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="card k">
    <span>{label}</span>
    <b>{value}</b>
  </div>
);

const Bars: React.FC<{ rows: Array<[string, number, string?]>; max?: number; empty?: string }> = ({ rows, max, empty }) => {
  if (rows.length === 0) {
    return <p className="note">{empty || 'لا توجد بيانات في هذه الفترة.'}</p>;
  }
  const peak = max || Math.max(...rows.map((row) => row[1]), 1);
  return (
    <>
      {rows.map((row) => (
        <div className="row" key={row[0]}>
          <span title={row[0]}>{row[0]}</span>
          <div className="tr">
            <div style={{ width: `${Math.max(row[1] > 0 ? 2 : 0, (row[1] / peak) * 100)}%` }} />
          </div>
          <b>{row[2] || n(row[1])}</b>
        </div>
      ))}
    </>
  );
};

const Table: React.FC<{ head: string[]; rows: React.ReactNode[][]; empty?: string }> = ({ head, rows, empty }) => (
  <div className="tw">
    <table>
      <thead>
        <tr>
          {head.map((cell) => (
            <th key={cell}>{cell}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? (
          <tr>
            <td colSpan={head.length}>{empty || 'لا توجد بيانات في هذه الفترة.'}</td>
          </tr>
        ) : (
          rows.map((row, index) => (
            // eslint-disable-next-line react/no-array-index-key
            <tr key={index}>
              {row.map((cell, cellIndex) => (
                // eslint-disable-next-line react/no-array-index-key
                <td key={cellIndex}>{cell}</td>
              ))}
            </tr>
          ))
        )}
      </tbody>
    </table>
  </div>
);

/* two-series line, same shape as the template's `line()` helper */
const DualLine: React.FC<{ a: number[]; b: number[]; labels: string[] }> = ({ a, b, labels }) => {
  if (labels.length === 0) {
    return <p className="note">لا توجد بيانات في هذه الفترة.</p>;
  }
  const W = 520;
  const H = 170;
  const max = Math.max(...a, ...b, 1) * 1.1;
  const xFor = (index: number) => 30 + (index * (W - 50)) / Math.max(labels.length - 1, 1);
  const yFor = (value: number) => H - 20 - (value / max) * (H - 40);
  const points = (series: number[]) => series.map((v, i) => `${xFor(i)},${yFor(v)}`).join(' ');
  const labelIndexes = [0, Math.floor((labels.length - 1) / 3), Math.floor((2 * (labels.length - 1)) / 3), labels.length - 1].filter(
    (v, i, arr) => v !== undefined && arr.indexOf(v) === i
  );
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%">
        <polyline fill="none" stroke={MAROON} strokeWidth="3" points={points(b)} />
        <polyline fill="none" stroke="#d9b800" strokeWidth="3" points={points(a)} />
        {labels.map((label, index) => (
          <g key={`pt-${label}`}>
            <circle cx={xFor(index)} cy={yFor(b[index] || 0)} r="2.6" fill={MAROON}>
              <title>{`${label} — ${b[index] || 0} أشخاص دخلوا`}</title>
            </circle>
            <circle cx={xFor(index)} cy={yFor(a[index] || 0)} r="2.6" fill="#d9b800">
              <title>{`${label} — ${a[index] || 0} عملية دخول`}</title>
            </circle>
          </g>
        ))}
        {labelIndexes.map((index) => (
          <text
            key={index}
            x={xFor(index)}
            y={H - 4}
            fontSize="10"
            textAnchor="middle"
            fill="currentColor"
          >
            {axisDay(labels[index])}
          </text>
        ))}
      </svg>
      <div className="dot">
        <span>
          <i style={{ background: MAROON }} />مرّات الدخول
        </span>
        <span>
          <i style={{ background: '#d9b800' }} />أشخاص دخلوا
        </span>
      </div>
    </>
  );
};

/* ------------------------------------------------------------------ */
/* page                                                                */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* aggregation helpers (used when the role filter is active)           */
/* ------------------------------------------------------------------ */

/* The aggregation itself lives in ../accountRules so the statistics page
   and this page cannot disagree about what a login is. These thin wrappers
   only adapt the shared results to the shapes this page renders. */

/** Popup title for a content row: course + exercise, not the raw id. */
function contentPopupTitle(key: string, items: ContentViewItem[]): string {
  const item = items.find((row) => `${row.contentType}|${row.contentId}` === key);
  if (!item) return key.split('|')[1] || '';
  const course = CONTENT_COURSE_LABELS[contentCourse(item.contentType, item.contentId)];
  return `${course} · ${contentExerciseWithItem(item.contentType, item.contentId)}`;
}

function toSchoolReports(
  evts: VisitsResponse['visits'],
  directory: DirectoryUser[]
): SchoolAggregate[] {
  return aggregateSchools(evts, directory);
}

function toUserReports(evts: VisitsResponse['visits'], directory: DirectoryUser[]): UserReport[] {
  const roleByNumber = new Map(directory.map((user) => [user.nationalNumber, user.role]));
  return aggregateUsers(evts, directory).map((row) => ({
    nationalNumber: row.nationalNumber,
    name: row.name,
    school: row.school,
    role: roleByNumber.get(row.nationalNumber),
    loginCount: row.loginCount,
    lastLogin: row.lastLogin,
  }));
}

function toDailyPoints(evts: VisitsResponse['visits']): DailyPoint[] {
  return aggregateDaily(evts);
}

interface CourseStat {
  course: string;
  logins: number;
  seconds: number;
  users: number;
}

interface ContentViewRater {
  name: string;
  nationalNumber: string;
  rating: number;
  at: string | null;
}

interface ContentViewUser {
  nationalNumber: string;
  name: string;
  views: number;
  seconds: number;
}

interface ContentViewItem {
  contentType: string;
  contentId: string;
  views: number;
  viewers: number;
  seconds: number;
  averageRating: number;
  ratingsCount: number;
  raters: ContentViewRater[];
  users: ContentViewUser[];
}

interface ContentViewType {
  contentType: string;
  views: number;
  viewers: number;
}

interface CourseRow {
  nationalNumber: string;
  name: string;
  school: string;
  course: string;
  logins: number;
  seconds: number;
  lastSeenAt: string | null;
}

const COURSE_LABELS: Record<string, string> = {
  arabic: 'اللغة العربية',
  english: 'اللغة الإنجليزية',
  math: 'الرياضيات',
  awareness: 'التوعية',
};

function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  if (total === 0) return '0';
  const hours = Math.floor(total / 3600);
  const minutes = Math.round((total % 3600) / 60);
  if (hours > 0) return `${hours} س ${minutes} د`;
  if (minutes > 0) return `${minutes} د`;
  return `${total} ث`;
}

const ReportsPage: React.FC = () => {
  const [role, setRole] = useState<Role>('ex');
  const [tab, setTab] = useState<TabId>('ov');
  const [period, setPeriod] = useState('1');
  const [roleFilter, setRoleFilter] = useState('الكل');
  const [dirFilter, setDirFilter] = useState('الكل');
  const [schoolFilter, setSchoolFilter] = useState('الكل');

  const [rawSchools, setSchools] = useState<SchoolReport[]>([]);
  const [rawUsers, setUsers] = useState<UserReport[]>([]);
  const [rawDirectory, setDirectory] = useState<DirectoryUser[]>([]);
  /** Full roster including internal & guest accounts — used to name tracked content viewers/raters. */
  const [fullRoster, setFullRoster] = useState<DirectoryUser[]>([]);
  const [rawDaily, setDaily] = useState<DailyPoint[]>([]);
  const [rawEvents, setEvents] = useState<VisitsResponse['visits']>([]);
  const [courseStats, setCourseStats] = useState<{ courses: CourseStat[]; rows: CourseRow[] }>({
    courses: [],
    rows: [],
  });
  const [contentViews, setContentViews] = useState<{ items: ContentViewItem[]; types: ContentViewType[] }>({
    items: [],
    types: [],
  });
  const [notifications, setNotifications] = useState<
    Array<{ id: string; type: string; userName: string; timestamp: string; status?: string; read: boolean; changes: Array<{ field: string; oldValue: string; newValue: string }> }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const range = useMemo(() => {
    const now = new Date();
    if (period === '1') return {} as { startDate?: string; endDate?: string };
    if (period === 'month') {
      return {
        startDate: toDayString(new Date(now.getFullYear(), now.getMonth(), 1)),
        endDate: toDayString(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
      };
    }
    if (period === 'day') {
      return { startDate: toDayString(now), endDate: toDayString(now) };
    }
    const days = period === '30' ? 30 : period === 'q' ? 90 : 7;
    const start = new Date(now);
    start.setDate(now.getDate() - days);
    return { startDate: toDayString(start), endDate: toDayString(now) };
  }, [period]);

  const fetchAll = useCallback(async () => {
    try {
      setLoading(true);
      const query = buildQuery({ startDate: range.startDate, endDate: range.endDate });
      const [usersData, visitsData, notificationsData, courseData, viewsData] = await Promise.all([
        getJson<UsersResponse>('/api/users'),
        getJson<VisitsResponse>(`/api/stats/visits${query}`),
        getJson<{ notifications: typeof notifications }>('/api/admin/notifications'),
        getJson<{ data: { courses: CourseStat[]; rows: CourseRow[] } }>(
          `/api/stats/course-activity${query}`
        ),
        getJson<{ data: { items: ContentViewItem[]; types: ContentViewType[] } }>(
          `/api/stats/content-views${query}`
        ),
      ]);
      // One learner-filtered event list feeds every figure on this page,
      // built with the same helpers the statistics page uses.
      const directory = usersData.users || [];
      const activityEvents = filterActivityEvents(visitsData.visits || [], directory);

      setSchools(toSchoolReports(activityEvents, directory));
      setUsers(toUserReports(activityEvents, directory));
      setDaily(dailySpan(activityEvents, range.startDate || undefined, range.endDate || undefined));
      setEvents(activityEvents);
      setFullRoster(usersData.users || []);
      setDirectory((usersData.users || []).filter((user: DirectoryUser) => !isAdminUser(user)));
      setNotifications(notificationsData.notifications || []);
      setCourseStats(courseData.data || { courses: [], rows: [] });
      setContentViews(viewsData.data || { items: [], types: [] });
      setError('');
    } catch (err: any) {
      setError(err.message || 'تعذّر بناء التقرير.');
    } finally {
      setLoading(false);
    }
  }, [range.startDate, range.endDate]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  useEffect(() => {
    setTab(role === 'ex' ? 'ov' : 'us');
  }, [role]);

  const showToast = (message: string) => {
    setToast(message);
    setTimeout(() => setToast(''), 2600);
  };

  /* ---- role filter: scope the whole page, not just the users table ---- */
  /* canonical directorate names (from the official list + the directory) */
  const DIR_CANON = useMemo(() => {
    const map = new Map<string, string>();
    schoolDirectory.forEach((row) => {
      if (row.directorate) map.set(normalizeDirectorate(row.directorate), row.directorate);
    });
    rawDirectory.forEach((user) => {
      const raw = (user.directorate || '').trim();
      if (!raw) return;
      const key = normalizeDirectorate(raw);
      if (!map.has(key)) map.set(key, raw);
    });
    return map;
  }, [rawDirectory]);

  const canonDir = useCallback(
    (raw?: string) => {
      const value = (raw || '').trim();
      if (!value) return '';
      return DIR_CANON.get(normalizeDirectorate(value)) || value;
    },
    [DIR_CANON]
  );

  /* school → directorate: the users' own directorate wins (some school names
     repeat across directorates), then the official school list. */
  const schoolDirectorate = useMemo(() => {
    const counts = new Map<string, Map<string, number>>();
    rawDirectory.forEach((user) => {
      const school = normalizeSchoolName(user.school || '');
      const dir = canonDir(user.directorate);
      if (!school || !dir) return;
      const inner = counts.get(school) || new Map<string, number>();
      inner.set(dir, (inner.get(dir) || 0) + 1);
      counts.set(school, inner);
    });
    const out = new Map<string, string>();
    counts.forEach((inner, school) => {
      let best = '';
      let bestCount = -1;
      inner.forEach((count, dir) => {
        if (count > bestCount) {
          best = dir;
          bestCount = count;
        }
      });
      if (best) out.set(school, best);
    });
    schoolDirectory.forEach((row) => {
      const school = normalizeSchoolName(row.school);
      if (row.directorate && !out.has(school)) out.set(school, canonDir(row.directorate));
    });
    return out;
  }, [rawDirectory, canonDir]);

  const dirForSchool = useCallback(
    (name: string) => schoolDirectorate.get(normalizeSchoolName(name)) || '',
    [schoolDirectorate]
  );

  const dirOfUser = useCallback(
    (user: DirectoryUser) => canonDir(user.directorate) || dirForSchool(user.school) || 'غير محدد',
    [canonDir, dirForSchool]
  );

  const dirByNumber = useMemo(() => {
    const map = new Map<string, string>();
    rawDirectory.forEach((user) => map.set(user.nationalNumber, dirOfUser(user)));
    return map;
  }, [rawDirectory, dirOfUser]);

  const dirOptions = useMemo(
    () => Array.from(new Set(Array.from(DIR_CANON.values()))).sort((a, b) => a.localeCompare(b, 'ar')),
    [DIR_CANON]
  );

  const schoolOptions = useMemo(
    () =>
      Array.from(
        new Set(
          rawDirectory
            .filter((user) => !isAdminUser(user))
            .map((user) => (user.school || '').trim())
            .filter((name) => name && !GUEST_SCHOOL_NAMES.includes(name))
        )
      ).sort((a, b) => a.localeCompare(b, 'ar')),
    [rawDirectory]
  );

  const directoryByNumber = useMemo(() => {
    const map = new Map<string, DirectoryUser>();
    rawDirectory.forEach((user) => map.set(user.nationalNumber, user));
    return map;
  }, [rawDirectory]);

  const hasFilters = roleFilter !== 'الكل' || dirFilter !== 'الكل' || schoolFilter !== 'الكل';

  const roleNumbers = useMemo(() => {
    if (!hasFilters) return null;
    const numbers = rawDirectory
      .filter((user) => {
        const roleOk = roleFilter === 'الكل' || (ROLE_LABELS[user.role] || user.role) === roleFilter;
        const dirOk = dirFilter === 'الكل' || dirOfUser(user) === dirFilter;
        const schoolOk = schoolFilter === 'الكل' || (user.school || '').trim() === schoolFilter;
        return roleOk && dirOk && schoolOk;
      })
      .map((user) => user.nationalNumber);
    return new Set(numbers);
  }, [rawDirectory, roleFilter, dirFilter, schoolFilter, dirOfUser, hasFilters]);

  const events = useMemo(
    () => (roleNumbers ? rawEvents.filter((event) => roleNumbers.has(event.nationalNumber)) : rawEvents),
    [rawEvents, roleNumbers]
  );
  const schools = useMemo(
    () => (roleNumbers ? toSchoolReports(events, rawDirectory) : rawSchools),
    [roleNumbers, events, rawSchools, rawDirectory]
  );
  const users = useMemo(
    () => (roleNumbers ? toUserReports(events, rawDirectory) : rawUsers),
    [roleNumbers, events, rawDirectory, rawUsers]
  );
  const daily = useMemo(
    () => (roleNumbers ? toDailyPoints(events) : rawDaily),
    [roleNumbers, events, rawDaily]
  );
  const directory = useMemo(
    () => (roleNumbers ? rawDirectory.filter((user) => roleNumbers.has(user.nationalNumber)) : rawDirectory),
    [roleNumbers, rawDirectory]
  );

  /**
   * Every school — including official schools with no logins yet.
   *
   * A school is name + directorate: two names repeat across directorates
   * in the official list, and grouping by name alone merged them into one
   * row (13 schools displayed as 11). Rows whose names still collide get
   * the directorate appended, so no two rows read the same.
   */
  const schoolRows = useMemo(() => {
    const map = new Map<
      string,
      { school: string; directorate: string; accounts: number; loginCount: number; uniqueUsers: number }
    >();
    const ensure = (name: string, directorate?: string) => {
      const clean = (name || '').trim().replace(/^مدرسة\s+/, '');
      if (!clean) return null;
      const dir = directorate || dirForSchool(clean);
      const key = schoolKey(clean, dir);
      const entry =
        map.get(key) ||
        { school: clean, directorate: dir, accounts: 0, loginCount: 0, uniqueUsers: 0 };
      map.set(key, entry);
      return entry;
    };
    directory.forEach((user) => {
      if (isAdminUser(user)) return;
      const name = (user.school || '').trim();
      if (!name || GUEST_SCHOOL_NAMES.includes(name)) return;
      const entry = ensure(name, user.directorate);
      if (entry) entry.accounts += 1;
    });
    schoolDirectory.forEach((row) => ensure(row.school, row.directorate));
    schools.forEach((row) => {
      if (row.isGuestBucket) return;
      const entry = ensure(row.school, row.directorate);
      if (!entry) return;
      entry.loginCount += row.loginCount;
      entry.uniqueUsers += row.uniqueUsers;
    });
    return Array.from(map.values()).sort(
      (a, b) => b.loginCount - a.loginCount || a.school.localeCompare(b.school, 'ar')
    );
  }, [directory, schools, dirForSchool]);

  /** Same rows, but two same-named schools are told apart for charts/print. */
  const schoolChartRows = useMemo(() => disambiguateSchools(schoolRows), [schoolRows]);

  /* ---- course usage (scoped by the active filters) ---- */
  const courseRows = useMemo(
    () => (roleNumbers ? courseStats.rows.filter((row) => roleNumbers.has(row.nationalNumber)) : courseStats.rows),
    [courseStats.rows, roleNumbers]
  );

  const courseCourseRows = useMemo(() => {
    if (!roleNumbers) return courseStats.courses;
    const totals = new Map<string, { course: string; logins: number; seconds: number; users: Set<string> }>();
    courseRows.forEach((row) => {
      const entry = totals.get(row.course) || { course: row.course, logins: 0, seconds: 0, users: new Set<string>() };
      entry.logins += row.logins;
      entry.seconds += row.seconds;
      entry.users.add(row.nationalNumber);
      totals.set(row.course, entry);
    });
    return Array.from(totals.values())
      .map((entry) => ({ ...entry, users: entry.users.size }))
      .sort((a, b) => b.seconds - a.seconds);
  }, [roleNumbers, courseRows, courseStats.courses]);

  const totalCourseSeconds = courseCourseRows.reduce((sum, row) => sum + row.seconds, 0);
  const totalCourseLogins = courseCourseRows.reduce((sum, row) => sum + row.logins, 0);
  const courseUsers = new Set(courseRows.map((row) => row.nationalNumber)).size;

  /** Per-directorate rollup (includes directorates with no activity). */
  const directorateRows = useMemo(() => {
    const map = new Map<
      string,
      { directorate: string; schools: Set<string>; accounts: number; active: Set<string>; logins: number }
    >();
    const ensure = (name: string) => {
      const key = name || 'غير محدد';
      const row = map.get(key) || { directorate: key, schools: new Set<string>(), accounts: 0, active: new Set<string>(), logins: 0 };
      map.set(key, row);
      return row;
    };
    DIR_CANON.forEach((name) => ensure(name));
    directory.forEach((user) => {
      const row = ensure(dirOfUser(user));
      row.accounts += 1;
      if (user.school) row.schools.add(user.school.trim());
    });
    users.forEach((user) => {
      const name = dirByNumber.get(user.nationalNumber) || dirForSchool(user.school) || 'غير محدد';
      const row = ensure(name);
      row.active.add(user.nationalNumber);
      row.logins += user.loginCount;
    });
    return Array.from(map.values())
      .map((row) => ({
        directorate: row.directorate,
        schoolsCount: row.schools.size,
        accounts: row.accounts,
        activeUsers: row.active.size,
        logins: row.logins,
      }))
      .sort((a, b) => b.logins - a.logins || a.directorate.localeCompare(b.directorate, 'ar'));
  }, [directory, users, DIR_CANON, dirOfUser, dirByNumber, dirForSchool]);

  /* ---- derived numbers ---- */

  const totalLogins = useMemo(
    () => schools.reduce((sum, school) => sum + school.loginCount, 0),
    [schools]
  );
  const activeUsers = users.length;
  /** Same definition (and same normalisation) as the statistics page. */
  const registeredSchools = useMemo(
    () => countRegisteredSchools(directory),
    [directory]
  );
  const busiest = useMemo(
    () => (daily.length > 0 ? daily.reduce((best, point) => (point.count > best.count ? point : best), daily[0]) : null),
    [daily]
  );

  const periodFrom = range.startDate || daily[0]?.day;
  const periodTo = range.endDate || daily[daily.length - 1]?.day;

  const loginsByDay = useMemo(() => {
    const map = new Map<string, number>();
    events.forEach((event) => {
      if (!event.timestamp) return;
      const key = event.timestamp.slice(0, 10);
      map.set(key, (map.get(key) || 0) + 1);
    });
    return map;
  }, [events]);

  const dayLabels = daily.map((point) => point.day);
  const activeSeries = daily.map((point) => point.count);
  const loginSeries = dayLabels.map((day) => loginsByDay.get(day) || 0);

  const roleRows = useMemo(() => {
    const counts = new Map<string, number>();
    directory.forEach((user) => counts.set(user.role, (counts.get(user.role) || 0) + 1));
    return Array.from(counts.entries())
      .map(([key, value]) => [ROLE_LABELS[key] || key, value] as [string, number])
      .sort((a, b) => b[1] - a[1]);
  }, [directory]);

  const requests = useMemo(() => notifications.filter((item) => item.type === 'profile_edit_request'), [notifications]);
  const updates = useMemo(() => notifications.filter((item) => item.type === 'profile_update'), [notifications]);
  const pendingRequests = requests.filter((item) => (item.status || 'pending') === 'pending');
  const resolvedRequests = requests.filter((item) => item.status && item.status !== 'pending');

  const dataIssues = useMemo(() => {
    const missingPhone = directory.filter((user) => !user.phone || !/^\d{10}$/.test(user.phone)).length;
    const missingSchool = directory.filter((user) => !user.school || user.school === 'Unknown').length;
    const missingDirectorate = directory.filter((user) => !user.directorate).length;
    const weakNumber = directory.filter((user) => !/^\d{6,}$/.test(user.nationalNumber)).length;
    return [
      { label: 'رقم هاتف ناقص أو غير صحيح', count: missingPhone, action: 'قائمة المتأثرين' },
      { label: 'حساب بلا مدرسة', count: missingSchool, action: 'قائمة المتأثرين' },
      { label: 'حساب بلا مديرية', count: missingDirectorate, action: 'تصدير قائمة' },
      { label: 'رقم وطني غير مكتمل', count: weakNumber, action: 'قائمة المتأثرين' },
    ];
  }, [directory]);

  const inactiveUsers = useMemo(
    () => directory.filter((user) => !users.some((row) => row.nationalNumber === user.nationalNumber)).length,
    [directory, users]
  );


  /* ---- exports ---- */

  const csvFor = (name: string, head: string[], rows: Array<Array<string | number>>) => {
    let csv = `${name}\n${head.join(',')}\n`;
    rows.forEach((row) => {
      csv += row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',') + '\n';
    });
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${name}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('تم تصدير الملف');
  };

  const exportMain = () =>
    csvFor(
      'تقرير-أصوات-ترى',
      ['المدرسة', 'المديرية', 'حسابات', 'عدد الأشخاص', 'مرّات الدخول', 'الحالة'],
      schoolRows.map((school) => [
        school.school,
        school.directorate || '',
        school.accounts,
        school.uniqueUsers,
        school.loginCount,
        school.loginCount > 0 ? 'نشطة' : 'بدون دخول',
      ])
    );

  const printReport = () => {
    const logoUrl = `${window.location.origin}/qra-logo.svg`;
    const generated = new Date().toLocaleString('ar-JO-u-nu-latn', { timeZone: 'Asia/Amman' });
    const maxSchoolValue = schools.length > 0 ? Math.max(...schools.map((row) => row.loginCount)) : 1;
    const schoolTrs = disambiguateSchools(schoolRows)
      .map((school) => {
        const width = maxSchoolValue > 0 ? (school.loginCount / maxSchoolValue) * 100 : 0;
        return `<tr>
          <td>${escapeHtml(school.school)}</td>
          <td class="num">${n(school.accounts)}</td>
          <td class="num">${n(school.loginCount)}</td>
          <td class="share"><div class="bar"><span style="width:${width.toFixed(1)}%"></span></div></td>
          <td class="num">${totalLogins > 0 ? Math.round((school.loginCount / totalLogins) * 100) : 0}%</td>
        </tr>`;
      })
      .join('');
    // keep the printed report on a single A4 sheet: top 20 users, fewer when
    // the school table is very long.
    const userLimit = schoolRows.length > 20 ? 12 : schoolRows.length > 12 ? 15 : 20;
    const userRows = users
      .slice(0, userLimit)
      .map(
        (user) => `<tr>
          <td>${escapeHtml(user.name)}</td>
          <td class="num">${escapeHtml(user.nationalNumber)}</td>
          <td>${escapeHtml(user.school)}</td>
          <td>${escapeHtml(ROLE_LABELS[user.role || ''] || user.role || '—')}</td>
          <td class="num">${n(user.loginCount)}</td>
          <td class="num">${escapeHtml(formatArabicDateTime(user.lastLogin))}</td>
        </tr>`
      )
      .join('');
    const legend = schools
      .slice(0, 8)
      .map(
        (school, index) =>
          `<li><span style="background:${PRINT_COLORS[index % PRINT_COLORS.length]}"></span>${escapeHtml(
            school.school
          )} <em>${n(school.loginCount)}</em></li>`
      )
      .join('');
    const from = periodFrom;
    const to = periodTo;

    const html = `<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
<meta charset="UTF-8">
<title>أصواتٌ تُرى · تقرير الإدارة · ${from || ''} → ${to || ''}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&display=swap" rel="stylesheet">
<style>
  @page { size: A4; margin: 12mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin: 0; font-family: 'Amiri', 'Segoe UI', Tahoma, Arial, sans-serif; color: #2a1d20; background: #fff; direction: rtl; font-size: 10.5px; line-height: 1.6; }
  .masthead { border-top: 8px solid #8B2F3C; padding: 12px 0 10px; display: flex; align-items: flex-start; justify-content: space-between; gap: 18px; border-bottom: 1px solid #e6dcd8; }
  .brand { display: flex; align-items: center; gap: 10px; }
  .brand-logo { width: 62px; height: 42px; object-fit: contain; }
  .brand-name { font-family: 'Amiri', serif; font-size: 22px; font-weight: 700; }
  .brand-sub { font-family: Tahoma; font-size: 9px; color: #7a6a6d; }
  .meta { text-align: left; font-family: Tahoma; font-size: 9px; color: #7a6a6d; line-height: 1.8; }
  h1 { margin: 14px 0 2px; font-family: 'Amiri', serif; font-size: 30px; line-height: 1.2; color: #8B2F3C; }
  .lede { margin: 0 0 14px; font-size: 11px; color: #7a6a6d; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); border: 1px solid #e6dcd8; margin: 14px 0 18px; }
  .kpi { padding: 10px 12px; border-left: 1px solid #e6dcd8; border-top: 4px solid #F4D000; }
  .kpi:last-child { border-left: 0; }
  .kpi .label { font-family: Tahoma; font-size: 9px; color: #7a6a6d; }
  .kpi .value { margin-top: 3px; font-family: 'Amiri', serif; font-size: 24px; font-weight: 700; color: #8B2F3C; line-height: 1; }
  .section { page-break-inside: avoid; margin-top: 18px; }
  h2 { margin: 0 0 8px; font-family: 'Amiri', serif; font-size: 17px; color: #8B2F3C; border-bottom: 2px solid #F4D000; padding-bottom: 5px; }
  .chart-row { display: grid; grid-template-columns: 1.45fr 1fr; gap: 14px; align-items: start; }
  .chart-row .section { margin-top: 0; }
  .chart-row svg { width: 100%; height: auto; }
  .legend { list-style: none; margin: 6px 0 0; padding: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 2px 10px; font-size: 8.5px; }
  .legend li { display: flex; align-items: center; gap: 5px; }
  .legend span { width: 8px; height: 8px; display: inline-block; border-radius: 50%; flex: 0 0 auto; }
  .legend em { margin-right: auto; font-style: normal; font-family: Tahoma; color: #7a6a6d; }
  .legend-dots { display: flex; gap: 16px; justify-content: center; font-size: 9.5px; font-family: Tahoma; color: #7a6a6d; margin-top: 4px; }
  .legend-dots i { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-left: 5px; }
  table { width: 100%; border-collapse: collapse; font-size: 9px; }
  th { background: #f6f1ee; color: #8B2F3C; border-bottom: 1px solid #8B2F3C; padding: 4px 6px; text-align: right; font-weight: 700; white-space: nowrap; }
  td { border-bottom: 1px solid #e6dcd8; padding: 4px 6px; vertical-align: middle; }
  tr:nth-child(even) td { background: #fbfaf9; }
  .num { font-family: Tahoma; font-size: 9px; white-space: nowrap; }
  .share { width: 90px; }
  .bar { height: 7px; background: #efe6e2; width: 100%; border-radius: 4px; }
  .bar span { display: block; height: 100%; background: #8B2F3C; border-radius: 4px; }
  .note { margin-top: 6px; font-size: 9px; color: #7a6a6d; }
  .summary { display: grid; grid-template-columns: repeat(3, 1fr); border: 1px solid #e6dcd8; margin-top: 18px; }
  .summary div { padding: 10px 12px; border-left: 1px solid #e6dcd8; }
  .summary div:last-child { border-left: 0; }
  .summary .label { font-family: Tahoma; font-size: 9px; color: #7a6a6d; }
  .summary .value { margin-top: 3px; font-family: 'Amiri', serif; font-size: 19px; font-weight: 700; color: #8B2F3C; }
  footer { display: flex; justify-content: space-between; gap: 12px; margin-top: 22px; padding-top: 8px; border-top: 1px solid #e6dcd8; font-family: Tahoma; font-size: 9px; color: #7a6a6d; }
  @media print {
    body { padding: 0; }
    .section, .kpis, .summary, table, footer, .chart-row { page-break-inside: avoid; }
    tr, li { page-break-inside: avoid; }
    h1, h2 { page-break-after: avoid; }
    table { font-size: 8.5px; }
    th, td { padding: 3px 5px; }
  }
</style>
</head>
<body>
  <header class="masthead">
    <div class="brand">
      <img class="brand-logo" src="${logoUrl}" alt="">
      <div>
        <div class="brand-name">أصواتٌ تُرى</div>
        <div class="brand-sub">لوحة الإدارة · التقارير</div>
      </div>
    </div>
    <div class="meta">
      <div>الفترة: ${escapeHtml(formatArabicDate(from))} — ${escapeHtml(formatArabicDate(to))}</div>
      <div>أُنشئ في: ${escapeHtml(generated)}</div>
      <div>جمعية جائزة الملكة رانيا العبدالله للتميز التربوي</div>
    </div>
  </header>

  <h1>تقرير نشاط المنصّة</h1>
  <p class="lede">ملخّص مرّات الدخول والمدارس والأشخاص خلال الفترة المحددة.</p>

  <section class="kpis">
    <div class="kpi"><div class="label">مجموع مرّات الدخول</div><div class="value">${n(totalLogins)}</div></div>
    <div class="kpi"><div class="label">مدارس سجّلت دخولًا</div><div class="value">${n(countActiveSchools(schools))}</div></div>
    <div class="kpi"><div class="label">أشخاص دخلوا</div><div class="value">${n(activeUsers)}</div></div>
    <div class="kpi"><div class="label">متوسط المرّات في اليوم</div><div class="value">${n(daily.length > 0 ? Math.round(totalLogins / daily.length) : 0)}</div></div>
  </section>

  <div class="chart-row">
    <section class="section">
      <h2>الحركة اليومية</h2>
      ${renderPrintLine(daily, loginSeries)}
    </section>
    <section class="section">
      <h2>توزيع مرّات الدخول على المدارس</h2>
      ${renderPrintDonut(schools)}
      <ul class="legend">${legend}</ul>
    </section>
  </div>

  <section class="section">
    <h2>مرّات الدخول حسب المدرسة</h2>
    <table id="schools-table">
      <thead>
        <tr><th>المدرسة</th><th>حسابات</th><th>مرّات الدخول</th><th>حصة المدرسة</th><th>النسبة</th></tr>
      </thead>
      <tbody>${schoolTrs || '<tr><td colspan="5">لا توجد بيانات في هذه الفترة.</td></tr>'}</tbody>
    </table>
  </section>

  <section class="section">
    <h2>أكثر المستخدمين نشاطًا</h2>
    <table id="users-table">
      <thead>
        <tr><th>الاسم</th><th>الرقم الوطني</th><th>المدرسة</th><th>النوع</th><th>مرّات الدخول</th><th>آخر دخول</th></tr>
      </thead>
      <tbody>${userRows || '<tr><td colspan="6">لا توجد بيانات في هذه الفترة.</td></tr>'}</tbody>
    </table>
    ${users.length > userLimit ? `<div class="note">* عرض أعلى ${userLimit} مستخدمًا من ${users.length} حتى يتناسب التقرير مع صفحة A4.</div>` : ''}
  </section>

  <section class="summary">
    <div><div class="label">مدارس سجّلت دخولًا</div><div class="value">${n(countActiveSchools(schools))}</div></div>
    <div><div class="label">أشخاص دخلوا</div><div class="value">${n(activeUsers)}</div></div>
    <div><div class="label">مجموع مرّات الدخول</div><div class="value">${n(totalLogins)}</div></div>
  </section>

  <footer>
    <span>أصواتٌ تُرى · منصّة تعليمية للصم وضعاف السمع</span>
    <span>${escapeHtml(formatArabicDate(from))} — ${escapeHtml(formatArabicDate(to))}</span>
  </footer>

  <script>
    (function () {
      // Guarantee a single A4 sheet: if the document is taller than the
      // printable area, hide table rows from the bottom (users first, then
      // schools) while keeping a sensible floor.
      var usable = Math.round(((297 - 24) / 25.4) * 96);
      function fit(id, floor) {
        var table = document.getElementById(id);
        if (!table || !table.tBodies[0]) return;
        var rows = table.tBodies[0].rows;
        var index = rows.length - 1;
        while (document.body.scrollHeight > usable && index >= floor) {
          rows[index].style.display = 'none';
          index -= 1;
        }
      }
      window.addEventListener('load', function () {
        fit('users-table', 5);
        fit('schools-table', 3);
      });
      setTimeout(function () {
        fit('users-table', 5);
        fit('schools-table', 3);
      }, 60);
    })();
  </script>
</body>
</html>`;

    const win = window.open('', '_blank');
    if (!win) {
      showToast('يرجى السماح بالنوافذ المنبثقة للطباعة');
      return;
    }
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 400);
  };

  /* ---- views ---- */

  const maxSchool = schools.length > 0 ? Math.max(...schools.map((row) => row.loginCount)) : 1;

  const viewOverview = (
    <>
      <div className="grid">
        <Kpi
          label="مجموع مرّات الدخول"
          value={n(totalLogins)}
        />
        <Kpi
          label="أشخاص دخلوا"
          value={n(activeUsers)}
        />
        <Kpi label="حسابات على المنصة" value={n(directory.length)} />
        <Kpi
          label="مدارس مسجّلة"
          value={n(registeredSchools)}
        />
        <Kpi label="مدارس سجّلت دخولًا" value={n(countActiveSchools(schools))} />
        <Kpi
          label="متوسط المرّات في اليوم"
          value={n(daily.length > 0 ? Math.round(totalLogins / daily.length) : 0)}
        />
        <Kpi label="طلبات تعديل بانتظار القرار" value={n(pendingRequests.length)} />
        <Kpi label="تعديلات على الملفات" value={n(updates.length)} />
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <h3>الدخول</h3>
        <Bars
          rows={schoolChartRows.map((row) => [row.school, row.loginCount] as [string, number])}
          max={Math.max(...schoolChartRows.map((row) => row.loginCount), 1)}
        />
      </div>
    </>
  );

  const viewDirectorates = (
    <>
      <div className="grid">
        <Kpi
          label="المديريات"
          value={n(directorateRows.filter((row) => row.accounts > 0).length)}
        />
        <Kpi
          label="مدارس مسجّلة"
          value={n(directorateRows.reduce((sum, row) => sum + row.schoolsCount, 0))}
        />
        <Kpi label="حسابات مفلترة" value={n(directory.length)} />
        <Kpi label="مرّات الدخول" value={n(totalLogins)} />
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <h3>المديرية — الحسابات والدخول</h3>
        <Table
          head={['المديرية', 'أشخاص دخلوا', 'مرّات الدخول', 'حصة المديرية']}
          rows={directorateRows.map((row) => [
            row.directorate === 'غير محدد' ? 'زوار / بدون مديرية' : row.directorate,
            n(row.activeUsers),
            n(row.logins),
            <Badge key="b" tone={row.logins > 0 ? 'ok' : 'gr'}>
              {totalLogins > 0 ? Math.round((row.logins / totalLogins) * 100) : 0}%
            </Badge>,
          ])}
        />
        <p className="note">
          المديرية تُؤخذ من ملف المستخدم نفسه، ومن القائمة الرسمية للمدارس إن تعذّر ذلك. المدارس
          التي لم يسجّل أحد فيها دخولًا تظهر بـ (0) حتى تبقى صريحة في المتابعة.
        </p>
      </div>
      <div className="grid g2" style={{ marginTop: 12 }}>
        <div className="card">
          <h3>مرّات الدخول حسب المديرية</h3>
          <Bars
            rows={[...directorateRows]
              .sort((a, b) => b.logins - a.logins)
              .slice(0, 10)
              .map((row) => [row.directorate, row.logins] as [string, number])}
            max={Math.max(...directorateRows.map((row) => row.logins), 1)}
          />
        </div>
        <div className="card">
          <h3>عدد الحسابات حسب المديرية</h3>
          <Bars
            rows={[...directorateRows]
              .sort((a, b) => b.accounts - a.accounts)
              .slice(0, 10)
              .map((row) => [row.directorate, row.accounts] as [string, number])}
            max={Math.max(...directorateRows.map((row) => row.accounts), 1)}
          />
        </div>
      </div>
    </>
  );

  const viewSchools = (
    <>
      <div className="card">
        <h3>كل المدارس ({n(schoolRows.length)})</h3>
        <Table
          head={['المدرسة', 'المديرية', 'حسابات', 'عدد الأشخاص', 'مرّات الدخول', 'حصة المدرسة', 'الحالة']}
          rows={schoolRows.map((school) => [
            school.school,
            school.directorate || '—',
            n(school.accounts),
            n(school.uniqueUsers),
            n(school.loginCount),
            <Badge key="b" tone={school.loginCount > 0 ? 'ok' : 'gr'}>
              {totalLogins > 0 ? Math.round((school.loginCount / totalLogins) * 100) : 0}%
            </Badge>,
            school.loginCount > 0 ? (
              <Badge key="s" tone={n(school.loginCount) === n(maxSchool) ? 'wn' : 'ok'}>
                {n(school.loginCount) === n(maxSchool) ? 'الأعلى' : 'نشطة'}
              </Badge>
            ) : (
              <Badge key="s" tone="er">
                بدون دخول
              </Badge>
            ),
          ])}
        />
      </div>
      <div className="grid g2" style={{ marginTop: 12 }}>
        <div className="card">
          <h3>المدارس الأكثر دخولًا</h3>
          <Bars
            rows={schools.slice(0, 5).map((school) => [school.school || 'غير معروف', school.loginCount] as [string, number])}
            max={maxSchool}
          />
        </div>
      </div>
    </>
  );

  const viewCourses = (
    <>
      <div className="grid">
        <Kpi label="مجموع وقت التصفح" value={formatDuration(totalCourseSeconds)} />
        <Kpi label="مرّات فتح المقررات" value={n(totalCourseLogins)} />
        <Kpi label="أشخاص استخدموا المقررات" value={n(courseUsers)} />
        <Kpi
          label="متوسط الوقت لكل شخص"
          value={formatDuration(courseUsers > 0 ? totalCourseSeconds / courseUsers : 0)}
        />
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <h3>كم مرة فُتح كل مقرر؟</h3>
        <Table
          head={['المقرر', 'مرّات الدخول', 'عدد الأشخاص', 'مجموع الوقت', 'متوسط الوقت لكل شخص']}
          rows={[...courseCourseRows]
            .sort((a, b) => b.seconds - a.seconds)
            .map((row) => [
              COURSE_LABELS[row.course] || row.course,
              n(row.logins),
              n(row.users),
              formatDuration(row.seconds),
              formatDuration(row.users > 0 ? row.seconds / row.users : 0),
            ])}
          empty="لا توجد بيانات مقررات في هذه الفترة بعد."
        />
        <p className="note">
          الوقت يُجمع من نبضة كل 30 ثانية أثناء استخدام المنصّة، ويُنسَب إلى المقرر المفتوح في تلك
          اللحظة. الدخولات تُسجّل عند تسجيل الدخول بالمقرر الحالي.
        </p>
      </div>

      <div className="grid g2" style={{ marginTop: 12 }}>
        <div className="card">
          <h3>كم دقيقة قُضيت في كل مقرر؟</h3>
          <Bars
            rows={courseCourseRows.map((row) => [
              COURSE_LABELS[row.course] || row.course,
              row.seconds,
              formatDuration(row.seconds),
            ])}
            max={Math.max(...courseCourseRows.map((row) => row.seconds), 1)}
          />
        </div>
        <div className="card">
          <h3>مرّات الدخول حسب المقرر</h3>
          <Bars
            rows={courseCourseRows.map((row) => [
              COURSE_LABELS[row.course] || row.course,
              row.logins,
            ])}
            max={Math.max(...courseCourseRows.map((row) => row.logins), 1)}
          />
        </div>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <h3>كم دقيقة قضى كل شخص؟ (حسب المقرر)</h3>
        <Table
          head={['المستخدم', 'المدرسة', 'المقرر', 'مرّات الدخول', 'الوقت', 'آخر دخول']}
          rows={courseRows.slice(0, 60).map((row) => [
            row.name || row.nationalNumber,
            row.school || '—',
            COURSE_LABELS[row.course] || row.course,
            n(row.logins),
            formatDuration(row.seconds),
            formatArabicDateTime(row.lastSeenAt),
          ])}
          empty="لا توجد بيانات مقررات في هذه الفترة بعد."
        />
        {courseRows.length > 60 && (
          <p className="note">عرض أول 60 صفًا من {n(courseRows.length)}.</p>
        )}
      </div>
    </>
  );

  /** Look a tracked viewer/rater up in the full roster (guests included). */
  const findByNumber = useCallback(
    (nationalNumber: string): DirectoryUser | undefined => {
      if (!nationalNumber) return undefined;
      return (
        fullRoster.find((entry) => entry.nationalNumber === nationalNumber) ||
        directory.find((entry) => entry.nationalNumber === nationalNumber)
      );
    },
    [directory, fullRoster]
  );

  /** Per-user totals inside each content type (letters / numbers / awareness). */
  const typeUserRows = useMemo(() => {
    const map = new Map<
      string,
      {
        course: ContentCourse;
        nationalNumber: string;
        name: string;
        views: number;
        seconds: number;
      }
    >();

    contentViews.items.forEach((item) => {
      const course = contentCourse(item.contentType, item.contentId);
      (item.users || []).forEach((user) => {
        const key = `${course}|${user.nationalNumber || user.name}`;
        const agg =
          map.get(key) ||
          {
            course,
            nationalNumber: user.nationalNumber || '',
            name: user.name || '',
            views: 0,
            seconds: 0,
          };
        agg.views += user.views;
        agg.seconds += user.seconds;
        if (user.name) agg.name = user.name;
        map.set(key, agg);
      });
    });

    return Array.from(map.values())
      .map((row) => {
        const profile = findByNumber(row.nationalNumber);
        const isGuest = !row.nationalNumber || row.nationalNumber === 'anonymous';
        return {
          ...row,
          name: isGuest ? 'زائر غير مسجّل' : row.name || profile?.name || 'مستخدم',
          phone: profile?.phone || '',
          school: profile?.school || '',
          directorate: profile?.directorate || '',
        };
      })
      .sort((a, b) => b.seconds - a.seconds || b.views - a.views);
  }, [contentViews.items, findByNumber]);

  /** Views, seconds and item count per course (العربية / الإنجليزية / الأرقام / التوعية). */
  const contentCourseStats = useMemo(() => {
    const map = new Map<ContentCourse, { views: number; seconds: number; items: number }>();
    (Object.keys(CONTENT_COURSE_LABELS) as ContentCourse[]).forEach((course) =>
      map.set(course, { views: 0, seconds: 0, items: 0 })
    );
    contentViews.items.forEach((row) => {
      const course = contentCourse(row.contentType, row.contentId);
      const entry = map.get(course);
      if (!entry) return;
      entry.views += row.views;
      entry.seconds += row.seconds;
      entry.items += 1;
    });
    return map;
  }, [contentViews.items]);

  const [openRaters, setOpenRaters] = useState<string | null>(null);
  const [openUsers, setOpenUsers] = useState<string | null>(null);
  const [userType, setUserType] = useState<ContentCourse>('arabic');

  const closeContentPopup = useCallback(() => {
    setOpenUsers(null);
    setOpenRaters(null);
  }, []);

  useEffect(() => {
    if (!openUsers && !openRaters) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeContentPopup();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openUsers, openRaters, closeContentPopup]);

  const viewContentViews = (
    <>
      <div className="grid">
        <Kpi
          label="مجموع زيارات المحتوى"
          value={n(contentViews.types.reduce((sum, row) => sum + row.views, 0))}
        />
        <Kpi
          label="مجموع وقت التصفح"
          value={formatDuration(contentViews.items.reduce((sum, row) => sum + row.seconds, 0))}
        />
        <Kpi label="محتوى زاروه المستخدمون" value={n(contentViews.items.length)} />
        <Kpi
          label="محتوى قيّموه المستخدمون"
          value={n(contentViews.items.filter((row) => row.ratingsCount > 0).length)}
        />
        <Kpi
          label="مجموع النجوم"
          value={n(contentViews.items.reduce((sum, row) => sum + row.ratingsCount, 0))}
        />
        <Kpi
          label="متوسط تقييم المحتوى"
          value={
            contentViews.items.reduce((sum, row) => sum + row.ratingsCount, 0) > 0
              ? (
                  contentViews.items.reduce((sum, row) => sum + row.averageRating * row.ratingsCount, 0) /
                  contentViews.items.reduce((sum, row) => sum + row.ratingsCount, 0)
                ).toFixed(1)
              : '—'
          }
        />
        {(['arabic', 'english', 'math', 'awareness'] as ContentCourse[]).map((course) => (
          <Kpi
            key={course}
            label={CONTENT_COURSE_LABELS[course]}
            value={n(contentCourseStats.get(course)?.views || 0)}
          />
        ))}
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <h3>كل المحتوى — كم مرة زُرِع، وكم دقيقة، وبأي تقييم</h3>
        <Table
          head={['المحتوى', 'نشاط', 'مرّات الزيارة', 'عدد الأشخاص', 'الوقت', 'متوسط التقييم', 'من قيّم']}
          rows={contentViews.items.slice(0, 80).map((row) => {
            const key = `${row.contentType}|${row.contentId}`;
            return [
              CONTENT_COURSE_LABELS[contentCourse(row.contentType, row.contentId)],
              contentExerciseWithItem(row.contentType, row.contentId),
              n(row.views),
              row.users.length > 0 ? (
                <button
                  key={`u-${key}`}
                  type="button"
                  className="btn"
                  onClick={() => {
                    setOpenUsers(openUsers === key ? null : key);
                    setOpenRaters(null);
                  }}
                >
                  {`${n(row.users.length)} — عرض`}
                </button>
              ) : (
                n(row.viewers)
              ),
              formatDuration(row.seconds),
              row.ratingsCount > 0 ? `${row.averageRating} / 5 (${n(row.ratingsCount)})` : '—',
              row.raters.length > 0 ? (
                <button
                  key={`btn-${key}`}
                  type="button"
                  className="btn"
                  onClick={() => {
                    setOpenRaters(openRaters === key ? null : key);
                    setOpenUsers(null);
                  }}
                >
                  {`عرض (${n(row.raters.length)})`}
                </button>
              ) : (
                '—'
              ),
            ];
          })}
          empty="لا توجد زيارات محتوى في هذه الفترة بعد."
        />
        <p className="note">
          «الزيارة» تُحسب كلما فُتح درس أو رقم أو مقطع توعية. «الوقت» يُحسب من نبضة كل 30 ثانية
          ما دامت الصفحة مفتوحة، فيجمع الوقت لكل شخص على حدة.
        </p>
      </div>

      {openRaters && (
        <div className="modal-backdrop" onClick={closeContentPopup} role="presentation">
          <div
            className="modal-card modal-card--mid"
            role="dialog"
            aria-modal="true"
            aria-labelledby="content-raters-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-card__head">
              <h3 id="content-raters-title">
                من قيّم: {contentPopupTitle(openRaters, contentViews.items)}
              </h3>
              <button
                type="button"
                className="modal-close"
                onClick={closeContentPopup}
                aria-label="إغلاق"
              >
                ×
              </button>
            </div>
            <div className="modal-card__body">
              <Table
                head={['الاسم', 'الرقم الوطني', 'الهاتف', 'التقييم', 'التاريخ']}
                rows={(contentViews.items.find(
                  (row) => `${row.contentType}|${row.contentId}` === openRaters
                )?.raters || []).map((rater) => [
                  rater.name,
                  rater.nationalNumber || '—',
                  findByNumber(rater.nationalNumber)?.phone || '—',
                  `${rater.rating} / 5`,
                  formatArabicDateTime(rater.at),
                ])}
                empty="لا توجد تقييمات."
              />
            </div>
          </div>
        </div>
      )}

      {openUsers && (
        <div className="modal-backdrop" onClick={closeContentPopup} role="presentation">
          <div
            className="modal-card modal-card--wide"
            role="dialog"
            aria-modal="true"
            aria-labelledby="content-users-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-card__head">
              <h3 id="content-users-title">
                من دخل: {contentPopupTitle(openUsers, contentViews.items)}
              </h3>
              <button
                type="button"
                className="modal-close"
                onClick={closeContentPopup}
                aria-label="إغلاق"
              >
                ×
              </button>
            </div>
            <div className="modal-card__body">
              <Table
                head={['الاسم', 'الرقم الوطني', 'الهاتف', 'المدرسة', 'المديرية', 'مرّات الزيارة', 'الوقت']}
                rows={(contentViews.items.find(
                  (row) => `${row.contentType}|${row.contentId}` === openUsers
                )?.users || []).map((user) => {
                  const profile = findByNumber(user.nationalNumber);
                  const isGuest = !user.nationalNumber || user.nationalNumber === 'anonymous';
                  return [
                    isGuest ? 'زائر غير مسجّل' : user.name || profile?.name || 'مستخدم',
                    isGuest ? '—' : user.nationalNumber || '—',
                    profile?.phone || '—',
                    profile?.school || '—',
                    profile?.directorate || '—',
                    n(user.views),
                    formatDuration(user.seconds),
                  ];
                })}
                empty="لا يوجد مستخدمون مسجّلون لهذا المحتوى."
              />
              <p className="note">
                الوقت يُجمَع من نبضة كل 30 ثانية أثناء بقاء الصفحة مفتوحة، ويُحتسب لكل مستخدم على حدة.
                المرّات بلا هوية تظهر كسطر «زائر غير مسجّل»، وعدد «الأشخاص» في الجدول يعدّ
                الأشخاص المعروفين فقط.
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="card" style={{ marginTop: 12 }}>
        <h3>كم دقيقة قضى كل شخص؟ (حسب النوع)</h3>
        <div className="tabs" style={{ marginBottom: 10 }}>
          {([
            ['arabic', CONTENT_COURSE_LABELS.arabic],
            ['english', CONTENT_COURSE_LABELS.english],
            ['math', CONTENT_COURSE_LABELS.math],
            ['awareness', CONTENT_COURSE_LABELS.awareness],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={userType === value ? 'active' : ''}
              onClick={() => setUserType(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <Table
          head={[
            'الاسم',
            'الرقم الوطني',
            'الهاتف',
            'المدرسة',
            'المديرية',
            'مرّات الزيارة',
            'الوقت',
            'متوسط الوقت للزيارة',
          ]}
          rows={typeUserRows
            .filter((row) => row.course === userType)
            .map((row) => [
              row.name || 'مستخدم',
              row.nationalNumber || '—',
              row.phone || '—',
              row.school || '—',
              row.directorate || '—',
              n(row.views),
              formatDuration(row.seconds),
              formatDuration(row.views > 0 ? row.seconds / row.views : 0),
            ])}
          empty="لا توجد زيارات لهذا النوع في هذه الفترة."
        />
        <p className="note">
          الوقت لكل شخص داخل النوع المختار، الأطول وقتًا أولًا. زر «عرض» في جدول المحتوى أعلاه
          يفتح لك ما استعمله بالضبط.
        </p>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <h3>كم مرة زُرع كل نوع من المحتوى؟</h3>
        <Bars
          rows={(['arabic', 'english', 'math', 'awareness'] as ContentCourse[])
            .map(
              (course): [string, number, string] => [
                CONTENT_COURSE_LABELS[course],
                contentCourseStats.get(course)?.views || 0,
                `${n(contentCourseStats.get(course)?.views || 0)} زيارة · ${n(contentCourseStats.get(course)?.items || 0)} عنصر`,
              ]
            )
            .filter((row) => row[1] > 0)}
          max={Math.max(...Array.from(contentCourseStats.values()).map((row) => row.views), 1)}
        />
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <h3>أفضل المحتوى تقييمًا</h3>
        <Bars
          rows={[...contentViews.items]
            .filter((row) => row.ratingsCount > 0)
            .sort((a, b) => b.averageRating - a.averageRating || b.ratingsCount - a.ratingsCount)
            .slice(0, 10)
            .map((row) => [
              row.contentId.replace(/^en:/, '') + (row.contentId.startsWith('en:') ? ' (EN)' : ''),
              Math.round(row.averageRating * 100),
              `${row.averageRating} / 5 · ${n(row.ratingsCount)} تقييم`,
            ])}
          max={500}
        />
      </div>
    </>
  );

  const viewFeedback = (
    <>
      <div className="grid">
        <Kpi label="كل الطلبات والتحديثات" value={n(notifications.length)} />
        <Kpi label="بانتظار القرار" value={n(pendingRequests.length)} />
        <Kpi label="تمت المعالجة" value={n(resolvedRequests.length)} />
        <Kpi label="تعديلات على الملفات" value={n(updates.length)} />
      </div>
      <div className="grid g2" style={{ marginTop: 12 }}>
        <div className="card">
          <h3>حالة الطلبات</h3>
          <Bars
            rows={[
              ['بانتظار الرد', pendingRequests.length],
              ['تمت الموافقة', requests.filter((item) => item.status === 'approved').length],
              ['مرفوضة', requests.filter((item) => item.status === 'rejected').length],
            ]}
            max={Math.max(pendingRequests.length, 1)}
          />
        </div>
        <div className="card">
          <h3>التحديثات حسب النوع</h3>
          <Bars
            rows={[
              ['تحديثات ملف', updates.length],
              ['طلبات تعديل', requests.length],
            ]}
            max={Math.max(updates.length, 1)}
          />
        </div>
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <h3>أحدث الطلبات</h3>
        <Table
          head={['المستخدم', 'النوع', 'الحالة', 'التاريخ']}
          rows={notifications.slice(0, 8).map((item) => [
            item.userName,
            item.type === 'profile_edit_request' ? 'طلب تعديل ملف' : 'تحديث ملف',
            item.type === 'profile_edit_request' ? (
              <Badge key="s" tone={(item.status || 'pending') === 'pending' ? 'wn' : item.status === 'approved' ? 'ok' : 'er'}>
                {(item.status || 'pending') === 'pending' ? 'بانتظار' : item.status === 'approved' ? 'موافقة' : 'رفض'}
              </Badge>
            ) : (
              <Badge key="s" tone="ok">
                تحديث
              </Badge>
            ),
            formatArabicDateTime(item.timestamp),
          ])}
        />
      </div>
    </>
  );

  const viewUsers = (
    <>
      <div className="grid">
        <Kpi label="حسابات على المنصة" value={n(directory.length)} />
        <Kpi label="أشخاص دخلوا" value={n(activeUsers)} />
        <Kpi label="لم يدخلوا" value={n(inactiveUsers)} />
        <Kpi
          label="متوسط المرّات لكل شخص"
          value={n(activeUsers > 0 ? Math.round(totalLogins / activeUsers) : 0)}
        />
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <h3>من دخل خلال الفترة</h3>
        <div className="sn">
          {['الكل', 'معلم', 'ولي أمر', 'طالب', 'مشرف'].map((label) => (
            <button
              type="button"
              key={label}
              className={roleFilter === label ? 'on' : ''}
              onClick={() => setRoleFilter(label)}
            >
              {label}
            </button>
          ))}
        </div>
        <Table
          head={['#', 'الاسم', 'النوع', 'المدرسة', 'المديرية', 'الهاتف', 'مرّات الدخول', 'آخر دخول']}
          rows={users.slice(0, 60).map((user, index) => {
            const record = directoryByNumber.get(user.nationalNumber);
            return [
              n(index + 1),
              user.name,
              <Badge key="r" tone="gr">
                {ROLE_LABELS[record?.role || user.role || ''] ||
                  record?.role ||
                  user.role ||
                  '—'}
              </Badge>,
              user.school || '—',
              record ? dirOfUser(record) : dirForSchool(user.school) || '—',
              record?.phone || '—',
              n(user.loginCount),
              formatArabicDateTime(user.lastLogin),
            ];
          })}
        />
        <p className="note">تُعرض أول 60 صفًا · يمكن تصدير القائمة كاملة من مركز التقارير.</p>
      </div>
    </>
  );

  const viewLogins = (
    <>
      <div className="grid">
        <Kpi label="مجموع مرّات الدخول" value={n(totalLogins)} />
        <Kpi label="أيام فيها دخول" value={n(daily.filter((point) => point.count > 0).length)} />
        <Kpi label="أعلى يوم" value={n(busiest ? busiest.count : 0)} />
        <Kpi
          label="متوسط المرّات في اليوم"
          value={n(daily.length > 0 ? Math.round(totalLogins / daily.length) : 0)}
        />
      </div>
      <div className="grid g2" style={{ marginTop: 12 }}>
        <div className="card">
          <h3>الدخول حسب اليوم</h3>
          <DualLine a={loginSeries} b={activeSeries} labels={dayLabels} />
        </div>
        <div className="card">
          <h3>آخر مرّات الدخول</h3>
          <Table
            head={['المستخدم', 'المدرسة', 'وقت الدخول']}
            rows={[...events]
              .sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime())
              .slice(0, 12)
              .map((event) => [
                event.name || 'غير معروف',
                event.school || '—',
                formatArabicDateTime(event.timestamp),
              ])}
          />
        </div>
      </div>
    </>
  );

  const viewDataQuality = (
    <div className="card">
      <h3>مشاكل البيانات</h3>
      <Table
        head={['نوع المشكلة', 'السجلات', 'النسبة', 'إجراء']}
        rows={[
          ...dataIssues.map((issue) => [
            issue.label,
            n(issue.count),
            `${directory.length > 0 ? Math.round((issue.count / directory.length) * 100) : 0}%`,
            <button
              key={issue.label}
              type="button"
              className="btn"
              onClick={() => csvFor('قائمة-المتأثرين', ['النوع', 'العدد'], [[issue.label, issue.count]])}
            >
              {issue.action}
            </button>,
          ]),
          ['لم يدخلوا خلال الفترة', n(inactiveUsers), `${directory.length > 0 ? Math.round((inactiveUsers / directory.length) * 100) : 0}%`, '—'],
        ]}
      />
      <p className="note">تُحسب المشاكل من دليل المستخدمين الحالي مباشرةً.</p>
    </div>
  );

  const viewChangelog = (
    <div className="card">
      <h3>سجل تعديلات بيانات المستخدمين</h3>
      <Table
        head={['المستخدم', 'الحقل', 'القديمة', 'الجديدة', 'الحالة', 'التاريخ']}
        rows={notifications.slice(0, 20).flatMap((item) =>
          item.changes.slice(0, 1).map((change) => [
            item.userName,
            ROLE_LABELS[change.field] || change.field,
            change.oldValue || '—',
            change.newValue || '—',
            item.type === 'profile_edit_request' ? (
              <Badge key="s" tone={(item.status || 'pending') === 'pending' ? 'wn' : item.status === 'approved' ? 'ok' : 'er'}>
                {(item.status || 'pending') === 'pending' ? 'بانتظار' : item.status === 'approved' ? 'موافقة' : 'رفض'}
              </Badge>
            ) : (
              <Badge key="s" tone="gr">مسجّل</Badge>
            ),
            formatArabicDateTime(item.timestamp),
          ])
        )}
      />
      <p className="note">لا تُحذف القيم القديمة نهائيًا.</p>
    </div>
  );

  const viewReportCenter = (
    <div className="card">
      <h3>مركز التقارير</h3>
      <Table
        head={['التقرير', 'التصدير']}
        rows={[
          ['تقرير تنفيذي للإدارة العليا', <button key="1" type="button" className="btn" onClick={printReport}>PDF</button>],
          ['الدخول والأشخاص', <button key="2" type="button" className="btn" onClick={() => csvFor('الدخول', ['اليوم', 'مرّات الدخول', 'أشخاص دخلوا'], dayLabels.map((day, i) => [day, loginSeries[i], activeSeries[i]]))}>CSV</button>],
          ['المستخدمون حسب النوع', <button key="3" type="button" className="btn" onClick={() => csvFor('المستخدمون-حسب-النوع', ['النوع', 'العدد'], roleRows)}>CSV</button>],
          ['المدارس ومرّات الدخول', <button key="4" type="button" className="btn" onClick={exportMain}>CSV</button>],
          [
            'التقرير حسب المديريات',
            <button
              key="4b"
              type="button"
              className="btn"
              onClick={() =>
                csvFor(
                  'المديريات',
                  ['المديرية', 'المدارس', 'حسابات', 'أشخاص دخلوا', 'مرّات الدخول'],
                  directorateRows.map((row) => [
                    row.directorate,
                    row.schoolsCount,
                    row.accounts,
                    row.activeUsers,
                    row.logins,
                  ])
                )
              }
            >
              CSV
            </button>,
          ],
          ['الأشخاص الذين دخلوا', <button key="5" type="button" className="btn" onClick={() => csvFor(
              'الأشخاص-الذين-دخلوا',
              ['الاسم', 'الرقم الوطني', 'المدرسة', 'المديرية', 'الهاتف', 'مرّات الدخول', 'آخر دخول'],
              users.map((user) => {
                const record = directoryByNumber.get(user.nationalNumber);
                return [
                  user.name,
                  user.nationalNumber,
                  user.school,
                  record ? dirOfUser(record) : dirForSchool(user.school),
                  record?.phone || '',
                  user.loginCount,
                  user.lastLogin || '',
                ];
              })
            )}>CSV</button>],
          ['الطلبات والاستفسارات', <button key="6" type="button" className="btn" onClick={() => csvFor('الطلبات', ['المستخدم', 'النوع', 'الحالة', 'التاريخ'], notifications.map((item) => [item.userName, item.type, item.status || '—', item.timestamp]))}>CSV</button>],
          ['جودة البيانات', <button key="7" type="button" className="btn" onClick={() => csvFor('جودة-البيانات', ['المشكلة', 'العدد'], dataIssues.map((issue) => [issue.label, issue.count]))}>CSV</button>],
        ]}
      />
      <p className="note">كل تقرير متاح للتصدير بصيغة CSV، وتقرير الإدارة العليا متاح للطباعة PDF.</p>
    </div>
  );

  const views: Record<TabId, React.ReactNode> = {
    ov: viewOverview,
    fd: viewSchools,
    dir: viewDirectorates,
    co: viewCourses,
    cv: viewContentViews,
    fb: viewFeedback,
    us: viewUsers,
    lg: viewLogins,
    dq: viewDataQuality,
    ch: viewChangelog,
    rc: viewReportCenter,
  };

  if (loading && schools.length === 0 && daily.length === 0) {
    return <Loading label="جارٍ بناء التقرير" />;
  }

  return (
    <div className="rt" dir="rtl" data-theme="light">
      <header>
        <div>
          <h1>أصواتٌ تُرى — لوحة التقارير</h1>
          <small>جمعية جائزة الملكة رانيا العبدالله للتميز التربوي</small>
        </div>
        <div className="seg" id="role">
          <button type="button" className={role === 'ex' ? 'on' : ''} onClick={() => setRole('ex')}>
            الإدارة العليا
          </button>
          <button type="button" className={role === 'ad' ? 'on' : ''} onClick={() => setRole('ad')}>
            الأدمن
          </button>
        </div>
      </header>

      <div className="demo">
        الفترة المعروضة: {periodFrom && periodTo ? `${formatArabicDate(periodFrom)} — ${formatArabicDate(periodTo)}` : 'كل الفترات'} · {n(totalLogins)} عملية دخول
      </div>

      <div className="tabs" id="tabs">
        {TABS[role].map((id) => (
          <button type="button" key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
            {TAB_LABELS[id]}
          </button>
        ))}
      </div>

      <main>
        <div className="bar">
          <label>الفترة:</label>
          <select value={period} onChange={(event) => setPeriod(event.target.value)}>
            <option value="1">كل الفترات</option>
            <option value="day">اليوم</option>
            <option value="7">آخر 7 أيام</option>
            <option value="30">آخر 30 يومًا</option>
            <option value="month">هذا الشهر</option>
          </select>
          <label>نوع المستخدم:</label>
          <select value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)}>
            <option>الكل</option>
            <option>معلّم</option>
            <option>ولي أمر</option>
            <option>طالب</option>
            <option>مشرف</option>
          </select>
          <label>المديرية:</label>
          <select value={dirFilter} onChange={(event) => setDirFilter(event.target.value)}>
            <option>الكل</option>
            {dirOptions.map((dir) => (
              <option key={dir}>{dir}</option>
            ))}
          </select>
          <label>المدرسة:</label>
          <select value={schoolFilter} onChange={(event) => setSchoolFilter(event.target.value)}>
            <option>الكل</option>
            {schoolOptions.map((school) => (
              <option key={school}>{school}</option>
            ))}
          </select>
          <span style={{ flex: 1 }} />
          <button type="button" className="btn" onClick={exportMain} disabled={totalLogins === 0}>
            Excel
          </button>
          <button type="button" className="btn" onClick={printReport} disabled={totalLogins === 0}>
            PDF
          </button>
          <button type="button" className="btn" onClick={exportMain} disabled={totalLogins === 0}>
            CSV
          </button>
        </div>

        {error && (
          <div className="note" style={{ color: 'var(--er)' }}>
            {error}
          </div>
        )}

        <div id="v">{views[tab]}</div>
      </main>

      {toast && <div id="toast" className="s">{toast}</div>}
    </div>
  );
};

export default ReportsPage;
