import { useQueryClient } from "@tanstack/react-query";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { View } from "react-native";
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
} from "@web/discussion/catalog";
import { api } from "@/api/client";
import { currentConnection } from "@/api/connection-store";
import { AppText } from "@/components/app-text";
import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { useTheme } from "@/hooks/use-theme";

export function AccountSignIn({ choice, disabled }: { choice: string; disabled?: boolean }) {
  const { colors } = useTheme();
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
  const line = <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />;
  return (
    <>
      <Card>
        <AppText variant="heading">{SIGN_IN_HEADING}</AppText>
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
      </Card>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        {line}
        <AppText variant="label" tone="muted">
          {formHeading(choice)}
        </AppText>
        {line}
      </View>
    </>
  );
}
