import { useState } from 'react';
import type { CvDraft } from '../../types/cvDraft';
import { Button } from '../Common/Button';
import type { GuideOption } from './guideOptions';

/** Skills or education typed in by the user: free, no AI. The CV changes only when they press Add. */
export function AddStep({
  option, draft, patch, onDone, onBack,
}: {
  option: GuideOption;
  draft: CvDraft;
  patch: (p: Partial<CvDraft>) => void;
  onDone: () => void;
  onBack: () => void;
}) {
  const [skills, setSkills] = useState('');
  const [degree, setDegree] = useState('');
  const [school, setSchool] = useState('');
  const isSkills = option.id === 'skills';
  const parsed = skills.split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
  const ready = isSkills ? parsed.length > 0 : degree.trim() !== '' && school.trim() !== '';

  const add = () => {
    if (!ready) return;
    if (isSkills) patch({ skills: [...draft.skills, ...parsed.filter((s) => !draft.skills.includes(s))] });
    else patch({ education: [...draft.education, { id: crypto.randomUUID(), degree: degree.trim(), school: school.trim(), start: '', end: '', score: '' }] });
    onDone();
  };

  const field = 'w-full rounded-md border border-slate-300 bg-white p-2 text-sm';
  return (
    <form onSubmit={(e) => { e.preventDefault(); add(); }}>
      <button type="button" onClick={onBack} className="mb-2 text-sm font-medium text-brand hover:underline">
        ← All options
      </button>
      <h2 className="text-xl font-semibold">{option.title}</h2>
      <p className="mb-4 mt-1 text-sm text-slate-600">Only you know this, so you type it. Free: no credit is used.</p>
      {isSkills ? (
        <div className="mb-4">
          <label htmlFor="add-skills" className="mb-1 block text-sm font-medium">Your skills</label>
          <textarea id="add-skills" rows={3} value={skills} onChange={(e) => setSkills(e.target.value)} className={field}
            aria-describedby="add-skills-hint" />
          <p id="add-skills-hint" className="mt-1 text-xs text-slate-500">Separate them with commas, for example: Excel, Stakeholder management, SQL.</p>
          {parsed.length > 0 && <p className="mt-2 text-sm text-slate-700">Will add: {parsed.join(' · ')}</p>}
        </div>
      ) : (
        <>
          <div className="mb-4">
            <label htmlFor="add-degree" className="mb-1 block text-sm font-medium">Degree</label>
            <input id="add-degree" value={degree} onChange={(e) => setDegree(e.target.value)} className={field} />
          </div>
          <div className="mb-4">
            <label htmlFor="add-school" className="mb-1 block text-sm font-medium">School or university</label>
            <input id="add-school" value={school} onChange={(e) => setSchool(e.target.value)} className={field} />
          </div>
        </>
      )}
      <Button type="submit" disabled={!ready}>Add</Button>
    </form>
  );
}
