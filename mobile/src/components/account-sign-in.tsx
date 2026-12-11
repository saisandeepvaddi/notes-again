import { useQueryClient } from "@tanstack/react-query";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import {
  canSignIn,
  SIGN_IN_NOTE,
  SIGN_INS,
  SignInStartSchema,
  SignInStatusSchema,
  waitForSignIn,
  type SignInService,
} from "@web/discussion/catalog";
import { api } from "@/api/client";
import { currentConnection } from "@/api/connection-store";
import { AppText } from "@/components/app-text";
import { Button } from "@/components/button";

export function AccountSignIn({ disabled }: { disabled?: boolean }) {
  const client = useQueryClient();
  const [pending, setPending] = useState<SignInService | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const origin = currentConnection()?.serverUrl ?? "";
  const services = SIGN_INS.filter((item) => canSignIn(item.service, origin));

  const signIn = async (service: SignInService) => {
    setPending(service);
    setMessage(null);
    let closed = false;
    try {
      const started = await api(SignInStartSchema, `/ai/signin/${service}`, {
        method: "POST",
        body: { origin },
      });
      const check = () => api(SignInStatusSchema, `/ai/signin/attempts/${started.attempt}`);
      void WebBrowser.openBrowserAsync(started.url).finally(() => {
        closed = true;
      });
      let done = await waitForSignIn(check, () => closed);
      if (!done) done = (await check()).status === "done";
      if (!done) return;
      void WebBrowser.dismissBrowser();
      await client.invalidateQueries({ queryKey: ["ai-config"] });
      await client.invalidateQueries({ queryKey: ["ai-catalog"] });
      setMessage("Signed in.");
    } catch (failure) {
      void WebBrowser.dismissBrowser();
      setMessage(failure instanceof Error ? failure.message : "Sign-in did not finish.");
    } finally {
      setPending(null);
    }
  };

  if (!services.length) return null;
  return (
    <>
      {services.map((item) => (
        <Button
          key={item.service}
          variant="outline"
          disabled={disabled || !!pending}
          loading={pending === item.service}
          onPress={() => void signIn(item.service)}
        >
          {item.label}
        </Button>
      ))}
      <AppText variant="caption" tone="muted">
        {SIGN_IN_NOTE}
      </AppText>
      {message && <AppText tone="muted">{message}</AppText>}
    </>
  );
}
