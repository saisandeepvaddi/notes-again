import { diagnosticEntries, offlineReport, recordError } from "@web/diagnostics/log";
import Constants from "expo-constants";
import { Alert, Platform, Share } from "react-native";
import { z } from "zod";
import { api } from "@/api/client";

export function installErrorCapture() {
  const previous = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((error, isFatal) => {
    recordError(isFatal ? "fatal" : "uncaught", error);
    previous(error, isFatal);
  });
}

async function buildReport() {
  const app = `phone ${Constants.expoConfig?.version ?? ""}, ${Platform.OS} ${Platform.Version}`;
  try {
    const entries = diagnosticEntries().map(({ at, level, message }) => ({ at, level, message }));
    const data = await api(z.object({ report: z.string() }), "/diagnostics", {
      method: "POST",
      body: { app, entries },
    });
    return data.report;
  } catch {
    return offlineReport(app);
  }
}

export async function shareDiagnostics() {
  try {
    await Share.share({ message: await buildReport() });
  } catch (error) {
    Alert.alert(
      "Couldn’t share the diagnostics",
      error instanceof Error ? error.message : "Something went wrong",
    );
  }
}
