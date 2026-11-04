import { Link } from 'react-router-dom';
import { Button } from './Button';
import { Modal } from './Modal';

/** "Get credits": the server's message, a link to the prices and "Not now". */
export function PaymentModal({ message, onClose }: { message: string; onClose: () => void }) {
  return (
    <Modal title="Get more to continue" onClose={onClose}>
      <p className="mb-6 text-slate-700">{message}</p>
      <div className="flex flex-wrap gap-3">
        <Link
          to="/pricing"
          className="inline-flex min-h-[44px] items-center rounded-sm bg-brand px-6 py-3 font-medium text-white hover:bg-brand-dark"
        >
          See prices
        </Link>
        <Button variant="secondary" onClick={onClose}>
          Not now
        </Button>
      </div>
    </Modal>
  );
}
