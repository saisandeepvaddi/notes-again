import { useRouterState } from "@tanstack/react-router";

export function useNewNoteSearch(): { projectId: number | undefined } {
  const projectId = useRouterState({
    select: (state) =>
      state.location.pathname === "/notes"
        ? (state.location.search as { projectId?: number }).projectId
        : undefined,
  });
  return { projectId };
}
