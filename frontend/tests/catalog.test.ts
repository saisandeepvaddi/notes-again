import { describe, expect, it } from "vitest";
import {
  choiceOf,
  configBody,
  inputFor,
  providerLabel,
  switchProvider,
  type CatalogProvider,
} from "../src/discussion/catalog";

const openrouter: CatalogProvider = {
  id: "openrouter",
  name: "OpenRouter",
  wire: "openai",
  base_url: "https://openrouter.ai/api/v1",
  doc: null,
  models: [],
};

describe("AI provider settings", () => {
  it("saves a listed provider with its own address and protocol", () => {
    const input = { ...switchProvider("openrouter"), model: " a/b ", apiKey: " " };
    expect(configBody(input, openrouter)).toEqual({
      provider: "openai",
      model: "a/b",
      base_url: "https://openrouter.ai/api/v1",
      api_key: null,
      source: "openrouter",
    });
  });

  it("needs a model, and the list for a listed provider", () => {
    expect(() => configBody(switchProvider("openrouter"), openrouter)).toThrow("Choose a model");
    expect(() => configBody({ ...switchProvider("groq"), model: "m" }, undefined)).toThrow(
      "not loaded",
    );
  });

  it("keeps the typed address of another server", () => {
    const input = { ...switchProvider("compatible"), model: "llama3" };
    expect(configBody(input, undefined).base_url).toBe("http://localhost:11434/v1");
  });

  it("reads settings saved before the list existed", () => {
    const view = { enabled: true, configured: true, provider: "anthropic" as const, model: "m" };
    expect(choiceOf(view)).toBe("anthropic");
    expect(choiceOf({ ...view, provider: "openai", base_url: "http://localhost:1/v1" })).toBe(
      "compatible",
    );
    expect(inputFor(view).apiKey).toBe("");
    expect(providerLabel({ ...view, base_url: "https://api.x.ai/v1" })).toBe("api.x.ai");
    expect(providerLabel(undefined)).toBe("your provider");
  });
});
