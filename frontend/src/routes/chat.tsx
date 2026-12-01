import { PageHeader } from "@/components/PageHeader";
import { ChatPage } from "@/chat/ChatPage";
import { useAiConfig } from "@/discussion/aiConfig";
import { createFileRoute, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/chat")({
  head: () => ({ meta: [{ title: "AI chat · Notes Again" }] }),
  component: Chat,
});

function Chat() {
  const ai = useAiConfig();
  if (ai.data && !ai.data.enabled)
    return <Navigate to="/settings" search={{ section: "discuss" }} />;
  if (!ai.data) return null;
  return (
    <div>
      <PageHeader title="AI chat" />
      <ChatPage />
    </div>
  );
}
