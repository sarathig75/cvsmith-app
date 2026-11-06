import { useState } from 'react';
import type { Answers } from '../../services/suggestionService';
import { Button } from '../Common/Button';
import type { GuideOption } from './guideOptions';

/** What the user typed on the questions screen besides the role answers (skills and an education entry; free to add). */
export type Extras = { skills: string[]; education: { degree: string; school: string } | null };
export type Typed = { answers: Answers; skills: string; degree: string; school: string };
export const NOTHING: Typed = { answers: { did: '', tools: '', numbers: '' }, skills: '', degree: '', school: '' };

export const extrasOf = (t: Typed): Extras => ({
  skills: t.skills.split(/[,\n]/).map((s) => s.trim()).filter(Boolean),
  education: t.degree.trim() && t.school.trim() ? { degree: t.degree.trim(), school: t.school.trim() } : null,
});

const QUESTIONS: { key: keyof Answers; label: string; hint?: string }[] = [
  { key: 'did', label: 'What did you do in this role?' },
  { key: 'tools', label: 'Tools or methods you used' },
  { key: 'numbers', label: 'Any numbers: team size, budget, results?', hint: 'Numbers make a bullet much stronger. Skip it if you have none. We add no figures of our own.' },
];

/**
 * "Add what is missing" (docs/GUIDED_CANVAS_PLAN.md, 4.3 and the approved mock): questions about a role with no
 * description and, on the first screen, the skills and education that are missing. Roles are written by AI from the
 * answers (1 credit, after the user confirms); skills and education are typed in and free.
 */
export function AnswerStep({
  option, index, initial, onSubmit, onBack,
}: {
  option: GuideOption;
  index: number;
  initial: Typed;
  onSubmit: (typed: Typed) => void;
  onBack: () => void;
}) {
  const [t, setT] = useState<Typed>(initial);
  const target = option.targets[index];
  const first = index === 0;
  const askSkills = first && !!option.extras?.skills;
  const askEducation = first && !!option.extras?.education;
  const ex = extrasOf(t);
  const hasRole = !!target && t.answers.did.trim() !== '';
  const hasExtras = (askSkills && ex.skills.length > 0) || (askEducation && !!ex.education);
  const ready = hasRole || hasExtras;
  const field = 'w-full rounded-md border border-slate-300 bg-white p-2 text-sm';

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (ready) onSubmit(t); }}>
      <button type="button" onClick={onBack} className="mb-1 inline-flex min-h-[44px] items-center text-sm font-medium text-brand hover:underline">
        ← All options
      </button>
      <h2 className="text-xl font-semibold">{target ? `Tell us about ${target.label}` : 'Add what is missing'}</h2>
      <p className="mb-4 mt-1 text-sm text-slate-600">
        {target
          ? `This role has no description${option.targets.length > 1 ? ` (${index + 1} of ${option.targets.length})` : ''}. Answer what you can. We write it from your answers and you confirm it. We never add anything you did not tell us.`
          : 'Only you know this, so you type it. Free: no credit is used.'}
      </p>
      {target &&
        QUESTIONS.map((q) => {
          const id = `answer-${q.key}`;
          return (
            <div key={q.key} className="mb-4">
              <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-900">{q.label}</label>
              <textarea id={id} rows={q.key === 'did' ? 4 : 2} maxLength={q.key === 'did' ? 2000 : 1000} value={t.answers[q.key]}
                onChange={(e) => setT({ ...t, answers: { ...t.answers, [q.key]: e.target.value } })}
                aria-describedby={q.hint ? `${id}-hint` : undefined} className={field} />
              {q.hint && <p id={`${id}-hint`} className="mt-1 text-xs text-slate-500">{q.hint}</p>}
            </div>
          );
        })}
      {askSkills && (
        <div className="mb-4">
          <label htmlFor="add-skills" className="mb-1 block text-sm font-medium">Skills to add (your skills list is empty)</label>
          <input id="add-skills" value={t.skills} onChange={(e) => setT({ ...t, skills: e.target.value })} className={field} aria-describedby="add-skills-hint" />
          <p id="add-skills-hint" className="mt-1 text-xs text-slate-500">Separate them with commas. Five or more count fully.</p>
        </div>
      )}
      {askEducation && (
        <fieldset className="mb-4">
          <legend className="mb-1 block text-sm font-medium">Education to add (you have none listed)</legend>
          <label htmlFor="add-degree" className="sr-only">Degree</label>
          <input id="add-degree" placeholder="Degree, for example BSc Computer Science" value={t.degree} onChange={(e) => setT({ ...t, degree: e.target.value })} className={`mb-2 ${field}`} />
          <label htmlFor="add-school" className="sr-only">School or university</label>
          <input id="add-school" placeholder="School or university" value={t.school} onChange={(e) => setT({ ...t, school: e.target.value })} className={field} />
        </fieldset>
      )}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={!ready}>{hasRole ? 'Write it for me' : 'Add to my CV (free)'}</Button>
        <Button type="button" variant="secondary" onClick={onBack}>Not now</Button>
      </div>
      {hasRole && <p className="mt-2 text-xs text-slate-500">Nothing is charged until you confirm the result.</p>}
    </form>
  );
}
