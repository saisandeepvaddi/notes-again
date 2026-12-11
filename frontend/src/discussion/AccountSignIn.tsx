import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { FieldSeparator } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { getFetcher, getURL, postFetcher } from "@/utils/fetchers";
import {
  canSignIn,
  formHeading,
  SIGN_IN_HEADING,
  SIGN_IN_NOTE,
  SIGN_INS,
  SignInStartSchema,
  SignInStatusSchema,
  waitForSignIn,
  type SignInService,
} from "./catalog";

export function AccountSignIn({ choice, disabled }: { choice: string; disabled?: boolean }) {
  const client = useQueryClient();
  const [pending, setPending] = useState<{ url: string } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const attempt = useRef(0);
  useEffect(
    () => () => {
      attempt.current += 1;
    },
    [],
  );
  const origin = new URL(getURL(), window.location.href).origin;
  const services = SIGN_INS.filter((item) => canSignIn(item.service, origin));

  const signIn = async (service: SignInService) => {
    const current = ++attempt.current;
    setMessage(null);
    try {
      const started = SignInStartSchema.parse(
        await postFetcher(`/ai/signin/${service}`)(JSON.stringify({ origin })),
      );
      setPending({ url: started.url });
      window.open(started.url, "_blank", "noopener");
      const done = await waitForSignIn(
        async () =>
          SignInStatusSchema.parse(await getFetcher(`/ai/signin/attempts/${started.attempt}`)()),
        () => attempt.current !== current,
      );
      if (!done) return;
      await client.invalidateQueries({ queryKey: ["ai-config"] });
      await client.invalidateQueries({ queryKey: ["ai-catalog"] });
      setMessage("Signed in.");
    } catch (failure) {
      if (attempt.current !== current) return;
      setMessage(failure instanceof Error ? failure.message : "Sign-in did not finish.");
    }
    if (attempt.current === current) setPending(null);
  };

  if (!services.length) return null;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{SIGN_IN_HEADING}</h3>
      <div className="flex flex-wrap gap-2">
        {services.map((item) => (
          <Button
            key={item.service}
            type="button"
            variant="outline"
            disabled={disabled || !!pending}
            onClick={() => void signIn(item.service)}
          >
            {item.label}
          </Button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{SIGN_IN_NOTE}</p>
      {pending && (
        <p className="flex flex-wrap items-center gap-2 text-xs">
          <Spinner /> Finish signing in in your browser.
          <a
            href={pending.url}
            target="_blank"
            rel="noreferrer"
            className="text-primary hover:underline"
          >
            Open the sign-in page
          </a>
          <button
            type="button"
            className="text-muted-foreground hover:underline"
            onClick={() => {
              attempt.current += 1;
              setPending(null);
            }}
          >
            Cancel
          </button>
        </p>
      )}
      {message && (
        <p role="status" className="text-xs text-muted-foreground">
          {message}
        </p>
      )}
      <FieldSeparator className="mt-3">{formHeading(choice)}</FieldSeparator>
    </div>
  );
}
