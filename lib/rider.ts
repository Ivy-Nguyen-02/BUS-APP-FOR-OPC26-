import { ageOn } from '@/lib/cccd'

export const SENIOR_AGE = 60

/** Rider groups shown in the app. "Người cao tuổi" comes from the date of birth on the linked CCCD. */
export function riderBadges(p: { cccdLinked: boolean; dateOfBirth: string | null; studentStatus: string }) {
  const badges: { label: string; tone: 'green' | 'blue' | 'amber' }[] = []
  if (p.cccdLinked) badges.push({ label: 'Đã xác thực CCCD', tone: 'green' })
  if (p.dateOfBirth && ageOn(p.dateOfBirth) >= SENIOR_AGE) badges.push({ label: 'Người cao tuổi', tone: 'amber' })
  if (p.studentStatus === 'verified') badges.push({ label: 'Sinh viên', tone: 'blue' })
  return badges
}
