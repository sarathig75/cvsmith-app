import { useState } from 'react';
import type { ReactNode } from 'react';
import { checkSpelling, fixWord, keepWord } from '../../services/spellingService';
import type { SpellIssue } from '../../services/spellingService';
import { Button } from '../Common/Button';

type Pending = { values: Record<string, string>; issues: SpellIssue[]; done: (values: Record<string, string>) => void };

/**
 * "Did you mean?" before a typed answer is saved (docs/GUIDED_CANVAS_PLAN.md, stage 9). `run` checks the typed texts (free, a few
 * seconds at most; a failed check saves as typed). With no typo it saves at once; with typos it shows each with its fix, and the
 * user chooses Fix or Keep as typed. Nothing is changed without that choice.
 */
export function useSpellGate() {
  const [checking, setChecking] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [fix, setFix] = useState<boolean[]>([]);

  const run = async (values: Record<string, string>, done: (values: Record<string, string>) => void) => {
    setChecking(true);
    const issues = await checkSpelling(Object.entries(values).map(([id, text]) => ({ id, text })));
    setChecking(false);
    if (issues.length === 0) {
      done(values);
      return;
    }
    setFix(issues.map(() => true));
    setPending({ values, issues, done });
  };

  const confirm = () => {
    if (!pending) return;
    const out = { ...pending.values };
    pending.issues.forEach((issue, i) => {
      if (fix[i]) out[issue.id] = fixWord(out[issue.id], issue.wrong, issue.right);
      else keepWord(issue.wrong); // kept as typed: not asked about again
    });
    const done = pending.done;
    setPending(null);
    done(out);
  };

  const review: ReactNode = pending ? (
    <div>
      <h2 className="text-xl font-semibold">Did you mean?</h2>
      <p className="mb-4 mt-1 text-sm text-slate-600">These look like typing mistakes. Fix them or keep them as you typed; nothing changes without your choice.</p>
      <ul className="mb-4 flex flex-col gap-3">
        {pending.issues.map((issue, i) => (
          <li key={`${issue.id}:${issue.wrong}`} className="rounded-md border border-slate-200 p-3">
            <p className="mb-2 text-sm">
              <span className="font-semibold line-through decoration-error-text/70">{issue.wrong}</span>{' '}
              <span aria-hidden="true">→</span> <span className="font-semibold text-success-text">{issue.right}</span>
            </p>
            <div role="radiogroup" aria-label={`${issue.wrong}`} className="flex flex-wrap gap-2">
              <button type="button" role="radio" aria-checked={fix[i]} onClick={() => setFix(fix.map((f, j) => (j === i ? true : f)))}
                className={`min-h-[44px] rounded-sm border px-4 text-sm font-medium ${fix[i] ? 'border-brand bg-brand-light text-brand-dark' : 'border-slate-300 bg-white'}`}>
                Fix to {issue.right}
              </button>
              <button type="button" role="radio" aria-checked={!fix[i]} onClick={() => setFix(fix.map((f, j) => (j === i ? false : f)))}
                className={`min-h-[44px] rounded-sm border px-4 text-sm font-medium ${!fix[i] ? 'border-brand bg-brand-light text-brand-dark' : 'border-slate-300 bg-white'}`}>
                Keep as typed
              </button>
            </div>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-3">
        <Button onClick={confirm}>Save with these choices</Button>
        <Button variant="secondary" onClick={() => setPending(null)}>Edit again</Button>
      </div>
    </div>
  ) : null;

  return { checking, review, run };
}
