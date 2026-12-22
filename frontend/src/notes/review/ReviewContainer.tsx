import { ReviewSkeleton } from "@/components/PageSkeletons";
import { ClientOnly } from "@tanstack/react-router";
import { Suspense } from "react";
import { ReviewSession } from "./ReviewSession";

export function ReviewContainer({ projectId }: { projectId: number | null }) {
  return (
    <div className="py-2 w-full h-full">
      <Suspense fallback={<ReviewSkeleton />}>
        <ClientOnly>
          <ReviewSession key={projectId} projectId={projectId} />
        </ClientOnly>
      </Suspense>
    </div>
  );
}
