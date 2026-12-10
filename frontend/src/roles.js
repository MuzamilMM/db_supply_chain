// Which screens each role sees. The API and the database still enforce every rule; this only keeps the menu relevant.
export const ROLE_LABEL = {
  coordinator: 'Department coordinator', purchaser: 'Purchaser', line_manager: 'Line manager',
  gm: 'General manager', dept_gm: 'Department GM', csco: 'Chief supply chain officer',
  store: 'Store / inspection', finance: 'Finance', admin: 'Administrator',
};

export const APPROVER_LEVEL = { line_manager: 1, gm: 2, dept_gm: 3, csco: 4 };
export const LEVEL_NAME = { 1: 'Line manager', 2: 'General manager', 3: 'Department GM', 4: 'CSCO' };

const ALL = Object.keys(ROLE_LABEL);
const APPROVERS = ['line_manager', 'gm', 'dept_gm', 'csco'];

// path, label, roles allowed to see it
export const SCREENS = [
  { path: '/', label: 'Dashboard', roles: ALL },
  { path: '/indents', label: 'Indents', roles: ALL },
  { path: '/quotations', label: 'Quotations', roles: ['purchaser', 'admin', 'line_manager', 'csco', 'gm', 'dept_gm'] },
  { path: '/purchase-orders', label: 'Purchase orders', roles: ALL },
  { path: '/approvals', label: 'Approvals', roles: APPROVERS },
  { path: '/receipts', label: 'Goods receipt', roles: ['store', 'coordinator', 'purchaser', 'admin'] },
  { path: '/invoices', label: 'Invoices', roles: ['finance', 'purchaser', 'admin', 'csco'] },
  { path: '/items', label: 'Items and stock', roles: ALL },
  { path: '/suppliers', label: 'Suppliers', roles: ['purchaser', 'admin', 'line_manager', 'csco'] },
  { path: '/departments', label: 'Departments', roles: ['admin'] },
  { path: '/employees', label: 'Employees', roles: ['admin'] },
  { path: '/reports', label: 'Reports', roles: ALL },
];
