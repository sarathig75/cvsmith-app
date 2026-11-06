import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useBalanceStore } from '../../store/balanceStore';

/** Your credits, exports and job alignments, always in view in the header; a click opens Settings. */
export function CreditsChip() {
  const balance = useBalanceStore((s) => s.balance);
  const refresh = useBalanceStore((s) => s.refresh);
  const { pathname } = useLocation();
  // Read again on every screen change, so it is right after a spend or a purchase.
  useEffect(() => {
    void refresh();
  }, [pathname, refresh]);
  if (!balance) return null;
  const n = balance.suggestion_credits;
  const detail = [
    `${n} suggestion credit${n === 1 ? '' : 's'}`,
    balance.free_suggestion_left > 0 ? '1 free suggestion left this month' : 'free suggestion used this month',
    `${balance.export_tokens} JSON export${balance.export_tokens === 1 ? '' : 's'}`,
    `${balance.alignment_tokens} job alignment${balance.alignment_tokens === 1 ? '' : 's'}`,
  ].join(' · ');
  return (
    <Link
      to="/settings"
      title={detail}
      aria-label={`${n} credit${n === 1 ? '' : 's'}. ${detail}`}
      data-testid="credits-chip"
      className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-medium md:py-1 text-slate-800 hover:border-brand"
    >
      <span className="font-mono">{n}</span> <span>credit{n === 1 ? '' : 's'}</span>
      {/* The exports and alignments are on the wider screens; the hover text lists everything on any screen. */}
      <span className="hidden md:inline text-slate-600">
        {' '}· <span className="font-mono">{balance.export_tokens}</span> export{balance.export_tokens === 1 ? '' : 's'} ·{' '}
        <span className="font-mono">{balance.alignment_tokens}</span> alignment{balance.alignment_tokens === 1 ? '' : 's'}
      </span>
    </Link>
  );
}
