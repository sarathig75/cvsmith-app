import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { parseApiError } from '../../services/api';
import { downloadPdf, exportJson, uploadCv } from '../../services/cvService';
import { getDashboard } from '../../services/dashboardService';
import { useAuthStore } from '../../store/authStore';
import type { Dashboard } from '../../types';
import { Button } from '../Common/Button';
import { ScoreGroups } from '../Common/ScoreGroups';
import { ScoreRing } from '../Common/ScoreRing';
import { Spinner } from '../Common/Spinner';
import { PaymentModal } from '../Common/PaymentModal';
import { ReplaceCvModal } from '../Canvas/ReplaceCvModal';

/** The small tag next to a button label: "Free" and the price look exactly alike. */
const tagClass = 'whitespace-nowrap rounded-full bg-brand-light px-2 py-0.5 text-[11px] font-semibold leading-normal text-brand-dark';
const cardClass = 'flex flex-col gap-2 rounded-md border border-slate-200 bg-white p-5';
const linkCard = `${cardClass} hover:border-brand hover:shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand`;

/** Home for logged-in users: the one CV score, a way back into the guided Canvas, a new CV, the downloads and alignment. */
export function DashboardPage() {
  const navigate = useNavigate();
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
        <>
          <section aria-label="Your CV score" className={`${cardClass} mb-4`}>
            <div className="text-sm text-slate-600">Your CV score</div>
            {data.ats ? (
              <>
                <div className="flex flex-wrap items-start gap-6">
                  <ScoreRing score={data.ats.score} size={110} label="Your CV score" />
                  <div className="min-w-[220px] flex-1">
                    {/* With credits the checks are sent and listed under their area; without, only the areas and counts. */}
                    <ScoreGroups score={data.ats} interactive={false} expandAll={!data.ats.details_locked} />
                  </div>
                </div>
                {data.ats.details_locked && data.ats.teaser && (
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {data.ats.teaser.issues > 0
                        ? `${data.ats.teaser.issues} issue${data.ats.teaser.issues === 1 ? '' : 's'} found · up to +${data.ats.teaser.points} points`
                        : 'Every check passes.'}
                    </p>
                    <ul className="mt-2 flex flex-col gap-1.5">
                      {data.ats.teaser.items.map((i) => (
                        <li key={i.label} className="text-sm text-slate-800">
                          <span aria-hidden="true">🔒 </span>
                          {i.label}
                          <span className="block text-xs italic text-slate-600">Which bullets, and the fix: with a credit</span>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 text-xs text-slate-600">
                      You see what is wrong. The exact details and the fix are for credit holders. Your first correction each month is free.
                    </p>
                  </div>
                )}
                <div>
                  <Link
                    to="/canvas"
                    className="inline-flex min-h-[40px] items-center rounded-sm bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark"
                  >
                    Continue improving
                  </Link>
                </div>
                <p className="text-xs text-slate-600">How well your CV is written for applicant tracking systems. Not a job match.</p>
              </>
            ) : (
              <p className="text-sm text-slate-700">We couldn't work out your score just now. Please refresh in a moment.</p>
            )}
          </section>
          <div className="grid gap-4 md:grid-cols-3">
            <div className={cardClass}>
              <div className="text-sm text-slate-600">New CV</div>
              <p className="text-sm text-slate-800">Start from scratch with a new CV.</p>
              <div className="mt-auto flex flex-wrap items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => setUploadOpen(true)}>
                  Upload new CV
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
            <div className={cardClass}>
              <div className="flex items-center gap-2.5 text-sm text-slate-600">
                Align to a job <span className={tagClass}>Rs. 199 + GST</span>
              </div>
              <p className="text-sm text-slate-800">
                Paste a job spec. We suggest how to position your CV for it. Download a PDF for that job without changing your base CV.
              </p>
              <div className="mt-auto">
                <Link
                  to="/align"
                  className="inline-flex min-h-[32px] items-center rounded-sm bg-brand px-3 py-1 text-xs font-semibold text-white hover:bg-brand-dark"
                >
                  Align to a job
                </Link>
              </div>
            </div>
          </div>
        </>
      )}
      {uploadOpen && <ReplaceCvModal hasCv={data?.state !== 'no_cv'} onUpload={upload} onClose={() => setUploadOpen(false)} />}
      {paymentMessage && <PaymentModal item="export" message={paymentMessage} onClose={() => setPaymentMessage(null)} />}
      {user && <span className="sr-only">Signed in as {user.email}</span>}
    </div>
  );
}
