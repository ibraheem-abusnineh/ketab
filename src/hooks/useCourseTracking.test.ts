import { renderHook, act } from '@testing-library/react';
import { useCourseTracking } from './useCourseTracking';
import { AUTH_STORAGE_KEY } from '../utils/auth';

jest.mock('../utils/api', () => ({
  apiFetch: jest.fn(),
}));

const { apiFetch } = jest.requireMock('../utils/api') as { apiFetch: jest.Mock };

function signIn() {
  localStorage.setItem(
    AUTH_STORAGE_KEY,
    JSON.stringify({
      isAuthenticated: true,
      user: { nationalNumber: '9781048130', name: 'زياد', role: 'parent', school: 'ماركا' },
    })
  );
}

/** The course each heartbeat reported, in order. */
function sentCourses(): string[] {
  return apiFetch.mock.calls
    .filter(([url]) => url === '/api/track-course')
    .map(([, init]) => JSON.parse(init.body).course);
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

    expect(sentCourses()).toEqual(['math']);
    unmount();
  });

  it('reports the awareness page as awareness', () => {
    window.history.pushState({}, '', '/awareness');
    const { unmount } = renderHook(() => useCourseTracking());

    tick();

    expect(sentCourses()).toEqual(['awareness']);
    unmount();
  });

  it('reports a numbers worksheet as math', () => {
    window.history.pushState({}, '', '/worksheet/7');
    const { unmount } = renderHook(() => useCourseTracking());

    tick();

    expect(sentCourses()).toEqual(['math']);
    unmount();
  });

  it('keeps the letters page on the learner language choice', () => {
    localStorage.setItem('currentCourse', 'english');
    window.history.pushState({}, '', '/letters');
    const { unmount } = renderHook(() => useCourseTracking());

    tick();

    expect(sentCourses()).toEqual(['english']);
    unmount();
  });

  it('follows the learner when they move between sections', () => {
    const { unmount } = renderHook(() => useCourseTracking());

    tick();
    window.history.pushState({}, '', '/numbers');
    tick();
    window.history.pushState({}, '', '/awareness');
    tick();

    expect(sentCourses()).toEqual(['arabic', 'math', 'awareness']);
    unmount();
  });

  it('sends the elapsed seconds with the course', () => {
    window.history.pushState({}, '', '/numbers');
    const { unmount } = renderHook(() => useCourseTracking());

    tick(30000);

    const [, init] = apiFetch.mock.calls.find(([url]) => url === '/api/track-course')!;
    expect(JSON.parse(init.body)).toMatchObject({ course: 'math', seconds: 30 });
    unmount();
  });
});
