import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { suggestionsLeft } from '../../services/billingService';
import { fetchWeakBullets, recordGuideEvent } from '../../services/suggestionService';
import type { WeakBullet } from '../../services/suggestionService';
import type { SuggestionRequest } from '../../types';
import type { AtsCheck } from '../../types';
import { hashText, loadSettled, rewriteKey, saveSettled, weakKey } from '../../utils/rewritten';
import type { Settled } from '../../utils/rewritten';
import { scoreScale } from '../../utils/scorePoints';
import { MAX_SUMMARY_WORDS, replaceBullet, wordCount } from '../../utils/bulletLengths';
import { useUploadStore } from '../../store/uploadStore';
import { discardPendingFile } from '../../utils/postAuth';
import { Button } from '../Common/Button';
import { PaymentModal } from '../Common/PaymentModal';
import { Spinner } from '../Common/Spinner';
import { CvStatus } from '../Canvas/CvStatus';
import { PreviewPanel } from '../Canvas/PreviewPanel';
import { ReplaceCvModal } from '../Canvas/ReplaceCvModal';
import { useCvDraft } from '../Canvas/useCvDraft';
import { DetailFixer } from './DetailFixer';
import { DetailsSession } from './DetailsSession';
import { BulletStep } from './BulletStep';
import { bulletTargets, guideOptions, sectionOf } from './guideOptions';
import type { GuideOption, Target } from './guideOptions';
import { RewriteStep } from './RewriteStep';
import type { StepEnd } from './RewriteStep';
import { ScorePanel } from './ScorePanel';
import { SpellingSession } from './SpellingSession';
import { fetchSuggestion } from './suggestionCache';
import type { SuggestionCache } from './suggestionCache';
import { useGuideScore } from './useGuideScore';

type Done = { id: string; title: string };
/**
 * Only these options are hidden once done: their condition (a check that keeps failing, a summary still long) can outlast a
 * correction the writer cannot make. The others (what is missing, the details, the headline) come from what is in the CV right
 * now, so they disappear when there is nothing left to ask and come back for what was skipped: nothing stale can hide them.
 */
/**
 * What can be offered before the score is there: gaps seen in the CV itself, and the spelling check. The job descriptions and "the
 * details only you know" depend on which checks fail, so they come with the score.
 */
const BEFORE_SCORE = ['missing', 'summary', 'headline', 'spelling'];
const HIDE_WHEN_DONE = ['jobs', 'summary'];
type View =
  | { kind: 'menu' }
  // targets: the option's targets, with the bullets of a job added after its description when that is done
  | { kind: 'rewrite'; option: GuideOption; targets: Target[]; index: number; applied: number; skipped: number; shortened?: boolean }
  | { kind: 'session'; option: GuideOption; startScore: number | null }
  | { kind: 'spelling' }
  | { kind: 'detail' };


/**
 * The guided Canvas (docs/GUIDED_CANVAS_PLAN.md, stages 4 to 6), the main screen at /canvas: the user chooses what to
 * improve, we write it, the user confirms, and the score and the CV update. The form Canvas is the "Advanced editor".
 */
export function GuidedCanvasPage() {
  const c = useCvDraft();
  const { draft, load, cv } = c;
  const ready = load === 'ok' && !!cv && cv.parsing_status !== 'pending' && cv.parsing_status !== 'in_progress';
  const { score, started, failed, pending, refresh } = useGuideScore(ready, c.flush, c.savedCount, c.cvVersion, cv?.id, c.savedVersion);
  const waiting = pending && (cv?.parsing_status === 'complete' || !!cv?.content); // an empty page has no score to wait for

  const [view, setView] = useState<View>({ kind: 'menu' });
  const [done, setDone] = useState<Done[]>([]);
  // The descriptions already dealt with (applied, or found fine), so a second pass asks only about the rest.
  const [settled, setSettled] = useState<Settled>({});
  const settle = (entries: Record<string, string>) => {
    if (!cv) return;
    setSettled((s) => {
      const next = { ...s, ...entries };
      saveSettled(cv.id, next);
      return next;
    });
  };
  // "Done" is remembered for this CV for the browser session, so leaving for the Advanced editor and coming back keeps it.
  const doneKey = cv ? `cvsmith-guide-done:${cv.id}` : null;
  const loadedKey = useRef<string | null>(null);
  useEffect(() => {
    if (!doneKey || loadedKey.current === doneKey) return;
    loadedKey.current = doneKey;
    setSettled(cv ? loadSettled(cv.id) : {});
    try {
      const saved = JSON.parse(sessionStorage.getItem(doneKey) ?? '[]');
      if (Array.isArray(saved)) {
        setDone(saved.filter((d): d is Done => typeof d?.id === 'string' && typeof d?.title === 'string' && HIDE_WHEN_DONE.includes(d.id)));
      }
    } catch {
      /* no storage: Done lasts only while this page is open */
    }
  }, [doneKey]);
  useEffect(() => {
    if (!doneKey || loadedKey.current !== doneKey) return;
    try {
      sessionStorage.setItem(doneKey, JSON.stringify(done));
    } catch {
      /* ignore */
    }
  }, [doneKey, done]);
  // The bullets that still hold back a wording check (free, no AI), asked again whenever the score is.
  const [weak, setWeak] = useState<WeakBullet[]>([]);
  const unlocked = !!c.balance?.details_unlocked;
  useEffect(() => {
    if (!ready || !score || !unlocked) {
      setWeak([]);
      return;
    }
    let live = true;
    fetchWeakBullets().then((list) => live && setWeak(Array.isArray(list) ? list : []), () => live && setWeak([]));
    return () => {
      live = false;
    };
  }, [ready, score, unlocked]);
  // The latest draft and settled list, for code that runs after a screen has already changed them.
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const settledRef = useRef(settled);
  settledRef.current = settled;
  const descriptionOf = (request: SuggestionRequest) =>
    [...draftRef.current.experience, ...draftRef.current.projects].find((e) => e.id === request.entry_id)?.description;
  // The whole description with one bullet replaced (null when the bullet is not in it any more).
  const fullText = (request: SuggestionRequest, text: string) => replaceBullet(descriptionOf(request), request.text, text);
  // A description that was settled stays settled after one of its bullets is improved (its text, and so its hash, changed).
  const keepSettled = (request: SuggestionRequest, full: string) => {
    if (!request.entry_id) return;
    if (settledRef.current[rewriteKey(request.entry_id)] === hashText(descriptionOf(request))) settle({ [rewriteKey(request.entry_id)]: hashText(full) });
  };
  const [uploadOpen, setUploadOpen] = useState(false);
  const [note, setNote] = useState('');
  const cache = useRef<SuggestionCache>(new Map());
  // When the screen inside the guide changes (an option opens, a step ends), a screen reader would hear nothing: move the
  // focus to the new heading. Not on the first render, so opening the page does not steal the focus.
  const guideRef = useRef<HTMLElement>(null);
  const seen = useRef<string | null>(null);
  const stepKey = view.kind === 'menu' ? 'menu' : `${view.kind}:${'option' in view ? view.option.id : ''}:${'index' in view ? view.index : 0}`;
  useEffect(() => {
    if (seen.current !== null && seen.current !== stepKey) {
      const h = guideRef.current?.querySelector<HTMLElement>('h2');
      if (h) {
        h.tabIndex = -1;
        h.focus({ preventScroll: false });
      }
    }
    seen.current = stepKey;
  }, [stepKey]);

  const options = guideOptions(score, draft, settled, weak)
    .filter((o) => !done.some((d) => d.id === o.id) && (score || BEFORE_SCORE.includes(o.id)));
  // Checks that still fail but that no option on the menu is about (a rewrite that could not change a weak opening verb, a date
  // that was skipped): the menu says so, instead of "nothing is left" while the Dashboard still lists them.
  const covered = new Set(options.flatMap((o) => o.checks.map((c) => c.id)));
  const leftovers = score && !score.details_locked && Array.isArray(score.checks) ? score.checks.filter((c) => c.fix && !covered.has(c.id)) : [];

  // A new CV starts the guide again: nothing is "Done", no screen is open, and nothing written for the old CV is reused.
  const lastVersion = useRef(c.cvVersion);
  useEffect(() => {
    if (lastVersion.current === c.cvVersion) return;
    lastVersion.current = c.cvVersion;
    setView({ kind: 'menu' });
    setDone([]);
    setSettled({});
    setNote('');
    cache.current = new Map();
    prefetched.current = null;
  }, [c.cvVersion]);

  // The first option is written in the background, so its confirm screen is there when the user opens it (no charge).
  const prefetched = useRef<string | null>(null);
  useEffect(() => {
    const first = options[0];
    if (!ready || !score || !c.balance?.details_unlocked || view.kind !== 'menu' || first?.id !== 'jobs') return;
    if (prefetched.current === first.id) return;
    prefetched.current = first.id;
    fetchSuggestion(cache.current, first.targets[0].request).catch(() => undefined);
  });

  const end = async (how: StepEnd) => {
    if (view.kind !== 'rewrite') return;
    const applied = view.applied + (how === 'applied' ? 1 : 0);
    const skipped = view.skipped + (how === 'skipped' ? 1 : 0);
    const current = view.targets[view.index];
    if (how === 'unchanged' && current?.bullet) settle({ [weakKey(current.request.text)]: '1' }); // we cannot improve it: not shown again
    if (how === 'unchanged' && !current?.bullet) {
      const t = current?.request;
      if (t?.entry_id) settle({ [rewriteKey(t.entry_id)]: hashText(t.text) }); // the writer found nothing to improve: not asked about again
    }
    if (how === 'applied') {
      if (view.shortened) recordGuideEvent('summary_shortened', 'summary');
      await refresh();
    }
    let targets = view.targets;
    // A job's description is done: its bullets that still hold back a check come next, listed again for the new text.
    if (view.option.id === 'jobs' && current && !current.bullet && current.request.entry_id) {
      try {
        await c.flush();
        const fetched = await fetchWeakBullets();
        const list = Array.isArray(fetched) ? fetched : [];
        setWeak(list);
        const more = bulletTargets(draftRef.current, current.request.entry_id, list);
        if (more.length > 0) targets = [...targets.slice(0, view.index + 1), ...more, ...targets.slice(view.index + 1)];
      } catch {
        /* no list: the bullets are offered from the menu */
      }
    }
    if (view.index + 1 < targets.length) {
      setView({ ...view, targets, index: view.index + 1, applied, skipped });
      return;
    }
    // "Done" only when something was applied and nothing was skipped: a skipped question is still offered.
    setDone((d) => (applied > 0 && skipped === 0 && HIDE_WHEN_DONE.includes(view.option.id) ? [...d.filter((x) => x.id !== view.option.id), { id: view.option.id, title: view.option.title }] : d));
    setNote(
      applied === 0
        ? how === 'unchanged' && view.option.id === 'summary'
          ? 'We could not shorten your summary without losing important details. Try again, or shorten it yourself in the Advanced editor.'
          : how === 'unchanged' && current?.bullet
            ? 'The bullets left need facts only you know, so we have nothing to suggest for them.'
            : 'Nothing was changed.'
        : '',
    );
    setView({ kind: 'menu' });
  };

  const pick = (o: GuideOption) => {
    setNote('');
    recordGuideEvent('guide_option_chosen', o.id);
    if (o.id === 'spelling') setView({ kind: 'spelling' });
    else if (o.kind === 'session') setView({ kind: 'session', option: o, startScore: score?.score ?? null });
    else setView({ kind: 'rewrite', option: o, targets: o.targets, index: 0, applied: 0, skipped: 0, shortened: o.id === 'summary' && wordCount(draft.summary) > MAX_SUMMARY_WORDS });
  };

  const uploadNewCv = async (file: File) => {
    setUploadOpen(false);
    useUploadStore.getState().setPendingFile(file);
    await c.replaceCv();
  };

  const left = suggestionsLeft(c.balance);
  const credits =
    left === undefined
      ? ''
      : c.balance!.suggestion_credits > 0
        ? `${c.balance!.suggestion_credits} credit${c.balance!.suggestion_credits === 1 ? '' : 's'} left${c.balance!.free_suggestion_left > 0 ? ', plus your free one this month' : ''}.`
        : c.balance!.free_suggestion_left > 0
          ? '1 free correction left this month.'
          : 'Your free correction this month is used. Buy credits to keep improving.';

  return (
    <div className="mx-auto max-w-page px-4 py-6 md:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Your CV</h1>
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => c.runDownload('pdf')} loading={c.busy === 'pdf'} disabled={load !== 'ok' || c.busy !== null}>
            Download PDF
          </Button>
          <Button variant="secondary" onClick={() => setUploadOpen(true)} disabled={c.uploadStatus === 'uploading'}>
            Upload new CV
          </Button>
        </div>
        {c.actionError && (
          <p role="alert" className="w-full rounded-sm bg-warning-bg p-3 text-sm text-warning-text">
            {c.actionError}
          </p>
        )}
      </div>

      {/* On a phone the score comes first, then the guide, then the preview (the mock); on a wide screen the guide is the left column. */}
      <div className="grid gap-6 lg:grid-cols-5 lg:grid-rows-[auto_1fr]">
        <div className="order-2 flex flex-col gap-6 lg:col-span-2 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <section ref={guideRef} className="card [&_h2:focus]:outline-none" aria-label="What to improve">
            <CvStatus onLoaded={c.onCvLoaded} onError={c.onCvError} onUpload={() => setUploadOpen(true)} />
            {c.uploadStatus === 'confirm' && c.pendingFile && (
              <div role="alertdialog" aria-labelledby="g-replace" className="mb-4 rounded-sm border border-warning-text/30 bg-warning-bg p-4 text-sm">
                <p id="g-replace" className="mb-3 text-warning-text">
                  You chose a new CV file ({c.pendingFile.name}). Uploading it will replace your current CV and your edits.
                </p>
                <div className="flex flex-wrap gap-3">
                  <Button size="sm" onClick={c.replaceCv}>Replace my CV</Button>
                  <Button size="sm" variant="secondary" onClick={discardPendingFile}>Keep my current CV</Button>
                </div>
              </div>
            )}
            {c.kept && (
              <div role="alert" className="mb-4 rounded-sm border border-warning-text/30 bg-warning-bg p-4 text-sm">
                <p className="mb-3 text-warning-text">Your session ended before your last changes were saved. We kept them on this device.</p>
                <div className="flex flex-wrap gap-3">
                  <Button size="sm" onClick={c.restoreKept}>Restore my changes</Button>
                  <Button size="sm" variant="secondary" onClick={c.discardKept}>Discard them</Button>
                </div>
              </div>
            )}
            {load === 'loading' && (
              <p className="flex items-center gap-2 py-6 text-slate-600">
                <Spinner className="h-5 w-5" label="" /> Loading your CV…
              </p>
            )}
            {ready && failed && !score && (
              <p role="alert" className="rounded-sm bg-warning-bg p-3 text-sm text-warning-text">
                We couldn&apos;t work out your score just now. Please reload the page in a moment.
              </p>
            )}
            {ready && (score || waiting) && view.kind === 'menu' && (
              <Menu score={score?.score ?? null} options={options} leftovers={leftovers} done={done} note={note} credits={credits} first={done.length === 0}
                onPick={pick} onDetail={() => { recordGuideEvent('guide_option_chosen', 'detail'); setView({ kind: 'detail' }); }} />
            )}
            {ready && view.kind === 'spelling' && (
              <SpellingSession draft={draft} patch={c.patch} onBack={() => setView({ kind: 'menu' })} onFinish={() => setView({ kind: 'menu' })} />
            )}
            {ready && view.kind === 'session' && (
              <DetailsSession
                option={view.option}
                draft={draft}
                patch={c.patch}
                score={score?.score ?? null}
                scale={scoreScale(score?.checks ?? [])}
                startScore={view.startScore}
                flush={c.flush}
                accept={c.acceptSuggestion}
                onSettle={settle}
                onUsed={c.refreshBalance}
                cache={cache.current}
                refresh={refresh}
                onBack={() => setView({ kind: 'menu' })}
                onFinish={(applied, skipped) => {
                  if (applied > 0 && skipped === 0 && HIDE_WHEN_DONE.includes(view.option.id)) setDone((d) => [...d.filter((x) => x.id !== view.option.id), { id: view.option.id, title: view.option.title }]);
                  setNote(applied === 0 ? 'Nothing was changed.' : skipped > 0 ? 'The questions you skipped are still offered.' : '');
                  setView({ kind: 'menu' });
                }}
              />
            )}
            {ready && view.kind === 'detail' && (
              <DetailFixer
                draft={draft}
                patch={c.patch}
                onApplied={(kind) => { recordGuideEvent('detail_fixed', kind, 'free'); setNote('Fixed. Your score updates if this changed a check.'); setView({ kind: 'menu' }); }}
                onBack={() => setView({ kind: 'menu' })}
              />
            )}
            {ready && view.kind === 'rewrite' && view.targets[view.index]?.bullet && (
              <BulletStep
                key={`${view.option.id}:${view.index}`}
                option={{ ...view.option, targets: view.targets }}
                index={view.index}
                cache={cache.current}
                flush={c.flush}
                fullText={fullText}
                accept={(request, full, id) => { keepSettled(request, full); c.acceptSuggestion({ ...request, text: full }, full, id); }}
                onUsed={c.refreshBalance}
                onEnd={end}
                onBack={() => setView({ kind: 'menu' })}
              />
            )}
            {ready && view.kind === 'rewrite' && !view.targets[view.index]?.bullet && (
              <RewriteStep
                key={`${view.option.id}:${view.index}`}
                option={{ ...view.option, targets: view.targets }}
                index={view.index}
                cache={cache.current}
                flush={c.flush}
                accept={(request, text, id) => { c.acceptSuggestion(request, text, id); if (request.entry_id) settle({ [rewriteKey(request.entry_id)]: hashText(text) }); }}
                onUsed={c.refreshBalance}
                onEnd={end}
                onBack={() => setView({ kind: 'menu' })}
              />
            )}
          </section>
        </div>
        <div className="order-1 lg:col-span-3 lg:col-start-3 lg:row-start-1">
          <ScorePanel score={score} started={started} pending={waiting} />
        </div>
        <div className="order-3 lg:col-span-3 lg:col-start-3 lg:row-start-2">
          <PreviewPanel draft={draft} />
        </div>
      </div>

      {uploadOpen && (
        <ReplaceCvModal hasCv={!!cv && (cv.parsing_status !== 'not_uploaded' || !!cv.content)} onUpload={uploadNewCv} onClose={() => setUploadOpen(false)} />
      )}
      {c.paymentMessage && <PaymentModal item="export" message={c.paymentMessage} onClose={() => c.setPaymentMessage(null)} />}
    </div>
  );
}

function Menu({
  score, options, leftovers, done, note, credits, first, onPick, onDetail,
}: {
  /** null while the score is still being worked out: only the options that do not need it are listed. */
  score: number | null;
  options: GuideOption[];
  leftovers: AtsCheck[];
  done: Done[];
  note: string;
  credits: string;
  first: boolean;
  onPick: (o: GuideOption) => void;
  onDetail: () => void;
}) {
  const finished = options.filter((o) => o.id !== 'spelling').length === 0; // the spelling check is always there
  return (
    <div>
      <h2 className="text-xl font-semibold">
        {score === null
          ? 'Your CV is ready. We are working out your ATS score…'
          : finished
          ? leftovers.length > 0 ? `Your ATS score is ${score}/100. A few things are still open.` : `Your ATS score is ${score}/100. Nothing is left to improve here.`
          : first ? `Your ATS score is ${score}/100. Where should we start to improve your ATS score?` : `Your ATS score is ${score}/100. What should we improve next?`}
      </h2>
      <p className="mb-4 mt-1 text-sm text-slate-600">
        {score === null
          ? 'This can take a few seconds. More options appear with your score; you can start with these now.'
          : finished
          ? leftovers.length > 0
            ? 'We cannot write these for you. Use the Advanced editor, or download the CV as it is.'
            : 'It is ready to download. Use the Advanced editor for anything else.'
          : 'Pick one. We write the correction and you confirm it before anything changes. Each confirmed correction uses 1 credit.'}
      </p>
      {note && <p role="status" className="mb-3 text-sm text-slate-600">{note}</p>}
      <ul className="flex flex-col gap-2.5">
        {done.map((o) => (
          <li key={o.id} className="rounded-md border border-slate-200 bg-slate-100 p-3 opacity-75">
            <span className="font-semibold">{o.title}</span> <span className="ml-2 font-mono text-xs text-success-text">Done</span>
          </li>
        ))}
        {options.map((o) => {
          const body = (
            <>
              <span className="flex items-baseline justify-between gap-3">
                <span className="font-semibold">{o.title}</span>
                {o.gain !== null && o.gain > 0 && (
                  <span className="shrink-0 rounded-full bg-success-bg px-2.5 py-0.5 font-mono text-xs font-semibold text-success-text">up to +{o.gain}</span>
                )}
              </span>
              <span className="mt-0.5 block text-sm text-slate-600">{o.description}</span>
              {o.kind === 'needs' && (
                <span className="mt-1 block font-mono text-[11px] uppercase tracking-wider text-warning-text">Only you know this: opens the Advanced editor</span>
              )}
            </>
          );
          const cls = 'block w-full rounded-md border border-slate-200 bg-slate-100 p-3.5 text-left hover:border-brand';
          return (
            <li key={o.id}>
              {o.kind === 'needs' ? (
                <Link to={`/canvas/advanced?go=${o.goTo ?? 'experience'}`} className={cls} onClick={() => recordGuideEvent('advanced_editor_opened', 'missing')}>{body}</Link>
              ) : (
                <button type="button" className={cls} onClick={() => onPick(o)}>{body}</button>
              )}
            </li>
          );
        })}
      </ul>
      {leftovers.length > 0 && (
        <section aria-label="Still open" className="mt-4 rounded-md border border-slate-200 p-3">
          <h3 className="font-mono text-[11px] font-medium uppercase tracking-wider text-slate-500">Still open</h3>
          <p className="mb-2 mt-1 text-sm text-slate-600">These need your own words or details, so we cannot write them for you.</p>
          <ul className="flex flex-col gap-2">
            {leftovers.map((c) => (
              <li key={c.id} className="text-sm">
                <span className="font-semibold text-slate-800">{c.label}</span>
                <span className="block text-slate-600">{c.fix}</span>
              </li>
            ))}
          </ul>
          <Link to={`/canvas/advanced?go=${sectionOf(leftovers[0])}`} className="mt-1 inline-flex min-h-[44px] items-center text-sm font-medium text-brand underline"
            onClick={() => recordGuideEvent('advanced_editor_opened', 'leftover')}>
            Open the Advanced editor
          </Link>
        </section>
      )}
      {credits && <p className="mt-3 text-xs text-slate-500">{credits}</p>}
      <p className="mt-4 flex flex-wrap items-center gap-x-1 text-xs text-slate-500">
        Something wrong in your CV?
        <button type="button" onClick={onDetail} className="inline-flex min-h-[44px] items-center underline">Fix a detail</button>
        (free), or
        <Link to="/canvas/advanced" className="inline-flex min-h-[44px] items-center underline" onClick={() => recordGuideEvent('advanced_editor_opened', 'menu')}>use the Advanced editor</Link>.
      </p>
    </div>
  );
}
