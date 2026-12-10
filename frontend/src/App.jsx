import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import { SCREENS, ROLE_LABEL } from './roles.js';
import { ToastProvider } from './ui.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Indents from './pages/Indents.jsx';
import Quotations from './pages/Quotations.jsx';
import PurchaseOrders from './pages/PurchaseOrders.jsx';
import Approvals from './pages/Approvals.jsx';
import Receipts from './pages/Receipts.jsx';
import Invoices from './pages/Invoices.jsx';
import Items from './pages/Items.jsx';
import Suppliers from './pages/Suppliers.jsx';
import Departments from './pages/Departments.jsx';
import Employees from './pages/Employees.jsx';
import Reports from './pages/Reports.jsx';
import ComingNext from './pages/ComingNext.jsx';

export default function App() {
  const { user, logout } = useAuth();
  const loc = useLocation();
  if (!user) return loc.pathname === '/login' ? <Login /> : <Navigate to="/login" replace />;

  const menu = SCREENS.filter((s) => s.roles.includes(user.role));
  const pages = { '/': Dashboard, '/indents': Indents, '/quotations': Quotations, '/purchase-orders': PurchaseOrders, '/approvals': Approvals, '/receipts': Receipts, '/invoices': Invoices, '/items': Items, '/suppliers': Suppliers, '/departments': Departments, '/employees': Employees, '/reports': Reports };

  return (
    <ToastProvider>
      <div className="shell">
        <aside className="side">
          <div className="brand"><strong>Procure-to-Stock</strong><span>Indent to invoice</span></div>
          <nav aria-label="Main">
            {menu.map((s) => (
              <NavLink key={s.path} to={s.path} end={s.path === '/'} className={({ isActive }) => (isActive ? 'on' : '')}>{s.label}</NavLink>
            ))}
          </nav>
          <div className="who">
            <b>{user.name}</b>
            <span>{ROLE_LABEL[user.role]}</span>
            <span>{user.department}</span>
            <button onClick={logout}>Sign out</button>
          </div>
        </aside>
        <main className="main">
          <Routes>
            <Route path="/login" element={<Navigate to="/" replace />} />
            {menu.map((s) => {
              const Page = pages[s.path] || (() => <ComingNext title={s.label} />);
              return <Route key={s.path} path={s.path} element={<Page />} />;
            })}
            <Route path="*" element={<ComingNext title="Not available" note="Your role does not have this screen." />} />
          </Routes>
        </main>
      </div>
    </ToastProvider>
  );
}
