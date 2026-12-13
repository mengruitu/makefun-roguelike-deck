import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const root = fileURLToPath(new URL('.', import.meta.url));
const configuredOutput = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const output = isAbsolute(configuredOutput) ? configuredOutput : resolve(root, configuredOutput);

mkdirSync(output, { recursive: true });
cpSync(join(root, 'game'), join(output, 'game'), { recursive: true });
cpSync(join(root, 'screenshots'), join(output, 'screenshots'), { recursive: true });

const dossier = buildDossier(output, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 409600 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000
});

const dossierPath = join(output, 'dossier.json');
mkdirSync(dirname(dossierPath), { recursive: true });
writeFileSync(dossierPath, dossier);
