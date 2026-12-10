import { useState } from "react";
import { View } from "react-native";
import { useCreateProject } from "@/api/library";
import { Button } from "@/components/button";
import { InlineError } from "@/components/screen-state";
import { TextField } from "@/components/text-field";
import { errorText } from "@/utils/groups";

export function NewProject() {
  const createProject = useCreateProject();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const add = async () => {
    if (!name.trim()) return;
    setError(null);
    try {
      await createProject.mutateAsync(name.trim());
      setName("");
    } catch (failure) {
      setError(errorText(failure));
    }
  };

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
        <View style={{ flex: 1 }}>
          <TextField
            placeholder="New project"
            value={name}
            onChangeText={setName}
            returnKeyType="done"
            submitBehavior="submit"
            onSubmitEditing={() => void add()}
          />
        </View>
        <Button
          variant="secondary"
          onPress={() => void add()}
          disabled={!name.trim()}
          loading={createProject.isPending}
        >
          Add
        </Button>
      </View>
      {error ? <InlineError message={error} /> : null}
    </View>
  );
}
