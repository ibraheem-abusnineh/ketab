import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../../utils/api';
import { buildQuery, getJson, UsersResponse, VisitsResponse } from '../api';
import { normalizeSchoolName } from '../../../data/schoolDirectory';
import { DailyPoint, HourlyPoint, SchoolStat, UserHistoryRow, VisitEvent } from '../types';
import {
  Banner,
  Kpi,
  Loading,
  PageHeader,
  formatDateTime,
  formatNumber,
} from '../ui';
import {
  aggregateHourly,
  aggregateSchools,
  aggregateUsers,
  countRegisteredSchools,
  countRegisteredUsers,
  dailySpan,
  filterActivityEvents,
} from '../accountRules';
import ChartFrame from '../charts/ChartFrame';
import ColumnChart from '../charts/ColumnChart';
import BarChart from '../charts/BarChart';
import DonutChart from '../charts/DonutChart';
import Icon from '../Icons';

type PeriodType = 'all' | 'day' | 'week' | 'month' | 'custom';

const PERIODS: Array<{ id: PeriodType; label: string }> = [
  { id: 'all', label: 'كل الفترات' },
  { id: 'day', label: 'اليوم' },
  { id: 'week', label: 'آخر 7 أيام' },
  { id: 'month', label: 'آخر 30 يومًا' },
  { id: 'custom', label: 'فترة مخصصة' },
];

function toDayString(date: Date): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function rangeFor(period: PeriodType, customStart: string, customEnd: string) {
  const now = new Date();
  if (period === 'all') return null;
  if (period === 'custom') {
    if (!customStart || !customEnd) return null;
    return { startDate: customStart, endDate: customEnd };
  }
  if (period === 'day') {
    return { startDate: toDayString(now), endDate: toDayString(now) };
  }
  const start = new Date(now);
  start.setDate(now.getDate() - (period === 'week' ? 7 : 30));
  return { startDate: toDayString(start), endDate: toDayString(now) };
}


const DAY_NAMES = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

/**
 * Heatmap opacity ramp.
 *
 * The old scale ran 0.04 → 0.95 and the legend started at 0.08, so the
 * quietest cells and the first swatch were effectively invisible (1.07:1
 * against white). The ramp now starts at 0.35 — a clearly visible tint —
 * and still leaves 0.95 for the busiest hour.
 */
const USAGE_ALPHAS = [0.35, 0.5, 0.65, 0.8, 0.95];

function usageAlpha(value: number, max: number): number {
  if (value <= 0) return 0.1; // empty slot: present, but obviously not data
  const rank = value / max; // 0..1
  const first = USAGE_ALPHAS[0];
  return first + rank * (USAGE_ALPHAS[USAGE_ALPHAS.length - 1] - first);
}

/** 7 (days) × 24 (hours) usage grid built from the raw login events. */
const UsageTimes: React.FC<{ events: VisitEvent[] }> = ({ events }) => {
  const { grid, max } = React.useMemo(() => {
    const cells = Array.from({ length: 7 }, () => Array(24).fill(0) as number[]);
    let peak = 0;
    events.forEach((event) => {
      if (!event.timestamp) return;
      const instant = new Date(event.timestamp);
      if (Number.isNaN(instant.getTime())) return;
      const amman = new Date(instant.toLocaleString('en-US', { timeZone: 'Asia/Amman' }));
      const day = amman.getDay();
      const hour = amman.getHours();
      cells[day][hour] += 1;
      if (cells[day][hour] > peak) peak = cells[day][hour];
    });
    return { grid: cells, max: peak };
  }, [events]);

  if (max === 0) {
    return <div className="chart-empty">لا توجد بيانات في هذه الفترة</div>;
  }

  return (
    <div className="usage">
      <div className="usage__scroll">
        <div className="usage__grid">
          <span />
          {Array.from({ length: 24 }, (_, hour) => (
            <span className="usage__hour" key={`h-${hour}`}>
              {hour % 2 === 0 ? `${hour}`.padStart(2, '0') : ''}
            </span>
          ))}
          {grid.map((row, dayIndex) => (
            <React.Fragment key={DAY_NAMES[dayIndex]}>
              <span className="usage__day">{DAY_NAMES[dayIndex]}</span>
              {row.map((value, hour) => {
                const alpha = usageAlpha(value, max);
                return (
                  <span
                    className="usage__cell"
                    key={`${dayIndex}-${hour}`}
                    title={`${DAY_NAMES[dayIndex]} ${`${hour}`.padStart(2, '0')}:00 — ${formatNumber(value)} مرّة دخول`}
                    style={{ background: `rgba(132, 51, 60, ${alpha.toFixed(2)})` }}
                  />
                );
              })}
            </React.Fragment>
          ))}
        </div>
      </div>
      <div className="usage__legend">
        <span>أقل</span>
        {USAGE_ALPHAS.map((alpha) => (
          <span
            key={alpha}
            className="usage__swatch"
            style={{ background: `rgba(132, 51, 60, ${alpha})` }}
          />
        ))}
        <span>أكثر</span>
        <span className="usage__max">أعلى قيمة: {formatNumber(max)}</span>
      </div>
    </div>
  );
};

const StatisticsPage: React.FC = () => {
  const [period, setPeriod] = useState<PeriodType>('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [totalVisits, setTotalVisits] = useState(0);
  const [filteredCount, setFilteredCount] = useState(0);
  const [schools, setSchools] = useState<SchoolStat[]>([]);
  const [userHistory, setUserHistory] = useState<UserHistoryRow[]>([]);
  const [daily, setDaily] = useState<DailyPoint[]>([]);
  const [hourly, setHourly] = useState<HourlyPoint[]>([]);
  const [visits, setVisits] = useState<VisitEvent[]>([]);
  const [directory, setDirectory] = useState<UsersResponse['users']>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetMessage, setResetMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const fetchStatistics = useCallback(async () => {
    try {
      setLoading(true);
      const range = rangeFor(period, customStart, customEnd);
      const query = buildQuery({
        startDate: range?.startDate,
        endDate: range?.endDate,
      });

      const [visitRows, directoryData] = await Promise.all([
        getJson<VisitsResponse>(`/api/stats/visits${query}`),
        getJson<UsersResponse>('/api/users'),
      ]);

      // Every figure on this page is derived from the learner-filtered
      // event list, so the KPIs, the charts and the reports page all count
      // the same thing. /api/stats/by-school, /api/stats/by-time and
      // /api/visit-count are no longer used for maths here: they applied
      // different filters and produced different totals for one period.
      const directory = directoryData.users || [];
      const events = filterActivityEvents(visitRows.visits || [], directory);

      setTotalVisits(events.length);
      setDirectory(directory);
      setSchools(
        aggregateSchools(events).map((row) => ({
          school: row.school,
          visitCount: row.loginCount,
          uniqueUsers: row.uniqueUsers,
        }))
      );
      setUserHistory(
        aggregateUsers(events, directory).map((row) => ({
          nationalNumber: row.nationalNumber,
          name: row.name,
          school: row.school,
          loginCount: row.loginCount,
          lastLogin: row.lastLogin,
        }))
      );
      setDaily(
        dailySpan(events, range?.startDate || undefined, range?.endDate || undefined)
      );
      setHourly(aggregateHourly(events));
      setVisits(events);
      setFilteredCount(events.length);
      setError('');
    } catch (err: any) {
      setError(err.message || 'تعذّرت قراءة الإحصاءات.');
    } finally {
      setLoading(false);
    }
  }, [period, customStart, customEnd]);

  useEffect(() => {
    fetchStatistics();
    const interval = setInterval(fetchStatistics, 25000);
    return () => clearInterval(interval);
  }, [fetchStatistics]);

  const avgPerDay = daily.length > 0 ? Math.round(filteredCount / daily.length) : 0;
  /** Registered accounts, defined once in accountRules so every page agrees. */
  const registeredUsers = useMemo(() => countRegisteredUsers(directory), [directory]);
  /** Schools that hold at least one learner account (independent of logins). */
  const registeredSchools = useMemo(
    () => countRegisteredSchools(directory, normalizeSchoolName),
    [directory]
  );

  const fullDay = useMemo(() => {
    const counts = new Map<number, number>();
    hourly.forEach((point) => counts.set(point.hour, point.count));
    return Array.from({ length: 24 }, (_, hour) => ({
      label: `${hour}`.padStart(2, '0'),
      value: counts.get(hour) || 0,
    }));
  }, [hourly]);

  const recent = useMemo(
    () =>
      [...visits]
        .sort((a, b) => {
          const aTime = a.timestamp ? new Date(a.timestamp).getTime() : 0;
          const bTime = b.timestamp ? new Date(b.timestamp).getTime() : 0;
          return bTime - aTime;
        })
        .slice(0, 8),
    [visits]
  );

  const periodLabel =
    PERIODS.find((item) => item.id === period)?.label || 'كل الفترات';

  const handleReset = async () => {
    try {
      setResetting(true);
      const response = await apiFetch('/api/admin/reset-visits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmed: true }),
      });
      const data = await response.json();
      setResetMessage({ tone: 'success', text: data.message || 'تمت إعادة تعيين بيانات الزيارات.' });
      setResetOpen(false);
      await fetchStatistics();
      setTimeout(() => setResetMessage(null), 5000);
    } catch (err: any) {
      setResetMessage({ tone: 'error', text: err.message || 'تعذّرت إعادة تعيين العدّاد.' });
    } finally {
      setResetting(false);
    }
  };

  if (loading && totalVisits === 0 && daily.length === 0) {
    return <Loading label="جارٍ عدّ عمليات الدخول" />;
  }

  return (
    <div>
      <PageHeader
        title=""
        actions={
          <button type="button" className="btn" onClick={fetchStatistics} disabled={loading}>
            <Icon name="refresh" size={14} />
            {loading ? 'جارٍ التحديث…' : 'تحديث'}
          </button>
        }
      />

      {error && (
        <Banner
          tone="error"
          action={
            <button type="button" className="btn btn--sm" onClick={fetchStatistics}>
              إعادة المحاولة
            </button>
          }
        >
          {error}
        </Banner>
      )}

      {resetMessage && <Banner tone={resetMessage.tone}>{resetMessage.text}</Banner>}

      <div className="period-bar">
        <span className="period-bar__label">الفترة</span>
        <div className="chip-row">
          {PERIODS.map((item) => (
            <button
              type="button"
              key={item.id}
              className={`chip ${period === item.id ? 'active' : ''}`}
              onClick={() => setPeriod(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        {period === 'custom' && (
          <div className="date-pair">
            <input
              className="input"
              type="date"
              value={customStart}
              onChange={(event) => setCustomStart(event.target.value)}
              aria-label="تاريخ البدء"
            />
            <span className="date-pair__sep">إلى</span>
            <input
              className="input"
              type="date"
              value={customEnd}
              onChange={(event) => setCustomEnd(event.target.value)}
              aria-label="تاريخ الانتهاء"
            />
          </div>
        )}
        <span className="period-bar__spacer" />
        <span className="report-note">
          {period === 'all' ? `${daily.length} يومًا في السجل` : `عرض ${periodLabel}`}
        </span>
      </div>

      <div className="kpi-grid">
        <Kpi
          label="مجموع مرّات الدخول"
          value={formatNumber(filteredCount)}
          hint="كل مرة دخل فيها أي مستخدم"
        />
        <Kpi
          label="مدارس سجّلت دخولًا"
          value={formatNumber(schools.length)}
          hint="خلال الفترة المحددة"
        />
        <Kpi
          label="أشخاص دخلوا المنصة"
          value={formatNumber(userHistory.length)}
          hint="لديهم دخول واحد على الأقل"
        />
        <Kpi
          label="حسابات على المنصة"
          value={formatNumber(registeredUsers)}
          hint="أهل أم زائر"
        />
        <Kpi
          label="مدارس مسجّلة"
          value={formatNumber(registeredSchools)}
          hint="لديها حسابات على المنصة"
        />
        <Kpi
          label="متوسط المرّات في اليوم"
          value={formatNumber(avgPerDay)}
          hint="مقسومة على أيام السجل"
        />
      </div>

      <div className="chart-grid">
        {/* #1 + #2: the daily chart plate is removed. With a single day in
            range it drew one dot, and the hourly chart below already covers
            intra-day distribution, so the plate was either empty or redundant. */}

        <ChartFrame
          className="a-col-4"
          title="توزيع مرّات الدخول على المدارس"
        >
          <DonutChart
            data={schools.map((school) => ({
              label: school.school,
              value: school.visitCount,
            }))}
            centerValue={filteredCount}
            centerLabel="مرّات دخول"
            valueLabel="مرّات دخول"
          />
        </ChartFrame>

        <ChartFrame
          className="a-col-7"
          title="المدارس الأكثر دخولًا"
        >
          <BarChart
            data={schools.slice(0, 9).map((school) => ({
              label: school.school || 'غير معروف',
              value: school.visitCount,
              meta: `${school.uniqueUsers} شخص مختلف`,
            }))}
            valueLabel="عمليات الدخول"
          />
        </ChartFrame>

        <ChartFrame
          className="a-col-12"
          title="عدد عمليات الدخول في كل ساعة من ساعات اليوم (00–23)"
        >
          <ColumnChart data={fullDay} height={250} valueLabel="عمليات الدخول" />
        </ChartFrame>

        <ChartFrame
          className="a-col-12"
          title="متى دخل الناس؟ (اليوم × الساعة)"
        >
          <UsageTimes events={visits} />
        </ChartFrame>

        <ChartFrame
          className="a-col-6"
          title="الأكثر دخولًا"
          subtitle="الأكثر دخولًا في الفترة"
        >
          <BarChart
            data={userHistory.slice(0, 10).map((user) => ({
              label: user.name || 'غير معروف',
              value: user.loginCount,
              meta: user.school || 'لا توجد مدرسة',
            }))}
            valueLabel="عمليات الدخول"
          />
        </ChartFrame>

        <ChartFrame
          className="a-col-6"
          title="آخر عمليات الدخول"
          subtitle="آخر عمليات الدخول، الأحدث أولًا"
        >
          {recent.length === 0 ? (
            <div className="chart-empty">لا توجد زيارات في هذه الفترة</div>
          ) : (
            <div className="table-wrap" style={{ border: 0 }}>
              <table className="ledger">
                <thead>
                  <tr>
                    <th>الوقت</th>
                    <th>الشخص</th>
                    <th>المدرسة</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((event, index) => (
                    <tr key={`${event.nationalNumber}-${index}`}>
                      <td className="num">{formatDateTime(event.timestamp)}</td>
                      <td>{event.name || 'غير معروف'}</td>
                      <td className="muted">{event.school || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </ChartFrame>
      </div>

      <div className="section-rule">
        <span className="section-rule__label">الصيانة</span>
        <span className="section-rule__line" />
      </div>

      <div className="danger-zone">
        <div>
          <div className="danger-zone__title">إعادة تعيين عدّاد الزيارات</div>
          <div className="danger-zone__body">
            يمسح كل عمليات الدخول المسجّلة والعدّاد الكلي. لا يمكن التراجع عن هذا الإجراء.
          </div>
        </div>
        <button type="button" className="btn btn--danger" onClick={() => setResetOpen(true)} disabled={resetting}>
          {resetting ? 'جارٍ إعادة التعيين…' : 'إعادة تعيين بيانات الزيارات'}
        </button>
      </div>

      {resetOpen && (
        <div className="modal-backdrop" onClick={() => setResetOpen(false)}>
          <div className="modal-card" onClick={(event) => event.stopPropagation()}>
            <div className="modal-card__head">
              <h3>إعادة تعيين بيانات الزيارات</h3>
              <button type="button" className="modal-close" onClick={() => setResetOpen(false)} aria-label="إغلاق">
                ×
              </button>
            </div>
            <div className="modal-card__body">
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6 }}>
                يمسح هذا عدّاد الزيارات وكل سجل عمليات الدخول. لا تتأثر المدارس والمستخدمون
                والمقررات.
              </p>
              <div className="banner banner--error" style={{ marginTop: 14, marginBottom: 0 }}>
                لا يمكن التراجع عن هذا الإجراء.
              </div>
            </div>
            <div className="modal-card__foot">
              <button type="button" className="btn" onClick={() => setResetOpen(false)} disabled={resetting}>
                إلغاء
              </button>
              <button type="button" className="btn btn--danger" onClick={handleReset} disabled={resetting}>
                {resetting ? 'جارٍ إعادة التعيين…' : 'نعم، أعد تعيين كل شيء'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StatisticsPage;
