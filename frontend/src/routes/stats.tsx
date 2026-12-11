import { PageHeader } from "@/components/PageHeader";
import { StatsView } from "@/stats/StatsView";
import { ClientOnly, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/stats")({
  head: () => ({ meta: [{ title: "Statistics · Notes Again" }] }),
  component: Statistics,
});

function Statistics() {
  return (
    <div>
      <PageHeader title="Statistics" description="How your reviews are going" />
      <ClientOnly>
        <StatsView />
      </ClientOnly>
    </div>
  );
}
