import { useState } from 'react';
import type { CvDraft } from '../../types/cvDraft';
import { Button } from '../Common/Button';

type Item = { key: string; label: string; value: string; kind: 'contact' | 'role' | 'education'; apply: (d: CvDraft, v: string) => Partial<CvDraft> };

const CONTACT: { field: keyof CvDraft['personal']; label: string }[] = [
  { field: 'name', label: 'Name' }, { field: 'email', label: 'Email' }, { field: 'phone', label: 'Phone' },
  { field: 'location', label: 'Location' }, { field: 'linkedin', label: 'LinkedIn' }, { field: 'portfolio', label: 'Portfolio' },
];

/** Every detail that can be fixed here, with its current value. Dates are not included yet. */
export function detailItems(draft: CvDraft): Item[] {
  const items: Item[] = CONTACT.map(({ field, label }) => ({
    key: `p:${field}`, label, value: draft.personal[field], kind: 'contact',
    apply: (d, v) => ({ personal: { ...d.personal, [field]: v } }),
  }));
  const entry = (list: 'experience' | 'education', key: string, id: string, v: string, d: CvDraft): Partial<CvDraft> => ({
    [list]: d[list].map((e) => (e.id === id ? { ...e, [key]: v } : e)),
  });
  for (const e of draft.experience) {
    const who = e.company || e.title || 'job';
    items.push({ key: `t:${e.id}`, label: `Job title (${who})`, value: e.title ?? '', kind: 'role', apply: (d, v) => entry('experience', 'title', e.id, v, d) });
    items.push({ key: `c:${e.id}`, label: `Employer (${e.title || 'job'})`, value: e.company ?? '', kind: 'role', apply: (d, v) => entry('experience', 'company', e.id, v, d) });
  }
  for (const e of draft.education) {
    items.push({ key: `d:${e.id}`, label: `Degree (${e.school || 'education'})`, value: e.degree ?? '', kind: 'education', apply: (d, v) => entry('education', 'degree', e.id, v, d) });
    items.push({ key: `s:${e.id}`, label: `School (${e.degree || 'education'})`, value: e.school ?? '', kind: 'education', apply: (d, v) => entry('education', 'school', e.id, v, d) });
  }
  return items;
}

/** Fix a detail (free, no AI): pick it, type the new value, see before and after, apply. The score changes only if the check really does. */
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

  const apply = () => {
    if (!item) return;
    patch(item.apply(draft, value.trim()));
    onApplied(item.kind, item.label);
  };

  return (
    <div>
      <button type="button" onClick={item ? () => setPicked(null) : onBack} className="mb-2 text-sm font-medium text-brand hover:underline">
        {item ? '← All details' : '← All options'}
      </button>
      <h2 className="text-xl font-semibold">Fix a detail</h2>
      <p className="mb-4 mt-1 text-sm text-slate-600">Something wrong in your CV, for example from reading your file? Fixing it is free.</p>
      {!item ? (
        <ul className="flex flex-col gap-2">
          {items.map((i) => (
            <li key={i.key}>
              <button type="button" onClick={() => { setPicked(i.key); setValue(i.value); }}
                className="block w-full rounded-md border border-slate-200 bg-slate-100 p-3 text-left hover:border-brand">
                <span className="block text-sm font-semibold">{i.label}</span>
                <span className="block text-sm text-slate-600">{i.value || '(empty)'}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div>
          <label htmlFor="detail-value" className="mb-1 block text-sm font-medium">{item.label}</label>
          <input id="detail-value" value={value} onChange={(e) => setValue(e.target.value)} className="mb-3 w-full rounded-md border border-slate-300 bg-white p-2 text-sm" />
          <div className="mb-3 grid gap-2 text-sm">
            <p className="rounded-md bg-slate-100 p-2"><span className="font-mono text-[11px] uppercase text-slate-500">Now </span>{item.value || '(empty)'}</p>
            <p className="rounded-md bg-brand-light/40 p-2"><span className="font-mono text-[11px] uppercase text-slate-500">After </span>{value.trim() || '(empty)'}</p>
          </div>
          <Button onClick={apply} disabled={value.trim() === item.value.trim()}>Apply (free)</Button>
        </div>
      )}
    </div>
  );
}
