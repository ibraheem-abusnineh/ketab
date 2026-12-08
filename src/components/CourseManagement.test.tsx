import React from 'react';
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react';
import CourseManagement from './CourseManagement';
import { useCourseAvailability } from '../context/CourseAvailabilityContext';
import { CourseType } from '../utils/courseState';

jest.mock('../context/CourseAvailabilityContext', () => ({
  useCourseAvailability: jest.fn(),
}));

const mockUseCourseAvailability = useCourseAvailability as jest.Mock;

type CourseStatus = { locked: boolean; label?: string };

function makeCourses(overrides: Partial<Record<CourseType, CourseStatus>> = {}): Record<CourseType, CourseStatus> {
  return {
    arabic: { locked: false, label: 'Arabic Language' },
    english: { locked: false, label: 'English Language' },
    math: { locked: false, label: 'Math' },
    awareness: { locked: true, label: 'Awareness' },
    ...overrides,
  };
}

function renderCourses(courses: Record<CourseType, CourseStatus>) {
  const updateCourseLock = jest.fn().mockResolvedValue(undefined);
  mockUseCourseAvailability.mockReturnValue({
    courses,
    loading: false,
    error: undefined,
    refresh: jest.fn().mockResolvedValue(undefined),
    updateCourseLock,
  });
  render(<CourseManagement />);
  return { updateCourseLock };
}

function cardFor(name: string): HTMLElement {
  const heading = screen.getByRole('heading', { name });
  // The card is the heading's container; there is no role for it, so walk up
  // from the heading rather than querying the document.
  // eslint-disable-next-line testing-library/no-node-access
  const card = heading.closest('.course-card') as HTMLElement | null;
  if (!card) throw new Error(`course card for "${name}" not found`);
  return card;
}

describe('CourseManagement', () => {
  beforeEach(() => {
    mockUseCourseAvailability.mockReset();
  });

  test('renders an Unlock Course button on a locked Math card', () => {
    renderCourses(makeCourses({ math: { locked: true, label: 'Math' } }));

    const mathCard = cardFor('الرياضيات');
    expect(within(mathCard).getByRole('button', { name: 'فتح المقرر' })).toBeEnabled();
    expect(within(mathCard).getByText('لن يرى الطلاب هذا المقرر ما دام مغلقًا.')).toBeInTheDocument();
    expect(within(mathCard).queryByText(/no admin toggle/i)).not.toBeInTheDocument();
  });

  test('renders an Unlock Course button on a locked Awareness card', () => {
    renderCourses(makeCourses({ awareness: { locked: true, label: 'Awareness' } }));

    const awarenessCard = cardFor('التوعية');
    expect(within(awarenessCard).getByRole('button', { name: 'فتح المقرر' })).toBeEnabled();
    expect(within(awarenessCard).queryByText(/no admin toggle/i)).not.toBeInTheDocument();
  });

  test('clicking Unlock Course on a locked Math card toggles the lock off', async () => {
    renderCourses(makeCourses({ math: { locked: true, label: 'Math' } }));

    const mathCard = cardFor('الرياضيات');
    fireEvent.click(within(mathCard).getByRole('button', { name: 'فتح المقرر' }));
    await waitFor(() => expect(cardFor('الرياضيات')).toBeTruthy());

    expect(mockUseCourseAvailability().updateCourseLock).toHaveBeenCalledTimes(1);
    expect(mockUseCourseAvailability().updateCourseLock).toHaveBeenCalledWith('math', false);
  });

  test('clicking Unlock Course on a locked Awareness card toggles the lock off', async () => {
    renderCourses(makeCourses({ awareness: { locked: true, label: 'Awareness' } }));

    const awarenessCard = cardFor('التوعية');
    fireEvent.click(within(awarenessCard).getByRole('button', { name: 'فتح المقرر' }));
    await waitFor(() => expect(cardFor('التوعية')).toBeTruthy());

    expect(mockUseCourseAvailability().updateCourseLock).toHaveBeenCalledTimes(1);
    expect(mockUseCourseAvailability().updateCourseLock).toHaveBeenCalledWith('awareness', false);
  });

  test('unlocked cards show Lock Course and clicking toggles the lock on', async () => {
    renderCourses(makeCourses());

    const mathCard = cardFor('الرياضيات');
    expect(within(mathCard).getByRole('button', { name: 'إغلاق المقرر' })).toBeEnabled();

    fireEvent.click(within(mathCard).getByRole('button', { name: 'إغلاق المقرر' }));
    await waitFor(() =>
      expect(mockUseCourseAvailability().updateCourseLock).toHaveBeenCalledWith('math', true)
    );
  });

  test('the Arabic card keeps its disabled Always Available button', () => {
    renderCourses(makeCourses());

    const arabicCard = cardFor('اللغة العربية');
    const button = within(arabicCard).getByRole('button', { name: 'متاح دائمًا' });
    expect(button).toBeDisabled();
  });
});
