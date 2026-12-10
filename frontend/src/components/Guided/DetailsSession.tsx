import { useEffect, useRef, useState } from 'react';
import { recordGuideEvent } from '../../services/suggestionService';
import type { Answers, Fact } from '../../services/suggestionService';
import type { SuggestionRequest } from '../../types';
import type { CvDraft, Entry } from '../../types/cvDraft';
import { Button } from '../Common/Button';
import { DateField } from '../Common/DateField';
import { bulletKey } from '../../utils/rewritten';
import { hasMetric, stepGain, yearOnlyEverywhere } from './detailSteps';
import type { ContactField, DetailStep } from './detailSteps';
import type { GuideOption } from './guideOptions';
import { RewriteStep } from './RewriteStep';
import type { StepEnd } from './RewriteStep';
import { useSpellGate } from './SpellGate';
import { StepFrame } from './StepFrame';
import type { SuggestionCache } from './suggestionCache';

type Result = { text: string; how: 'free' | 'credit' | 'skipped' };

const field = 'w-full rounded-md border border-slate-300 bg-white p-2 text-sm';
const FIELD_LABEL: Record<ContactField, string> = {
  name: 'Full name', email: 'Email', phone: 'Phone', location: 'Location', link: 'LinkedIn or portfolio link',
};

/** Adds https:// to a link typed without it. */
const withScheme = (v: string) => (/^https?:\/\//i.test(v) ? v : `https://${v}`);
const digits = (v: string) => v.replace(/\D/g, '').length;

/**
 * A run of short questions, one screen each, in the same frame (docs/GUIDED_CANVAS_PLAN.md, stage 9): "the details only you know"
 * (contact, jobs, dates, numbers) and "Add what is missing" (skills, education, a description for each empty role). What is typed
 * in is free; what the AI writes (numbers into bullets, a description from answers) is 1 credit, after the user confirms. Every
 * step can be skipped. The steps are fixed when the session starts, so they do not move while it runs.
 */
export function DetailsSession({
  option, draft, patch, score, scale, startScore, flush, accept, onSettle, onUsed, cache, refresh, onFinish, onBack,
}: {
  option: GuideOption;
  draft: CvDraft;
  patch: (p: Partial<CvDraft>) => void;
  score: number | null;
  /** Score points per check point (utils/scorePoints.ts), for the "up to +N" on each question. */
  scale: number;
  startScore: number | null;
  flush: () => Promise<unknown>;
  accept: (request: SuggestionRequest, text: string, suggestionId: string) => void;
  /** Remembers what the user has dealt with, so the next pass does not ask again (bullets left without a number). */
  onSettle: (entries: Record<string, string>) => void;
  onUsed: () => void;
  cache: SuggestionCache;
  refresh: () => Promise<void>;
  onFinish: (applied: number, skipped: number) => void;
  onBack: () => void;
}) {
  const steps = option.steps ?? [];
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<Result[]>([]);
  const [facts, setFacts] = useState<Fact[] | null>(null); // numbers step: set once the user asks for the result
  const [typed, setTyped] = useState<Record<number, string>>({});
  const [answers, setAnswers] = useState<Answers | null>(null); // role step: set once the user asks for the result
  const [draftAnswers, setDraftAnswers] = useState<Answers>({ did: '', tools: '', numbers: '' });
  const step = steps[index];
  const total = steps.length;

  const next = (r: Result) => {
    setResults((all) => [...all, r]);
    setFacts(null);
    setAnswers(null);
    setTyped({});
    setDraftAnswers({ did: '', tools: '', numbers: '' });
    setIndex((i) => i + 1);
  };
  const free = (text: string, kind: string) => {
    recordGuideEvent('detail_fixed', kind, 'free');
    next({ text, how: 'free' });
  };
  const skip = (text: string) => next({ text, how: 'skipped' });

  // A screen reader hears nothing when one question gives way to the next: move the focus to the new heading.
  const first = useRef(true);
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
  }, [index]);

  const finished = index >= total;
  const refreshed = useRef(false);
  useEffect(() => {
    if (finished && !refreshed.current) {
      refreshed.current = true;
      void refresh();
    }
  }, [finished, refresh]);

  if (finished) {
    const applied = results.filter((r) => r.how !== 'skipped').length;
    const skippedCount = results.length - applied;
    return (
      <div>
        <h2 className="text-xl font-semibold">{applied > 0 ? `Done. Your ATS score is ${score ?? '…'}/100` : 'Nothing was changed'}</h2>
        {applied > 0 && startScore !== null && score !== null && (
          <p className="mb-3 mt-1 text-sm text-slate-600">It was {startScore} when you started this session.</p>
        )}
        <ul className="mb-4 mt-2 flex flex-col gap-1 text-sm text-slate-700">
          {results.map((r, i) => (
            <li key={i} className={r.how === 'skipped' ? 'text-slate-500' : ''}>
              {r.how === 'skipped' ? `Skipped: ${r.text}` : r.text}{' '}
              {r.how !== 'skipped' && (
                <span className="ml-1 rounded-full bg-success-bg px-2 font-mono text-[11px] text-success-text">{r.how === 'credit' ? '1 credit' : 'Free'}</span>
              )}
            </li>
          ))}
        </ul>
        <Button onClick={() => onFinish(applied, skippedCount)}>Back to options</Button>
      </div>
    );
  }

  const paid = step.kind === 'numbers' || step.kind === 'role';
  const header = <StepFrame index={index} total={total} cost={paid ? 'credit' : 'free'} gain={stepGain(step, steps, option.checks, scale)} onBack={onBack} />;
  if ((step.kind === 'numbers' && facts) || (step.kind === 'role' && answers)) {
    const target = step.kind === 'numbers' || step.kind === 'role' ? step.target : null;
    return (
      <RewriteStep
        key={`w:${index}:${JSON.stringify(facts ?? answers)}`}
        option={{ ...option, targets: target ? [target] : [] }}
        index={0}
        pos={{ index, total }}
        cache={cache}
        flush={flush}
        accept={accept}
        onUsed={onUsed}
        onEnd={(how: StepEnd) => {
          const done = step.kind === 'numbers' ? `Numbers added to ${step.label}` : `Description written for ${step.label}`;
          // bullets the user left empty, or that numbers could not be added to, are not asked about again
          if (step.kind === 'numbers' && (how === 'applied' || how === 'unchanged')) {
            const given = new Set((facts ?? []).map((f) => f.bullet));
            onSettle(Object.fromEntries(step.bullets.filter((b) => how === 'unchanged' || !given.has(b.n)).map((b) => [bulletKey(b.text), '1'])));
          }
          if (how === 'applied') next({ text: done, how: 'credit' });
          else skip(step.kind === 'numbers' ? `numbers for ${step.label}` : `the description of ${step.label}`);
        }}
        onBack={onBack}
        facts={facts ?? undefined}
        answers={answers ?? undefined}
        onChangeAnswers={() => { setFacts(null); setAnswers(null); }}
      />
    );
  }

  const entry = (id: string): Entry | undefined => [...draft.experience, ...draft.education].find((e) => e.id === id);
  return (
    <div>
      {header}
      {step.kind === 'contact' && (
        <ContactForm key={index} missing={step.missing} onSave={(p) => { patch({ personal: { ...draft.personal, ...p } }); free('Contact details added', 'contact'); }} onSkip={() => skip('contact details')} />
      )}
      {step.kind === 'job' && (
        <JobForm key={index} step={step} entry={entry(step.id)} onSave={(v) => { patch({ experience: draft.experience.map((e) => (e.id === step.id ? { ...e, ...v } : e)) }); free(`Job details added for ${step.label}`, 'role'); }} onSkip={() => skip(`job details for ${step.label}`)} />
      )}
      {step.kind === 'dates' && (
        <DatesForm key={index} label={step.label} entry={entry(step.id)} onSave={(v) => { patch({ experience: draft.experience.map((e) => (e.id === step.id ? { ...e, ...v } : e)) }); free(`Dates fixed for ${step.label}`, 'dates'); }} onSkip={() => skip(`dates for ${step.label}`)} />
      )}
      {step.kind === 'styles' && (
        <StylesForm
          key={index}
          draft={draft}
          ids={step.ids}
          onMonths={(v) => { patch({ experience: draft.experience.map((e) => (v[e.id] ? { ...e, ...v[e.id] } : e)), education: draft.education.map((e) => (v[e.id] ? { ...e, ...v[e.id] } : e)) }); free('Dates written in one style', 'dates'); }}
          onYears={() => { patch(yearOnlyEverywhere(draft)); }}
          onUndo={(before) => patch(before)}
          onDone={() => free('Dates shown as years only', 'dates')}
          onSkip={() => skip('the date style')}
        />
      )}
      {step.kind === 'skills' && (
        <SkillsForm key={index} have={step.have} onSave={(list) => { patch({ skills: [...draft.skills, ...list.filter((x) => !draft.skills.includes(x))] }); free('Skills added', 'skills'); }} onSkip={() => skip('your skills')} />
      )}
      {step.kind === 'education' && (
        <EducationForm key={index} onSave={(degree, school) => { patch({ education: [...draft.education, { id: crypto.randomUUID(), degree, school, start: '', end: '', score: '', yearOnly: '' }] }); free('Education added', 'education'); }} onSkip={() => skip('your education')} />
      )}
      {step.kind === 'role' && (
        <RoleForm key={index} label={step.label} value={draftAnswers} onChange={setDraftAnswers} onResult={() => setAnswers(draftAnswers)} onSkip={() => skip(`the description of ${step.label}`)} />
      )}
      {step.kind === 'numbers' && (
        <NumbersForm key={index} step={step} typed={typed} onType={(n, v) => setTyped({ ...typed, [n]: v })}
          onResult={(f) => setFacts(f)} onSkip={() => skip(`numbers for ${step.label}`)} />
      )}
    </div>
  );
}

function Actions({ ready, label = 'Save and continue', onSkip, onSave }: { ready: boolean; label?: string; onSkip: () => void; onSave?: () => void }) {
  return (
    <div className="mt-2 flex flex-wrap gap-3">
      <Button type={onSave ? 'button' : 'submit'} onClick={onSave} disabled={!ready}>{label}</Button>
      <Button type="button" variant="secondary" onClick={onSkip}>Skip</Button>
    </div>
  );
}

function ContactForm({ missing, onSave, onSkip }: { missing: ContactField[]; onSave: (p: Partial<CvDraft['personal']>) => void; onSkip: () => void }) {
  const [v, setV] = useState<Record<string, string>>({});
  const bad = (k: ContactField): string => {
    const t = (v[k] ?? '').trim();
    if (!t) return '';
    if (k === 'email' && !/^\S+@\S+\.\S+$/.test(t)) return 'That does not look like an email address.';
    if (k === 'phone' && digits(t) < 7) return 'A phone number has at least 7 digits.';
    return '';
  };
  const filled = missing.filter((k) => (v[k] ?? '').trim());
  const ready = filled.length > 0 && filled.every((k) => !bad(k));
  const gate = useSpellGate();
  const save = () => {
    const p: Partial<CvDraft['personal']> = {};
    for (const k of filled) {
      const t = v[k].trim();
      if (k === 'link') {
        const link = withScheme(t);
        if (/linkedin\./i.test(link)) p.linkedin = link;
        else p.portfolio = link;
      } else p[k] = t;
    }
    if (p.location) void gate.run({ location: p.location }, (fixed) => onSave({ ...p, location: fixed.location }));
    else onSave(p);
  };
  if (gate.review) return <>{gate.review}</>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (ready && !gate.checking) save(); }}>
      <h2 className="text-xl font-semibold">Your contact details</h2>
      <p className="mb-4 mt-1 text-sm text-slate-600">Recruiters and ATS tools look for these. Only the ones missing are asked.</p>
      {missing.map((k) => (
        <div key={k} className="mb-3">
          <label htmlFor={`c-${k}`} className="mb-1 block text-sm font-medium">{FIELD_LABEL[k]}</label>
          <input id={`c-${k}`} value={v[k] ?? ''} onChange={(e) => setV({ ...v, [k]: e.target.value })} className={field}
            placeholder={k === 'link' ? 'linkedin.com/in/your-name' : undefined} aria-describedby={bad(k) ? `c-${k}-err` : undefined} />
          {k === 'link' && <p className="mt-1 text-xs text-slate-500">We add https:// if it is missing.</p>}
          {bad(k) && <p id={`c-${k}-err`} role="alert" className="mt-1 text-xs text-error-text">{bad(k)}</p>}
        </div>
      ))}
      <Actions ready={ready && !gate.checking} label={gate.checking ? 'Checking spelling…' : undefined} onSkip={onSkip} />
    </form>
  );
}

function JobForm({ step, entry, onSave, onSkip }: { step: Extract<DetailStep, { kind: 'job' }>; entry?: Entry; onSave: (v: Record<string, string>) => void; onSkip: () => void }) {
  const [v, setV] = useState<Record<string, string>>({});
  const gate = useSpellGate();
  const filled = step.missing.filter((k) => (v[k] ?? '').trim());
  const ready = filled.length > 0 && !gate.checking;
  const save = () => void gate.run(Object.fromEntries(filled.map((k) => [k, v[k].trim()])), onSave);
  if (gate.review) return <>{gate.review}</>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (ready) save(); }}>
      <h2 className="text-xl font-semibold">Job details: {step.label}</h2>
      <p className="mb-4 mt-1 text-sm text-slate-600">Every job needs a job title and an employer.</p>
      {step.missing.map((k) => (
        <div key={k} className="mb-3">
          <label htmlFor={`j-${k}`} className="mb-1 block text-sm font-medium">{k === 'title' ? 'Job title' : 'Employer'}</label>
          <input id={`j-${k}`} value={v[k] ?? ''} onChange={(e) => setV({ ...v, [k]: e.target.value })} className={field} />
        </div>
      ))}
      {entry?.description && <p className="mb-2 text-xs text-slate-500">This job has a description already; only the missing details are asked.</p>}
      <Actions ready={ready} label={gate.checking ? 'Checking spelling…' : undefined} onSkip={onSkip} />
    </form>
  );
}

const ymd = (v: string) => (v || '').slice(0, 7);
const later = (a: string, b: string) => (a.slice(0, 4) + (a.slice(5) || '01')) < (b.slice(0, 4) + (b.slice(5) || '01'));

function DatesForm({ label, entry, onSave, onSkip }: { label: string; entry?: Entry; onSave: (v: Record<string, string>) => void; onSkip: () => void }) {
  const [start, setStart] = useState(ymd(entry?.start ?? ''));
  const [end, setEnd] = useState(ymd(entry?.end ?? ''));
  const [current, setCurrent] = useState(entry?.current === 'true');
  const order = !!start && !!end && !current && later(end, start);
  const ready = !!start && (current || !!end) && !order;
  const show = (v: string) => v || '?';
  return (
    <div>
      <h2 className="text-xl font-semibold">Dates for {label}</h2>
      <p className="mb-4 mt-1 text-sm text-slate-600">A start and an end date in the same style.</p>
      <div className="mb-3 grid gap-3">
        <DateField label="Start date" value={start} yearOnly={false} onChange={setStart} />
        {!current && <DateField label="End date" value={end} yearOnly={false} onChange={setEnd} />}
      </div>
      <label className="mb-3 flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={current} onChange={(e) => setCurrent(e.target.checked)} /> I still work here
      </label>
      {order && <p role="alert" className="mb-2 text-sm text-error-text">The end date is before the start date.</p>}
      <p className="mb-3 rounded-md bg-slate-100 p-2 text-sm"><span className="font-mono text-[11px] uppercase text-slate-500">On your CV </span>{show(start)} – {current ? 'present' : show(end)}</p>
      <Actions ready={ready} onSkip={onSkip} onSave={() => onSave({ start, end: current ? '' : end, current: current ? 'true' : '', yearOnly: /^\d{4}$/.test(start) && (current || /^\d{4}$/.test(end)) ? 'true' : '' })} />
    </div>
  );
}

type Before = Pick<CvDraft, 'experience' | 'education'>;

function StylesForm({ draft, ids, onMonths, onYears, onUndo, onDone, onSkip }: {
  draft: CvDraft;
  ids: string[];
  onMonths: (v: Record<string, Record<string, string>>) => void;
  onYears: () => void;
  onUndo: (before: Before) => void;
  onDone: () => void;
  onSkip: () => void;
}) {
  const entries = [...draft.experience, ...draft.education].filter((e) => ids.includes(e.id));
  const [vals, setVals] = useState<Record<string, { start: string; end: string }>>({});
  const [before, setBefore] = useState<Before | null>(null);
  const val = (e: Entry) => vals[e.id] ?? { start: e.start ?? '', end: e.end ?? '' };
  const name = (e: Entry) => [e.title ?? e.degree, e.company ?? e.school].filter(Boolean).join(' at ') || 'An entry';
  const ready = entries.every((e) => {
    const x = val(e);
    return (!e.start || /^\d{4}-\d{2}$/.test(x.start)) && (!e.end || /^\d{4}-\d{2}$/.test(x.end));
  });
  if (before) {
    return (
      <div>
        <h2 className="text-xl font-semibold">Dates shown as years only</h2>
        <p role="status" className="mb-4 mt-1 rounded-sm bg-success-bg p-3 text-sm text-success-text">
          Every date now shows the year only.{' '}
          <button type="button" className="font-medium underline" onClick={() => { onUndo(before); setBefore(null); }}>Undo</button>
        </p>
        <Button onClick={onDone}>Continue</Button>
      </div>
    );
  }
  return (
    <div>
      <h2 className="text-xl font-semibold">One style for your dates</h2>
      <p className="mb-4 mt-1 text-sm text-slate-600">Some dates show a month and some only a year. Add the months you remember, or show the year only everywhere.</p>
      {entries.map((e) => (
        <fieldset key={e.id} className="mb-3 rounded-md border border-slate-200 p-3">
          <legend className="px-1 text-sm font-semibold">{name(e)}</legend>
          <div className="grid gap-3">
            {e.start && <DateField label="Start date" value={val(e).start} yearOnly={false} onChange={(v) => setVals({ ...vals, [e.id]: { ...val(e), start: v } })} />}
            {e.end && e.current !== 'true' && <DateField label="End date" value={val(e).end} yearOnly={false} onChange={(v) => setVals({ ...vals, [e.id]: { ...val(e), end: v } })} />}
          </div>
        </fieldset>
      ))}
      <div className="mt-2 flex flex-wrap gap-3">
        <Button disabled={!ready} onClick={() => onMonths(Object.fromEntries(entries.map((e) => [e.id, { start: val(e).start, end: e.current === 'true' ? '' : val(e).end, yearOnly: '' }])))}>Save and continue</Button>
        <Button variant="secondary" onClick={() => { setBefore({ experience: draft.experience, education: draft.education }); onYears(); }}>Show years only everywhere</Button>
        <Button variant="secondary" onClick={onSkip}>Skip</Button>
      </div>
    </div>
  );
}

function NumbersForm({ step, typed, onType, onResult, onSkip }: {
  step: Extract<DetailStep, { kind: 'numbers' }>;
  typed: Record<number, string>;
  onType: (n: number, v: string) => void;
  onResult: (facts: Fact[]) => void;
  onSkip: () => void;
}) {
  const facts = step.bullets.filter((b) => hasMetric(typed[b.n] ?? '')).map((b) => ({ bullet: b.n, text: (typed[b.n] ?? '').trim() }));
  return (
    <div>
      <h2 className="text-xl font-semibold">Add numbers to {step.label}</h2>
      <p className="mb-4 mt-1 text-sm text-slate-600">Only if they are true. We add exactly what you type and nothing else.</p>
      {step.bullets.map((b) => (
        <div key={b.n} className="mb-3">
          <p className="mb-1 rounded-md bg-slate-100 p-2 text-sm text-slate-700"><span className="mr-2 font-mono text-[11px] uppercase text-slate-500">Bullet {b.n}</span>{b.text}</p>
          <label htmlFor={`n-${b.n}`} className="mb-1 block text-sm font-medium">Any numbers for this bullet?</label>
          <input id={`n-${b.n}`} value={typed[b.n] ?? ''} onChange={(e) => onType(b.n, e.target.value)} className={field} />
          <p className="mt-1 text-xs text-slate-500">Team size, results, percentages, amounts. Leave empty to skip this bullet.</p>
        </div>
      ))}
      <div className="mt-2 flex flex-wrap gap-3">
        <Button disabled={facts.length === 0} onClick={() => onResult(facts)}>Show me the result</Button>
        <Button variant="secondary" onClick={onSkip}>Skip</Button>
      </div>
      <p className="mt-2 text-xs text-slate-500">Nothing is charged until you apply the result.</p>
    </div>
  );
}

function SkillsForm({ have, onSave, onSkip }: { have: number; onSave: (skills: string[]) => void; onSkip: () => void }) {
  const [v, setV] = useState('');
  const gate = useSpellGate();
  const list = v.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
  const save = () =>
    void gate.run(Object.fromEntries(list.map((x, i) => [`s${i}`, x])), (fixed) => onSave(list.map((_, i) => fixed[`s${i}`])));
  if (gate.review) return <>{gate.review}</>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (list.length && !gate.checking) save(); }}>
      <h2 className="text-xl font-semibold">Your skills</h2>
      <p className="mb-4 mt-1 text-sm text-slate-600">
        {have === 0 ? 'You have none listed.' : `You have ${have} listed; five or more count fully, so add ${Math.max(5 - have, 1)} more.`} Type them in; only you know them.
      </p>
      <label htmlFor="s-skills" className="mb-1 block text-sm font-medium">Skills to add</label>
      <input id="s-skills" value={v} onChange={(e) => setV(e.target.value)} className={field} aria-describedby="s-skills-hint" />
      <p id="s-skills-hint" className="mb-3 mt-1 text-xs text-slate-500">Separate them with commas. Five or more count fully.</p>
      {list.length > 0 && (
        <p className="mb-3 text-sm text-slate-700">
          Will add: {list.join(' · ')}.{' '}
          <span className="font-semibold" data-testid="skill-count">
            {have + list.length >= 5 ? `${have + list.length} skills: full points.` : `${have + list.length} of 5: add ${5 - have - list.length} more for full points.`}
          </span>
        </p>
      )}
      <Actions ready={list.length > 0 && !gate.checking} label={gate.checking ? 'Checking spelling…' : undefined} onSkip={onSkip} />
    </form>
  );
}

function EducationForm({ onSave, onSkip }: { onSave: (degree: string, school: string) => void; onSkip: () => void }) {
  const [degree, setDegree] = useState('');
  const [school, setSchool] = useState('');
  const gate = useSpellGate();
  const ready = degree.trim() !== '' && school.trim() !== '' && !gate.checking;
  const save = () => void gate.run({ degree: degree.trim(), school: school.trim() }, (f) => onSave(f.degree, f.school));
  if (gate.review) return <>{gate.review}</>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (ready) save(); }}>
      <h2 className="text-xl font-semibold">Your education</h2>
      <p className="mb-4 mt-1 text-sm text-slate-600">You have none listed. Add your highest degree first.</p>
      <div className="mb-3">
        <label htmlFor="e-degree" className="mb-1 block text-sm font-medium">Degree</label>
        <input id="e-degree" value={degree} onChange={(e) => setDegree(e.target.value)} className={field} placeholder="BSc Computer Science" />
      </div>
      <div className="mb-3">
        <label htmlFor="e-school" className="mb-1 block text-sm font-medium">School or university</label>
        <input id="e-school" value={school} onChange={(e) => setSchool(e.target.value)} className={field} />
      </div>
      <Actions ready={ready} label={gate.checking ? 'Checking spelling…' : undefined} onSkip={onSkip} />
    </form>
  );
}

const ROLE_QUESTIONS: { key: keyof Answers; label: string; hint?: string }[] = [
  { key: 'did', label: 'What did you do in this role?' },
  { key: 'tools', label: 'Tools or methods you used' },
  { key: 'numbers', label: 'Any numbers: team size, budget, results?', hint: 'Numbers make a bullet much stronger. Skip it if you have none. We add no figures of our own.' },
];

function RoleForm({ label, value, onChange, onResult, onSkip }: { label: string; value: Answers; onChange: (a: Answers) => void; onResult: () => void; onSkip: () => void }) {
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (value.did.trim()) onResult(); }}>
      <h2 className="text-xl font-semibold">Tell us about {label}</h2>
      <p className="mb-4 mt-1 text-sm text-slate-600">This role has no description. Answer what you can. We write it from your answers and you confirm it. We never add anything you did not tell us.</p>
      {ROLE_QUESTIONS.map((q) => {
        const id = `answer-${q.key}`;
        return (
          <div key={q.key} className="mb-4">
            <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-900">{q.label}</label>
            <textarea id={id} rows={q.key === 'did' ? 4 : 2} maxLength={q.key === 'did' ? 2000 : 1000} value={value[q.key]}
              onChange={(e) => onChange({ ...value, [q.key]: e.target.value })} aria-describedby={q.hint ? `${id}-hint` : undefined} className={field} />
            {q.hint && <p id={`${id}-hint`} className="mt-1 text-xs text-slate-500">{q.hint}</p>}
          </div>
        );
      })}
      <div className="mt-2 flex flex-wrap gap-3">
        <Button type="submit" disabled={!value.did.trim()}>Write it for me</Button>
        <Button type="button" variant="secondary" onClick={onSkip}>Skip</Button>
      </div>
      <p className="mt-2 text-xs text-slate-500">Nothing is charged until you confirm the result.</p>
    </form>
  );
}
