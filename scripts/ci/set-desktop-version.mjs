import { readFileSync, writeFileSync } from "node:fs";

const given = process.argv[2];
const version = given?.replace(/-.*$/, "");
if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(given ?? "")) {
  console.error(`Not a version: ${given}`);
  process.exit(1);
}

const confPath = "desktop/src-tauri/tauri.conf.json";
const conf = JSON.parse(readFileSync(confPath, "utf8"));
conf.version = version;
writeFileSync(confPath, `${JSON.stringify(conf, null, 2)}\n`);

const cargoPath = "desktop/src-tauri/Cargo.toml";
const cargo = readFileSync(cargoPath, "utf8").replace(/^version = ".*"$/m, `version = "${version}"`);
writeFileSync(cargoPath, cargo);

console.log(`Desktop version set to ${version}`);
