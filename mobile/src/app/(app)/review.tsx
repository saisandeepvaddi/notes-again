import { useLocalSearchParams } from "expo-router";
import { ReviewScreen } from "@/screens/review";

export default function Review() {
  const { projectId } = useLocalSearchParams<{ projectId?: string }>();
  return <ReviewScreen projectId={projectId ? Number(projectId) : null} />;
}
