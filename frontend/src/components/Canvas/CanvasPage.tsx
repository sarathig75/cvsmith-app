import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useUploadStore } from '../../store/uploadStore';
import { discardPendingFile } from '../../utils/postAuth';
import { Link, useSearchParams } from 'react-router-dom';
import { suggestionsLeft } from '../../services/billingService';
import type { AtsCheck, Balance, ParsePart, SuggestionRequest } from '../../types';
import type { Entry } from '../../types/cvDraft';
import { Button } from '../Common/Button';
import { undoDates, yearOnlyDates } from '../../utils/dateFix';
import type { DateUndo } from '../../utils/dateFix';
import { unlistedNames } from '../../utils/unlistedNames';
import { AtsScoreCard } from './AtsScoreCard';
import { CanvasGroup } from './CanvasGroup';
import { useSuggestedImprovements } from './useSuggestedImprovements';
import { writingChecks } from './WritingChecks';
import { SummaryCount } from './SummaryCount';
import type { PreviewTarget } from './CanvasGroup';
import { CvStatus } from './CvStatus';
import { EntryListSection } from './EntryListSection';
import { OthersSection } from './OthersSection';
import { PersonalInfoSection } from './PersonalInfoSection';
import { PreviewPanel } from './PreviewPanel';
import { ReplaceCvModal } from './ReplaceCvModal';
import { PrivacyToggle } from './PrivacyToggle';
import { SkillsSection } from './SkillsSection';
import { SuggestButton } from './SuggestButton';
import { SuggestionModal } from './SuggestionModal';
import { Spinner } from '../Common/Spinner';
import { PaymentModal } from '../Common/PaymentModal';
import { useCvDraft } from './useCvDraft';
import type { SaveState } from './useAutosave';

export function CanvasPage() {
  const {
    draft, setDraft, patch, userEdited,
    privacy, changePrivacy, privacyError,
    balance, refreshBalance,
    acceptSuggestion, restoreSuggestion,
    load, cv, onCvLoaded, onCvError,
    saveState, flush, savedCount,
    kept, restoreKept, discardKept,
    busy, actionError, runDownload, paymentMessage, paymentItem, setPaymentMessage,
    uploadStatus, pendingFile, cvVersion, replaceCv,
  } = useCvDraft();
  // The CV section being edited: the preview scrolls to it whenever the user moves to another
  // section (not on every field, so a preview the user scrolled by hand is not yanked back).
  const [focusTarget, setFocusTarget] = useState<PreviewTarget | null>(null);
  const onFormFocus = (e: React.FocusEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-preview-target]');
    const key = el?.dataset.previewTarget as PreviewTarget | undefined;
    if (key) setFocusTarget(key);
  };

  // 💡 suggestions: one field at a time (the balance and the accepted text live in useCvDraft).
  const [suggesting, setSuggesting] = useState<{ request: SuggestionRequest; label: string } | null>(null);
  // Names in the summary that the rest of the CV does not contain: shown when the user leaves the field.
  const [summaryNames, setSummaryNames] = useState<string[]>([]);
  const suggestFor = (field: 'experience' | 'projects', label: string) => (entry: Entry, key: string) =>
    setSuggesting({
      label,
      request: {
        field,
        entry_id: entry.id,
        text: entry[key] ?? '',
        context:
          field === 'experience' ? { title: entry.title ?? '', company: entry.company ?? '' } : { title: entry.name ?? '' },
      },
    });




  // Headline and summary suggestions use facts from the saved CV, so save pending edits first
  // (if saving fails the suggestion still runs, on the last saved CV).
  const suggestWithLatest = async (s: { request: SuggestionRequest; label: string }) => {
    await flush();
    setSuggesting(s);
  };


  // "Upload new CV" (top bar, or the empty/error state): the chosen file replaces the CV.
  const [uploadOpen, setUploadOpen] = useState(false);
  const uploadNewCv = async (file: File) => {
    setUploadOpen(false);
    useUploadStore.getState().setPendingFile(file);
    await replaceCv();
  };


  // --- Fixes offered by the ATS score panel (docs/API_CONTRACT.md, "ATS score panel") -------------------------
  const [fixNotice, setFixNotice] = useState<ReactNode>(null);
  // "Accept N suggested improvements": written once when the panel opens, for users with credits; charged on accept.
  const improvements = useSuggestedImprovements({
    draft,
    // not while a new CV is still being read: its text is not all there yet
    enabled:
      load === 'ok' && !!balance?.details_unlocked && cv?.parsing_status !== 'pending' && cv?.parsing_status !== 'in_progress',
    resetKey: cvVersion,
    apply: acceptSuggestion,
    restore: restoreSuggestion,
    onUsed: refreshBalance,
  });
  const dateUndo = useRef<DateUndo>([]);
  /** Scrolls to a part of the Canvas and focuses the first empty field there (else the first field). */
  const focusSection = (target: PreviewTarget) => {
    const group = document.querySelector<HTMLElement>(`[data-preview-target="${target}"]`);
    if (!group) return;
    group.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const fields = Array.from(group.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input:not([type=checkbox]), textarea'));
    // A section with no entry yet has no field: the "Add" button is the place to start.
    (fields.find((f) => f.value === '') ?? fields[0] ?? group.querySelector<HTMLButtonElement>('button'))?.focus({ preventScroll: true });
  };
  // /canvas?go=skills (from a "Go to" button on the Dashboard): open at that section once the CV has loaded.
  const [searchParams, setSearchParams] = useSearchParams();
  const goTo = searchParams.get('go');
  useEffect(() => {
    if (!goTo || load !== 'ok') return;
    // Drop the query first (so a reload or Back does not jump again); the timer is not cancelled by that change.
    setSearchParams({}, { replace: true });
    setTimeout(() => focusSection(goTo as PreviewTarget), 100); // after the sections are on screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goTo, load]);
  const applyDateFix = (): boolean => {
    const { draft: next, undo, changed } = yearOnlyDates(draft);
    if (!changed) return false;
    userEdited.current = true;
    dateUndo.current = undo;
    setDraft(next);
    return true;
  };
  const undoDateFix = () => {
    userEdited.current = true;
    setDraft((d) => undoDates(d, dateUndo.current));
    setFixNotice(null);
  };
  const showDateNotice = () =>
    setFixNotice(
      <p role="status" className="rounded-sm bg-success-bg p-3 text-sm text-success-text">
        Every date now shows the year only.{' '}
        <button type="button" onClick={undoDateFix} className="font-medium underline">
          Undo
        </button>
      </p>,
    );
  const fixAll = () => {
    setFixNotice(null);
    if (applyDateFix()) showDateNotice();
  };
  /** The button under one failing check, chosen by its fix_kind. Nothing is invented: only the user knows the rest. */
  const renderFix = (check: AtsCheck): ReactNode => {
    const go = (label: string, target: PreviewTarget) => (
      <Button size="sm" variant="secondary" onClick={() => focusSection(target)}>
        {label}
      </Button>
    );
    switch (check.fix_kind) {
      case 'dates_format':
        return (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setFixNotice(null);
              if (applyDateFix()) showDateNotice();
            }}
          >
            Show years only on every date
          </Button>
        );
      case 'improve_wording':
        return null; // drawn by writingChecks: one Accept button for all the checks the suggestions fix
      case 'go_contact':
        return go('Go to contact details', 'personal');
      case 'go_summary':
        return go('Go to summary', 'summary');
      case 'go_skills':
        return go('Go to skills', 'skills');
      case 'go_education':
        return go('Go to education', 'education');
      case 'go_experience':
        return go('Go to work experience', 'experience');
      case 'go_sections':
        return go(
          draft.skills.length === 0 ? 'Go to skills' : draft.education.length === 0 ? 'Go to education' : 'Go to work experience',
          draft.skills.length === 0 ? 'skills' : draft.education.length === 0 ? 'education' : 'experience',
        );
      default:
        return null;
    }
  };

  // A note under a group's heading while its parts are still being read, or if one failed.
  const groupNote = (...groupParts: ParsePart[]) => {
    if (!cv) return undefined;
    const states = groupParts.map((p) => cv.parsing_parts?.[p]);
    const parsing = cv.parsing_status === 'pending' || cv.parsing_status === 'in_progress';
    if (parsing && states.includes('pending')) return { text: 'Filling in from your CV…', busy: true };
    if (cv.parsing_status === 'complete' && states.includes('failed')) {
      return { text: "We couldn't fill this in from your CV. Please add it yourself.", busy: false };
    }
    return undefined;
  };

  return (
    <div className="mx-auto max-w-page px-4 py-6 md:px-6 lg:px-8">
      {/* Title and actions stay in view below the site header while the canvas scrolls
          (tablet and up; on phones the bar would take too much of the screen). */}
      <div
        data-testid="canvas-actions"
        className="mb-6 flex flex-col gap-4 bg-slate-50 md:sticky md:top-16 md:z-[90] md:-mx-6 md:flex-row md:flex-wrap md:items-center md:justify-between md:border-b md:border-slate-200 md:px-6 md:py-3 lg:-mx-8 lg:px-8"
      >
        <div>
          <h1 className="text-2xl font-semibold">Your CV</h1>
          <span className="mt-1 inline-block rounded-full bg-brand-light px-3 py-0.5 text-sm font-medium text-brand-dark">
            {privacy === 'public' ? '🌍 Public' : '🔒 Private'}
          </span>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => runDownload('pdf')} loading={busy === 'pdf'} disabled={load !== 'ok' || busy !== null}>
            Download PDF
          </Button>
          <Button
            variant="secondary"
            onClick={() => runDownload('json')}
            loading={busy === 'json'}
            disabled={load !== 'ok' || busy !== null}
            title="Your CV as JSON Resume (uses one bought export)"
          >
            Export JSON
          </Button>
          <Button variant="secondary" onClick={() => setUploadOpen(true)} disabled={uploadStatus === 'uploading'}>
            Upload new CV
          </Button>
          <Link
            to="/settings"
            className="inline-flex min-h-[44px] items-center rounded-sm border border-slate-200 bg-slate-100 px-6 py-3 font-medium hover:bg-slate-200"
          >
            Settings
          </Link>
        </div>
        {actionError && (
          <p role="alert" className="rounded-sm bg-warning-bg p-3 text-sm text-warning-text md:basis-full">
            {actionError}
          </p>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="card lg:col-span-3" onFocus={onFormFocus}>
          <CvStatus onLoaded={onCvLoaded} onError={onCvError} onUpload={() => setUploadOpen(true)} />
          {uploadStatus === 'confirm' && pendingFile && (
            <div role="alertdialog" aria-labelledby="replace-title" className="mb-6 rounded-sm border border-warning-text/30 bg-warning-bg p-4 text-sm">
              <p id="replace-title" className="mb-3 text-warning-text">
                You chose a new CV file ({pendingFile.name}). Uploading it will replace your current CV and your edits.
              </p>
              <div className="flex flex-wrap gap-3">
                <Button size="sm" onClick={replaceCv}>
                  Replace my CV
                </Button>
                <Button size="sm" variant="secondary" onClick={discardPendingFile}>
                  Keep my current CV
                </Button>
              </div>
            </div>
          )}
          {kept && (
            <div role="alert" className="mb-6 rounded-sm border border-warning-text/30 bg-warning-bg p-4 text-sm">
              <p className="mb-3 text-warning-text">
                Your session ended before your last changes were saved. We kept them on this device.
              </p>
              <div className="flex flex-wrap gap-3">
                <Button
                  size="sm"
                  onClick={restoreKept}
                >
                  Restore my changes
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={discardKept}
                >
                  Discard them
                </Button>
              </div>
            </div>
          )}
          <SaveStatus load={load} state={saveState} />
          {load === 'loading' ? (
            <p className="flex items-center gap-2 py-8 text-slate-600">
              <Spinner className="h-5 w-5" label="" /> Loading your CV…
            </p>
          ) : (
          <>
          {/* Five fixed groups (agreed 2026-10-13). New kinds of CV content go into "Others",
              so the layout does not change every time a section is added. */}
          <CanvasGroup title="Personal details" target="personal" note={groupNote('basics')}>
            <PersonalInfoSection
              value={draft.personal}
              onChange={(personal) => patch({ personal })}
              onSuggestHeadline={() => suggestWithLatest({ label: 'Headline', request: { field: 'headline', text: draft.personal.headline } })}
            />
          </CanvasGroup>

          <CanvasGroup title="Professional details" target="summary" note={groupNote('experience', 'extras')}>
            <BalanceHint balance={balance} />
            <div className="mb-6" data-preview-target="summary">
              <div className="mb-3 flex items-center justify-between gap-2">
                <label htmlFor="summary" className="block text-base font-semibold">
                  Professional Summary
                </label>
                <SuggestButton
                  text={draft.summary}
                  label="Professional Summary"
                  allowEmpty
                  onClick={() =>
                    suggestWithLatest({ label: 'Professional Summary', request: { field: 'summary', text: draft.summary } })
                  }
                />
              </div>
              <textarea
                id="summary"
                aria-describedby="summary-count"
                rows={4}
                className="field-input"
                placeholder="Brief overview of your experience..."
                value={draft.summary}
                onChange={(e) => patch({ summary: e.target.value })}
                onFocus={() => setSummaryNames([])}
                onBlur={() => setSummaryNames(unlistedNames(draft.summary, { ...draft, summary: '' }))}
              />
              <SummaryCount id="summary-count" text={draft.summary} />
              {summaryNames.length > 0 && (
                <p role="note" className="mt-2 text-sm text-warning-text">
                  Not in your CV yet: {summaryNames.join(', ')}. Add {summaryNames.length > 1 ? 'them' : 'it'} to your
                  experience or skills first.
                </p>
              )}
            </div>
            <div data-preview-target="experience">
              <EntryListSection
                title="Work Experience"
                currentToggle={{ label: 'I currently work here', endKey: 'end' }}
                itemLabel="Experience"
                addLabel="Add Experience"
                entries={draft.experience}
                onChange={(experience) => patch({ experience })}
                onSuggest={suggestFor('experience', 'Work Experience description')}
                fields={[
                  { key: 'title', label: 'Job Title', placeholder: 'Senior Software Engineer' },
                  { key: 'company', label: 'Company', placeholder: 'Acme Corp' },
                  { key: 'start', label: 'Start Date', type: 'date' },
                  { key: 'end', label: 'End Date', type: 'date' },
                  { key: 'description', label: 'Description', type: 'textarea', placeholder: 'What did you achieve?', suggest: true },
                ]}
              />
            </div>
            <div data-preview-target="projects">
              <EntryListSection
                title="Projects"
                itemLabel="Project"
                addLabel="Add Project"
                entries={draft.projects}
                onChange={(projects) => patch({ projects })}
                onSuggest={suggestFor('projects', 'Project description')}
                fields={[
                  { key: 'name', label: 'Project Name', placeholder: 'Final-year project, app, campaign...' },
                  { key: 'url', label: 'Link', placeholder: 'https://...' },
                  { key: 'start', label: 'Start Date', type: 'date' },
                  { key: 'end', label: 'End Date', type: 'date' },
                  { key: 'description', label: 'Description', type: 'textarea', placeholder: 'What did you build or deliver?', suggest: true },
                ]}
              />
            </div>
          </CanvasGroup>

          <CanvasGroup title="Education" target="education" note={groupNote('experience')}>
            <EntryListSection
              title="Education"
              showTitle={false}
              itemLabel="Education"
              addLabel="Add Education"
              entries={draft.education}
              onChange={(education) => patch({ education })}
              fields={[
                { key: 'degree', label: 'Degree', placeholder: 'BSc Computer Science' },
                { key: 'school', label: 'School', placeholder: 'University name' },
                { key: 'start', label: 'Start Date', type: 'date' },
                { key: 'end', label: 'End Date', type: 'date' },
                { key: 'score', label: 'Grade / Score', placeholder: 'e.g. CGPA 8.2, First Class, 92%' },
              ]}
            />
          </CanvasGroup>

          <CanvasGroup title="Skills & Certifications" target="skills" note={groupNote('extras')}>
            <div data-preview-target="skills">
              <SkillsSection skills={draft.skills} onChange={(skills) => patch({ skills })} />
            </div>
            <div data-preview-target="certifications">
              <EntryListSection
                title="Certifications"
                itemLabel="Certification"
                addLabel="Add Certification"
                entries={draft.certifications}
                onChange={(certifications) => patch({ certifications })}
                fields={[
                  { key: 'name', label: 'Certification Name', placeholder: 'AWS Certified Solutions Architect' },
                  { key: 'issuer', label: 'Issuer', placeholder: 'Amazon Web Services' },
                  { key: 'date', label: 'Issue Date', type: 'date' },
                ]}
              />
            </div>
          </CanvasGroup>

          <CanvasGroup title="Others" target="others" note={groupNote('extras')}>
            <OthersSection entries={draft.others} onChange={(others) => patch({ others })} />
          </CanvasGroup>

          </>
          )}
          <PrivacyToggle value={privacy} onChange={changePrivacy} error={privacyError} />
        </div>
        <div className="flex flex-col gap-6 lg:col-span-2">
          <AtsScoreCard
            ready={load === 'ok' && !!cv && cv.parsing_status !== 'pending' && cv.parsing_status !== 'in_progress'}
            flush={flush}
            savedCount={savedCount}
            renderFix={renderFix}
            renderList={(key, failing, item) =>
              key === 'writing'
                ? writingChecks({ failing, item, imp: improvements, draft, goExperience: () => focusSection('experience') })
                : undefined
            }
            onFixAll={fixAll}
            notice={fixNotice}
            suggestionsRound={improvements.round}
          />
          <PreviewPanel draft={draft} focusTarget={focusTarget} />
        </div>
      </div>
      {suggesting && (
        <SuggestionModal
          request={suggesting.request}
          label={suggesting.label}
          onAccept={(text, id) => acceptSuggestion(suggesting.request, text, id)}
          onUsed={refreshBalance}
          onClose={() => setSuggesting(null)}
        />
      )}
      {uploadOpen && (
        <ReplaceCvModal
          hasCv={!!cv && (cv.parsing_status !== 'not_uploaded' || !!cv.content)}
          onUpload={uploadNewCv}
          onClose={() => setUploadOpen(false)}
        />
      )}
      {paymentMessage && <PaymentModal item={paymentItem} message={paymentMessage} onClose={() => setPaymentMessage(null)} />}
    </div>
  );
}

/** One line under "Professional details": what 💡 does and how many suggestions can still be accepted. */
function BalanceHint({ balance }: { balance: Balance | null }) {
  const left = suggestionsLeft(balance);
  const text =
    left === undefined
      ? ''
      : balance!.suggestion_credits > 0
        ? `${balance!.suggestion_credits} credit${balance!.suggestion_credits === 1 ? '' : 's'} left${
            balance!.free_suggestion_left > 0 ? ', plus your free suggestion this month' : ''
          }. A credit is used when you accept a suggestion.`
        : balance!.free_suggestion_left > 0
          ? '1 free suggestion left this month. It is used when you accept a suggestion.'
          : 'Your free suggestion this month is used. Buy credits to keep improving.';
  return (
    <p data-testid="quota-hint" className="mb-4 text-sm text-slate-600">
      <span aria-hidden="true">💡</span> Improve rewrites a field in a clear, professional CV style. {text}
    </p>
  );
}

function SaveStatus({ load, state }: { load: 'loading' | 'ok' | 'failed'; state: SaveState }) {
  if (load === 'loading') return null;
  const [text, tone] =
    load === 'failed'
      ? ["We couldn't load your saved CV, so changes on this page are not being saved. Refresh to try again.", 'warn']
      : state === 'saving'
        ? ['Saving…', 'muted']
        : state === 'saved'
          ? ['All changes saved', 'muted']
          : state === 'error'
            ? ["Couldn't save your latest changes. Retrying…", 'warn']
            : ['Your changes save automatically.', 'muted'];
  return (
    <p
      role="status"
      data-testid="save-status"
      className={`mb-6 text-sm ${tone === 'warn' ? 'rounded-sm bg-warning-bg p-3 text-warning-text' : 'text-slate-600'}`}
    >
      {text}
    </p>
  );
}
