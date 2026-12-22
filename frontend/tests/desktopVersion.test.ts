import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../..");
const files = ["desktop/src-tauri/tauri.conf.json", "desktop/src-tauri/Cargo.toml"];

function release(version: string) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "notes-again-version-"));
  mkdirSync(path.join(dir, "desktop/src-tauri"), { recursive: true });
  for (const file of files) cpSync(path.join(root, file), path.join(dir, file));
  execFileSync("node", [path.join(root, "scripts/ci/set-desktop-version.mjs"), version], {
    cwd: dir,
    stdio: "pipe",
  });
  const conf = JSON.parse(readFileSync(path.join(dir, files[0]), "utf8"));
  return {
    version: conf.version,
    targets: conf.bundle.targets,
    msi: conf.bundle.windows?.wix?.version,
    endpoint: conf.plugins.updater.endpoints[0],
    cargo: /^version = "(.*)"$/m.exec(readFileSync(path.join(dir, files[1]), "utf8"))?.[1],
  };
}

describe("desktop release version", () => {
  it("keeps the alpha number and reads the alpha update list", () => {
    const alpha = release("0.2.0-alpha.8");
    expect(alpha).toMatchObject({
      version: "0.2.0-alpha.8",
      cargo: "0.2.0-alpha.8",
      msi: "0.2.0.8",
    });
    expect(alpha.targets).toEqual(expect.arrayContaining(["deb", "appimage", "msi", "dmg"]));
    expect(alpha.targets).not.toContain("rpm");
    expect(alpha.endpoint).toMatch(/releases\/download\/desktop-alpha-updates\/latest\.json$/);
  });

  it("keeps a final release on the latest list", () => {
    const final = release("0.2.0");
    expect(final).toMatchObject({
      version: "0.2.0",
      cargo: "0.2.0",
      msi: undefined,
      targets: "all",
    });
    expect(final.endpoint).toMatch(/releases\/latest\/download\/latest\.json$/);
  });

  it("refuses anything else", () => {
    expect(() => release("0.2.0-alpha")).toThrow();
  });
});
