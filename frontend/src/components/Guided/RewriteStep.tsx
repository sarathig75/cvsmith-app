import { useEffect, useRef, useState } from 'react';
import { parseApiError } from '../../services/api';
import type { Answers, Fact } from '../../services/suggestionService';
import { decideSuggestion, previewAtsWith, recordGuideEvent, requestAddFacts, requestFromAnswers } from '../../services/suggestionService';
import type { Suggestion, SuggestionRequest } from '../../types';
import { bulletsOf, MAX_WORDS, MIN_WORDS, wordCount } from '../../utils/bulletLengths';
import { Button } from '../Common/Button';
import { PaymentModal } from '../Common/PaymentModal';
import { Spinner } from '../Common/Spinner';
import { StepFrame } from './StepFrame';
import type { GuideOption } from './guideOptions';
import { fetchSuggestion } from './suggestionCache';
import type { SuggestionCache } from './suggestionCache';

type View =
  | { kind: 'loading' }
  | { kind: 'result'; suggestion: Suggestion; predicted: { now: number; after: number } | null }
  | { kind: 'error'; message: string }
  | { kind: 'payment'; message: string };

const PAYMENT = "You've used your free suggestion for this month. Buy 20 credits to keep improving your CV.";

export type StepEnd = 'applied' | 'skipped' | 'unchanged';

/**
 * One confirm screen (docs/GUIDED_CANVAS_PLAN.md, 4.1): what the text is now, what we propose, what it does to the score,
 * and Apply (1 credit) or Skip. Nothing changes in the CV, and nothing is charged, until the user applies.
 */
export function RewriteStep({
  option, index, cache, flush, accept, onUsed, onEnd, onBack, answers, facts, onChangeAnswers, pos,
}: {
  option: GuideOption;
  index: number;
  cache: SuggestionCache;
  flush: () => Promise<unknown>;
  accept: (request: SuggestionRequest, text: string, suggestionId: string) => void;
  onUsed: () => void;
  onEnd: (how: StepEnd) => void | Promise<void>;
  onBack: () => void;
  /** Write from these answers instead of rewriting existing text (no reuse of earlier results). */
  answers?: Answers;
  /** Put these numbers into the bullets they name, adding nothing else ("the details only you know"). */
  facts?: Fact[];
  onChangeAnswers?: () => void;
  /** Where this question sits in a longer session (default: this target among the option's targets). */
  pos?: { index: number; total: number };
}) {
  const target = option.targets[index];
  const [view, setView] = useState<View>({ kind: 'loading' });
  const [applying, setApplying] = useState(false);
  const started = useRef<string | null>(null);

  const load = async () => {
    setView({ kind: 'loading' });
    try {
      // A headline or summary is written from the saved CV, so save what is pending first.
      if (target.request.field === 'summary' || target.request.field === 'headline') await flush();
      const suggestion = answers
        ? await requestFromAnswers(target.request, answers)
        : facts
          ? await requestAddFacts(target.request, facts)
          : await fetchSuggestion(cache, target.request);
      onUsed();
      if (!suggestion.changed) {
        await onEnd('unchanged');
        return;
      }
      setView({ kind: 'result', suggestion, predicted: null });
      const changes: { field: string; entry_id?: string; text: string }[] = [
        { field: suggestion.field, entry_id: suggestion.entry_id ?? undefined, text: suggestion.suggested },
      ];
      previewAtsWith(changes).then(
        (p) =>
          setView((v) => (v.kind === 'result' && v.suggestion.id === suggestion.id ? { ...v, predicted: { now: p.score_now, after: p.score_after } } : v)),
        () => undefined, // no preview (for example no credits): the screen simply has no "if you apply" line
      );
    } catch (err) {
      const e = parseApiError(err);
      setView(e.code === 'PAYMENT_REQUIRED' ? { kind: 'payment', message: e.message || PAYMENT } : { kind: 'error', message: e.message });
    }
  };

  // One request per screen: StrictMode runs effects twice in development, and every request is an AI call.
  useEffect(() => {
    const key = `${option.id}:${index}`;
    if (started.current === key) return;
    started.current = key;
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [option.id, index]);

  const apply = async (s: Suggestion) => {
    setApplying(true);
    try {
      await decideSuggestion(s.id, 'accepted'); // takes the credit
    } catch (err) {
      const e = parseApiError(err);
      if (e.code === 'PAYMENT_REQUIRED') {
        setView({ kind: 'payment', message: e.message || PAYMENT });
        setApplying(false);
        return;
      }
      // any other failure must not block the user
    }
    accept(target.request, s.suggested, s.id);
    recordGuideEvent('guide_correction_applied', option.id, answers ? 'answers' : facts ? 'facts' : 'ai');
    onUsed();
    await onEnd('applied');
    setApplying(false);
  };
  const skip = (s: Suggestion) => {
    decideSuggestion(s.id, 'declined').catch(() => undefined);
    recordGuideEvent('guide_correction_skipped', option.id, answers ? 'answers' : facts ? 'facts' : 'ai');
    // A description or bullet we said would not change the score, and the user skipped, is settled: it is not asked about
    // again, and it does not keep "up to +N" on the menu for something rewriting it cannot earn. (A skip with a gain, or one
    // where the score could not be predicted, comes back as before.) Only for job and project descriptions.
    const noGain = !!view && view.kind === 'result' && !!view.predicted && view.predicted.after <= view.predicted.now;
    const description = s.field === 'experience' || s.field === 'projects';
    void onEnd(noGain && description ? 'unchanged' : 'skipped');
  };

  return (
    <div>
      <StepFrame index={pos?.index ?? index} total={pos?.total ?? option.targets.length} cost="credit" onBack={onBack} />
      <h2 className="text-xl font-semibold">{option.id === 'jobs' ? 'Rewrite' : answers || facts ? 'Here is what we wrote' : option.title}</h2>
      <p className="mb-4 mt-1 text-sm text-slate-600">
        {target.label}. {answers ? 'We use only what you told us.' : facts ? 'Only your numbers were added.' : 'We keep every fact, number and name.'}
      </p>

      {view.kind === 'loading' && (
        <p role="status" className="flex items-center gap-2 py-8 text-slate-600">
          <Spinner className="h-5 w-5" label="" /> Writing it… this takes a few seconds.
        </p>
      )}
      {view.kind === 'error' && (
        <div role="alert">
          <p className="mb-4 rounded-sm bg-warning-bg p-3 text-sm text-warning-text">{view.message}</p>
          <div className="flex gap-3">
            <Button onClick={() => void load()}>Try again</Button>
            <Button variant="secondary" onClick={onBack}>
              Back
            </Button>
          </div>
        </div>
      )}
      {view.kind === 'payment' && (
        <PaymentModal item="suggestions" message={view.message} onClose={onBack} />
      )}
      {view.kind === 'result' && (
        <>
          <div className="grid gap-3">
            <TextBox title="Now" text={view.suggestion.original || '(empty)'} field={view.suggestion.field} />
            <TextBox title="Proposed" text={view.suggestion.suggested} field={view.suggestion.field} proposed />
          </div>
          {view.suggestion.missing_details && view.suggestion.missing_details.length > 0 && (
            <p role="note" className="mt-3 rounded-sm bg-warning-bg p-3 text-sm text-warning-text">
              {answers || facts
                ? `Check before you apply: ${view.suggestion.missing_details.join(', ')} ${view.suggestion.missing_details.length > 1 ? 'are' : 'is'} not in what you ${answers ? 'told us' : 'typed'} or in your CV. Change your answers if that is wrong, or apply it as it is.`
                : `This version mentions ${view.suggestion.missing_details.join(', ')}, which is not in your CV yet. Skip it and add ${view.suggestion.missing_details.length > 1 ? 'them' : 'it'} in the Advanced editor first, or apply it as it is.`}
            </p>
          )}
          <p className="mt-3 min-h-[1.5rem] text-sm font-semibold tabular-nums text-brand" data-testid="predicted">
            {view.predicted ? `Score if you apply: ${view.predicted.now} → ${view.predicted.after}` : ''}
          </p>
          {view.predicted && view.predicted.after <= view.predicted.now && (
            <p role="note" data-testid="no-gain" className="mb-3 mt-1 text-xs text-slate-600">
              This does not change your score on its own: the checks count in steps (for example filler phrases: none, one to three,
              or more), so one description often does not move it. It still counts once the other descriptions are improved too.
              Skip it if you would rather keep your credit for now.
            </p>
          )}
          {!(view.predicted && view.predicted.after <= view.predicted.now) && <div className="mb-3" />}
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => void apply(view.suggestion)} loading={applying}>
              Apply (1 credit)
            </Button>
            {onChangeAnswers && (
              <Button variant="secondary" onClick={onChangeAnswers} disabled={applying}>
                Change my answers
              </Button>
            )}
            <Button variant="secondary" onClick={() => skip(view.suggestion)} disabled={applying}>
              Skip
            </Button>
          </div>
          <p className="mt-2 text-xs text-slate-500">Nothing changes in your CV until you apply.</p>
        </>
      )}
    </div>
  );
}

export function TextBox({ title, text, field, proposed }: { title: string; text: string; field: string; proposed?: boolean }) {
  const bullets = field === 'experience' || field === 'projects' ? bulletsOf(text) : null;
  return (
    <section
      aria-label={title}
      className={`rounded-md border p-3 ${proposed ? 'border-brand/50 bg-brand-light/40' : 'border-slate-200 bg-slate-100'}`}
    >
      <h3 className="mb-2 font-mono text-[11px] font-medium uppercase tracking-wider text-slate-500">{title}</h3>
      {bullets ? (
        <ul className="flex flex-col gap-2">
          {bullets.map((b, i) => (
            <li key={i} className="grid grid-cols-[1fr_auto] gap-3 text-sm text-slate-700">
              <span>{b}</span>
              <Chip words={wordCount(b)} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="grid grid-cols-[1fr_auto] gap-3 whitespace-pre-line text-sm text-slate-700">
          <span>{text}</span>
          {field === 'summary' && <span className="font-mono text-[11px] text-slate-500">{wordCount(text)} words</span>}
        </p>
      )}
    </section>
  );
}

function Chip({ words }: { words: number }) {
  const ok = words >= MIN_WORDS && words <= MAX_WORDS;
  return (
    <span className={`h-fit whitespace-nowrap rounded-full px-2 font-mono text-[11px] ${ok ? 'bg-success-bg text-success-text' : 'bg-warning-bg text-warning-text'}`}>
      {words} words
    </span>
  );
}
