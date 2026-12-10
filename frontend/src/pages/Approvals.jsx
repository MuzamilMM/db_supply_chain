import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useLoad, PageHead, Btn, ErrorBox, Empty, useToast } from '../ui.jsx';
import { qty, money, date } from '../format.js';
import { LEVEL_NAME } from '../roles.js';

export default function Approvals() {
  const { user } = useAuth();
  const toast = useToast();
  const { data, error, reload } = useLoad(() => api.get('/approvals/pending'));
  const { data: spend } = useLoad(() => api.get('/reports/department-spend'));
  const budget = (dept) => (spend || []).find((d) => d.department === dept);

  const decide = async (row, approve) => {
    if (!approve && !window.confirm(`Reject purchase order #${row.po_id}? This stops the order.`)) return;
    try {
      await api.post(`/purchase-orders/${row.po_id}/approve`, { level: Number(row.level), approve });
      toast(approve ? `Order #${row.po_id} approved` : `Order #${row.po_id} rejected`);
      reload();
    } catch (e) { toast(e.message, true); }
  };

  return (
    <>
      <PageHead title="Approvals" hint={`Orders waiting for you at your level (${LEVEL_NAME[data?.[0]?.level] || user.role.replace('_', ' ')}).`} />
      <ErrorBox error={error} />
      {data && !data.length && <Empty>Nothing is waiting for your approval.</Empty>}
      {data && data.length > 0 && (
        <div className="tablewrap"><table>
          <thead><tr><th>PO</th><th>Item</th><th>Supplier</th><th>Department</th><th className="r">Quantity</th><th className="r">Value</th><th>Department budget</th><th>Order date</th><th></th></tr></thead>
          <tbody>{data.map((r) => {
            const b = budget(r.department);
            return (
              <tr key={r.po_id}>
                <td>#{r.po_id}</td><td>{r.item}</td><td>{r.supplier}</td><td>{r.department}</td>
                <td className="r">{qty(r.qty)}</td><td className="r">{money(r.po_value)}</td>
                <td>{b ? <>Monthly {money(b.monthly_budget)}<small className="sub">Left this month {money(b.remaining)}</small></> : ''}</td>
                <td>{date(r.po_date)}</td>
                <td className="rowact"><Btn kind="primary" onClick={() => decide(r, true)}>Approve</Btn><Btn kind="danger" onClick={() => decide(r, false)}>Reject</Btn></td>
              </tr>);
          })}</tbody>
        </table></div>
      )}
    </>
  );
}
