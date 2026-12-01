import { NotFoundPage } from "@/components/NotFoundPage";
import { fileTarget } from "@/workspace/layout";
import { Workspace } from "@/workspace/Workspace";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

export const Route = createFileRoute("/file")({
  head: () => ({ meta: [{ title: "File · Notes Again" }] }),
  validateSearch: z.object({ path: z.string().min(1).max(4096).catch("") }),
  component: FilePage,
});

function FilePage() {
  const { path } = Route.useSearch();
  if (!path) return <NotFoundPage title="File not found" detail="That file link isn't valid." />;
  return <Workspace routeTarget={fileTarget(path)} />;
}
