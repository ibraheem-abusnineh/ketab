/**
 * Awareness clips — the four short awareness videos.
 *
 * Shared by the learner page and the admin reports so both name the same
 * clip the same way.
 */
export interface AwarenessVideo {
  src: string;
  titleEn: string;
  titleAr: string;
}

export const AWARENESS_VIDEOS: AwarenessVideo[] = [
  { src: '/awareness/focus-on-road.mp4', titleEn: 'Focus on the Road', titleAr: 'ركّز على الطريق' },
  { src: '/awareness/addiction.mp4', titleEn: 'Addiction', titleAr: 'الإدمان' },
  { src: '/awareness/cyber-fraud.mp4', titleEn: 'Cyber Fraud', titleAr: 'الاحتيال الإلكتروني' },
  {
    src: '/awareness/heat-stress.mp4',
    titleEn: 'Protection from Heat Stress',
    titleAr: 'حمايتك من الإجهاد مع تزايد الحرارة',
  },
];

export default AWARENESS_VIDEOS;
