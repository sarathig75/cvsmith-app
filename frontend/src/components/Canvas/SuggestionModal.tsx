import { useCallback, useEffect, useRef, useState } from 'react';
import { parseApiError } from '../../services/api';
import { decideSuggestion, requestSuggestion } from '../../services/suggestionService';
import type { Suggestion, SuggestionRequest } from '../../types';
import { Button } from '../Common/Button';
import { Modal } from '../Common/Modal';
import { PaymentModal } from '../Common/PaymentModal';
import { Spinner } from '../Common/Spinner';

export const PAYMENT_MESSAGE =
  "You've used your free suggestion for this month. Buy 20 credits to keep improving your CV.";

type State =
  | { kind: 'loading' }
  | { kind: 'result'; suggestion: Suggestion }
  | { kind: 'error'; message: string }
  | { kind: 'payment'; message: string };

type Props = {
  request: SuggestionRequest;
  /** What is being improved, e.g. "Professional Summary". */
  label: string;
  /** Replaces the field's text in the canvas (then auto-save saves it). */
  onAccept: (text: string, suggestionId: string) => void;
  /** Called after every finished request, so the balance shown on the canvas is refreshed. */
  onUsed: () => void;
  onClose: () => void;
};

/** One suggestion for one field: current vs suggested text, then use it or keep the original. */
export function SuggestionModal({ request, label, onAccept, onUsed, onClose }: Props) {
  const [state, setState] = useState<State>({ kind: 'loading' });

  const run = useCallback(async () => {
    setState({ kind: 'loading' });
    try {
      const suggestion = await requestSuggestion(request);
      setState({ kind: 'result', suggestion });
    } catch (err) {
      const e = parseApiError(err);
      if (e.code === 'PAYMENT_REQUIRED') setState({ kind: 'payment', message: e.message || PAYMENT_MESSAGE });
      else setState({ kind: 'error', message: e.message });
    } finally {
      onUsed();
    }
    // The request is fixed for the life of the modal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Exactly one request per opening: React's StrictMode runs effects twice in development,
  // and every request costs an AI call (and may use up the user's suggestion).
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void run();
  }, [run]);

  // Accepting takes the credit: if there is none the text is not applied and the user is asked to buy more.
  // Any other failure must not block the user (the decision is also recorded for metrics).
  const accept = async (s: Suggestion) => {
    try {
      await decideSuggestion(s.id, 'accepted');
    } catch (err) {
      const e = parseApiError(err);
      if (e.code === 'PAYMENT_REQUIRED') {
        setState({ kind: 'payment', message: e.message || PAYMENT_MESSAGE });
        return;
      }
    }
    onAccept(s.suggested, s.id);
    onUsed(); // the credit was just taken: refresh the balance shown on the canvas
    onClose();
  };
  const keep = (s: Suggestion) => {
    decideSuggestion(s.id, 'declined').catch(() => undefined);
    onClose();
  };

  if (state.kind === 'payment') return <PaymentModal item="suggestions" message={state.message} onClose={onClose} />;

  return (
    <Modal title={`Improve: ${label}`} size="lg" onClose={onClose}>
      {state.kind === 'loading' && (
        <p role="status" className="flex items-center gap-2 py-8 text-slate-600">
          <Spinner className="h-5 w-5" label="" /> Writing a suggestion…
        </p>
      )}
      {state.kind === 'error' && (
        <div role="alert" className="mt-4">
          <p className="mb-4 rounded-sm bg-warning-bg p-3 text-sm text-warning-text">{state.message}</p>
          <div className="flex gap-3">
            <Button onClick={() => void run()}>Try again</Button>
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      )}
      {state.kind === 'result' && !state.suggestion.changed && (
        <div className="mt-4">
          <p className="mb-6 text-slate-700">
            Already in good shape — nothing to change. You were not charged.
          </p>
          <Button onClick={onClose}>OK</Button>
        </div>
      )}
      {state.kind === 'result' && state.suggestion.changed && (
        <div className="mt-4">
          <div className="grid gap-4">
            <TextBox title="Current" text={state.suggestion.original || '(empty)'} />
            <TextBox title="Suggested" text={state.suggestion.suggested} highlight />
          </div>
          {state.suggestion.missing_details && state.suggestion.missing_details.length > 0 && (
            <p role="note" className="mt-4 rounded-sm bg-warning-bg p-3 text-sm text-warning-text">
              This suggestion mentions {state.suggestion.missing_details.join(', ')}, which is not in your CV yet.
              Add it to your experience first, or use the suggestion as it is.
            </p>
          )}
          <div className="mt-6 flex flex-wrap gap-3">
            <Button onClick={() => void accept(state.suggestion)}>Use suggestion</Button>
            <Button variant="secondary" onClick={() => keep(state.suggestion)}>
              Keep mine
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function TextBox({ title, text, highlight }: { title: string; text: string; highlight?: boolean }) {
  return (
    <section aria-label={title}>
      <h3 className="mb-1 text-sm font-semibold text-slate-700">{title}</h3>
      <p
        className={`max-h-64 overflow-y-auto whitespace-pre-line rounded-sm border p-3 text-sm ${
          highlight ? 'border-brand/40 bg-brand-light/40' : 'border-slate-200 bg-slate-50'
        }`}
      >
        {text}
      </p>
    </section>
  );
}
