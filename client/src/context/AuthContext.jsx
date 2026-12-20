import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  clearToken,
  getMe,
  getToken,
  loginUser,
  registerUser,
  setToken,
  setUnauthorizedHandler,
} from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  // While a saved token is being checked we do not know yet if the user is logged in.
  const [loading, setLoading] = useState(() => Boolean(getToken()));

  const logout = useCallback(() => {
    clearToken();
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    if (!getToken()) return;
    getMe()
      .then(setUser)
      .catch(clearToken)
      .finally(() => setLoading(false));
  }, [logout]);

  // Returns { twoFactorRequired: true } when the account needs a code; the caller asks for it
  // and calls again with the code. Otherwise the user is logged in.
  const authenticate = useCallback(async (request, body) => {
    const result = await request(body);
    if (result.twoFactorRequired) return result;
    setToken(result.token);
    setUser(result.user);
    return result;
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      login: (body) => authenticate(loginUser, body),
      register: (body) => authenticate(registerUser, body),
      logout,
      // After a password change the server returns a new token; older ones stop working.
      applySession: ({ user: next, token }) => {
        setToken(token);
        setUser(next);
      },
      setUserData: setUser,
    }),
    [user, loading, authenticate, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
