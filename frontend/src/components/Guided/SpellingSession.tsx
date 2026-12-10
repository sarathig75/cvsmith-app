import { useEffect, useState } from 'react';
import { recordGuideEvent } from '../../services/suggestionService';
import { checkSpellingResult, fixWord, keepWord } from '../../services/spellingService';
import type { SpellIssue } from '../../services/spellingService';
import type { CvDraft, Entry } from '../../types/cvDraft';
import { Button } from '../Common/Button';
import { Spinner } from '../Common/Spinner';
import { StepFrame } from './StepFrame';

type Field = { id: string; label: string; text: string };
type Found = SpellIssue & { label: string; text: string };

const who = (e: Entry) => [e.title, e.company].filter(Boolean).join(' at ') || 'a job';

/** Every typed text on the CV worth checking, with where it is (the ids say which field to fix). */
export function spellFields(d: CvDraft): Field[] {
  const f: Field[] = [];
  d.skills.forEach((s, i) => f.push({ id: `skill:${i}`, label: 'A skill', text: s }));
  f.push({ id: 'headline', label: 'Your headline', text: d.personal.headline }, { id: 'summary', label: 'Your professional summary', text: d.summary });
  for (const e of d.experience) {
    f.push({ id: `exp:${e.id}:title`, label: `Job title (${who(e)})`, text: e.title ?? '' });
    f.push({ id: `exp:${e.id}:company`, label: `Employer (${who(e)})`, text: e.company ?? '' });
    f.push({ id: `exp:${e.id}:description`, label: `Description of ${who(e)}`, text: e.description ?? '' });
  }
  for (const e of d.projects) {
    f.push({ id: `proj:${e.id}:name`, label: 'Project name', text: e.name ?? '' });
    f.push({ id: `proj:${e.id}:description`, label: `Description of project ${e.name ?? ''}`, text: e.description ?? '' });
  }
  for (const e of d.education) {
    f.push({ id: `edu:${e.id}:degree`, label: 'Degree', text: e.degree ?? '' });
    f.push({ id: `edu:${e.id}:school`, label: 'School', text: e.school ?? '' });
  }
  for (const e of d.certifications) f.push({ id: `cert:${e.id}:name`, label: 'Certification', text: e.name ?? '' });
  return f.filter((x) => x.text.trim());
}

/** The draft with the word fixed in the field the id names (every occurrence in that field). */
export function applyFix(d: CvDraft, id: string, wrong: string, right: string): Partial<CvDraft> {
  const [kind, key, field] = id.split(':');
  const fix = (v: string | undefined) => fixWord(v ?? '', wrong, right);
  const entries = (list: Entry[]) => list.map((e) => (e.id === key ? { ...e, [field]: fix(e[field]) } : e));
  switch (kind) {
    case 'skill': return { skills: d.skills.map((s, i) => (i === Number(key) ? fix(s) : s)) };
    case 'headline': return { personal: { ...d.personal, headline: fix(d.personal.headline) } };
    case 'summary': return { summary: fix(d.summary) };
    case 'exp': return { experience: entries(d.experience) };
    case 'proj': return { projects: entries(d.projects) };
    case 'edu': return { education: entries(d.education) };
    case 'cert': return { certifications: entries(d.certifications) };
    default: return {};
  }
}

/** "Check spelling": looks through everything on the CV and asks about each likely typo, one question at a time. Free. */
export function SpellingSession({ draft, patch, onFinish, onBack }: { draft: CvDraft; patch: (p: Partial<CvDraft>) => void; onFinish: () => void; onBack: () => void }) {
  const [found, setFound] = useState<Found[] | null>(null);
  const [index, setIndex] = useState(0);
  const [fixed, setFixed] = useState(0);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setFound(null);
    setFailed(false);
    const fields = spellFields(draft);
    void checkSpellingResult(fields.map(({ id, text }) => ({ id, text }))).then(({ issues, failed: down }) => {
      if (!alive) return;
      if (down && issues.length === 0) setFailed(true); // not "nothing found": the check did not run
      const by = new Map(fields.map((f) => [f.id, f]));
      setFound(issues.flatMap((i) => (by.get(i.id) ? [{ ...i, label: by.get(i.id)!.label, text: by.get(i.id)!.text }] : [])));
    });
    return () => {
      alive = false;
    };
    // checked when the session opens, and again on "Try again"
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  // Moves the focus to the new question for a screen reader.
  const first = useState({ current: true })[0];
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const h = document.querySelector<HTMLElement>('[aria-label="What to improve"] h2');
    if (h) {
      h.tabIndex = -1;
      h.focus();
    }
  }, [index, first]);

  if (found === null) {
    return (
      <div>
        <StepFrame index={0} total={1} cost="free" onBack={onBack} />
        <h2 className="text-xl font-semibold">Check spelling</h2>
        <p role="status" className="flex items-center gap-2 py-6 text-slate-600">
          <Spinner className="h-5 w-5" label="" /> Reading your CV for typing mistakes…
        </p>
      </div>
    );
  }
  if (failed) {
    return (
      <div>
        <StepFrame index={0} total={1} cost="free" onBack={onBack} />
        <h2 className="text-xl font-semibold">We could not check the spelling</h2>
        <p role="alert" className="mb-4 mt-1 rounded-sm bg-warning-bg p-3 text-sm text-warning-text">
          The spelling check did not answer just now. Nothing was changed. Please try again in a moment.
        </p>
        <div className="flex gap-3">
          <Button onClick={() => setAttempt((n) => n + 1)}>Try again</Button>
          <Button variant="secondary" onClick={onBack}>Back</Button>
        </div>
      </div>
    );
  }
  if (index >= found.length) {
    return (
      <div>
        <h2 className="text-xl font-semibold">{found.length === 0 ? 'No spelling mistakes found' : fixed > 0 ? `Done. ${fixed} fixed` : 'Nothing was changed'}</h2>
        <p className="mb-4 mt-1 text-sm text-slate-600">
          {found.length === 0 ? 'We looked at your skills, titles, summary and descriptions. Names and tools are left alone.' : 'You can check again at any time.'}
        </p>
        <Button onClick={onFinish}>Back to options</Button>
      </div>
    );
  }

  const issue = found[index];
  const before = issue.text.split('\n').find((l) => l.includes(issue.wrong)) ?? issue.text;
  const parts = before.split(issue.wrong);
  return (
    <div>
      <StepFrame index={index} total={found.length} cost="free" onBack={onBack} />
      <h2 className="text-xl font-semibold">Did you mean “{issue.right}”?</h2>
      <p className="mb-3 mt-1 text-sm text-slate-600">{issue.label}</p>
      <p className="mb-4 rounded-md bg-slate-100 p-3 text-sm text-slate-800">
        {parts.map((p, i) => (
          <span key={i}>
            {p}
            {i < parts.length - 1 && <mark className="rounded-sm bg-warning-bg px-0.5 font-semibold text-warning-text">{issue.wrong}</mark>}
          </span>
        ))}
      </p>
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => { patch(applyFix(draft, issue.id, issue.wrong, issue.right)); recordGuideEvent('detail_fixed', 'spelling', 'free'); setFixed((n) => n + 1); setIndex((i) => i + 1); }}>
          Fix to {issue.right}
        </Button>
        <Button variant="secondary" onClick={() => { keepWord(issue.wrong); setIndex((i) => i + 1); }}>Keep as typed</Button>
      </div>
    </div>
  );
}
