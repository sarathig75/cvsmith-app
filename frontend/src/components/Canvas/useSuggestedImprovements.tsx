import { useCallback, useEffect, useRef, useState } from 'react';
import { parseApiError } from '../../services/api';
import { decideSuggestion, requestSuggestion } from '../../services/suggestionService';
import type { Suggestion, SuggestionRequest } from '../../types';
import type { CvDraft } from '../../types/cvDraft';
import { improveTargets } from '../../utils/improveTargets';
import type { ImproveTarget } from '../../utils/improveTargets';
import { Button } from '../Common/Button';

type Ready = { target: ImproveTarget; suggestion: Suggestion };
type Applied = { request: SuggestionRequest; id: string; oldText: string };
export type Phase = 'idle' | 'looking' | 'done' | 'applying' | 'applied' | 'refused' | 'undone';

export type Improvements = {
  phase: Phase;
  count: number;
  applied: number;
  accept: () => void;
  undo: () => void;
};

/** The job and project descriptions: the fields the verb and filler checks are about. */
const isDescription = (t: ImproveTarget) => t.request.field === 'experience' || t.request.field === 'projects';

const textOf = (draft: CvDraft, request: SuggestionRequest) =>
  improveTargets(draft).find((t) => t.request.field === request.field && t.request.entry_id === request.entry_id)?.request.text;

/**
 * "Accept N suggested improvements" (docs/API_CONTRACT.md, "ATS score for users without credits", users with credits).
 * The suggestions for the job and project descriptions are written once when the panel opens (the server reuses one
 * it already wrote for the same text); nothing is charged for writing them. Accepting takes one credit per field
 * and applies the text; it stops when accepting is refused for lack of credits. A suggestion for a description the
 * user has edited since is not applied.
 */
export function useSuggestedImprovements({
  draft,
  enabled,
  apply,
  restore,
  onUsed,
  resetKey = 0,
}: {
  draft: CvDraft;
  enabled: boolean;
  apply: (request: SuggestionRequest, text: string, suggestionId: string) => void;
  restore: (request: SuggestionRequest, oldText: string, suggestionId: string) => void;
  onUsed: () => void;
  /** Changes when the CV is replaced: what was found or applied belonged to the old CV, so start again. */
  resetKey?: number;
}): Improvements {
  const [phase, setPhase] = useState<Phase>('idle');
  const [ready, setReady] = useState<Ready[]>([]);
  const [applied, setApplied] = useState<Applied[]>([]);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const started = useRef(false);
  const lastKey = useRef(resetKey);
  useEffect(() => {
    if (lastKey.current === resetKey) return;
    lastKey.current = resetKey;
    started.current = false;
    setPhase('idle');
    setReady([]);
    setApplied([]);
  }, [resetKey]);

  const look = useCallback(async () => {
    setPhase('looking');
    const found: Ready[] = [];
    for (const target of improveTargets(draftRef.current).filter(isDescription)) {
      try {
        const suggestion = await requestSuggestion(target.request);
        // A suggestion that mentions something not in the CV is left to the one-at-a-time 💡.
        if (suggestion.changed && !(suggestion.missing_details && suggestion.missing_details.length > 0)) {
          found.push({ target, suggestion });
        }
      } catch (err) {
        if (parseApiError(err).code === 'PAYMENT_REQUIRED') break;
      }
    }
    setReady(found);
    setPhase('done');
  }, []);

  useEffect(() => {
    if (enabled && !started.current) {
      started.current = true;
      void look();
    }
  }, [enabled, look, resetKey]); // after a reset (declared above) the look starts again

  const accept = async () => {
    setPhase('applying');
    const done: Applied[] = [];
    let refused = false;
    for (const { target, suggestion } of ready) {
      if (textOf(draftRef.current, target.request) !== suggestion.original) continue; // edited meanwhile
      try {
        await decideSuggestion(suggestion.id, 'accepted'); // takes the credit
      } catch (err) {
        if (parseApiError(err).code === 'PAYMENT_REQUIRED') {
          refused = true;
          break;
        }
        continue;
      }
      apply(target.request, suggestion.suggested, suggestion.id);
      done.push({ request: target.request, id: suggestion.id, oldText: suggestion.original });
    }
    onUsed();
    setApplied(done);
    setReady([]);
    setPhase(refused ? 'refused' : 'applied');
  };

  const undo = () => {
    for (const a of [...applied].reverse()) {
      restore(a.request, a.oldText, a.id);
      decideSuggestion(a.id, 'declined').catch(() => undefined);
    }
    setApplied([]);
    setPhase('undone');
  };

  return { phase, count: ready.length, applied: applied.length, accept: () => void accept(), undo };
}

/** The button (or the line that stands in for it) under the verb and filler checks. */
export function AcceptImprovements({ imp }: { imp: Improvements }) {
  const { phase, count, applied } = imp;
  if (phase === 'idle' || phase === 'looking') {
    return (
      <Button size="sm" variant="secondary" disabled>
        {phase === 'looking' ? 'Looking for improvements…' : 'Accept suggested improvements'}
      </Button>
    );
  }
  if (phase === 'applying') {
    return (
      <Button size="sm" variant="secondary" disabled loading>
        Applying…
      </Button>
    );
  }
  if (phase === 'applied' || phase === 'refused') {
    return (
      <span className="flex flex-col gap-1.5 text-sm text-slate-700" role="status">
        <span>
          {applied} improvement{applied === 1 ? '' : 's'} applied.
          {phase === 'refused' && ' You have no credits left for the rest.'}
        </span>
        {applied > 0 && (
          <Button size="sm" variant="secondary" onClick={imp.undo}>
            Undo (credits used are not given back)
          </Button>
        )}
      </span>
    );
  }
  if (phase === 'undone') return <span className="text-sm text-slate-700">Your earlier text is back.</span>;
  if (count === 0) return <span className="text-sm text-slate-600">No improvements to suggest right now.</span>;
  return (
    <Button size="sm" variant="secondary" onClick={imp.accept}>
      Accept {count} suggested improvement{count === 1 ? '' : 's'}
    </Button>
  );
}
