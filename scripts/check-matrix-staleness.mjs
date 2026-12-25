#!/usr/bin/env node
/**
 * Matris-staleness (CI, icke-blockerande): jämför varje matriscells
 * meta.sourceHash mot förväntad källhash — samma recept som cell-endpointens
 * stale-flagga (src/lib/staleness.ts, KORSREFERERA vid ändring):
 *  - icke-EN-land: förväntad = EN-overlayns meta.sourceHash
 *  - EN-nativt land: trunkerad sha256(JSON.stringify(fields)) —
 *    spegel av build-matrix-source.mjs fieldsFromCountry()
 * EN-katalogen vaktas separat av check-en-staleness.mjs (python-receptet).
 * KEDJAN (2026-09-24): en icke-EN-lands matriscell räknas också som stale när
 * dess EN-overlay själv är inaktuell mot countries.json — samma regel som
 * isCellStale (annars "färsk" cell på en gammal engelsk källa).
 *
 * Stale celler skeppar ändå (endpointen flaggar dem; appen faller till
 * native) — detta script är siktdjup, inte grind. Exit 0 alltid.
 */
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const CONTENT = join(ROOT, 'src', 'content');
const EN_DIR = join(CONTENT, 'en');

const STRING_FIELDS = [
  'disclaimerText', 'sectionLabelRules', 'sectionLabelPrimary',
  'sectionLabelSecondary', 'linksSheetTitle', 'dronePilotCredentialName',
];
const LIST_FIELDS = ['keyRules', 'importantNotes'];

function loadCountries() {
  for (const rel of ['data/live/countries.json', 'data/snapshots/countries.json']) {
    const p = join(ROOT, rel);
    if (existsSync(p)) return JSON.parse(readFileSync(p, 'utf8'));
  }
  throw new Error('countries.json saknas — kör npm run fetch-data');
}

function fieldsFromCountry(c) {
  const f = {};
  for (const k of STRING_FIELDS) if (c[k]) f[k] = c[k];
  for (const k of LIST_FIELDS) f[k] = c[k] ?? [];
  f.primaryLinks = (c.primaryLinks ?? []).map((l) => ({ title: l.title ?? '', description: l.description ?? '' }));
  f.secondaryLinks = (c.secondaryLinks ?? []).map((l) => ({ title: l.title ?? '', description: l.description ?? '' }));
  return f;
}

const matrixHash = (obj) =>
  createHash('sha256').update(JSON.stringify(obj), 'utf8').digest('hex').slice(0, 32);

/** Python json.dumps(sort_keys=True, separators=(",",":")) — spegel av check-en-staleness.mjs. */
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  }
  if (value === undefined) return 'null';
  return JSON.stringify(value);
}
/** translate_en.py source_payload → EN-overlayns förväntade hash. */
const enHash = (c) => createHash('sha256').update(canonical(fieldsFromCountry(c)), 'utf8').digest('hex');

function enOverlayStale(iso, countriesByIso) {
  const country = countriesByIso.get(iso);
  if (!country || country.languageCode === 'en') return false;
  const p = join(EN_DIR, `${iso}.json`);
  if (!existsSync(p)) return false;
  return JSON.parse(readFileSync(p, 'utf8')).meta?.sourceHash !== enHash(country);
}

const byIso = (file) =>
  new Map(
    file.countries
      .filter((c) => c.isoCode !== 'OTHER')
      .map((c) => [c.isoCode.toUpperCase(), c]),
  );

function expectedHash(iso, countriesByIso) {
  const country = countriesByIso.get(iso);
  if (!country) return null;
  if (country.languageCode !== 'en') {
    const p = join(EN_DIR, `${iso}.json`);
    if (!existsSync(p)) return null;
    return JSON.parse(readFileSync(p, 'utf8')).meta?.sourceHash ?? null;
  }
  return matrixHash(fieldsFromCountry(country));
}

/** Alla matrisceller mot en landsfil. keys = "lang:ISO" för varje inaktuell
 *  sida, inklusive EN-sidan när EN-overlayn själv är inaktuell. */
function evaluate(countriesByIso) {
  let cells = 0;
  const staleByLang = {};
  const keys = new Set();
  for (const lang of readdirSync(CONTENT)) {
    const dir = join(CONTENT, lang);
    if (lang === 'en' || lang === 'faq-overrides') continue;
    let entries;
    try {
      entries = readdirSync(dir);
    } catch {
      continue; // fil, inte katalog
    }
    for (const f of entries) {
      if (!f.endsWith('.json') || f.startsWith('_')) continue;
      const iso = f.replace(/\.json$/, '').toUpperCase();
      cells++;
      const cell = JSON.parse(readFileSync(join(dir, f), 'utf8'));
      const expected = expectedHash(iso, countriesByIso);
      if ((expected !== null && cell.meta?.sourceHash !== expected) || enOverlayStale(iso, countriesByIso)) {
        (staleByLang[lang] ??= []).push(iso);
        keys.add(`${lang}:${iso}`);
      }
    }
  }
  for (const iso of countriesByIso.keys()) if (enOverlayStale(iso, countriesByIso)) keys.add(`en:${iso}`);
  return { cells, staleByLang, stale: Object.values(staleByLang).reduce((n, l) => n + l.length, 0), keys };
}

const { cells, staleByLang, stale, keys: liveKeys } = evaluate(byIso(loadCountries()));

if (stale === 0) {
  console.log(`✅ Matris-staleness: ${cells} celler, 0 stale`);
} else {
  console.log(`⚠ Matris-staleness: ${stale}/${cells} celler STALE (källan ändrad efter översättning):`);
  for (const [lang, isos] of Object.entries(staleByLang)) {
    console.log(`   ${lang}: ${isos.join(', ')}`);
  }
  console.log('   Cellerna flaggas stale i /api/cell/ (appen visar native). Kör om matris-översättningen för listan ovan.');
}

// Reservläget (GRANSKNING_CELLER_3 L1): svarar inte Gisten vid bygget läser
// sajten data/snapshots/. Är den kopian äldre än cellernas stämpel döljer
// webbens cellvakt översättningar som är färska mot live. Det går bara att
// mäta när båda filerna finns, alltså här och inte i reservbygget självt.
const snapPath = join(ROOT, 'data', 'snapshots', 'countries.json');
if (existsSync(join(ROOT, 'data', 'live', 'countries.json')) && existsSync(snapPath)) {
  try {
    const live = JSON.parse(readFileSync(join(ROOT, 'data', 'live', 'countries.json'), 'utf8'));
    const snap = JSON.parse(readFileSync(snapPath, 'utf8'));
    const exposed = [...evaluate(byIso(snap)).keys].filter((k) => !liveKeys.has(k));
    if (exposed.length === 0) {
      console.log(`ℹ Reservläget: snapshoten v${snap.version} döljer inga sidor som är färska mot live v${live.version}`);
    } else {
      const perIso = {};
      for (const k of exposed) perIso[k.split(':')[1]] = (perIso[k.split(':')[1]] ?? 0) + 1;
      const list = Object.entries(perIso).sort(([a], [b]) => a.localeCompare(b)).map(([iso, n]) => `${iso} ${n}`).join(', ');
      const msg =
        `Reservläget: snapshoten v${snap.version} är äldre än cellernas stämpel — ${exposed.length} sidor som är färska ` +
        `mot live v${live.version} skulle döljas om Gisten inte svarar vid bygget (${list}). ` +
        'Förnya data/snapshots: kör refresh-snapshots (Run workflow), eller kopiera in data/live i samma commit som cellerna stämplas.';
      console.log(`⚠ ${msg}`);
      if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Reservläget (dronekoll)\n\n⚠ ${msg}\n\n`);
    }
  } catch (err) {
    console.log(`ℹ Reservläget kunde inte mätas (${err?.message ?? err})`);
  }
}
process.exit(0);
