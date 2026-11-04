import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '../components/Common/Button';

const ITEMS = [
  {
    id: 'suggestions',
    name: '20 suggestion credits',
    price: 'Rs. 149',
    lines: [
      'AI suggestions for your summary, headline and job descriptions',
      'A credit is used only when you accept a suggestion that changes your text',
      'Credits have no expiry date',
      'Unlocks the details of your ATS score while you have credits',
    ],
  },
  {
    id: 'export',
    name: 'JSON export',
    price: 'Rs. 199',
    lines: ['Your CV as JSON Resume', 'One export per purchase'],
  },
  {
    id: 'alignment',
    name: 'Align your CV to a job',
    price: 'Rs. 199',
    lines: ['A job-match score, proposed headline and summary, and a PDF for that job', 'One alignment per purchase'],
  },
];

export function PricingPage() {
  // /pricing?item=alignment selects that card (the payment prompt links here with the item that is missing).
  const selected = useSearchParams()[0].get('item');
  useEffect(() => {
    if (selected) document.getElementById(`${selected}-title`)?.closest('section')?.scrollIntoView?.({ block: 'center' });
  }, [selected]);
  return (
    <div className="mx-auto max-w-[900px] px-4 py-8 md:px-6">
      <h1 className="mb-2 text-3xl font-semibold">Prices</h1>
      <p className="mb-6 text-slate-600">Pay only for what you use. Prices are in Indian rupees and GST is added at checkout.</p>
      <section aria-labelledby="free-title" className="card mb-6">
        <h2 id="free-title" className="mb-2 text-2xl font-semibold">Free</h2>
        <ul className="space-y-2 text-slate-600">
          <li><span aria-hidden="true">✓ </span>PDF download, unlimited</li>
          <li><span aria-hidden="true">✓ </span>Live CV editor with preview</li>
          <li><span aria-hidden="true">✓ </span>Your ATS score and where to improve it</li>
          <li><span aria-hidden="true">✓ </span>1 AI suggestion every month</li>
        </ul>
      </section>
      <div className="grid gap-6 md:grid-cols-3">
        {ITEMS.map((item) => (
          <section
            key={item.id}
            aria-labelledby={`${item.id}-title`}
            aria-current={selected === item.id ? 'true' : undefined}
            // A plain card until it is pointed at (or reached by keyboard) or selected from a payment prompt.
            className={`card flex flex-col rounded-md border-2 p-6 transition-colors hover:border-brand hover:bg-brand-light hover:ring-4 hover:ring-brand/30 focus-within:border-brand focus-within:bg-brand-light focus-within:ring-4 focus-within:ring-brand/30 ${
              selected === item.id ? 'border-brand bg-brand-light ring-4 ring-brand/40' : 'border-slate-200'
            }`}
          >
            {selected === item.id && <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-brand-dark">Selected for you</p>}
            <h2 id={`${item.id}-title`} className="mb-2 text-xl font-semibold text-brand-dark">{item.name}</h2>
            <div className="text-3xl font-bold text-brand-dark">{item.price}</div>
            <p className="mb-4 mt-1 text-sm text-slate-600">+ GST</p>
            <ul className="mb-6 space-y-2 text-sm text-slate-800">
              {item.lines.map((l) => (
                <li key={l}><span aria-hidden="true">✓ </span>{l}</li>
              ))}
            </ul>
            <Button fullWidth disabled className="mt-auto" title="Payments are not available yet">
              Buy (coming soon)
            </Button>
          </section>
        ))}
      </div>
      <Link to="/canvas" className="mt-6 inline-flex min-h-[44px] items-center rounded-sm border border-slate-200 bg-slate-100 px-6 py-3 font-medium hover:bg-slate-200">
        Back to your CV
      </Link>
    </div>
  );
}
