import { Link } from 'react-router-dom';
import { Button } from './Button';
import { Modal } from './Modal';

/** What can be bought; the ids are the cards on the Prices page. */
export type PayItem = 'suggestions' | 'export' | 'alignment';

export const PAY_ITEMS: Record<PayItem, { name: string; price: string }> = {
  suggestions: { name: '20 suggestion credits', price: 'Rs. 149' },
  export: { name: 'a JSON export', price: 'Rs. 199' },
  alignment: { name: 'a job alignment', price: 'Rs. 199' },
};

/**
 * "Get more to continue": the server's message and a button for the one thing that is missing, which opens the Prices
 * page with that card selected. (When checkout exists, this button opens it directly.)
 */
export function PaymentModal({ message, item, onClose }: { message: string; item?: PayItem; onClose: () => void }) {
  const what = item ? PAY_ITEMS[item] : null;
  return (
    <Modal title="Get more to continue" onClose={onClose}>
      <p className="mb-6 text-slate-700">{message}</p>
      <div className="flex flex-wrap gap-3">
        <Link
          to={item ? `/pricing?item=${item}` : '/pricing'}
          className="inline-flex min-h-[44px] items-center rounded-sm bg-brand px-6 py-3 font-medium text-white hover:bg-brand-dark"
        >
          {what ? `Buy ${what.name} · ${what.price} + GST` : 'See prices'}
        </Link>
        <Button variant="secondary" onClick={onClose}>
          Not now
        </Button>
      </div>
    </Modal>
  );
}
