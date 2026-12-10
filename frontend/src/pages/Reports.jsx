import { useState } from 'react';
import { api } from '../api.js';
import { useLoad, PageHead, Chip, ErrorBox, Empty } from '../ui.jsx';
import { qty, money, date, num } from '../format.js';

const TABS = [
  ['supplier-performance', 'Supplier delivery'],
  ['department-spend', 'Department spend'],
  ['negotiation-savings', 'Negotiation savings'],
  ['overdue-indents', 'Overdue indents'],
];

export default function Reports() {
  const [tab, setTab] = useState(TABS[0][0]);
  const { data, error } = useLoad(() => api.get(`/reports/${tab}`), [tab]);
  return (
    <>
      <PageHead title="Reports" hint="Live figures from the database views." />
      <div className="tabs" role="tablist">
        {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      <ErrorBox error={error} />
      {data && !data.length && <Empty>Nothing to report.</Empty>}
      {data && data.length > 0 && <div className="tablewrap">{view(tab, data)}</div>}
    </>
  );
}

function view(tab, rows) {
  if (tab === 'supplier-performance') return (
    <><p className="note">Share of orders delivered by their due date (BR8). Suppliers without finished or overdue orders show no percentage.</p>
    <table><thead><tr><th>Supplier</th><th className="r">Orders</th><th className="r">On time</th><th className="r">Late</th><th className="r">On-time share</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.supplier_id}><td>{r.supplier}</td><td className="r">{num(r.orders)}</td><td className="r">{num(r.delivered_on_time)}</td><td className="r">{num(r.late)}</td>
        <td className="r">{r.on_time_pct == null ? 'Not enough data' : `${num(r.on_time_pct)}%`}</td></tr>)}</tbody></table></>);
  if (tab === 'department-spend') return (
    <table><thead><tr><th>Department</th><th className="r">Monthly budget</th><th className="r">Spent this month</th><th className="r">Remaining</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.dept_id}><td>{r.department}</td><td className="r">{money(r.monthly_budget)}</td><td className="r">{money(r.spent_this_month)}</td>
        <td className="r">{money(r.remaining)}</td></tr>)}</tbody></table>);
  if (tab === 'negotiation-savings') return (
    <><p className="note">Saving is the difference between quoted and negotiated rate. The internal target is at least 8% (BR5).</p>
    <table><thead><tr><th>Indent</th><th>RFQ</th><th>Supplier</th><th className="r">Quoted</th><th className="r">Negotiated</th><th className="r">Saving</th><th>Selected</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.rfq_no}><td>#{r.indent_id}</td><td>{r.rfq_no}</td><td>{r.supplier}</td><td className="r">{money(r.quoted_rate)}</td><td className="r">{money(r.negotiated_rate)}</td>
        <td className="r"><Chip tone={r.meets_kpi ? 'good' : 'warn'} value={`${num(r.savings_pct)}%`} /></td><td>{r.is_selected ? 'Yes' : ''}</td></tr>)}</tbody></table></>);
  return (
    <><p className="note">Indents still waiting after 3 days (reorder) or 15 days (new).</p>
    <table><thead><tr><th>Indent</th><th>Item</th><th className="r">Quantity</th><th>Type</th><th>Status</th><th>Raised</th><th className="r">Days waiting</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.indent_id}><td>#{r.indent_id}</td><td>{r.item}</td><td className="r">{qty(r.qty)}</td><td><Chip value={r.type} /></td><td><Chip value={r.status} /></td>
        <td>{date(r.created_on)}</td><td className="r">{num(r.days_waiting)}</td></tr>)}</tbody></table></>);
}
