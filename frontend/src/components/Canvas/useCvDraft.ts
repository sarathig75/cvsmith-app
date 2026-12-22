import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { useUploadStore } from '../../store/uploadStore';
import { uploadPendingFile } from '../../utils/postAuth';
import { onSessionEnd, parseApiError } from '../../services/api';
import { clearUnsavedDraft, keepUnsavedDraft, takeUnsavedDraft } from '../../utils/unsavedDraft';
import type { UnsavedDraft } from '../../utils/unsavedDraft';
import { downloadPdf, exportJson, setPrivacy as savePrivacy } from '../../services/cvService';
import { getBalance } from '../../services/billingService';
import { useBalanceStore } from '../../store/balanceStore';
import { markSuggestionEdited } from '../../services/suggestionService';
import type { Balance, CV, ParsePart, SuggestionRequest } from '../../types';
import { draftFromSaved, emptyDraft } from '../../types/cvDraft';
import type { CvDraft } from '../../types/cvDraft';
import { mergeParsedIntoDraft, PART_SECTIONS } from '../../utils/mergeParsed';
import type { PayItem } from '../Common/PaymentModal';
import { useAutosave } from './useAutosave';

const PARTS = Object.keys(PART_SECTIONS) as ParsePart[];

/**
 * Everything about the user's CV that is not about how it is shown: the draft and its autosave, loading the saved CV
 * and merging what parsing finds, accepted suggestions, the privacy setting, downloads and exports, replacing the CV, and
 * the credit balance. The form Canvas (`CanvasPage`) and the guided Canvas share it, so the two never keep two drafts.
 * (docs/GUIDED_CANVAS_PLAN.md, stage 3; the code is moved as it was, not changed.)
 */
export function useCvDraft() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const [privacy, setPrivacy] = useState<CV['privacy']>('public');
  const [draft, setDraft] = useState<CvDraft>(() => emptyDraft(user?.email ?? ''));
  // Every user edit goes through patch(); parsed data is merged with setDraft directly. The
  // flag tells the next save whether it contains a user edit (funnel step "first_edit").
  const userEdited = useRef(false);
  const patch = (p: Partial<CvDraft>) => {
    userEdited.current = true;
    setDraft((d) => ({ ...d, ...p }));
  };

  // 💡 suggestions: one field at a time. The balance is shown on the canvas and refreshed after
  // each request; the server enforces it, so a failed load only hides the hint.
  const [balance, setBalance] = useState<Balance | null>(null);
  const refreshBalance = () => {
    getBalance().then(setBalance, () => undefined);
    void useBalanceStore.getState().refresh(); // the chip in the header
  };
  useEffect(refreshBalance, []);

  // An accepted suggestion is a user edit like typing: it replaces the field and is auto-saved.
  // Accepted suggestions whose text the user has not changed yet (key: the field). Once the user edits
  // the field, the first edit is counted (no text sent) and the entry is dropped.
  const pendingEdits = useRef(new Map<string, { id: string; text: string; field: SuggestionRequest['field']; entryId?: string }>());
  const acceptSuggestion = (request: SuggestionRequest, text: string, suggestionId: string) => {
    userEdited.current = true;
    const key = request.entry_id ? `${request.field}:${request.entry_id}` : request.field;
    pendingEdits.current.set(key, { id: suggestionId, text, field: request.field, entryId: request.entry_id ?? undefined });
    setFieldText(request, text);
  };
  // Puts the text of one field (the one a suggestion is for) into the canvas. The change is rendered at once (flushSync), so a
  // save asked for straight afterwards (the guided Canvas saves, then scores) sees the new text and not the old draft.
  const setFieldText = (request: SuggestionRequest, text: string) =>
    flushSync(() =>
      setDraft((d) => {
        if (request.field === 'summary') return { ...d, summary: text };
        if (request.field === 'headline') return { ...d, personal: { ...d.personal, headline: text } };
        const list = request.field === 'experience' ? d.experience : d.projects;
        const next = list.map((e) => (e.id === request.entry_id ? { ...e, description: text } : e));
        return request.field === 'experience' ? { ...d, experience: next } : { ...d, projects: next };
      }),
    );
  // "Undo all" after "Improve all": the earlier text goes back, and is not counted as the user editing it.
  const restoreSuggestion = (request: SuggestionRequest, oldText: string) => {
    userEdited.current = true;
    pendingEdits.current.delete(request.entry_id ? `${request.field}:${request.entry_id}` : request.field);
    setFieldText(request, oldText);
  };

  // Count the first user edit of each accepted suggestion (no text is sent). Failures are ignored.
  useEffect(() => {
    pendingEdits.current.forEach((pending, key) => {
      const current = pending.field === 'summary' ? draft.summary
        : pending.field === 'headline' ? draft.personal.headline
        : (pending.field === 'experience' ? draft.experience : draft.projects).find((e) => e.id === pending.entryId)?.description;
      if ((current ?? '') === pending.text) return;
      pendingEdits.current.delete(key);
      markSuggestionEdited(pending.id).catch(() => undefined);
    });
  }, [draft]);

  // The saved canvas is restored before editing starts, so nothing typed can be lost and an
  // empty canvas never overwrites a saved one. If loading fails, editing works but is not saved.
  const [load, setLoad] = useState<'loading' | 'ok' | 'failed'>('loading');
  // Parsed parts already merged into the canvas (saved with it, so a reload never re-adds
  // something the user deleted). Parsing runs in three parts in the background: each part
  // fills only its own sections, only the fields the user has left empty, and only once.
  const [appliedParts, setAppliedParts] = useState<ParsePart[]>([]);
  const applied = useRef(new Set<ParsePart>());
  const privacyLoaded = useRef(false);
  const [cv, setCv] = useState<CV | null>(null);
  const { state: saveState, markSaved, flush, hasUnsaved, savedVersion } = useAutosave(load === 'ok', draft, appliedParts, userEdited);
  // Counts finished saves, so the ATS score can be worked out again after the user's edits.
  const [savedCount, setSavedCount] = useState(0);
  useEffect(() => {
    if (saveState === 'saved') setSavedCount((n) => n + 1);
  }, [saveState]);

  // If the session ends with edits not yet saved, keep them on this device and offer them back
  // after the next login (auto-save keeps everything else).
  const latestDraft = useRef({ draft, appliedParts });
  latestDraft.current = { draft, appliedParts };
  useEffect(
    () =>
      onSessionEnd(() => {
        if (!user || !hasUnsaved()) return;
        keepUnsavedDraft({ userId: user.id, ...latestDraft.current, at: new Date().toISOString() });
      }),
    [user, hasUnsaved],
  );
  const [kept, setKept] = useState<UnsavedDraft | null>(null);
  const restoreKept = () => {
    if (!kept) return;
    userEdited.current = true;
    setDraft(kept.draft);
    setAppliedParts(kept.appliedParts);
    applied.current = new Set(kept.appliedParts);
    clearUnsavedDraft();
    setKept(null);
  };
  const discardKept = () => {
    clearUnsavedDraft();
    setKept(null);
  };
  // CvStatus keeps the callback it was given when it started polling, so state read here can be
  // stale: whether the saved canvas was restored is kept in a ref.
  const restored = useRef(false);
  const onCvLoaded = (loaded: CV | null) => {
    setCv(loaded);
    if (!restored.current) {
      restored.current = true;
      const fromServer = loaded?.content ? draftFromSaved(loaded.content) : null;
      // A CV the user has not saved yet starts with their account email where the CV has none (as an empty draft does).
      if (fromServer && !loaded?.content_updated_at && !fromServer.personal.email) fromServer.personal.email = user?.email ?? '';
      const savedDraft = fromServer ?? emptyDraft(user?.email ?? '');
      // The server's content already holds every part that has finished, so those are taken.
      const savedParts = loaded?.content ? PARTS.filter((p) => loaded.parsing_parts?.[p] === 'complete') : [];
      setDraft(savedDraft);
      applied.current = new Set(savedParts);
      setAppliedParts(savedParts);
      markSaved(savedDraft, savedParts);
      setLoad('ok');
      if (user) setKept(takeUnsavedDraft(user.id));
    }
    if (!loaded) return;
    // CvStatus reports on every status check; take privacy from the server only once so a
    // toggle made while parsing runs is not reset.
    if (!privacyLoaded.current) {
      privacyLoaded.current = true;
      setPrivacy(loaded.privacy);
    }
    const parts = loaded.parsing_parts ?? {};
    const ready = (Object.keys(PART_SECTIONS) as ParsePart[]).filter(
      (p) => parts[p] === 'complete' && !applied.current.has(p),
    );
    if (!ready.length) return;
    ready.forEach((p) => applied.current.add(p));
    setAppliedParts([...applied.current]);
    const sections = ready.flatMap((p) => PART_SECTIONS[p]);
    const parsed = loaded.content ? draftFromSaved(loaded.content) : null;
    if (parsed) setDraft((d) => mergeParsedIntoDraft(d, parsed, user?.email, sections));
  };
  const onCvError = () => {
    if (!restored.current) setLoad('failed');
  };

  // Download PDF (free) and Export JSON (one bought export each): both use the saved CV, so save first.
  const [busy, setBusy] = useState<'pdf' | 'json' | null>(null);
  const [actionError, setActionError] = useState('');
  const [paymentMessage, setPaymentMessage] = useState<string | null>(null);
  const [paymentItem, setPaymentItem] = useState<PayItem>('export');
  const runDownload = async (kind: 'pdf' | 'json') => {
    setBusy(kind);
    setActionError('');
    try {
      if (!(await flush())) {
        setActionError("We couldn't save your latest changes, so they can't be included yet. Please try again.");
        return;
      }
      await (kind === 'pdf' ? downloadPdf() : exportJson());
      if (kind === 'json') refreshBalance();
      // After every download the user sees what they can do next (the download is never blocked).
      navigate('/next');
    } catch (err) {
      const e = parseApiError(err);
      if (e.code === 'PAYMENT_REQUIRED') {
        setPaymentItem('export');
        setPaymentMessage(e.message);
      }
      else setActionError(e.message);
    } finally {
      setBusy(null);
    }
  };

  // The visibility setting is saved straight away; it goes back if saving fails.
  const [privacyError, setPrivacyError] = useState('');
  const changePrivacy = async (next: CV['privacy']) => {
    const previous = privacy;
    setPrivacy(next);
    setPrivacyError('');
    try {
      await savePrivacy(next);
    } catch {
      setPrivacy(previous);
      setPrivacyError("We couldn't save your visibility setting. Please try again.");
    }
  };

  // A file chosen before logging in replaces the saved CV and edits only if the user agrees.
  const uploadStatus = useUploadStore((s) => s.status);
  const pendingFile = useUploadStore((s) => s.pendingFile);
  const [cvVersion, setCvVersion] = useState(0); // counts CV replacements, so suggestions found for the old CV go
  const replaceCv = async () => {
    setDraft(emptyDraft(user?.email ?? ''));
    applied.current = new Set();
    setAppliedParts([]);
    // Re-load (and save) only once the new CV is in place; if the upload fails, the saved CV
    // is restored again.
    restored.current = false;
    setCvVersion((n) => n + 1);
    setLoad('loading');
    await uploadPendingFile();
  };

  return {
    draft, setDraft, patch, userEdited,
    privacy, changePrivacy, privacyError,
    balance, refreshBalance,
    acceptSuggestion, restoreSuggestion,
    load, cv, onCvLoaded, onCvError,
    saveState, flush, savedCount, savedVersion,
    kept, restoreKept, discardKept,
    busy, actionError, runDownload, paymentMessage, paymentItem, setPaymentMessage,
    uploadStatus, pendingFile, cvVersion, replaceCv,
  };
}
