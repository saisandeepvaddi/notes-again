import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { filenameFromDisposition, saveBlob } from "@/lib/saveFile";
import { useCreateApiToken } from "@/settings/api-tokens/useCreateApiToken";
import { getFetcher, getHeaders, getURL, postFetcher, putFetcher } from "@/utils/fetchers";
import { CheckIcon, CopyIcon, DownloadSimpleIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";

const REPO = "saisandeepvaddi/notes-again";

const SkillsSchema = z.array(
  z.object({ name: z.string(), description: z.string(), files: z.array(z.string()) }),
);

const AccessSchema = z.object({
  enabled: z.boolean(),
  folder: z.string(),
  inbox: z.string(),
  library: z.string(),
  config: z.string(),
  skills_folder: z.string(),
  skills_installed: z.boolean(),
});

const SHORT: Record<string, string> = {
  "notes-again": "Search, read, create and edit notes, projects and tags.",
  "notes-again-research": "Research a topic and save it as linked, sourced notes.",
  "notes-again-decks":
    "Ask what you want, build the review deck, then quiz you and record ratings.",
  "notes-again-server": "Set up, secure, update and back up a server that syncs your devices.",
};

function defaultAddress() {
  const { protocol, origin } = window.location;
  return protocol === "http:" || protocol === "https:" ? origin : "http://127.0.0.1:47821";
}

async function downloadSkills() {
  const response = await fetch(`${getURL()}/ai/skills/download`, {
    headers: await getHeaders(),
    credentials: "include",
  });
  if (!response.ok) throw new Error(`Download failed with ${response.status}`);
  saveBlob(
    await response.blob(),
    filenameFromDisposition(response.headers.get("Content-Disposition")) ??
      "notes-again-skills.zip",
  );
}

function CopyLine({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-start gap-2 rounded-lg border p-2">
      <pre className="min-w-0 flex-1 overflow-x-auto text-xs" aria-label={label}>
        {text}
      </pre>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={`Copy ${label}`}
        onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true))}
      >
        {copied ? <CheckIcon /> : <CopyIcon />}
      </Button>
    </div>
  );
}

function useDesktopAccess() {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["agent-access"],
    retry: false,
    queryFn: async () => AccessSchema.parse(await getFetcher("/desktop/agent")()),
  });
  const set = useMutation({
    mutationFn: async (enabled: boolean) =>
      AccessSchema.parse(await putFetcher("/desktop/agent")(JSON.stringify({ enabled }))),
    onSuccess: (data) => {
      client.setQueryData(["agent-access"], data);
      void client.invalidateQueries({ queryKey: ["api-tokens"] });
    },
  });
  const install = useMutation({
    mutationFn: async () => AccessSchema.parse(await postFetcher("/desktop/agent/skills")()),
    onSuccess: (data) => client.setQueryData(["agent-access"], data),
  });
  return { query, set, install };
}

function DesktopConnect() {
  const { query, set, install } = useDesktopAccess();
  const access = query.data;
  if (!access) return null;
  const error = set.error ?? install.error;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-xs font-medium">1. Connect your agent</h3>
      <label className="flex items-center justify-between gap-4 rounded-lg border p-3">
        <span>
          <span className="block text-sm font-medium">Let my AI agents use Notes Again</span>
          <span className="block text-xs text-muted-foreground">
            Gives agents on this computer a token that can read, create and edit but never delete,
            and shares two folders. Turn it off to revoke the token.
          </span>
        </span>
        <Switch
          checked={access.enabled}
          disabled={set.isPending}
          aria-label="Let my AI agents use Notes Again"
          onCheckedChange={(next) => set.mutate(next)}
        />
      </label>
      {access.enabled && (
        <dl className="flex flex-col gap-1 text-xs text-muted-foreground">
          <div>
            <dt className="inline font-medium text-foreground">Inbox: </dt>
            <dd className="inline">
              <code>{access.inbox}</code> (an agent saves a .md file here and it becomes a note)
            </dd>
          </div>
          <div>
            <dt className="inline font-medium text-foreground">Library: </dt>
            <dd className="inline">
              <code>{access.library}</code> (read-only copy of your notes)
            </dd>
          </div>
          <div>
            <dt className="inline font-medium text-foreground">Connection file: </dt>
            <dd className="inline">
              <code>{access.config}</code>
            </dd>
          </div>
        </dl>
      )}
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={install.isPending}
          onClick={() => install.mutate()}
        >
          {access.skills_installed ? "Reinstall for Claude Code" : "Install for Claude Code"}
        </Button>
        {access.skills_installed && (
          <span role="status" className="text-xs text-muted-foreground">
            Installed in <code>{access.skills_folder}</code>
          </span>
        )}
      </div>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error.message}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}

function ServerConnect() {
  const create = useCreateApiToken();
  const [address, setAddress] = useState(defaultAddress);
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const url = address.trim().replace(/\/+$/, "");
  const snippet = token
    ? `mkdir -p ~/.config/notes-again && cat > ~/.config/notes-again/agent.json <<'EOF'\n{"url":"${url}","token":"${token}"}\nEOF`
    : "";
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-xs font-medium">1. Connect your agent</h3>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        Address the agent will use
        <Input
          value={address}
          onChange={(event) => setAddress(event.target.value)}
          aria-label="Address the agent will use"
        />
      </label>
      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={create.isPending}
          onClick={() => {
            setError(null);
            create
              .mutateAsync({ name: "AI agent", expiresInDays: 365, scope: "agent" })
              .then((created) => setToken(created.token))
              .catch((e: unknown) => setError(e instanceof Error ? e.message : "Failed."));
          }}
        >
          Create agent token
        </Button>
      </div>
      {token && (
        <>
          <p className="text-xs text-muted-foreground">
            Shown once. Run this on the computer where your agent runs. Revoke the token under
            Settings, API tokens when you are done.
          </p>
          <CopyLine text={snippet} label="connection command" />
        </>
      )}
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}

export function AgentSkills() {
  const skills = useQuery({
    queryKey: ["ai-skills"],
    queryFn: async () => SkillsSchema.parse(await getFetcher("/ai/skills")()),
  });
  const desktop = useQuery({
    queryKey: ["agent-access"],
    retry: false,
    queryFn: async () => AccessSchema.parse(await getFetcher("/desktop/agent")()),
  });
  const [error, setError] = useState<string | null>(null);

  return (
    <section className="flex max-w-lg flex-col gap-4" aria-labelledby="agent-skills-title">
      <div className="flex flex-col gap-1">
        <h2 id="agent-skills-title" className="text-sm font-medium">
          Agent skills
        </h2>
        <p className="text-xs text-muted-foreground">
          Skills teach the agent you already use (Claude Code and others that read SKILL.md folders)
          how to work with your notes: find and write notes, research a topic, build review decks,
          quiz you and run a sync server.
        </p>
      </div>
      <ul className="flex flex-col gap-2">
        {(skills.data ?? []).map((skill) => (
          <li key={skill.name} className="rounded-lg border p-3">
            <code className="text-xs font-medium">{skill.name}</code>
            <p className="text-xs text-muted-foreground">
              {SHORT[skill.name] ?? skill.description}
            </p>
          </li>
        ))}
      </ul>
      {desktop.data ? <DesktopConnect /> : <ServerConnect />}
      <div className="flex flex-col gap-2">
        <h3 className="text-xs font-medium">
          {desktop.data ? "2. Get the skills (any one of these)" : "2. Install the skills"}
        </h3>
        <p className="text-xs text-muted-foreground">Any agent that reads skills from GitHub:</p>
        <CopyLine text={`npx skills add ${REPO}`} label="npx command" />
        <p className="text-xs text-muted-foreground">Claude Code plugin, inside Claude Code:</p>
        <CopyLine
          text={`/plugin marketplace add ${REPO}\n/plugin install notes-again@notes-again`}
          label="Claude Code commands"
        />
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              void downloadSkills().catch((e: unknown) =>
                setError(e instanceof Error ? e.message : "Download failed."),
              )
            }
          >
            <DownloadSimpleIcon /> Download skills (.zip)
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          The ZIP matches this app's version; unzip it into <code>~/.claude/skills/</code>, or
          upload it where your agent accepts skills.
        </p>
      </div>
      <p className="text-xs text-muted-foreground">
        Then ask your agent, for example, "research CRDTs and save it to Notes Again" or "make a
        deck from my Raft notes and quiz me".
      </p>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </section>
  );
}
