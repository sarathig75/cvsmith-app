/**
 * The top of every guided screen, so they all look and behave alike (docs/GUIDED_CANVAS_PLAN.md, stage 9): the way back, "Question
 * i of N" (hidden when there is only one), what it costs, and a progress bar. The question, its form and Skip go under it.
 */
export function StepFrame({
  index, total, cost, onBack,
}: {
  index: number;
  total: number;
  cost: 'free' | 'credit';
  onBack: () => void;
}) {
  return (
    <>
      <button type="button" onClick={onBack} className="mb-1 inline-flex min-h-[44px] items-center text-sm font-medium text-brand hover:underline">
        ← All options
      </button>
      <div className="mb-1 flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-wider text-slate-500">
        <span>{total > 1 ? `Question ${index + 1} of ${total}` : ''}</span>
        <span className={`rounded-full px-2 py-0.5 ${cost === 'credit' ? 'bg-brand-light text-brand-dark' : 'bg-success-bg text-success-text'}`}>
          {cost === 'credit' ? '1 credit, after you confirm' : 'Free'}
        </span>
      </div>
      <div
        className="mb-4 h-1.5 overflow-hidden rounded-full bg-slate-200"
        role="progressbar"
        aria-label="Progress"
        aria-valuenow={index}
        aria-valuemin={0}
        aria-valuemax={total}
      >
        <div className="h-1.5 rounded-full bg-brand" style={{ width: `${(index / total) * 100}%` }} />
      </div>
    </>
  );
}
