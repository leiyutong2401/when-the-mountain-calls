// Entry point for "When the Mountain Calls", our ASCII roguelike.
//
// The game itself is plain static files under game/ (open game/index.html
// in a desktop browser, no network needed). This script is only the
// hand-in step: it copies game/ and screenshots/ into the output
// directory and writes dossier.json there using the vendored make.fun
// library, which is what the judge reads.
//
// Local run:  MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier, DossierError } from "./vendor/makefun-game.ts";
import type { DossierCaps } from "./vendor/makefun-game.ts";

const rootDir = fileURLToPath(new URL(".", import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

// Size limits the scorer enforces; we pass them through so a local run
// fails the same way the grader would.
const limits: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyIntoOutput(folder: string): void {
  const from = join(rootDir, folder);
  const to = join(outputDir, folder);
  mkdirSync(to, { recursive: true });
  if (existsSync(from)) {
    cpSync(from, to, { recursive: true });
  }
}

mkdirSync(outputDir, { recursive: true });
copyIntoOutput("game");
copyIntoOutput("screenshots");

try {
  const dossier = buildDossier(outputDir, limits);
  writeFileSync(join(outputDir, "dossier.json"), dossier);
  console.log("dossier.json written to " + outputDir);
} catch (err) {
  if (err instanceof DossierError) {
    console.error("Entry refused: " + err.message);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
