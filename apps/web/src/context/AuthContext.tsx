import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { supabase } from "../lib/supabase";
import { API_BASE_URL } from "../lib/api";
import {
  createBackendClient,
  type BackendClient,
  type SessionInfo,
} from "../lib/backend-client";
export type UserRole = "admin" | "hub_operator" | "reviewer" | "community_ngo";
export interface UserProfile {
  id: string;
  username: string;
  name: string;
  email: string;
  role: UserRole;
  roleTitle: string;
  agency: string;
  department: string;
  badgeNumber: string;
  avatarColor: string;
  assignedFacilityId?: string;
  assignedRegionId?: string;
}
interface AuthContextValue {
  currentUser: UserProfile | null;
  isAuthenticated: boolean;
  loading: boolean;
  error: string | null;
  session: SessionInfo | null;
  api: BackendClient;
  organizationId: string;
  loginWithCredentials: (
    email: string,
    password: string,
    organizationId: string,
  ) => Promise<{ success: boolean; error?: string }>;
  logout: () => void;
}
const Context = createContext<AuthContextValue | null>(null);
export const localDemo =
  import.meta.env.DEV && String(import.meta.env.VITE_LOCAL_DEMO) === "true";
export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [token, setToken] = useState<string | null>(null),
    [organizationId, setOrganizationId] = useState(
      () => localStorage.getItem("fairshare_organization") ?? "",
    );
  const [session, setSession] = useState<SessionInfo | null>(null),
    [error, setError] = useState<string | null>(null),
    [loading, setLoading] = useState(true);
  const api = useMemo(
    () =>
      createBackendClient({
        token: () => token,
        organizationId,
        baseUrl: API_BASE_URL,
      }),
    [token, organizationId],
  );
  useEffect(() => {
    if (localDemo) {
      const saved = sessionStorage.getItem("fairshare_synthetic_session");
      if (saved) {
        try {
          const value = JSON.parse(saved);
          setOrganizationId(value.organizationId);
          setToken(value.token);
        } catch {
          sessionStorage.removeItem("fairshare_synthetic_session");
        }
      }
      setLoading(false);
      return;
    }
    if (!supabase) {
      setLoading(false);
      return;
    }
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (active) {
        setToken(data.session?.access_token ?? null);
        setLoading(false);
      }
    });
    const { data } = supabase.auth.onAuthStateChange((_event, value) => {
      setToken(value?.access_token ?? null);
      if (!value) setSession(null);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);
  useEffect(() => {
    let active = true;
    if (!token || !organizationId) {
      setSession(null);
      return;
    }
    setLoading(true);
    api
      .session()
      .then((value) => {
        if (active) {
          setSession(value);
          setError(null);
        }
      })
      .catch((e) => {
        if (active) {
          setSession(null);
          setError(e.message);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, organizationId, api]);
  async function loginWithCredentials(
    email: string,
    password: string,
    org: string,
  ) {
    if (localDemo) {
      try {
        const response = await fetch("/__demo/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });
        if (!response.ok)
          return { success: false, error: "Invalid synthetic credentials." };
        const value = await response.json();
        const identity = await createBackendClient({
          token: () => value.token,
          organizationId: value.organizationId,
        }).session();
        sessionStorage.setItem(
          "fairshare_synthetic_session",
          JSON.stringify(value),
        );
        setOrganizationId(value.organizationId);
        setToken(value.token);
        setSession(identity);
        return { success: true };
      } catch {
        return { success: false, error: "Synthetic backend unavailable." };
      }
    }
    if (!supabase)
      return {
        success: false,
        error:
          "Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY before signing in.",
      };
    if (!/^[0-9a-f-]{36}$/i.test(org))
      return { success: false, error: "Enter your organization UUID." };
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error || !data.session)
        return { success: false, error: error?.message ?? "Sign in failed." };
      const client = createBackendClient({
        token: () => data.session!.access_token,
        organizationId: org,
        baseUrl: API_BASE_URL,
      });
      const identity = await client.session();
      localStorage.setItem("fairshare_organization", org);
      setOrganizationId(org);
      setToken(data.session.access_token);
      setSession(identity);
      setError(null);
      return { success: true };
    } catch (e) {
      return {
        success: false,
        error: e instanceof Error ? e.message : "Sign in failed.",
      };
    }
  }
  const currentUser: UserProfile | null = session
    ? {
        id: session.actorId,
        username: session.displayName,
        name: session.displayName,
        email: "",
        role:
          session.role === "coordinator"
            ? "admin"
            : session.role === "operator"
              ? "hub_operator"
              : "reviewer",
        roleTitle: session.role,
        agency: session.organizationName,
        department: "Food allocation",
        badgeNumber: session.role,
        avatarColor: "bg-emerald-600",
        assignedFacilityId:
          session.role === "operator" ? session.centers[0]?.code : undefined,
      }
    : null;
  const logout = () => {
    setToken(null);
    setSession(null);
    setError(null);
    sessionStorage.removeItem("fairshare_synthetic_session");
    if (!localDemo) void supabase?.auth.signOut();
  };
  return (
    <Context.Provider
      value={{
        currentUser,
        isAuthenticated: !!session,
        session,
        api,
        organizationId,
        loading,
        error,
        loginWithCredentials,
        logout,
      }}
    >
      {children}
    </Context.Provider>
  );
};
export function useAuth() {
  const value = useContext(Context);
  if (!value) throw new Error("AuthProvider required");
  return value;
}
