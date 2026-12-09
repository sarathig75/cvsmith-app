import { useEffect, useRef, useState } from 'react';
import { parseApiError } from '../../services/api';
import { decideSuggestion, previewAtsWith, recordGuideEvent } from '../../services/suggestionService';
import type { Suggestion, SuggestionRequest } from '../../types';
import { MAX_WORDS, MIN_WORDS, wordCount } from '../../utils/bulletLengths';
import { Button } from '../Common/Button';
import { PaymentModal } from '../Common/PaymentModal';
import { Spinner } from '../Common/Spinner';
import { StepFrame } from './StepFrame';
import { useSpellGate } from './SpellGate';
import type { GuideOption } from './guideOptions';
import type { StepEnd } from './RewriteStep';
import { fetchSuggestion } from './suggestionCache';
import type { SuggestionCache } from './suggestionCache';

type View =
  | { kind: 'loading' }
  | { kind: 'result'; suggestion: Suggestion; predicted: { now: number; after: number } | null }
  | { kind: 'own' } // the writer could not improve it without facts only the user has: the user writes it, free
  | { kind: 'error'; message: string }
  | { kind: 'payment'; message: string };

const PAYMENT = "You've used your free suggestion for this month. Buy 20 credits to keep improving your CV.";

/**
 * One bullet of a job description that still holds back a wording check ("Improve your job descriptions", after the rewrite):
 * why it fails, our suggestion in a box the user can edit, Apply (1 credit) or Skip. When the writer cannot improve the bullet
 * without inventing facts, the user is asked to write it in their own words instead, which is free. Nothing changes in the CV,
 * and nothing is charged, until the user confirms; typed words get the free "Did you mean?" first.
 */
export function BulletStep({
  option, index, cache, flush, fullText, accept, save, onUsed, onEnd, onBack,
}: {
  option: GuideOption;
  index: number;
  cache: SuggestionCache;
  flush: () => Promise<unknown>;
  /** The whole description with this bullet replaced by `text`; null when the bullet is no longer in it. */
  fullText: (request: SuggestionRequest, text: string) => string | null;
  /** The AI's suggestion was confirmed (the credit is taken before this): put the whole new description in the CV. */
  accept: (request: SuggestionRequest, fullText: string, suggestionId: string) => void;
  /** The user's own words, free: put the whole new description in the CV. */
  save: (request: SuggestionRequest, fullText: string) => void;
  onUsed: () => void;
  onEnd: (how: StepEnd) => void | Promise<void>;
  onBack: () => void;
}) {
  const target = option.targets[index];
  const request = target.request;
  const [view, setView] = useState<View>({ kind: 'loading' });
  const [text, setText] = useState('');
  const [applying, setApplying] = useState(false);
  const [stale, setStale] = useState(false);
  const started = useRef<string | null>(null);
  const gate = useSpellGate();

  const load = async () => {
    setView({ kind: 'loading' });
    setStale(false);
    try {
      await flush();
      const suggestion = await fetchSuggestion(cache, request);
      onUsed();
      if (!suggestion.changed) {
        setText(request.text);
        setView({ kind: 'own' });
        return;
      }
      setText(suggestion.suggested);
      setView({ kind: 'result', suggestion, predicted: null });
      const full = fullText(request, suggestion.suggested);
      if (full) {
        previewAtsWith([{ field: request.field, entry_id: request.entry_id ?? undefined, text: full }]).then(
          (p) => setView((v) => (v.kind === 'result' && v.suggestion.id === suggestion.id ? { ...v, predicted: { now: p.score_now, after: p.score_after } } : v)),
          () => undefined,
        );
      }
    } catch (err) {
      const e = parseApiError(err);
      setView(e.code === 'PAYMENT_REQUIRED' ? { kind: 'payment', message: e.message || PAYMENT } : { kind: 'error', message: e.message });
    }
  };

  // One request per screen: StrictMode runs effects twice in development, and every request is an AI call.
  useEffect(() => {
    const key = `${option.id}:${index}:${request.text}`;
    if (started.current === key) return;
    started.current = key;
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [option.id, index]);

  const apply = async (s: Suggestion, typed: string) => {
    const full = fullText(request, typed);
    if (!full) {
      setStale(true);
      return;
    }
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
    accept(request, full, s.id);
    recordGuideEvent('guide_correction_applied', option.id, 'ai');
    onUsed();
    await onEnd('applied');
    setApplying(false);
  };

  const saveOwn = (typed: string) => {
    const full = fullText(request, typed);
    if (!full) {
      setStale(true);
      return;
    }
    save(request, full);
    recordGuideEvent('guide_correction_applied', option.id, 'free');
    void onEnd('applied');
  };

  const skip = (s?: Suggestion) => {
    if (s) decideSuggestion(s.id, 'declined').catch(() => undefined);
    recordGuideEvent('guide_correction_skipped', option.id, s ? 'ai' : 'free');
    void onEnd('skipped');
  };

  if (gate.review) return <>{gate.review}</>;

  const words = wordCount(text);
  const inRange = words >= MIN_WORDS && words <= MAX_WORDS;
  const typedOk = text.trim().length > 0;

  const reasons = (
    <ul className="mt-2 flex flex-col gap-1 text-sm text-warning-text">
      {(target.bullet?.reasons ?? []).map((r) => (
        <li key={r}>{r}</li>
      ))}
    </ul>
  );
  const box = (label: string, hint: string) => (
    <label className="mt-4 block text-sm font-semibold" htmlFor="bullet-text">
      {label}
      <span className="block text-xs font-normal text-slate-500">{hint}</span>
    </label>
  );
  const editor = (
    <>
      <textarea
        id="bullet-text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={4}
        spellCheck
        className="mt-1 w-full rounded-md border border-slate-300 bg-slate-50 p-3 text-sm text-slate-800"
      />
      <p className={`mt-1 font-mono text-[11px] ${inRange ? 'text-success-text' : 'text-warning-text'}`} data-testid="bullet-words">
        {inRange ? '✓ ' : ''}{words} words ({MIN_WORDS} to {MAX_WORDS} works best)
      </p>
    </>
  );
  const yours = (
    <section aria-label="Your bullet" className="rounded-md border border-slate-200 bg-slate-100 p-3">
      <h3 className="mb-2 font-mono text-[11px] font-medium uppercase tracking-wider text-slate-500">Your bullet</h3>
      <p className="text-sm text-slate-700">{request.text}</p>
      {reasons}
    </section>
  );

  return (
    <div>
      <StepFrame index={index} total={option.targets.length} cost={view.kind === 'own' ? 'free' : 'credit'} onBack={onBack} />
      <h2 className="text-xl font-semibold">Improve a bullet</h2>
      <p className="mb-4 mt-1 text-sm text-slate-600">{target.label}. We keep every fact, number and name.</p>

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
            <Button variant="secondary" onClick={onBack}>Back</Button>
          </div>
        </div>
      )}
      {view.kind === 'payment' && <PaymentModal item="suggestions" message={view.message} onClose={onBack} />}
      {stale && (
        <p role="alert" className="mb-3 rounded-sm bg-warning-bg p-3 text-sm text-warning-text">
          This bullet has changed since we listed it. Go back to the options and open this one again.
        </p>
      )}
      {view.kind === 'result' && (
        <>
          {yours}
          {box('Our suggestion', 'Edit it if you like. Only facts already in your CV are used.')}
          {editor}
          {view.suggestion.missing_details && view.suggestion.missing_details.length > 0 && (
            <p role="note" className="mt-3 rounded-sm bg-warning-bg p-3 text-sm text-warning-text">
              This version mentions {view.suggestion.missing_details.join(', ')}, which is not in your CV yet. Change the text, skip it,
              or apply it as it is.
            </p>
          )}
          <p className="mt-3 min-h-[1.5rem] text-sm font-semibold tabular-nums text-brand" data-testid="predicted">
            {view.predicted ? `Score if you apply: ${view.predicted.now} → ${view.predicted.after}` : ''}
          </p>
          <div className="flex flex-wrap gap-3">
            <Button
              onClick={() => void gate.run({ bullet: text.trim() }, (fixed) => void apply(view.suggestion, fixed.bullet))}
              loading={applying || gate.checking}
              disabled={!typedOk}
            >
              {gate.checking ? 'Checking spelling…' : 'Apply (1 credit)'}
            </Button>
            <Button variant="secondary" onClick={() => skip(view.suggestion)} disabled={applying || gate.checking}>Skip</Button>
          </div>
          <p className="mt-2 text-xs text-slate-500">Nothing changes in your CV until you apply.</p>
        </>
      )}
      {view.kind === 'own' && (
        <>
          {yours}
          <p role="note" className="mt-3 text-sm text-slate-600" data-testid="own-words">
            We could not improve this one without facts only you know, so we will not guess. Write it in your own words, or skip it.
            Writing it yourself is free.
          </p>
          {box('Your wording', 'What you did, with the result if you have one.')}
          {editor}
          <div className="mt-3 flex flex-wrap gap-3">
            <Button
              onClick={() => void gate.run({ bullet: text.trim() }, (fixed) => saveOwn(fixed.bullet))}
              loading={gate.checking}
              disabled={!typedOk || text.trim() === request.text.trim()}
            >
              {gate.checking ? 'Checking spelling…' : 'Save my wording'}
            </Button>
            <Button variant="secondary" onClick={() => skip()} disabled={gate.checking}>Skip</Button>
          </div>
        </>
      )}
    </div>
  );
}
