import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import type { TeamUserPublic } from '../types/teamPortal';
import { teamApi } from '../lib/teamApi';

interface TeamAuthContextValue {
  token: string | null;
  teamUser: TeamUserPublic | null;
  isAuthenticated: boolean;
  establishSession: (token: string, user: TeamUserPublic) => void;
  updateCurrentUser: (user: TeamUserPublic) => void;
  refreshUser: () => Promise<void>;
  signOutTeam: () => Promise<void>;
}

// Team Admin bearer token is kept strictly in React memory (never localStorage/sessionStorage or Firebase Auth)
const TeamAuthContext = createContext<TeamAuthContextValue | null>(null);

export function TeamAuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [teamUser, setTeamUser] = useState<TeamUserPublic | null>(null);

  const establishSession = useCallback((nextToken: string, nextUser: TeamUserPublic) => {
    setToken(nextToken);
    setTeamUser(nextUser);
  }, []);

  const updateCurrentUser = useCallback((nextUser: TeamUserPublic) => {
    setTeamUser(nextUser);
  }, []);

  const refreshUser = useCallback(async () => {
    if (!token) return;
    try {
      const res = await teamApi.me(token);
      setTeamUser(res.user);
    } catch {
      setToken(null);
      setTeamUser(null);
    }
  }, [token]);

  const signOutTeam = useCallback(async () => {
    const activeToken = token;
    setToken(null);
    setTeamUser(null);
    if (activeToken) {
      try {
        await teamApi.logout(activeToken);
      } catch {
        // Ignore network errors during logout cleanup
      }
    }
  }, [token]);

  return (
    <TeamAuthContext.Provider
      value={{
        token,
        teamUser,
        isAuthenticated: Boolean(token && teamUser),
        establishSession,
        updateCurrentUser,
        refreshUser,
        signOutTeam,
      }}
    >
      {children}
    </TeamAuthContext.Provider>
  );
}

export function useTeamAuth(): TeamAuthContextValue {
  const ctx = useContext(TeamAuthContext);
  if (!ctx) {
    throw new Error('useTeamAuth must be used inside TeamAuthProvider.');
  }
  return ctx;
}
