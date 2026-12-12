import { renderHook, act } from '@testing-library/react';
import { useCourseTracking } from './useCourseTracking';
import { AUTH_STORAGE_KEY } from '../utils/auth';

jest.mock('../utils/api', () => ({
  apiFetch: jest.fn(),
}));

const { apiFetch } = jest.requireMock('../utils/api') as { apiFetch: jest.Mock };

interface Sent {
  course: string;
  seconds: number;
  open: boolean;
}

function signIn() {
  localStorage.setItem(
    AUTH_STORAGE_KEY,
    JSON.stringify({
      isAuthenticated: true,
      user: { nationalNumber: '9781048130', name: 'زياد', role: 'parent', school: 'ماركا' },
    })
  );
}

/** Every heartbeat that was sent, in order. */
function sent(): Sent[] {
  return apiFetch.mock.calls
    .filter(([url]) => url === '/api/track-course')
    .map(([, init]) => JSON.parse(init.body));
}

function tick(milliseconds = 30000) {
  act(() => {
    jest.advanceTimersByTime(milliseconds);
  });
}

describe('useCourseTracking', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    localStorage.clear();
    signIn();
    // The letters language choice — the value that used to be posted for every page.
    localStorage.setItem('currentCourse', 'arabic');
    window.history.pushState({}, '', '/');
    apiFetch.mockReset();
    apiFetch.mockResolvedValue({});
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('reports the numbers page as math, not as the letters language', () => {
    window.history.pushState({}, '', '/numbers');
    const { unmount } = renderHook(() => useCourseTracking());

    tick();

    expect(sent()).toEqual([{ nationalNumber: '9781048130', name: 'زياد', school: 'ماركا', course: 'math', seconds: 30, open: true }]);
    unmount();
  });

  it('reports the awareness page as awareness', () => {
    window.history.pushState({}, '', '/awareness');
    const { unmount } = renderHook(() => useCourseTracking());

    tick();

    expect(sent()[0].course).toBe('awareness');
    unmount();
  });

  it('reports a numbers worksheet as math', () => {
    window.history.pushState({}, '', '/worksheet/7');
    const { unmount } = renderHook(() => useCourseTracking());

    tick();

    expect(sent()[0].course).toBe('math');
    unmount();
  });

  it('keeps the letters page on the learner language choice', () => {
    localStorage.setItem('currentCourse', 'english');
    window.history.pushState({}, '', '/letters');
    const { unmount } = renderHook(() => useCourseTracking());

    tick();

    expect(sent()[0].course).toBe('english');
    unmount();
  });

  it('sends nothing on a page that is not a course', () => {
    window.history.pushState({}, '', '/profile');
    const { unmount } = renderHook(() => useCourseTracking());

    tick();
    tick();

    expect(sent()).toEqual([]);
    unmount();
  });

  it('counts one open per section entry, not one per heartbeat', () => {
    window.history.pushState({}, '', '/numbers');
    const { unmount } = renderHook(() => useCourseTracking());

    tick();
    tick();
    tick();

    expect(sent().map((payload) => payload.open)).toEqual([true, false, false]);
    unmount();
  });

  it('does not count a new open while moving inside the same section', () => {
    window.history.pushState({}, '', '/numbers');
    const { unmount } = renderHook(() => useCourseTracking());

    tick();
    window.history.pushState({}, '', '/worksheet/3');
    tick();

    expect(sent().map((payload) => [payload.course, payload.open])).toEqual([
      ['math', true],
      ['math', false],
    ]);
    unmount();
  });

  it('counts a new open after leaving the course and coming back', () => {
    window.history.pushState({}, '', '/numbers');
    const { unmount } = renderHook(() => useCourseTracking());

    tick();
    window.history.pushState({}, '', '/profile');
    tick();
    window.history.pushState({}, '', '/numbers');
    tick();

    expect(sent().map((payload) => payload.open)).toEqual([true, true]);
    unmount();
  });

  it('follows the learner when they move between sections', () => {
    window.history.pushState({}, '', '/letters');
    const { unmount } = renderHook(() => useCourseTracking());

    tick();
    window.history.pushState({}, '', '/numbers');
    tick();
    window.history.pushState({}, '', '/awareness');
    tick();

    expect(sent().map((payload) => payload.course)).toEqual(['arabic', 'math', 'awareness']);
    expect(sent().map((payload) => payload.open)).toEqual([true, true, true]);
    unmount();
  });

  it('sends the elapsed seconds with the course', () => {
    window.history.pushState({}, '', '/numbers');
    const { unmount } = renderHook(() => useCourseTracking());

    tick(30000);

    expect(sent()[0]).toMatchObject({ course: 'math', seconds: 30 });
    unmount();
  });
});
