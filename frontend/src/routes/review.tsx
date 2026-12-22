import { PageHeader } from "@/components/PageHeader";
import { ReviewContainer } from "@/notes/review/ReviewContainer";
import { ReviewProjectPicker } from "@/notes/review/ReviewProjectPicker";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const reviewSearchSchema = z.object({
  projectId: z.coerce.number().int().positive().optional().catch(undefined),
});

export const Route = createFileRoute("/review")({
  head: () => ({ meta: [{ title: "Review · Notes Again" }] }),
  validateSearch: reviewSearchSchema,
  component: Review,
});

function Review() {
  const { projectId } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <div>
      <PageHeader
        title="Review"
        actions={
          <ReviewProjectPicker
            projectId={projectId}
            onChange={(next) => void navigate({ search: { projectId: next } })}
          />
        }
      />
      <ReviewContainer projectId={projectId ?? null} />
    </div>
  );
}
