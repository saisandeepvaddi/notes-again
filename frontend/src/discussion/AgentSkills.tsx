import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCreateApiToken } from "@/settings/api-tokens/useCreateApiToken";
import { filenameFromDisposition, saveBlob } from "@/lib/saveFile";
import { getFetcher, getHeaders, getURL } from "@/utils/fetchers";
import { CheckIcon, CopyIcon, DownloadSimpleIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";

const SkillsSchema = z.array(
  z.object({ name: z.string(), description: z.string(), files: z.array(z.string()) }),
);

const SHORT: Record<string, string> = {
  "notes-again": "Search, read, create and edit notes, projects and tags.",
  "notes-again-research": "Research a topic and save it as linked, sourced notes.",
  "notes-again-decks": "Build review decks from material, quiz you and record ratings.",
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

export function AgentSkills() {
  const skills = useQuery({
    queryKey: ["ai-skills"],
    queryFn: async () => SkillsSchema.parse(await getFetcher("/ai/skills")()),
  });
  const create = useCreateApiToken();
  const [address, setAddress] = useState(defaultAddress);
  const [token, setToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const snippet = token
    ? `export NOTES_AGENT_URL=${address.trim().replace(/\/+$/, "")}\nexport NOTES_AGENT_TOKEN=${token}`
    : "";

  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That did not work.");
    }
  };

  return (
    <section className="flex max-w-lg flex-col gap-4" aria-labelledby="agent-skills-title">
      <div className="flex flex-col gap-1">
        <h2 id="agent-skills-title" className="text-sm font-medium">
          Agent skills
        </h2>
        <p className="text-xs text-muted-foreground">
          Skills teach the agent you already use (Claude Code and others that read SKILL.md folders)
          how to work with your notes: find and write notes, research a topic, build review decks
          and quiz you. The agent gets a token that can read, create and edit, but never delete.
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
      <div className="flex flex-col gap-2">
        <h3 className="text-xs font-medium">1. Install the skills</h3>
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void run(downloadSkills)}
          >
            <DownloadSimpleIcon /> Download skills (.zip)
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Unzip into your agent's skills folder, for Claude Code <code>~/.claude/skills/</code> (or{" "}
          <code>.claude/skills/</code> in one project).
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <h3 className="text-xs font-medium">2. Give the agent access</h3>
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
            onClick={() =>
              void run(async () => {
                const created = await create.mutateAsync({
                  name: "AI agent",
                  expiresInDays: 365,
                  scope: "agent",
                });
                setToken(created.token);
                setCopied(false);
              })
            }
          >
            Create agent token
          </Button>
        </div>
        {token && (
          <div className="flex flex-col gap-2 rounded-lg border p-3">
            <p className="text-xs text-muted-foreground">
              Shown once. Set these where your agent runs, and revoke the token under Settings, API
              tokens when you are done.
            </p>
            <pre className="overflow-x-auto rounded bg-muted p-2 text-xs" data-testid="agent-env">
              {snippet}
            </pre>
            <div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  void navigator.clipboard.writeText(snippet).then(() => setCopied(true))
                }
              >
                {copied ? <CheckIcon /> : <CopyIcon />} {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </div>
        )}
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
