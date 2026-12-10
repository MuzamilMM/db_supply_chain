import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useLoad, PageHead, Btn, Chip, Modal, Field, ErrorBox, Empty, useToast } from '../ui.jsx';
import { qty, money, num } from '../format.js';

const minQuotes = (value) => (value >= 100000 ? 3 : 2); // same rule as fn_min_quotes (BR4)

export default function Quotations() {
  const { user } = useAuth();
  const toast = useToast();
  const isPurchaser = user.role === 'purchaser';
  const { data: indents, error: e1 } = useLoad(() => api.get('/indents'));
  const [indentId, setIndentId] = useState('');
  const open = (indents || []).filter((i) => ['open', 'quoted'].includes(i.status));

  const { data: detail, error: e2, reload } = useLoad(
    () => (indentId ? api.get(`/indents/${indentId}`) : Promise.resolve(null)), [indentId]);
  const [form, setForm] = useState(null);   // {} new, {q} edit
  const [poFor, setPoFor] = useState(null); // quotation to order

  useEffect(() => { if (!indentId && open.length) setIndentId(String(open[0].indent_id)); }, [indents]); // eslint-disable-line

  const remaining = detail ? num(detail.qty) - num(detail.ordered_qty) : 0;

  const remove = async (q) => {
    if (!window.confirm(`Remove the quotation of ${q.supplier}?`)) return;
    try { await api.del(`/indents/${indentId}/quotations/${q.supplier_id}`); toast('Quotation removed'); reload(); }
    catch (e) { toast(e.message, true); }
  };

  return (
    <>
      <PageHead title="Quotations" hint="One RFQ per supplier. Enter the quoted rate, then the rate agreed after negotiation.">
        <select value={indentId} onChange={(e) => setIndentId(e.target.value)} aria-label="Choose indent">
          <option value="">Choose an indent</option>
          {open.map((i) => <option key={i.indent_id} value={i.indent_id}>#{i.indent_id} {i.item}, {qty(i.qty)} {i.unit} ({i.department})</option>)}
        </select>
        {isPurchaser && indentId && <Btn kind="primary" onClick={() => setForm({})}>Add quotation</Btn>}
      </PageHead>
      <ErrorBox error={e1 || e2} />
      {!open.length && indents && <Empty>No indents are waiting for quotations.</Empty>}
      {detail && (
        <>
          <p className="hint">
            {detail.item}: {qty(detail.qty)} {detail.unit} requested, {qty(detail.ordered_qty)} already ordered.
            {' '}{detail.quotations.length} quotation{detail.quotations.length === 1 ? '' : 's'} so far; an order of Rs 100,000 or more needs 3, a smaller order needs 2.
          </p>
          {!detail.quotations.length ? <Empty>No quotations yet. {isPurchaser && 'Use Add quotation.'}</Empty> : (
            <div className="tablewrap"><table>
              <thead><tr><th>RFQ</th><th>Supplier</th><th className="r">Quoted rate</th><th className="r">Discount</th><th className="r">Negotiated rate</th><th>Saving</th><th>Selected</th><th></th></tr></thead>
              <tbody>{detail.quotations.map((q) => (
                <tr key={q.supplier_id}>
                  <td>{q.rfq_no}</td><td>{q.supplier}</td>
                  <td className="r">{money(q.quoted_rate)}</td>
                  <td className="r">{num(q.discount)}%</td>
                  <td className="r">{q.negotiated_rate ? money(q.negotiated_rate) : 'Not yet'}</td>
                  <td>{q.savings_pct != null && <Chip tone={q.meets_kpi ? 'good' : 'warn'} value={`${num(q.savings_pct)}%${q.meets_kpi ? '' : ' (target 8%)'}`} />}</td>
                  <td>{q.is_selected ? <Chip value="selected" tone="good" /> : ''}</td>
                  <td className="rowact">
                    {isPurchaser && !q.is_selected && <Btn onClick={() => setForm({ q })}>Edit rates</Btn>}
                    {isPurchaser && !q.is_selected && <Btn kind="danger" onClick={() => remove(q)}>Remove</Btn>}
                    {isPurchaser && q.negotiated_rate && remaining > 0 && <Btn kind="primary" onClick={() => setPoFor(q)}>Create order</Btn>}
                  </td>
                </tr>))}</tbody>
            </table></div>
          )}
        </>
      )}
      {form && <QuotationForm indentId={indentId} initial={form.q} onClose={() => setForm(null)}
        onSaved={() => { setForm(null); reload(); toast('Quotation saved'); }} />}
      {poFor && <PoForm indent={detail} quotation={poFor} remaining={remaining} count={detail.quotations.length}
        onClose={() => setPoFor(null)} onDone={(po) => { setPoFor(null); reload(); toast(`Purchase order #${po.po_id} created and sent for approval`); }} />}
    </>
  );
}

function QuotationForm({ indentId, initial, onClose, onSaved }) {
  const { data: suppliers } = useLoad(() => api.get('/suppliers'));
  const { data: existing } = useLoad(() => api.get(`/indents/${indentId}/quotations`), [indentId]);
  const [f, setF] = useState({
    supplier_id: initial?.supplier_id || '', rfq_no: initial?.rfq_no || '', quoted_rate: initial ? num(initial.quoted_rate) : '',
    discount: initial ? num(initial.discount) : '', negotiated_rate: initial?.negotiated_rate ? num(initial.negotiated_rate) : '',
  });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const quoted = new Set((existing || []).map((q) => String(q.supplier_id)));

  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    const body = { quoted_rate: Number(f.quoted_rate), discount: f.discount === '' ? undefined : Number(f.discount),
      negotiated_rate: f.negotiated_rate === '' ? undefined : Number(f.negotiated_rate) };
    try {
      if (initial) await api.put(`/indents/${indentId}/quotations/${initial.supplier_id}`, body);
      else await api.post(`/indents/${indentId}/quotations`, { ...body, supplier_id: Number(f.supplier_id), rfq_no: f.rfq_no || undefined });
      onSaved();
    } catch (x) { setErr(x.message); setBusy(false); }
  };

  return (
    <Modal title={initial ? `Edit rates: ${initial.supplier}` : 'Add quotation'} onClose={onClose}>
      <form onSubmit={save}>
        {!initial && (
          <>
            <Field label="Supplier" hint="Only approved, FBR-registered and visited suppliers can quote (BR3). Each supplier quotes once per indent (BR4).">
              <select value={f.supplier_id} onChange={set('supplier_id')} required>
                <option value="">Choose a supplier</option>
                {(suppliers || []).map((s) => {
                  const off = !s.eligible || quoted.has(String(s.supplier_id));
                  return <option key={s.supplier_id} value={s.supplier_id} disabled={off}>
                    {s.name}{!s.eligible ? ' (not eligible)' : quoted.has(String(s.supplier_id)) ? ' (already quoted)' : ''}</option>;
                })}
              </select>
            </Field>
            <Field label="RFQ number" hint="Leave empty to generate one."><input value={f.rfq_no} onChange={set('rfq_no')} /></Field>
          </>
        )}
        <Field label="Quoted rate per unit (Rs)"><input type="number" min="0.01" step="any" value={f.quoted_rate} onChange={set('quoted_rate')} required /></Field>
        <Field label="Supplier discount (%)"><input type="number" min="0" max="100" step="any" value={f.discount} onChange={set('discount')} /></Field>
        <Field label="Negotiated rate per unit (Rs)" hint="Cannot be higher than the quoted rate (BR5). The internal target is a saving of at least 8%.">
          <input type="number" min="0.01" step="any" value={f.negotiated_rate} onChange={set('negotiated_rate')} /></Field>
        <ErrorBox error={err} />
        <div className="modalfoot"><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" type="submit" disabled={busy}>Save quotation</Btn></div>
      </form>
    </Modal>
  );
}

function PoForm({ indent, quotation, remaining, count, onClose, onDone }) {
  const [q, setQ] = useState(remaining);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const value = num(q) * num(quotation.negotiated_rate);
  const need = minQuotes(value);

  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { onDone(await api.post('/purchase-orders', { indent_id: indent.indent_id, supplier_id: quotation.supplier_id, qty: Number(q) })); }
    catch (x) { setErr(x.message); setBusy(false); }
  };

  return (
    <Modal title="Create purchase order" onClose={onClose}>
      <form onSubmit={save}>
        <p className="hint">{indent.item} from {quotation.supplier} at {money(quotation.negotiated_rate)} per {indent.unit}.</p>
        <Field label={`Quantity (up to ${qty(remaining)} ${indent.unit} still to order)`}>
          <input type="number" min="0.01" max={remaining} step="any" value={q} onChange={(e) => setQ(e.target.value)} required />
        </Field>
        <p>Order value: <b>{money(value)}</b></p>
        <p className={count >= need ? 'hint' : 'errtext'}>This order needs at least {need} quotations; the indent has {count}.</p>
        <ErrorBox error={err} />
        <div className="modalfoot"><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" type="submit" disabled={busy}>Create order</Btn></div>
      </form>
    </Modal>
  );
}
