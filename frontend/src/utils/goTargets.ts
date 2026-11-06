import type { AtsCheck } from '../types';

/** Button text for each place in the Canvas an issue can be fixed (the PreviewTarget names). */
export const GO_LABELS: Record<string, string> = {
  personal: 'Go to contact details',
  summary: 'Go to summary',
  experience: 'Go to work experience',
  education: 'Go to education',
  skills: 'Go to skills',
  projects: 'Go to projects',
  certifications: 'Go to certifications',
  others: 'Go to certifications and others',
};

/** The Canvas address that opens at a section with its first empty field focused. */
export const canvasAt = (target: string) => `/canvas?go=${encodeURIComponent(target)}`;

/** Where an ATS check is fixed in the Canvas, for the Dashboard (which has no draft to look at). null: nothing to go to. */
export function atsTarget(check: AtsCheck): string | null {
  switch (check.fix_kind) {
    case 'go_contact':
      return 'personal';
    case 'go_summary':
      return 'summary';
    case 'go_skills':
      return 'skills';
    case 'go_education':
      return 'education';
    case 'go_experience':
    case 'go_sections':
    case 'improve_wording':
    case 'dates_format':
      return 'experience';
    default:
      return null;
  }
}
