import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// I 19 file del manuale (stesso elenco del manifesto in build-manual.mjs)
const FILES = [
  "manual/Vol 0 - Introduzione/V0 - Le regole base a colpo d'occhio.md",
  "manual/Vol 1 - Regole Player Core/P1 - Regole Base.md",
  "manual/Vol 1 - Regole Player Core/P2 - La Campagna Gestionale.md",
  "manual/Vol 1 - Regole Player Core/P3 - Evoluzione del Personaggio.md",
  "manual/Vol 1 - Regole Player Core/P4 - Glossario.md",
  "manual/Vol 1_1 - Esempi/eP1 - Regole Base.md",
  "manual/Vol 1_1 - Esempi/eP2 - La Campagna Gestionale.md",
  "manual/Vol 1_1 - Esempi/eP3 - Evoluzione del Personaggio.md",
  "manual/Vol 2 - Regole DM Core/D1 - Il Sistema di Eventi.md",
  "manual/Vol 2 - Regole DM Core/D2 - Il Sistema di Tier.md",
  "manual/Vol 2 - Regole DM Core/D3 - Consigli per il Narratore.md",
  "manual/Vol 2_2 - Esempi/eD1 - Il Sistema di Eventi.md",
  "manual/Vol 2_2 - Esempi/eD2 - Il Sistema di Tier.md",
  "manual/Vol 2_2 - Esempi/eD3 - Consigli per il Narratore.md",
  "manual/Vol 2_2 - Esempi/eI1 - Idee per la Campagna.md",
  "manual/Vol 3 - Adventure Path/AP - Shimanami - Un'Avventura nel Giappone Feudale.md",
  "manual/Vol 3 - Adventure Path/eP - Esempi Personaggi.md",
  "manual/Vol 4 - DLC/Adattare New Beginning per Altri Giochi.md",
  "manual/Vol 4 - DLC/DLC PvP.md",
  "manual/Vol 4 - DLC/_elenco-dlc.md",
];

function gitLastDate(rel) {
  try {
    const out = execFileSync(
      'git',
      ['log', '-1', '--format=%ad', '--date=short', '--follow', '--', rel],
      { cwd: ROOT, encoding: 'utf8' }
    );
    const d = out.trim();
    return d || null;
  } catch (e) {
    console.error(`  git error per ${rel}: ${e.message}`);
    return null;
  }
}

function update(rel) {
  const full = path.join(ROOT, rel);
  const content = fs.readFileSync(full, 'utf8');
  const date = gitLastDate(rel);
  if (!date) {
    console.log(`SKIP  (nessun commit)  ${rel}`);
    return;
  }

  const old = (content.match(/^date:\s*(.*)$/m) || [])[1] || '<manca>';
  const hasFrontmatter = /^---\r?\n/.test(content);

  let out;
  if (/^date:/m.test(content)) {
    out = content.replace(/^date:.*$/m, `date: ${date}`);
  } else if (hasFrontmatter) {
    out = content.replace(/^---\r?\n/, `---\ndate: ${date}\n`);
  } else {
    out = `---\ndate: ${date}\n---\n\n${content}`;
  }

  if (out !== content) {
    fs.writeFileSync(full, out, 'utf8');
    console.log(`UPD  ${date}  (era: ${old})  ${rel}`);
  } else {
    console.log(`NC   ${date}  (invariato)  ${rel}`);
  }
}

console.log(`Root: ${ROOT}`);
for (const rel of FILES) update(rel);
