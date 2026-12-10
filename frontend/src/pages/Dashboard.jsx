import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useLoad, PageHead, ErrorBox } from '../ui.jsx';
import { num } from '../format.js';

// Each card is a stage of the purchase flow and links to the screen where that work is done.
const STAGES = [
  ['open_indents', 'Indents waiting for quotations or an order', '/indents'],
  ['pos_in_approval', 'Orders in approval', '/purchase-orders'],
  ['ready_to_send', 'Approved orders ready to send', '/purchase-orders'],
  ['awaiting_delivery', 'Orders awaiting delivery', '/purchase-orders'],
  ['pending_inspection', 'Receipts waiting for inspection', '/receipts'],
  ['low_stock_items', 'Items at or below reorder level', '/items'],
  ['unpaid_invoices', 'Invoices not yet paid', '/invoices'],
];

export default function Dashboard() {
  const { user } = useAuth();
  const { data, error } = useLoad(() => api.get('/dashboard'));
  return (
    <>
      <PageHead title={`Good day, ${user.name.split(' ')[0]}`} hint="Work waiting at each stage of the purchase flow." />
      <ErrorBox error={error} />
      {data && (
        <div className="stages">
          {STAGES.map(([k, text, to]) => (
            <Link key={k} to={to} className="stage">
              <strong>{num(data[k])}</strong><span>{text}</span>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
