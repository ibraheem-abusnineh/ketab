import { CourseType, courseForPath } from './courseState';

describe('courseForPath', () => {
  const cases: Array<[path: string, current: CourseType, expected: CourseType]> = [
    // Sections reached by their own route.
    ['/numbers', 'arabic', 'math'],
    ['/numbers/', 'arabic', 'math'],
    ['/numbers?tab=1#top', 'arabic', 'math'],
    ['/awareness', 'arabic', 'awareness'],
    // Production builds mount the router under PUBLIC_URL.
    ['/ketab/numbers', 'arabic', 'math'],
    // The letters page is where the arabic/english choice lives.
    ['/letters', 'arabic', 'arabic'],
    ['/letters', 'english', 'english'],
    ['/letters', 'math', 'arabic'],
    // Worksheet ids decide the course, exactly like WorksheetRouter.
    ['/worksheet/0', 'arabic', 'math'],
    ['/worksheet/7', 'arabic', 'math'],
    ['/worksheet/11', 'arabic', 'arabic'],
    ['/worksheet/G', 'arabic', 'english'],
    ['/worksheet/%D8%A8', 'arabic', 'arabic'],
    ['/worksheet/ب', 'arabic', 'arabic'],
    // Everything else keeps the learner's language course.
    ['/', 'arabic', 'arabic'],
    ['/', 'english', 'english'],
    ['/profile', 'english', 'english'],
    ['/contributors', 'math', 'arabic'],
  ];

  it.each(cases)('%s while current=%s reports %s', (path, current, expected) => {
    expect(courseForPath(path, current)).toBe(expected);
  });
});
