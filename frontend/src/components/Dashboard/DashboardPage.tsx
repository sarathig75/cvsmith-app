import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { parseApiError } from '../../services/api';
import { downloadPdf, exportJson, uploadCv } from '../../services/cvService';
import { getDashboard } from '../../services/dashboardService';
import { useAuthStore } from '../../store/authStore';
import type { Dashboard } from '../../types';
import { Button } from '../Common/Button';
import { StrengthAreas } from '../Common/StrengthAreas';
import { GO_LABELS, atsTarget, canvasAt } from '../../utils/goTargets';
import { ScoreGroups } from '../Common/ScoreGroups';
import { ScoreRing } from '../Common/ScoreRing';
import { Spinner } from '../Common/Spinner';
import { PaymentModal } from '../Common/PaymentModal';
import { ReplaceCvModal } from '../Canvas/ReplaceCvModal';

/** The small tag next to a button label: "Free" and the price look exactly alike. */
const tagClass = 'whitespace-nowrap rounded-full bg-brand-light px-2 py-0.5 text-[11px] font-semibold leading-normal text-brand-dark';
const cardClass = 'flex flex-col gap-2 rounded-md border border-slate-200 bg-white p-5';
const linkCard = `${cardClass} hover:border-brand hover:shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand`;

/** A card whose title opens the Canvas; the content may hold its own buttons (a link cannot contain them). */
function CardPanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className={`${cardClass} hover:border-brand`}>
      <Link to="/canvas" className="flex justify-between text-sm text-slate-600 hover:text-slate-900">
        {title}
        <span aria-hidden="true">›</span>
      </Link>
      {children}
    </section>
  );
}

/** Home for logged-in users: CV strength, ATS format score, the Canvas and the downloads. */
export function DashboardPage() {
  const navigate = useNavigate();
  /** A button that opens the Canvas at the section where an issue is fixed. */
  const goButton = (target: string, label?: string) => (
    <Button size="sm" variant="secondary" onClick={() => navigate(canvasAt(target))}>
      {label ?? GO_LABELS[target] ?? 'Go to the Canvas'}
    </Button>
  );
  const user = useAuthStore((s) => s.user);
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    getDashboard().then(
      (d) => !cancelled && setData(d),
      (err) => !cancelled && setError(parseApiError(err).message),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const upload = async (file: File) => {
    setUploadOpen(false);
    setUploadError('');
    try {
      await uploadCv(file);
      navigate('/canvas');
    } catch (err) {
      setUploadError(parseApiError(err).message);
    }
  };

  const [busy, setBusy] = useState<'pdf' | 'json' | null>(null);
  const [actionError, setActionError] = useState('');
  const [paymentMessage, setPaymentMessage] = useState<string | null>(null);
  const download = async (kind: 'pdf' | 'json') => {
    setBusy(kind);
    setActionError('');
    try {
      await (kind === 'pdf' ? downloadPdf() : exportJson());
      navigate('/next');
    } catch (err) {
      const e = parseApiError(err);
      if (e.code === 'PAYMENT_REQUIRED') setPaymentMessage(e.message);
      else setActionError(e.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto max-w-page px-4 py-6 md:px-6 lg:px-8">
      <h1 className="mb-6 text-2xl font-semibold">Dashboard</h1>
      {error && (
        <p role="alert" className="rounded-sm bg-warning-bg p-3 text-sm text-warning-text">
          {error}
        </p>
      )}
      {!data && !error && <Spinner />}
      {data?.state === 'no_cv' && (
        <section className={`${cardClass} max-w-xl`} aria-labelledby="upload-title">
          <h2 id="upload-title" className="text-lg font-semibold">
            Start with your CV
          </h2>
          <p className="text-sm text-slate-700">
            Upload your CV (PDF or Word) and we fill in the Canvas for you. Your scores appear here once you have a CV.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => setUploadOpen(true)}>Upload your CV</Button>
            <Link
              to="/canvas"
              className="inline-flex min-h-[44px] items-center rounded-sm border border-slate-200 bg-slate-100 px-6 py-3 font-medium hover:bg-slate-200"
            >
              Or start from scratch
            </Link>
          </div>
          {uploadError && (
            <p role="alert" className="text-sm text-error-text">
              {uploadError}
            </p>
          )}
        </section>
      )}
      {data?.state === 'parsing' && (
        <Link to="/canvas" className={`${linkCard} max-w-xl`}>
          <span className="flex items-center gap-2 font-semibold">
            <Spinner className="h-4 w-4" /> We are reading your CV
          </span>
          <span className="text-sm text-slate-700">Your scores appear here when it is done. You can open the Canvas meanwhile.</span>
        </Link>
      )}
      {data?.state === 'needs_details' && (
        <Link to="/canvas" className={`${linkCard} max-w-xl`}>
          <span className="font-semibold">We couldn't read your CV automatically</span>
          <span className="text-sm text-slate-700">Enter your details on the Canvas and your scores will appear here.</span>
        </Link>
      )}
      {data?.state === 'ready' && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {data.cv_strength && (
            <CardPanel title="CV strength">
              <ScoreRing score={data.cv_strength.percent} size={110} label="CV strength" />
              {data.cv_strength.sections.some((x) => !x.complete) ? (
                <StrengthAreas sections={data.cv_strength.sections} renderGo={(target) => goButton(target)} />
              ) : (
                <p className="text-sm text-slate-800">Every section is filled in.</p>
              )}
              {data.cv_strength.next_step && (
                <p className="text-sm text-slate-800">
                  <strong>Recommended next step:</strong> {data.cv_strength.next_step.text} (+{data.cv_strength.next_step.points})
                </p>
              )}
              <p className="text-xs text-slate-600">Complete CVs are easier for recruiters to read and search.</p>
            </CardPanel>
          )}
          <CardPanel title="ATS format score">
            {data.ats ? (
              <>
                <ScoreRing score={data.ats.score} size={110} label="ATS format score" />
                {/* With credits the checks are sent: list them, since this card cannot open anything. */}
                <ScoreGroups
                  score={data.ats}
                  interactive={false}
                  expandAll={!data.ats.details_locked}
                  renderFix={(c) => {
                    const target = atsTarget(c);
                    return target ? goButton(target, GO_LABELS[target]) : null;
                  }}
                />
                <p className="text-sm text-slate-800">
                  {data.ats.details_locked && data.ats.teaser
                    ? data.ats.teaser.issues > 0
                      ? `${data.ats.teaser.issues} issue${data.ats.teaser.issues === 1 ? '' : 's'} found. Fixing ${
                          data.ats.teaser.issues === 1 ? 'it' : 'them'
                        } can add up to +${data.ats.teaser.points} points.`
                      : 'Every check passes.'
                    : data.ats.first_fix
                      ? `Recommended first fix: ${data.ats.first_fix.text} (+${data.ats.first_fix.points})`
                      : 'Every check passes.'}
                </p>
                <p className="text-xs text-slate-600">
                  How well your CV is written for applicant tracking systems. Not a job match.
                </p>
              </>
            ) : (
              <p className="text-sm text-slate-700">We couldn't work out your score just now. Please refresh in a moment.</p>
            )}
          </CardPanel>
          <div className={cardClass}>
            <div className="text-sm text-slate-600">Update existing CV or start afresh</div>
            <p className="text-sm text-slate-800">Make changes to your CV in canvas or start from scratch with a new CV.</p>
            <div className="mt-auto flex flex-wrap items-center gap-2">
              <Link
                to="/canvas"
                className="inline-flex min-h-[32px] items-center rounded-sm border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-medium hover:bg-slate-200"
              >
                Update CV
              </Link>
              <Button size="sm" variant="secondary" onClick={() => setUploadOpen(true)}>
                New CV
              </Button>
            </div>
            {uploadError && (
              <p role="alert" className="text-sm text-error-text">
                {uploadError}
              </p>
            )}
          </div>
          <div className={cardClass}>
            <div className="text-sm text-slate-600">Download PDF and JSON</div>
            <p className="text-sm text-slate-800">Your CV as a PDF, or as JSON Resume data for other tools.</p>
            <div className="mt-auto flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" loading={busy === 'pdf'} disabled={busy !== null} onClick={() => download('pdf')} aria-label="Download PDF (free)">
                Download PDF <span className={tagClass}>Free</span>
              </Button>
              <Button size="sm" variant="secondary" loading={busy === 'json'} disabled={busy !== null} onClick={() => download('json')}>
                Export JSON <span className={tagClass}>Rs. 199</span>
              </Button>
            </div>
            {actionError && (
              <p role="alert" className="text-sm text-error-text">
                {actionError}
              </p>
            )}
          </div>
        </div>
      )}
      {data?.state === 'ready' && (
        <Link
          to="/align"
          className="mt-4 flex flex-col gap-4 rounded-md border border-slate-200 bg-white p-5 hover:border-brand hover:shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand md:flex-row md:items-center md:gap-6"
        >
          <span className="flex grow flex-col gap-1.5">
            <span className="flex items-center gap-2.5">
              <span className="text-base font-semibold">Align to a job</span>
              <span className="rounded-full bg-brand-light px-2 py-0.5 text-[11px] font-semibold text-brand-dark">Rs. 199 + GST</span>
            </span>
            <span className="text-sm text-slate-600">
              Paste a job spec. We suggest how to position your CV for it, which gaps to close and what to consider adding.
              Download a PDF for that job without changing your base CV.
            </span>
          </span>
          <span className="inline-flex min-h-[40px] shrink-0 items-center whitespace-nowrap rounded-sm bg-brand px-4 text-sm font-semibold text-white">
            Align to a job
          </span>
        </Link>
      )}
      {uploadOpen && <ReplaceCvModal hasCv={data?.state !== 'no_cv'} onUpload={upload} onClose={() => setUploadOpen(false)} />}
      {paymentMessage && <PaymentModal item="export" message={paymentMessage} onClose={() => setPaymentMessage(null)} />}
      {user && <span className="sr-only">Signed in as {user.email}</span>}
    </div>
  );
}
