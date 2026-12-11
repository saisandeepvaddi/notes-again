import { useEffect, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { AccountSignIn } from "./AccountSignIn";
import { AgentSkills } from "./AgentSkills";
import {
  useAiCatalog,
  useAiConfig,
  useForgetAiConfig,
  useRemoveAiData,
  useSaveAiConfig,
  useSetAiEnabled,
  useTestAiConfig,
} from "./aiConfig";
import {
  CHATGPT,
  CUSTOM,
  EMPTY_INPUT,
  inputFor,
  modelOptions,
  providerOptions,
  switchProvider,
  type AiConfigInput,
} from "./catalog";
import { SearchPicker } from "./SearchPicker";

export function DiscussionSettings() {
  const stored = useAiConfig();
  const save = useSaveAiConfig();
  const forget = useForgetAiConfig();
  const test = useTestAiConfig();
  const setEnabled = useSetAiEnabled();
  const removeData = useRemoveAiData();
  const [config, setConfig] = useState<AiConfigInput>(EMPTY_INPUT);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const view = stored.data;
  useEffect(() => {
    if (view?.configured) setConfig(inputFor(view));
  }, [view]);
  const busy =
    save.isPending ||
    forget.isPending ||
    test.isPending ||
    setEnabled.isPending ||
    removeData.isPending;
  const compatible = config.choice === CUSTOM;
  const account = config.choice === CHATGPT;
  const catalog = useAiCatalog(view?.enabled === true);
  const provider = catalog.data?.providers.find((item) => item.id === config.choice);

  const run = async (action: () => Promise<unknown>, done: string) => {
    setError(null);
    setMessage(null);
    try {
      await action();
      setMessage(done);
    } catch (e) {
      setError(e instanceof Error ? e.message : "That did not work. Check the settings and retry.");
    }
  };

  return (
    <section className="flex max-w-lg flex-col gap-5" aria-labelledby="ai-settings-title">
      <div className="flex flex-col gap-1">
        <h2 id="ai-settings-title" className="text-sm font-medium">
          AI settings
        </h2>
        <p className="text-xs text-muted-foreground">
          Chat about a note or your whole library with your own provider account, or a model running
          on your own machine.
        </p>
      </div>
      <label className="flex items-center justify-between gap-4 rounded-lg border p-3">
        <span>
          <span className="block text-sm font-medium">Use AI features</span>
          <span className="block text-xs text-muted-foreground">
            Off removes every AI button and screen, and this device refuses all AI requests. Your
            settings and chats are kept until you remove them.
          </span>
        </span>
        <Switch
          checked={view?.enabled === true}
          disabled={busy || !view}
          aria-label="Use AI features"
          onCheckedChange={(next) =>
            void run(() => setEnabled.mutateAsync(next), next ? "AI is on." : "AI is off.")
          }
        />
      </label>
      {view?.enabled !== true ? (
        <>
          {(view?.configured || error || message) && (
            <div className="flex flex-col gap-2">
              {view?.configured && (
                <div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void run(() => removeData.mutateAsync(), "Key and saved chats removed.")
                    }
                  >
                    Remove key and chats
                  </Button>
                </div>
              )}
              {error && (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}
              {message && (
                <p role="status" className="text-xs text-muted-foreground">
                  {message}
                </p>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void run(() => save.mutateAsync({ ...config, provider }), "Saved on this device.");
            }}
          >
            <FieldGroup>
              <AccountSignIn choice={config.choice} disabled={busy} />
              <Field>
                <FieldLabel htmlFor="ai-provider">Provider</FieldLabel>
                <SearchPicker
                  id="ai-provider"
                  value={config.choice}
                  options={providerOptions(catalog.data)}
                  onChange={(choice) => setConfig(switchProvider(choice))}
                  placeholder="Choose a provider"
                  search="Search providers…"
                  disabled={busy}
                />
                <FieldDescription>
                  {catalog.isError
                    ? "Could not load the provider list."
                    : "The list of providers and models comes from models.dev and refreshes daily."}
                </FieldDescription>
              </Field>
              {compatible && (
                <Field>
                  <FieldLabel htmlFor="ai-base-url">Server address</FieldLabel>
                  <Input
                    id="ai-base-url"
                    value={config.baseUrl}
                    disabled={busy}
                    onChange={(event) => setConfig({ ...config, baseUrl: event.target.value })}
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <FieldDescription>
                    Anything that speaks the OpenAI chat API, such as Ollama
                    (http://localhost:11434/v1), LM Studio or vLLM. https, or http on this computer
                    or a private network.
                  </FieldDescription>
                </Field>
              )}
              <Field>
                <FieldLabel htmlFor="ai-model">Model</FieldLabel>
                {compatible ? (
                  <Input
                    id="ai-model"
                    value={config.model}
                    maxLength={120}
                    disabled={busy}
                    onChange={(event) => setConfig({ ...config, model: event.target.value })}
                    autoComplete="off"
                  />
                ) : (
                  <SearchPicker
                    id="ai-model"
                    value={config.model}
                    options={modelOptions(provider)}
                    onChange={(model) => setConfig({ ...config, model })}
                    placeholder="Choose a model"
                    search="Search models or type an ID…"
                    allowCustom
                    disabled={busy}
                  />
                )}
              </Field>
              {account ? (
                <p className="text-xs text-muted-foreground">
                  {view?.signed_out
                    ? "The sign-in ended. Continue with ChatGPT again."
                    : `Signed in with ChatGPT${view?.account ? ` as ${view.account}` : ""}. Remove signs out.`}
                </p>
              ) : (
                <Field>
                  <FieldLabel htmlFor="ai-key">
                    API key{compatible ? " (optional for local models)" : ""}
                  </FieldLabel>
                  {provider?.doc && (
                    <a
                      href={provider.doc}
                      target="_blank"
                      rel="noreferrer"
                      className="w-fit text-xs text-primary hover:underline"
                    >
                      {provider.name} documentation
                    </a>
                  )}
                  <Input
                    id="ai-key"
                    type="password"
                    value={config.apiKey}
                    maxLength={512}
                    placeholder={view?.has_key ? "Saved — leave blank to keep it" : ""}
                    disabled={busy}
                    onChange={(event) => setConfig({ ...config, apiKey: event.target.value })}
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <FieldDescription>
                    Stored encrypted on the machine running Notes Again. It is never shown again,
                    synced, exported or written to notes or logs.
                  </FieldDescription>
                </Field>
              )}
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={busy}>
                  Save
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy || !view?.configured}
                  onClick={() =>
                    void run(
                      () => test.mutateAsync(),
                      "Connected. The provider accepted a test message.",
                    )
                  }
                >
                  Test connection
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy || !view?.configured}
                  onClick={() => void run(() => forget.mutateAsync(), "Settings and key removed.")}
                >
                  Remove
                </Button>
              </div>
            </FieldGroup>
          </form>
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {message && (
            <p role="status" className="text-xs text-muted-foreground">
              {message}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Nothing is sent until you ask. Only the note or retrieved passages, your question and
            recent conversation go to the provider; your provider may charge and retain data under
            its own policies. Library chats are kept on this device; a chat about one note is not
            saved unless you create a note from an answer.
          </p>
          <hr />
          <AgentSkills />
        </>
      )}
    </section>
  );
}
