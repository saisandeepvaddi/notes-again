import { Host, Switch } from "@expo/ui";
import { useState } from "react";
import { Linking } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import {
  CHATGPT,
  CUSTOM,
  EMPTY_INPUT,
  inputFor,
  modelOptions,
  providerOptions,
  switchProvider,
  type AiConfigView,
} from "@web/discussion/catalog";
import {
  useAiCatalog,
  useAiConfig,
  useForgetAiConfig,
  useSaveAiConfig,
  useSetAiEnabled,
  useTestAiConfig,
} from "@/api/ai";
import { AccountSignIn } from "@/components/account-sign-in";
import { AppText } from "@/components/app-text";
import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { ErrorState, InlineError, LoadingState } from "@/components/screen-state";
import { SearchPicker } from "@/components/search-picker";
import { SettingRow } from "@/components/setting-row";
import { TextField } from "@/components/text-field";
import { useTheme } from "@/hooks/use-theme";
import { space } from "@/theme";

export function AiSettingsScreen() {
  const config = useAiConfig();
  if (!config.data)
    return config.error ? (
      <ErrorState error={config.error} onRetry={() => void config.refetch()} />
    ) : (
      <LoadingState />
    );
  return <AiSettingsForm view={config.data} />;
}

function AiSettingsForm({ view }: { view: AiConfigView }) {
  const { colors, scheme } = useTheme();
  const [config, setConfig] = useState(() => (view.configured ? inputFor(view) : EMPTY_INPUT));
  const [shown, setShown] = useState(view);
  if (shown !== view) {
    setShown(view);
    if (view.configured) setConfig(inputFor(view));
  }
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const setEnabled = useSetAiEnabled();
  const save = useSaveAiConfig();
  const forget = useForgetAiConfig();
  const test = useTestAiConfig();
  const catalog = useAiCatalog(view.enabled);
  const provider = catalog.data?.providers.find((item) => item.id === config.choice);
  const custom = config.choice === CUSTOM;
  const account = config.choice === CHATGPT;
  const busy = setEnabled.isPending || save.isPending || forget.isPending || test.isPending;

  const run = async (action: () => Promise<unknown>, done: string) => {
    setError(null);
    setMessage(null);
    try {
      await action();
      setMessage(done);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "That did not work. Check the settings and retry.",
      );
    }
  };

  return (
    <KeyboardAwareScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: space.gutter, gap: 16, paddingBottom: 40 }}
    >
      <Card>
        <SettingRow
          label="Use AI features"
          description="Off means this phone refuses all AI requests"
        >
          <Host matchContents colorScheme={scheme}>
            <Switch
              value={view.enabled}
              disabled={busy}
              onValueChange={(next) =>
                void run(() => setEnabled.mutateAsync(next), next ? "AI is on." : "AI is off.")
              }
            />
          </Host>
        </SettingRow>
      </Card>
      {view.enabled && (
        <AccountSignIn choice={config.choice} disabled={busy} />
      )}
      {view.enabled && (
        <Card>
          <SearchPicker
            label="Provider"
            value={config.choice}
            options={providerOptions(catalog.data)}
            onChange={(choice) => setConfig(switchProvider(choice))}
            placeholder="Choose a provider"
            disabled={busy}
          />
          {custom ? (
            <>
              <TextField
                label="Server address"
                accessibilityLabel="Server address"
                value={config.baseUrl}
                onChangeText={(baseUrl) => setConfig({ ...config, baseUrl })}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                editable={!busy}
              />
              <TextField
                label="Model"
                accessibilityLabel="Model"
                value={config.model}
                onChangeText={(model) => setConfig({ ...config, model })}
                maxLength={120}
                autoCapitalize="none"
                autoCorrect={false}
                editable={!busy}
              />
            </>
          ) : (
            <SearchPicker
              label="Model"
              value={config.model}
              options={modelOptions(provider)}
              onChange={(model) => setConfig({ ...config, model })}
              placeholder="Choose a model"
              allowCustom
              disabled={busy}
            />
          )}
          {account ? (
            <AppText variant="caption" tone="muted">
              {view.signed_out
                ? "The sign-in ended. Continue with ChatGPT again."
                : `Signed in with ChatGPT${view.account ? ` as ${view.account}` : ""}. Remove signs out.`}
            </AppText>
          ) : (
            <TextField
              label={custom ? "API key (optional for local models)" : "API key"}
              accessibilityLabel="API key"
              value={config.apiKey}
              onChangeText={(apiKey) => setConfig({ ...config, apiKey })}
              placeholder={view.has_key ? "Saved — leave blank to keep it" : ""}
              hint="Stored encrypted on this phone. Never synced or exported."
              maxLength={512}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="off"
              editable={!busy}
            />
          )}
          {provider?.doc ? (
            <Button variant="ghost" onPress={() => void Linking.openURL(provider.doc!)}>
              {`${provider.name} documentation`}
            </Button>
          ) : null}
          <Button
            onPress={() =>
              void run(
                () => save.mutateAsync({ ...config, provider }),
                "Saved on this device.",
              )
            }
            loading={save.isPending}
          >
            Save
          </Button>
          <Button
            variant="outline"
            disabled={busy || !view.configured}
            loading={test.isPending}
            onPress={() =>
              void run(
                () => test.mutateAsync(),
                "Connected. The provider accepted a test message.",
              )
            }
          >
            Test connection
          </Button>
          <Button
            variant="outline"
            disabled={busy || !view.configured}
            onPress={() =>
              void run(async () => {
                await forget.mutateAsync(undefined);
                setConfig(EMPTY_INPUT);
              }, "Settings and key removed.")
            }
          >
            Remove
          </Button>
        </Card>
      )}
      {error && <InlineError message={error} />}
      {message && (
        <AppText accessibilityRole="text" selectable tone="muted">
          {message}
        </AppText>
      )}
      <AppText variant="caption" tone="muted" selectable>
        Nothing is sent until you ask. The note, your question and the conversation go to the
        provider; it may charge and retain data under its own policies. The list of providers and
        models comes from models.dev.
      </AppText>
    </KeyboardAwareScrollView>
  );
}
