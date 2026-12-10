// The API returns decimals and counts as strings, so everything goes through Number().
export const num = (v) => (v === null || v === undefined || v === '' ? 0 : Number(v));
export const qty = (v) => num(v).toLocaleString('en-US', { maximumFractionDigits: 2 });
export const money = (v) => 'Rs ' + num(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const date = (v) => (v ? new Date(v).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
export const label = (s) => (s ? String(s).replace(/_/g, ' ') : '');
