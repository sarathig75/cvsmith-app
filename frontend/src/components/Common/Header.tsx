import cx from 'classnames';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { logOut } from '../../utils/logOut';
import { CreditsChip } from './CreditsChip';

const links = [
  { to: '/dashboard', label: 'Dashboard' },
  { to: '/canvas', label: 'Canvas' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/settings', label: 'Settings' },
];

export function Header({ showNav }: { showNav: boolean }) {
  const navigate = useNavigate();
  // "Align to job" is a tab only while the user is on that screen (opened from the dashboard).
  const onAlign = useLocation().pathname.startsWith('/align');
  const shown = onAlign ? [links[0], { to: '/align', label: 'Align to job' }, ...links.slice(1)] : links;
  return (
    <header
      className={cx(
        'fixed inset-x-0 top-0 z-[100] border-b border-slate-200 bg-white px-4 md:h-16 md:px-6 lg:px-8',
        // On a phone the links get a row of their own under the logo, credits and Log out, so nothing is cut off.
        showNav ? 'h-[5.75rem]' : 'h-14',
      )}
    >
      <div className="flex h-full flex-wrap items-center justify-between md:flex-nowrap">
        <div className="order-1 flex h-12 items-center text-xl font-bold text-brand md:h-full">CVSmith</div>
        {showNav && (
          <>
            <nav aria-label="Main" className="order-3 flex h-11 w-full items-stretch justify-between md:order-2 md:h-full md:w-auto md:justify-start md:gap-4">
              {shown.map((l) => (
                <NavLink
                  key={l.to}
                  to={l.to}
                  className={({ isActive }) =>
                    cx(
                      'flex flex-1 items-center justify-center border-b-[3px] px-2 text-sm font-medium md:flex-none md:px-4',
                      isActive ? 'border-brand text-brand' : 'border-transparent text-slate-600 hover:text-slate-900',
                    )
                  }
                >
                  {l.label}
                </NavLink>
              ))}
            </nav>
            <div className="order-2 flex h-12 items-center gap-1 md:order-3 md:h-full md:gap-4">
              <CreditsChip />
              <button
                type="button"
                onClick={async () => {
                  await logOut();
                  navigate('/', { replace: true });
                }}
                className="flex min-h-[44px] items-center border-b-[3px] border-transparent px-2 text-sm font-medium text-slate-600 hover:text-slate-900 md:h-full md:px-4"
              >
                Log out
              </button>
            </div>
          </>
        )}
      </div>
    </header>
  );
}
