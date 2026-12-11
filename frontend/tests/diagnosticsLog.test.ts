import { beforeEach, describe, expect, it } from "vitest";
import {
  clearDiagnostics,
  diagnosticEntries,
  offlineReport,
  recordError,
  recordRequestFailure,
} from "../src/diagnostics/log";

describe("diagnostics log", () => {
  beforeEach(clearDiagnostics);

  it("keeps search text and long ids out of request lines", () => {
    recordRequestFailure("GET", "/notes/list?search=diary", 500);
    recordRequestFailure("GET", "/attachments/0123456789abcdef0123456789abcdef/file", "network");
    expect(diagnosticEntries().map((entry) => entry.message)).toEqual([
      "GET /notes/list -> 500",
      "GET /attachments/:id/file -> network",
    ]);
  });

  it("leaves error text out of the report made without a server", () => {
    recordError("uncaught", new TypeError("cannot read My diary"));
    const report = offlineReport("web");
    expect(report).toContain("uncaught: TypeError");
    expect(report).not.toContain("diary");
  });

  it("ignores cancelled work and stays bounded", () => {
    recordError("promise", new DOMException("stop", "AbortError"));
    expect(diagnosticEntries()).toHaveLength(0);
    for (let index = 0; index < 80; index += 1) recordRequestFailure("GET", `/n/${index}`, 500);
    expect(diagnosticEntries()).toHaveLength(50);
  });
});
