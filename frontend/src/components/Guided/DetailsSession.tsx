import { useEffect, useRef, useState } from 'react';
import { recordGuideEvent } from '../../services/suggestionService';
import type { Fact } from '../../services/suggestionService';
import type { SuggestionRequest } from '../../types';
import type { CvDraft, Entry } from '../../types/cvDraft';
import { Button } from '../Common/Button';
import { DateField } from '../Common/DateField';
import { hasMetric, yearOnlyEverywhere } from './detailSteps';
import type { ContactField, DetailStep } from './detailSteps';
import type { GuideOption } from './guideOptions';
import { RewriteStep } from './RewriteStep';
import type { StepEnd } from './RewriteStep';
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
 * "The details only you know" (docs/GUIDED_CANVAS_PLAN.md, stage 9): one short screen per thing a check is missing. Contact, jobs
 * and dates are typed in and free; numbers are written into the bullets by the AI from the user's own figures (1 credit, after
 * the user confirms). Every step can be skipped. The steps are fixed when the session starts, so they do not move while it runs.
 */
export function DetailsSession({
  option, draft, patch, score, startScore, flush, accept, onUsed, cache, refresh, onFinish, onBack,
}: {
  option: GuideOption;
  draft: CvDraft;
  patch: (p: Partial<CvDraft>) => void;
  score: number | null;
  startScore: number | null;
  flush: () => Promise<unknown>;
  accept: (request: SuggestionRequest, text: string, suggestionId: string) => void;
  onUsed: () => void;
  cache: SuggestionCache;
  refresh: () => Promise<void>;
  onFinish: (applied: number) => void;
  onBack: () => void;
}) {
  const steps = option.steps ?? [];
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<Result[]>([]);
  const [facts, setFacts] = useState<Fact[] | null>(null); // numbers step: set once the user asks for the result
  const [typed, setTyped] = useState<Record<number, string>>({});
  const step = steps[index];
  const total = steps.length;

  const next = (r: Result) => {
    setResults((all) => [...all, r]);
    setFacts(null);
    setTyped({});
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
    return (
      <div>
        <h2 className="text-xl font-semibold">{applied > 0 ? `Done. Your CV is at ${score ?? '…'}` : 'Nothing was changed'}</h2>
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
        <Button onClick={() => onFinish(applied)}>Back to options</Button>
      </div>
    );
  }

  const paid = step.kind === 'numbers';
  const header = (
    <>
      <button type="button" onClick={onBack} className="mb-1 inline-flex min-h-[44px] items-center text-sm font-medium text-brand hover:underline">
        ← All options
      </button>
      <div className="mb-1 flex items-center justify-between font-mono text-[11px] uppercase tracking-wider text-slate-500">
        <span>Question {index + 1} of {total}</span>
        <span className={`rounded-full px-2 py-0.5 ${paid ? 'bg-brand-light text-brand-dark' : 'bg-success-bg text-success-text'}`}>
          {paid ? '1 credit, after you confirm' : 'Free'}
        </span>
      </div>
      <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-label="Progress" aria-valuenow={index} aria-valuemin={0} aria-valuemax={total}>
        <div className="h-1.5 rounded-full bg-brand" style={{ width: `${(index / total) * 100}%` }} />
      </div>
    </>
  );

  if (step.kind === 'numbers' && facts) {
    return (
      <RewriteStep
        key={`n:${index}:${JSON.stringify(facts)}`}
        option={{ ...option, id: 'details', targets: [step.target] }}
        index={0}
        cache={cache}
        flush={flush}
        accept={accept}
        onUsed={onUsed}
        onEnd={(how: StepEnd) => {
          if (how === 'applied') next({ text: `Numbers added to ${step.label}`, how: 'credit' });
          else skip(`numbers for ${step.label}`);
        }}
        onBack={onBack}
        facts={facts}
        onChangeAnswers={() => setFacts(null)}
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
    onSave(p);
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (ready) save(); }}>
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
      <Actions ready={ready} onSkip={onSkip} />
    </form>
  );
}

function JobForm({ step, entry, onSave, onSkip }: { step: Extract<DetailStep, { kind: 'job' }>; entry?: Entry; onSave: (v: Record<string, string>) => void; onSkip: () => void }) {
  const [v, setV] = useState<Record<string, string>>({});
  const filled = step.missing.filter((k) => (v[k] ?? '').trim());
  const ready = filled.length > 0;
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (ready) onSave(Object.fromEntries(filled.map((k) => [k, v[k].trim()]))); }}>
      <h2 className="text-xl font-semibold">Job details: {step.label}</h2>
      <p className="mb-4 mt-1 text-sm text-slate-600">Every job needs a job title and an employer.</p>
      {step.missing.map((k) => (
        <div key={k} className="mb-3">
          <label htmlFor={`j-${k}`} className="mb-1 block text-sm font-medium">{k === 'title' ? 'Job title' : 'Employer'}</label>
          <input id={`j-${k}`} value={v[k] ?? ''} onChange={(e) => setV({ ...v, [k]: e.target.value })} className={field} />
        </div>
      ))}
      {entry?.description && <p className="mb-2 text-xs text-slate-500">This job has a description already; only the missing details are asked.</p>}
      <Actions ready={ready} onSkip={onSkip} />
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
