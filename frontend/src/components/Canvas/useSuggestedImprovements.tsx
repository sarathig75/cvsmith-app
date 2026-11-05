import { useCallback, useEffect, useRef, useState } from 'react';
import { parseApiError } from '../../services/api';
import { decideSuggestion, previewAtsWith, requestSuggestion } from '../../services/suggestionService';
import type { Suggestion, SuggestionRequest } from '../../types';
import type { CvDraft } from '../../types/cvDraft';
import { improveTargets } from '../../utils/improveTargets';
import { shareOut } from '../../utils/shareOut';
import type { ImproveTarget } from '../../utils/improveTargets';
import { Button } from '../Common/Button';

type Ready = { target: ImproveTarget; suggestion: Suggestion };
type Applied = { request: SuggestionRequest; id: string; oldText: string };
export type Phase = 'idle' | 'looking' | 'done' | 'applying' | 'applied' | 'refused' | 'undone';

/** What accepting would do to the ATS checks, worked out before anything is accepted. */
export type Predicted = {
  improved: string[]; // checks that would earn more points
  passing: string[]; // checks that would pass
  gain: number; // points the score would go up by
  delta: Record<string, number>; // per check: points it would add
};

export type Improvements = {
  phase: Phase;
  /** How many times suggestions were accepted (at least one applied); the score card keeps the score before each. */
  round: number;
  /** undefined: not worked out yet; null: it could not be worked out. */
  predicted?: Predicted | null;
  count: number;
  applied: number;
  accept: () => void;
  undo: () => void;
};

/** How many descriptions are written at the same time. */
const LOOK_AT_ONCE = 3;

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
  const [round, setRound] = useState(0);
  const [predicted, setPredicted] = useState<Predicted | null | undefined>(undefined);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const started = useRef(false);
  const lastKey = useRef(resetKey);
  const generation = useRef(0); // a look that started before a reset must not fill in the new state
  useEffect(() => {
    if (lastKey.current === resetKey) return;
    lastKey.current = resetKey;
    generation.current += 1;
    started.current = false;
    setPhase('idle');
    setReady([]);
    setApplied([]);
    setPredicted(undefined);
    setRound(0);
  }, [resetKey]);

  const look = useCallback(async () => {
    const mine = generation.current;
    setPhase('looking');
    // Each description takes the AI several seconds, so a few are written at the same time (in a row they add up).
    // The results keep the order of the descriptions.
    const targets = improveTargets(draftRef.current).filter(isDescription);
    const results: (Suggestion | null)[] = targets.map(() => null);
    let next = 0;
    let stop = false;
    const worker = async () => {
      while (!stop && next < targets.length) {
        const i = next++;
        try {
          results[i] = await requestSuggestion(targets[i].request);
        } catch (err) {
          if (parseApiError(err).code === 'PAYMENT_REQUIRED') stop = true;
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(LOOK_AT_ONCE, targets.length) }, worker));
    if (mine !== generation.current) return;
    const found: Ready[] = [];
    targets.forEach((target, i) => {
      const suggestion = results[i];
      // A suggestion that mentions something not in the CV is left to the one-at-a-time 💡.
      if (suggestion && suggestion.changed && !(suggestion.missing_details && suggestion.missing_details.length > 0)) {
        found.push({ target, suggestion });
      }
    });
    setReady(found);
    setPredicted(undefined);
    if (found.length > 0) {
      try {
        const p = await previewAtsWith(
          found.map(({ target, suggestion }) => ({
            field: target.request.field,
            entry_id: target.request.entry_id ?? undefined,
            text: suggestion.suggested,
          })),
        );
        if (mine !== generation.current) return;
        const before = new Map(p.checks_now.map((c) => [c.id, c.points]));
        const gain = p.score_after - p.score_now;
        setPredicted({
          improved: p.checks_after.filter((c) => c.points > (before.get(c.id) ?? 0)).map((c) => c.id),
          passing: p.checks_after.filter((c) => c.passed).map((c) => c.id),
          gain,
          // each check's share, in whole points that add up to the total the score really goes up by
          delta: shareOut(
            Object.fromEntries(p.checks_after.map((c) => [c.id, Math.max(c.points - (before.get(c.id) ?? 0), 0)])),
            gain,
          ),
        });
      } catch {
        if (mine === generation.current) setPredicted(null);
      }
    }
    if (mine === generation.current) setPhase('done');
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
    if (done.length > 0) setRound((n) => n + 1);
    setApplied(done);
    setReady([]);
    setPredicted(undefined);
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

  return { phase, round, predicted, count: ready.length, applied: applied.length, accept: () => void accept(), undo };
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
