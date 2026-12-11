import { useRouter } from "expo-router";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { useProjects } from "@/api/notes";
import { AppText } from "@/components/app-text";
import { Badge } from "@/components/badge";
import { Icon } from "@/components/icon";
import { NewProject } from "@/components/new-project";
import { ErrorState, LoadingState, MessageState } from "@/components/screen-state";
import { usePullRefresh } from "@/hooks/use-pull-refresh";
import { useTheme } from "@/hooks/use-theme";
import { radius, space } from "@/theme";
import { type Group, groupCounts } from "@/utils/groups";

function ProjectRow({ project }: { project: Group }) {
  const { colors } = useTheme();
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${project.name}, ${groupCounts(project)}`}
      onPress={() => router.push(`/project/${project.id}`)}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: 60,
        paddingHorizontal: 14,
        paddingVertical: 10,
        backgroundColor: pressed ? colors.pressed : colors.card,
        borderRadius: radius.lg,
        borderCurve: "continuous",
        borderWidth: 1,
        borderColor: colors.hairline,
      })}
    >
      <Icon ios="folder" android="folder" color={colors.mutedForeground} />
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="label" style={{ fontSize: 17, lineHeight: 22 }} numberOfLines={1}>
          {project.name}
        </AppText>
        <AppText variant="caption" tone="muted">
          {groupCounts(project)}
        </AppText>
      </View>
      {project.paused ? <Badge label="Paused" /> : null}
      <Icon ios="chevron.right" android="chevron_right" size={16} color={colors.mutedForeground} />
    </Pressable>
  );
}

export function ProjectsScreen() {
  const { colors } = useTheme();
  const query = useProjects();
  const pull = usePullRefresh(query.refetch);
  return (
    <FlatList<Group>
      data={query.data ?? []}
      keyExtractor={(project) => String(project.id)}
      renderItem={({ item }) => <ProjectRow project={item} />}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={{ padding: space.gutter, gap: 10, paddingBottom: 32 }}
      refreshControl={
        <RefreshControl
          refreshing={pull.refreshing}
          onRefresh={pull.onRefresh}
          tintColor={colors.primary}
          colors={[colors.primary]}
        />
      }
      ListHeaderComponent={<NewProject />}
      ListEmptyComponent={
        query.data ? (
          <MessageState
            title="No projects yet"
            message="Group related notes into a project to find them in one place."
          />
        ) : query.error ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : (
          <LoadingState />
        )
      }
    />
  );
}
