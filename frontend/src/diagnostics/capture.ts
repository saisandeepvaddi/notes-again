import { recordError } from "./log";

let installed = false;

export function installErrorCapture() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("error", (event) =>
    recordError("uncaught", event.error ?? event.message),
  );
  window.addEventListener("unhandledrejection", (event) => recordError("promise", event.reason));
}
