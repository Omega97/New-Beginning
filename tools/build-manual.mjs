import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// ---------------------------------------------------------------------------
// Manifesto del manuale: ordine dei volumi e dei capitoli.
// title => nome mostrato nel menu (senza estensione).
// ---------------------------------------------------------------------------
const MANIFEST = [
  {
    id: 'vol-intro',
    title: 'Vol 0 — Introduzione',
    chapters: [
      { file: "manual/Vol 0 - Introduzione/V0 - Le regole base a colpo d'occhio.md", title: "Le regole base a colpo d'occhio" },
    ],
  },
  {
    id: 'vol-1',
    title: 'Vol 1 — Regole Player Core',
    chapters: [
      { file: 'manual/Vol 1 - Regole Player Core/P1 - Regole Base.md', title: 'P1 — Regole Base' },
      { file: 'manual/Vol 1 - Regole Player Core/P2 - La Campagna Gestionale.md', title: 'P2 — La Campagna Gestionale' },
      { file: 'manual/Vol 1 - Regole Player Core/P3 - Evoluzione del Personaggio.md', title: 'P3 — Evoluzione del Personaggio' },
      { file: 'manual/Vol 1 - Regole Player Core/P4 - Glossario.md', title: 'P4 — Glossario' },
    ],
  },
  {
    id: 'vol-1-esempi',
    title: 'Vol 1.1 — Esempi (Player Core)',
    chapters: [
      { file: 'manual/Vol 1_1 - Esempi/eP1 - Regole Base.md', title: 'eP1 — Regole Base' },
      { file: 'manual/Vol 1_1 - Esempi/eP2 - La Campagna Gestionale.md', title: 'eP2 — La Campagna Gestionale' },
      { file: 'manual/Vol 1_1 - Esempi/eP3 - Evoluzione del Personaggio.md', title: 'eP3 — Evoluzione del Personaggio' },
    ],
  },
  {
    id: 'vol-2',
    title: 'Vol 2 — Regole DM Core',
    chapters: [
      { file: 'manual/Vol 2 - Regole DM Core/D1 - Il Sistema di Eventi.md', title: 'D1 — Il Sistema di Eventi' },
      { file: 'manual/Vol 2 - Regole DM Core/D2 - Il Sistema di Tier.md', title: 'D2 — Il Sistema di Tier' },
      { file: 'manual/Vol 2 - Regole DM Core/D3 - Consigli per il Narratore.md', title: 'D3 — Consigli per il Narratore' },
    ],
  },
  {
    id: 'vol-2-esempi',
    title: 'Vol 2.2 — Esempi (DM Core)',
    chapters: [
      { file: 'manual/Vol 2_2 - Esempi/eD1 - Il Sistema di Eventi.md', title: 'eD1 — Il Sistema di Eventi' },
      { file: 'manual/Vol 2_2 - Esempi/eD2 - Il Sistema di Tier.md', title: 'eD2 — Il Sistema di Tier' },
      { file: 'manual/Vol 2_2 - Esempi/eD3 - Consigli per il Narratore.md', title: 'eD3 — Consigli per il Narratore' },
      { file: 'manual/Vol 2_2 - Esempi/eI1 - Idee per la Campagna.md', title: 'eI1 — Idee per la Campagna' },
      { file: 'manual/Vol 2_2 - Esempi/eO - Esempi Oggetti.md', title: 'eO — Esempi Oggetti' },
      { file: 'manual/Vol 2_2 - Esempi/eP - Esempi Personaggi.md', title: 'eP — Esempi Personaggi' },
    ],
  },
  {
    id: 'vol-3',
    title: 'Vol 3 — Adventure Path',
    chapters: [
      { file: 'manual/Vol 3 - Adventure Path/AP - Shimanami - Un\'Avventura nel Giappone Feudale.md', title: 'Shimanami — Un\'Avventura nel Giappone Feudale' },
    ],
  },
  {
    id: 'vol-4',
    title: 'Vol 4 — DLC',
    chapters: [
      { file: 'manual/Vol 4 - DLC/_elenco-dlc.md', title: 'Indice DLC' },
      { file: 'manual/Vol 4 - DLC/Adattare New Beginning per Altri Giochi.md', title: 'Adattare New Beginning per Altri Giochi' },
      { file: 'manual/Vol 4 - DLC/DLC PvP.md', title: 'DLC PvP' },
    ],
  },
  {
    id: 'vol-ringraziamenti',
    title: 'Ringraziamenti',
    chapters: [
      { file: 'manual/Ringraziamenti.md', title: 'Ringraziamenti' },
    ],
  },
];

// ---------------------------------------------------------------------------
// Carica marked (vendored) in un contesto VM che emula un UMD browser-less.
// ---------------------------------------------------------------------------
function loadMarked() {
  const src = fs.readFileSync(path.join(ROOT, 'vendor', 'marked.min.js'), 'utf8');
  const module = { exports: {} };
  const sandbox = { module, exports: module.exports, globalThis: null, self: null };
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  const marked = module.exports.marked;
  marked.use({ gfm: true, breaks: false });
  return marked;
}

// ---------------------------------------------------------------------------
// Slugs & id ancora deterministici (senza librerie esterne).
// ---------------------------------------------------------------------------
function slugify(str) {
  return str
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '') // rimuove accenti
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

function chapterId(file, title) {
  // id stabile derivato dal nome del file (univoco nel manuale)
  const base = path.basename(file, path.extname(file));
  return 'cap-' + slugify(base);
}

// ---------------------------------------------------------------------------
// Estrazione del frontmatter YAML (semplice, senza dipendenze).
// ---------------------------------------------------------------------------
function stripFrontmatter(md) {
  const m = md.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { body: md, meta: {} };
  return { body: md.slice(m[0].length), meta: m[1] };
}

// ---------------------------------------------------------------------------
// Preprocessing markdown (sintassi Obsidian):
//   - [[WikiLink]]  -> link interno alla sezione del capitolo
//   - #todo ...     -> callout TODO
//   - #nota ...     -> callout NOTA
// ---------------------------------------------------------------------------
function preprocess(md, resolveLink) {
  let out = md;

  // wiki-links su una riga: [[Target]]  oppure [[Target|label]]
  out = out.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (all, target, label) => {
    const cleanTarget = target.trim();
    const resolved = resolveLink(cleanTarget);
    const text = (label || cleanTarget).trim();
    if (resolved) {
      return `<a href="#${resolved}">${escapeHtml(text)}</a>`;
    }
    // link a file fuori manuale: testo semplice (nessun link rotto)
    return `<span class="missing-link" title="Fuori dal manuale">${escapeHtml(text)}</span>`;
  });

  // callout #todo / #nota -> placeholder inline che il parser markdown risolve;
  // il body viene poi convertito in HTML (per rispettare *grassetto* e link).
  out = out.replace(/^[ \t]*#(todo|nota)\b[ \t]*(.*)$/gim, (all, kind, rest) => {
    const label = kind === 'todo' ? 'Da fare' : 'Nota';
    const body = rest.trim();
    const cls = kind.toLowerCase();
    if (!body) return `⟦CALL:${cls}:${label}:⟧`;
    return `⟦CALL:${cls}:${label}:${body}⟧`;
  });

  return out;
}

  function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

// ---------------------------------------------------------------------------
// Converte i placeholder callout ⟦CALL:...⟧ generati nel preprocessing in
// <div class="callout">, interpretando il body come markdown inline.
// ---------------------------------------------------------------------------
function finalizeCallouts(html, marked) {
  const re = /⟦CALL:(todo|nota):([^:]+):([\s\S]*?)⟧/g;
  html = html.replace(re, (all, cls, label, body) => {
    const inner = body ? marked.parseInline(body.trim()) : '';
    return `<div class="callout callout-${cls}"><span class="callout-label">${escapeHtml(label)}</span>${inner}</div>`;
  });
  // Ripara il wrapping di marked: un <div> non può stare dentro un <p>.
  // Il callout è sempre l'unico contenuto del proprio paragrafo.
  html = html.replace(/<p>\s*(<div class="callout[\s\S]*?<\/div>)\s*<\/p>/g, '$1');
  return html;
}

// ---------------------------------------------------------------------------
// Riscrive i link .md (es. "DLC%20PvP.md") come anchor interni quando il file
// fa parte del manuale.
// ---------------------------------------------------------------------------
function rewriteMdLinks(html, linkMap) {
  return html.replace(/<a href="([^"]+\.md)">([^<]+)<\/a>/gi, (all, href, label) => {
    let target = href;
    try { target = decodeURIComponent(href); } catch (_) {}
    const name = path.basename(target);
    const id = linkMap.get(name.trim().toLowerCase()) || linkMap.get(name.trim().replace(/\.md$/i, '').toLowerCase());
    if (id) return `<a href="#${id}">${label}</a>`;
    return all;
  });
}

// ---------------------------------------------------------------------------
// Riscrive i percorsi relativi delle immagini: nel markdown partono dalla
// cartella del capitolo, in index.html devono partire dalla radice.
// ---------------------------------------------------------------------------
function rewriteImagePaths(html, chapterFile) {
  return html.replace(/(<img\b[^>]*?\ssrc=")([^"]+)"/gi, (all, pre, src) => {
    if (/^([a-z][a-z0-9+.-]*:|\/|#)/i.test(src)) return all; // URL o percorso assoluto
    const rel = path.posix.join(path.posix.dirname(chapterFile), src);
    let file = rel;
    try { file = decodeURIComponent(rel); } catch (_) {}
    if (!fs.existsSync(path.join(ROOT, file))) {
      console.warn(`  ATTENZIONE: immagine mancante "${src}" in ${chapterFile}`);
    }
    // encodeURI sulla versione decodificata: la cartella del capitolo può contenere spazi
    return `${pre}${encodeURI(file)}"`;
  });
}

// ---------------------------------------------------------------------------
// Costruzione della mappa nome -> id per la risoluzione dei wiki-link.
// ---------------------------------------------------------------------------
function buildLinkMap() {
  const map = new Map();
  const add = (name, id) => {
    if (name) {
      map.set(name.trim().toLowerCase(), id);
      // anche il nome senza estensione
      map.set(name.trim().replace(/\.md$/i, '').toLowerCase(), id);
    }
  };
  for (const vol of MANIFEST) {
    for (const ch of vol.chapters) {
      const id = chapterId(ch.file, ch.title);
      add(path.basename(ch.file), id);
      add(ch.title, id);
    }
  }
  return map;
}

// ---------------------------------------------------------------------------
// Immagini di sfondo indicizzate per capitolo: l'indice i (0 = introduzione,
// 1 = P1, 2 = P2, ...) corrisponde al file "assets/backgrounds/i.<ext>". I buchi (es. un
// "2.jpg" mancante) restano null -> quel capitolo non mostra immagine.
// ---------------------------------------------------------------------------
const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.avif', '.bmp']);

function listAssets() {
  const dir = path.join(ROOT, 'assets', 'backgrounds');
  const result = [];
  if (!fs.existsSync(dir)) return result;
  for (const f of fs.readdirSync(dir)) {
    const ext = path.extname(f).toLowerCase();
    if (!IMAGE_EXT.has(ext)) continue;
    const idx = parseInt(path.basename(f, ext), 10);
    if (Number.isNaN(idx) || idx < 0) continue;
    result[idx] = 'assets/backgrounds/' + f;
  }
  return result; // array sparso: result[i] = "assets/backgrounds/i.ext" oppure undefined
}

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------
function build() {
  const marked = loadMarked();
  const linkMap = buildLinkMap();
  const sparseAssets = listAssets();      // sparseAssets[i] = "assets/backgrounds/i.ext" | undefined
  const available = sparseAssets.filter(Boolean); // immagini effettivamente presenti, in ordine
  const bgMap = [];                       // bgMap[i] = file risolto per il capitolo i (mai undefined se available non è vuoto)

  const resolveLink = (name) => linkMap.get(name.trim().toLowerCase()) || null;

  const menuParts = [];
  const chapterParts = [];
  let chapterIndex = 0;

  for (const vol of MANIFEST) {
    const chapterCount = vol.chapters.length;

    // ---- Menu ----
    const items = vol.chapters.map((ch) => {
      const id = chapterId(ch.file, ch.title);
      return `<li><a href="#${id}">${escapeHtml(ch.title)}</a></li>`;
    }).join('\n');
    menuParts.push(`
      <div class="vol" data-vol="${vol.id}">
        <button type="button">
          <span>${escapeHtml(vol.title)}</span>
          <span class="caret">▶</span>
        </button>
        <ul class="vol-list">${items}</ul>
      </div>`);

    // ---- Contenuto ----
    chapterParts.push(`
      <div class="vol-divider" id="vol-divider-${vol.id}">
        <span class="vol-title">${escapeHtml(vol.title)}</span>
        <div class="vol-count">${chapterCount} ${chapterCount === 1 ? 'capitolo' : 'capitoli'}</div>
      </div>`);

    for (const ch of vol.chapters) {
      const id = chapterId(ch.file, ch.title);
      const fullPath = path.join(ROOT, ch.file);
      const raw = fs.readFileSync(fullPath, 'utf8');
      const { body } = stripFrontmatter(raw);
      const pre = preprocess(body, resolveLink);
      let html = marked.parse(pre);
      html = finalizeCallouts(html, marked);
      html = rewriteMdLinks(html, linkMap);
      html = rewriteImagePaths(html, ch.file);

      chapterIndex += 1;
      const bgIdx = chapterIndex - 1; // 0 = introduzione, 1 = P1, 2 = P2, ...
      // Usa il file esatto se esiste, altrimenti ricade ciclicamente sulle immagini disponibili.
      bgMap[bgIdx] = sparseAssets[bgIdx] || (available.length ? available[bgIdx % available.length] : null);
      chapterParts.push(`
        <section class="chapter" id="${id}" data-index="${chapterIndex}" data-bg="${bgIdx}">
          <span class="chap-tag">${escapeHtml(vol.title)}</span>
          ${html}
        </section>`);
    }
  }

  const template = fs.readFileSync(path.join(__dirname, 'template.html'), 'utf8');
  const sacchetto = fs.readFileSync(path.join(__dirname, 'sacchetto.js'), 'utf8').trim(); // simulatore <nb-sacchetto>
  const scheda = fs.readFileSync(path.join(__dirname, 'scheda.js'), 'utf8').trim(); // scheda personaggio <nb-scheda>
  const out = template
    .replace('__MENU__', menuParts.join('\n'))
    .replace('__CHAPTERS__', chapterParts.join('\n'))
    .replace('__ASSETS__', JSON.stringify(bgMap))
    .replace('__SACCHETTO__', () => sacchetto)
    .replace('__SCHEDA__', () => scheda);

  fs.writeFileSync(path.join(ROOT, 'index.html'), out, 'utf8');
  const missing = [];
  for (let i = 0; i < chapterIndex; i++) if (!sparseAssets[i]) missing.push(i);
  console.log(`OK -> index.html (${chapterIndex} capitoli, ${MANIFEST.length} volumi, ${available.length} immagini di sfondo)`);
  if (missing.length) {
    console.log(`  Fallback su immagini esistenti per gli indici mancanti: ${missing.map((i) => i + '.jpg').join(', ')}`);
  } else {
    console.log('  Tutti gli indici hanno il proprio file: nessun fallback necessario.');
  }
}

build();
