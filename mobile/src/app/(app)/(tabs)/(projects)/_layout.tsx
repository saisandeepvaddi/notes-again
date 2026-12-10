import { Stack } from "expo-router";
import { useStackOptions } from "@/hooks/use-stack-options";

export default function ProjectsLayout() {
  const options = useStackOptions();
  return (
    <Stack screenOptions={options}>
      <Stack.Screen
        name="projects"
        options={{ title: "Projects", headerLargeTitleEnabled: true }}
      />
      <Stack.Screen name="project/[id]" options={{ title: "", headerLargeTitleEnabled: true }} />
    </Stack>
  );
}
