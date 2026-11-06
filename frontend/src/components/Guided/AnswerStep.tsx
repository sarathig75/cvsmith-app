import { useState } from 'react';
import type { Answers } from '../../services/suggestionService';
import { Button } from '../Common/Button';
import type { GuideOption } from './guideOptions';

const QUESTIONS: { key: keyof Answers; label: string; hint: string; required?: boolean }[] = [
  { key: 'did', label: 'What did you do in this role?', hint: 'Your main tasks and what you were responsible for, in your own words.', required: true },
  { key: 'tools', label: 'Which tools or methods did you use?', hint: 'Software, systems, processes. Leave empty if none.' },
  { key: 'numbers', label: 'Any numbers?', hint: 'Team size, results, percentages, amounts. Only what is true: we add no figures of our own.' },
];

/** Three short questions about one role that has no description; the answers go to the writer on the next screen. */
export function AnswerStep({
  option, index, initial, onSubmit, onBack,
}: {
  option: GuideOption;
  index: number;
  initial: Answers;
  onSubmit: (answers: Answers) => void;
  onBack: () => void;
}) {
  const [answers, setAnswers] = useState<Answers>(initial);
  const target = option.targets[index];
  const many = option.targets.length > 1;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (answers.did.trim()) onSubmit(answers);
      }}
    >
      <button type="button" onClick={onBack} className="mb-2 text-sm font-medium text-brand hover:underline">
        ← All options
      </button>
      <h2 className="text-xl font-semibold">Describe your role</h2>
      <p className="mb-4 mt-1 text-sm text-slate-600">
        {target.label}
        {many ? ` · ${index + 1} of ${option.targets.length}` : ''}. We write the description from your answers and you confirm it. Nothing is charged until you apply it.
      </p>
      {QUESTIONS.map((q) => {
        const id = `answer-${q.key}`;
        return (
          <div key={q.key} className="mb-4">
            <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-900">
              {q.label}
            </label>
            <textarea
              id={id}
              rows={q.key === 'did' ? 4 : 2}
              maxLength={q.key === 'did' ? 2000 : 1000}
              value={answers[q.key]}
              onChange={(e) => setAnswers({ ...answers, [q.key]: e.target.value })}
              aria-describedby={`${id}-hint`}
              className="w-full rounded-md border border-slate-300 bg-white p-2 text-sm"
            />
            <p id={`${id}-hint`} className="mt-1 text-xs text-slate-500">{q.hint}</p>
          </div>
        );
      })}
      <Button type="submit" disabled={!answers.did.trim()}>
        Write it
      </Button>
    </form>
  );
}
