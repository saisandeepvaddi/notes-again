import { readFileSync, writeFileSync } from "node:fs";

const version = process.argv[2] ?? "";
const parts = /^(\d+\.\d+\.\d+)(?:-[0-9A-Za-z-]+\.(\d+))?$/.exec(version);
if (!parts) {
  console.error(`Not a version like 0.2.0 or 0.2.0-alpha.8: ${version}`);
  process.exit(1);
}
const [, base, prerelease] = parts;

const confPath = "desktop/src-tauri/tauri.conf.json";
const conf = JSON.parse(readFileSync(confPath, "utf8"));
conf.version = version;
if (prerelease) {
  conf.bundle.targets = ["app", "dmg", "nsis", "msi", "deb", "appimage"];
  const windows = conf.bundle.windows ?? {};
  conf.bundle.windows = { ...windows, wix: { ...windows.wix, version: `${base}.${prerelease}` } };
  conf.plugins.updater.endpoints = conf.plugins.updater.endpoints.map((endpoint) =>
    endpoint.replace("/releases/latest/download/", "/releases/download/desktop-alpha-updates/"),
  );
}
writeFileSync(confPath, `${JSON.stringify(conf, null, 2)}\n`);

const cargoPath = "desktop/src-tauri/Cargo.toml";
const cargo = readFileSync(cargoPath, "utf8").replace(/^version = ".*"$/m, `version = "${version}"`);
writeFileSync(cargoPath, cargo);

console.log(`Desktop version set to ${version}`);
