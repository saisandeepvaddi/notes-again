import { useEffect, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AgentSkills } from "./AgentSkills";
import {
  AI_PROVIDERS,
  choiceOf,
  useAiConfig,
  useForgetAiConfig,
  useRemoveAiData,
  useSaveAiConfig,
  useSetAiEnabled,
  useTestAiConfig,
  type AiConfigInput,
} from "./aiConfig";

const EMPTY: AiConfigInput = { choice: "openai", model: "gpt-4.1-mini", baseUrl: "", apiKey: "" };

export function DiscussionSettings() {
  const stored = useAiConfig();
  const save = useSaveAiConfig();
  const forget = useForgetAiConfig();
  const test = useTestAiConfig();
  const setEnabled = useSetAiEnabled();
  const removeData = useRemoveAiData();
  const [config, setConfig] = useState<AiConfigInput>(EMPTY);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const view = stored.data;
  useEffect(() => {
    if (view?.configured)
      setConfig({
        choice: choiceOf(view),
        model: view.model ?? "",
        baseUrl: view.base_url ?? "",
        apiKey: "",
      });
  }, [view]);
  const busy =
    save.isPending ||
    forget.isPending ||
    test.isPending ||
    setEnabled.isPending ||
    removeData.isPending;
  const compatible = config.choice === "compatible";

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
    <section className="flex max-w-lg flex-col gap-5" aria-labelledby="discuss-settings-title">
      <div className="flex flex-col gap-1">
        <h2 id="discuss-settings-title" className="text-sm font-medium">
          AI assistant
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
              void run(() => save.mutateAsync(config), "Saved on this device.");
            }}
          >
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="ai-provider">Provider</FieldLabel>
                <Select
                  value={config.choice}
                  onValueChange={(value) => {
                    const provider = AI_PROVIDERS.find((item) => item.value === value);
                    if (provider)
                      setConfig({
                        choice: provider.value,
                        model: provider.model,
                        baseUrl: provider.value === "compatible" ? "http://localhost:11434/v1" : "",
                        apiKey: "",
                      });
                  }}
                  disabled={busy}
                >
                  <SelectTrigger id="ai-provider">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {AI_PROVIDERS.map((provider) => (
                        <SelectItem key={provider.value} value={provider.value}>
                          {provider.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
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
                    (http://localhost:11434/v1), LM Studio or OpenRouter. https, or http on this
                    computer or a private network.
                  </FieldDescription>
                </Field>
              )}
              <Field>
                <FieldLabel htmlFor="ai-model">Model ID</FieldLabel>
                <Input
                  id="ai-model"
                  value={config.model}
                  maxLength={120}
                  disabled={busy}
                  onChange={(event) => setConfig({ ...config, model: event.target.value })}
                  autoComplete="off"
                />
                <FieldDescription>Each response is capped at 1,200 output tokens.</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="ai-key">
                  API key{compatible ? " (optional for local models)" : ""}
                </FieldLabel>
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
