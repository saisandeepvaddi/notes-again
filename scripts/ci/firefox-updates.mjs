import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const [file, version, link, xpi] = process.argv.slice(2);
const id = "notes-again-capture@saisandeepvaddi";
const previous = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")).addons[id].updates : [];
const entry = {
  version,
  update_link: link,
  update_hash: `sha256:${createHash("sha256").update(readFileSync(xpi)).digest("hex")}`,
  applications: { gecko: { strict_min_version: "140.0" } },
};
const updates = [...previous.filter((item) => item.version !== version), entry];
writeFileSync(file, `${JSON.stringify({ addons: { [id]: { updates } } }, null, 2)}\n`);
