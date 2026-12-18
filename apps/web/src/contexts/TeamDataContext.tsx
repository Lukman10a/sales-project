"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import type { ApiEnvelope } from "@/lib/api/types";
import {
  BackendTeamMember,
  toTeamMember,
} from "@/lib/adapters/team.adapter";
import { toTeamPermissions } from "@/lib/api/payloads";
import { toBackendRole } from "@/lib/api/access-compat";
import type { Permission, TeamMember, TeamRole, TeamStatus } from "@/types/teamTypes";

interface TeamInviteData {
  name: string;
  email: string;
  role: TeamRole;
  permissions: Permission[];
  department?: string;
}

/** The POST /staff/invites response. The member gets an emailed link (valid
 * 7 days) and chooses their own password; no password is ever returned. */
export interface InviteResult {
  id: string;
  email: string;
  name: string;
  role: TeamRole;
  status: TeamStatus;
  message: string;
  inviteExpiresAt: string;
}

export interface TeamUpdateData {
  role?: TeamRole;
  status?: TeamStatus;
  department?: string | null;
}

interface TeamDataContextType {
  teamMembers: TeamMember[];
  isLoading: boolean;
  isError: boolean;
  inviteMember: (member: TeamInviteData) => Promise<InviteResult>;
  updateMember: (id: string, updates: TeamUpdateData) => void;
  updatePermissions: (id: string, permissions: Permission[]) => void;
  removeMember: (id: string) => void;
}

const TeamDataContext = createContext<TeamDataContextType | undefined>(
  undefined,
);

export function TeamDataProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();

  const invalidate = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["team"] });
  }, [queryClient]);

  const teamQuery = useQuery({
    queryKey: ["team"],
    queryFn: () => api.get<ApiEnvelope<BackendTeamMember[]>>("/staff"),
  });

  const teamMembers = useMemo(
    () => (teamQuery.data?.data ?? []).map(toTeamMember),
    [teamQuery.data],
  );

  const inviteMutation = useMutation({
    mutationFn: (member: TeamInviteData) =>
      api.post<InviteResult>("/staff/invites", {
        email: member.email,
        name: member.name,
        role: toBackendRole(member.role),
        permissions: toTeamPermissions(member.permissions),
        ...(member.department ? { department: member.department } : {}),
      }),
    onSuccess: invalidate,
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, updates }: { id: string; updates: TeamUpdateData }) =>
      api.patch<BackendTeamMember>(`/staff/${id}`, {
        ...updates,
        ...(updates.role ? { role: toBackendRole(updates.role) } : {}),
      }),
    onSuccess: invalidate,
  });

  const updatePermissionsMutation = useMutation({
    mutationFn: ({ id, permissions }: { id: string; permissions: Permission[] }) =>
      api.patch<BackendTeamMember>(`/staff/${id}/permissions`, {
        permissions: toTeamPermissions(permissions),
      }),
    onSuccess: invalidate,
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) =>
      api.delete<{ message: string }>(`/staff/${id}`),
    onSuccess: invalidate,
  });

  const inviteMember = useCallback(
    (member: TeamInviteData) => inviteMutation.mutateAsync(member),
    [inviteMutation],
  );

  const updateMember = useCallback(
    (id: string, updates: TeamUpdateData) =>
      updateMutation.mutate({ id, updates }),
    [updateMutation],
  );

  const updatePermissions = useCallback(
    (id: string, permissions: Permission[]) =>
      updatePermissionsMutation.mutate({ id, permissions }),
    [updatePermissionsMutation],
  );

  const removeMember = useCallback(
    (id: string) => removeMutation.mutate(id),
    [removeMutation],
  );

  const value = useMemo(
    () => ({
      teamMembers,
      isLoading: teamQuery.isLoading,
      isError: teamQuery.isError,
      inviteMember,
      updateMember,
      updatePermissions,
      removeMember,
    }),
    [
      teamMembers,
      teamQuery.isLoading,
      teamQuery.isError,
      inviteMember,
      updateMember,
      updatePermissions,
      removeMember,
    ],
  );

  return (
    <TeamDataContext.Provider value={value}>
      {children}
    </TeamDataContext.Provider>
  );
}

export function useTeamData() {
  const context = useContext(TeamDataContext);
  if (context === undefined) {
    throw new Error("useTeamData must be used within a TeamDataProvider");
  }
  return context;
}
