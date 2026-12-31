import { create } from "zustand";
import { api, setAccessToken } from "../lib/api";

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  platformRole: "DEVELOPER" | "TEAM_LEAD" | "ADMIN";
}

interface AuthState {
  user: AuthUser | null;
  status: "loading" | "signedIn" | "signedOut";
  bootstrap: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, displayName: string) => Promise<boolean>;
  updateDisplayName: (displayName: string) => Promise<void>;
  signOut: () => Promise<void>;
}

interface SessionResponse { data: { user: AuthUser; accessToken: string | null; requiresEmailVerification?: boolean } }

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  status: "loading",
  bootstrap: async () => {
    try {
      const refreshed = await api.post<{ data: { accessToken: string } }>("/auth/refresh");
      setAccessToken(refreshed.data.data.accessToken);
      const current = await api.get<{ data: { user: AuthUser } }>("/auth/me");
      set({ user: current.data.data.user, status: "signedIn" });
    } catch {
      setAccessToken(null);
      set({ user: null, status: "signedOut" });
    }
  },
  signIn: async (email, password) => {
    const response = await api.post<SessionResponse>("/auth/login", { email, password });
    setAccessToken(response.data.data.accessToken);
    set({ user: response.data.data.user, status: "signedIn" });
  },
  register: async (email, password, displayName) => {
    const response = await api.post<SessionResponse>("/auth/register", { email, password, displayName });
    if (response.data.data.requiresEmailVerification || !response.data.data.accessToken) {
      setAccessToken(null);
      set({ user: null, status: "signedOut" });
      return true;
    }
    setAccessToken(response.data.data.accessToken);
    set({ user: response.data.data.user, status: "signedIn" });
    return false;
  },
  updateDisplayName: async (displayName) => {
    const response = await api.patch<{ data: { user: AuthUser } }>("/users/me", { displayName });
    set({ user: response.data.data.user });
  },
  signOut: async () => {
    try { await api.post("/auth/logout"); } finally {
      setAccessToken(null);
      set({ user: null, status: "signedOut" });
    }
  },
}));
