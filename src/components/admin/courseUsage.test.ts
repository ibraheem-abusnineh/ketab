import { buildCourseTotals, courseLabel } from './courseUsage';

describe('buildCourseTotals', () => {
  it('always returns one row per course, zeros included', () => {
    const totals = buildCourseTotals([]);
    expect(totals.map((row) => row.course)).toEqual(['arabic', 'english', 'math', 'awareness']);
    totals.forEach((row) => {
      expect(row).toEqual({ course: row.course, opens: 0, seconds: 0, users: 0 });
    });
  });

  it('keeps an unused course visible with 0 next to the used ones', () => {
    const totals = buildCourseTotals([
      { nationalNumber: '1', course: 'arabic', opens: 40, seconds: 31590 },
      { nationalNumber: '2', course: 'english', opens: 5, seconds: 427 },
    ]);

    expect(totals).toEqual([
      { course: 'arabic', opens: 40, seconds: 31590, users: 1 },
      { course: 'english', opens: 5, seconds: 427, users: 1 },
      { course: 'math', opens: 0, seconds: 0, users: 0 },
      { course: 'awareness', opens: 0, seconds: 0, users: 0 },
    ]);
  });

  it('sums rows per course and counts each learner once', () => {
    const totals = buildCourseTotals([
      { nationalNumber: '1', course: 'math', opens: 2, seconds: 60 },
      { nationalNumber: '1', course: 'math', opens: 1, seconds: 90 },
      { nationalNumber: '2', course: 'math', opens: 1, seconds: 30 },
    ]);

    const math = totals.find((row) => row.course === 'math')!;
    expect(math).toEqual({ course: 'math', opens: 4, seconds: 180, users: 2 });
  });

  it('sorts by time, so a used course comes before an unused one', () => {
    const totals = buildCourseTotals([
      { nationalNumber: '1', course: 'awareness', opens: 1, seconds: 30 },
    ]);
    expect(totals.map((row) => row.course)).toEqual(['awareness', 'arabic', 'english', 'math']);
  });

  it('appends an unknown course instead of dropping its time', () => {
    const totals = buildCourseTotals([
      { nationalNumber: '1', course: 'science', opens: 1, seconds: 10 },
    ]);
    expect(totals.map((row) => row.course)).toContain('science');
    expect(totals[0].course).toBe('science');
  });
});

describe('courseLabel', () => {
  it('uses the shared admin vocabulary', () => {
    expect(courseLabel('arabic')).toBe('العربية');
    expect(courseLabel('english')).toBe('الإنجليزية');
    expect(courseLabel('math')).toBe('الأرقام');
    expect(courseLabel('awareness')).toBe('التوعية');
  });

  it('falls back to the raw id for an unknown course', () => {
    expect(courseLabel('science')).toBe('science');
  });
});
