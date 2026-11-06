import { useState } from 'react';
import type { CvDraft } from '../../types/cvDraft';
import { Button } from '../Common/Button';
import { DateField } from '../Common/DateField';

type Edit = 'text' | 'textarea' | 'dates';
type Item = {
  key: string;
  group: string;
  label: string;
  /** Text as shown; for dates "start|end" (YYYY-MM or YYYY, empty end = present). */
  value: string;
  edit: Edit;
  kind: 'contact' | 'role' | 'dates' | 'education' | 'summary';
  apply: (d: CvDraft, v: string) => Partial<CvDraft>;
};

const CONTACT: { field: keyof CvDraft['personal']; label: string }[] = [
  { field: 'name', label: 'Name' }, { field: 'email', label: 'Email' }, { field: 'phone', label: 'Phone' },
  { field: 'location', label: 'Location' }, { field: 'linkedin', label: 'LinkedIn' }, { field: 'portfolio', label: 'Portfolio' },
];

export const showDates = (value: string) => {
  const [start, end] = value.split('|');
  return [start || '?', end || 'present'].join(' – ');
};

/** Every detail that can be fixed here, in the groups of the mock: contact, each job, the rest. */
export function detailItems(draft: CvDraft): Item[] {
  const items: Item[] = CONTACT.map(({ field, label }) => ({
    key: `p:${field}`, group: 'Contact', label, value: draft.personal[field], edit: 'text', kind: 'contact',
    apply: (d, v) => ({ personal: { ...d.personal, [field]: v } }),
  }));
  const entry = (list: 'experience' | 'education', id: string, change: Record<string, string>, d: CvDraft): Partial<CvDraft> => ({
    [list]: d[list].map((e) => (e.id === id ? { ...e, ...change } : e)),
  });
  for (const e of draft.experience) {
    const group = [e.title, e.company].filter(Boolean).join(' at ') || 'A job';
    items.push({ key: `t:${e.id}`, group, label: 'Job title', value: e.title ?? '', edit: 'text', kind: 'role', apply: (d, v) => entry('experience', e.id, { title: v }, d) });
    items.push({ key: `c:${e.id}`, group, label: 'Employer', value: e.company ?? '', edit: 'text', kind: 'role', apply: (d, v) => entry('experience', e.id, { company: v }, d) });
    items.push({
      key: `dt:${e.id}`, group, label: 'Dates', value: `${e.start ?? ''}|${e.end ?? ''}`, edit: 'dates', kind: 'dates',
      apply: (d, v) => {
        const [start, end] = v.split('|');
        return entry('experience', e.id, { start, end, current: end ? '' : e.current ?? '' }, d);
      },
    });
  }
  for (const e of draft.education) {
    const group = e.degree || e.school || 'Education';
    items.push({ key: `d:${e.id}`, group, label: 'Degree', value: e.degree ?? '', edit: 'text', kind: 'education', apply: (d, v) => entry('education', e.id, { degree: v }, d) });
    items.push({ key: `s:${e.id}`, group, label: 'School', value: e.school ?? '', edit: 'text', kind: 'education', apply: (d, v) => entry('education', e.id, { school: v }, d) });
  }
  items.push({ key: 'summary', group: 'Other', label: 'Summary text', value: draft.summary, edit: 'textarea', kind: 'summary', apply: (_d, v) => ({ summary: v }) });
  return items;
}

/**
 * Fix a detail (free, no AI): pick it, type the new value, see before and after, apply. The score changes only if a check
 * really changes (a wrong date can; a new employer name does not).
 */
export function DetailFixer({
  draft, patch, onApplied, onBack,
}: {
  draft: CvDraft;
  patch: (p: Partial<CvDraft>) => void;
  onApplied: (kind: string, label: string) => void;
  onBack: () => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [value, setValue] = useState('');
  const items = detailItems(draft);
  const item = items.find((i) => i.key === picked);
  const groups = [...new Set(items.map((i) => i.group))];
  const shown = (i: Item, v: string) => (i.edit === 'dates' ? showDates(v) : v.trim() || '(empty)');

  const apply = () => {
    if (!item) return;
    patch(item.apply(draft, item.edit === 'dates' ? value : value.trim()));
    onApplied(item.kind, item.label);
  };
  const field = 'w-full rounded-md border border-slate-300 bg-white p-2 text-sm';
  const [start, end] = value.split('|');

  return (
    <div>
      <button type="button" onClick={item ? () => setPicked(null) : onBack} className="mb-1 inline-flex min-h-[44px] items-center text-sm font-medium text-brand hover:underline">
        {item ? '← All details' : '← All options'}
      </button>
      <h2 className="text-xl font-semibold">Fix a detail <span className="ml-1 font-mono text-xs text-success-text">Free</span></h2>
      <p className="mb-4 mt-1 text-sm text-slate-600">
        Pick what is wrong. You type the right value, see the change, and confirm. Nothing is written by AI and no credit is used.
      </p>
      {!item ? (
        <>
          {groups.map((g) => (
            <section key={g} aria-label={g} className="mb-3">
              <h3 className="mb-1 font-mono text-[11px] uppercase tracking-wider text-slate-500">{g}</h3>
              <ul className="flex flex-col gap-2">
                {items.filter((i) => i.group === g).map((i) => (
                  <li key={i.key}>
                    <button type="button" onClick={() => { setPicked(i.key); setValue(i.value); }}
                      className="block w-full rounded-md border border-slate-200 bg-slate-100 p-3 text-left hover:border-brand">
                      <span className="block text-sm font-semibold">{i.label}</span>
                      <span className="line-clamp-2 block text-sm text-slate-600">{shown(i, i.value)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <p className="text-xs text-slate-500">Cannot find it? Use the Advanced editor.</p>
        </>
      ) : (
        <div>
          <p className="mb-2 text-sm font-medium">{item.group}: {item.label}</p>
          {item.edit === 'dates' ? (
            <div className="mb-3 grid gap-3">
              <DateField label="Start date" value={start ?? ''} yearOnly={false} onChange={(v) => setValue(`${v}|${end ?? ''}`)} />
              <DateField label="End date (empty: present)" value={end ?? ''} yearOnly={false} onChange={(v) => setValue(`${start ?? ''}|${v}`)} />
            </div>
          ) : item.edit === 'textarea' ? (
            <textarea aria-label={item.label} rows={5} value={value} onChange={(e) => setValue(e.target.value)} className={`mb-3 ${field}`} />
          ) : (
            <input aria-label={item.label} value={value} onChange={(e) => setValue(e.target.value)} className={`mb-3 ${field}`} />
          )}
          <div className="mb-3 grid gap-2 text-sm">
            <p className="rounded-md bg-slate-100 p-2"><span className="font-mono text-[11px] uppercase text-slate-500">Now </span>{shown(item, item.value)}</p>
            <p className="rounded-md bg-brand-light/40 p-2"><span className="font-mono text-[11px] uppercase text-slate-500">On your CV </span>{shown(item, value)}</p>
          </div>
          <Button onClick={apply} disabled={value.trim() === item.value.trim()}>Apply (free)</Button>
        </div>
      )}
    </div>
  );
}
