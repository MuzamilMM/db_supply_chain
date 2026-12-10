import { createContext, useContext, useState } from 'react';
import { api, session } from './api.js';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => (session.get()?.token ? session.get() : null));

  const login = async (email, password) => {
    const u = await api.post('/login', { email, password });
    session.set(u);
    setUser(u);
  };
  const logout = () => { session.clear(); setUser(null); };

  return <Ctx.Provider value={{ user, login, logout }}>{children}</Ctx.Provider>;
}
