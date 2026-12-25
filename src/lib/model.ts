/**
 * Sidmodellen: bygger hela sajtens sidinventarie ur countries + slugs.json.
 * Äger routing (Astro i18n används EJ — lokaliserade slugs skiljer sig per
 * språk), hreflang-kluster och varumärke-per-språk.
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadCountries, englishContent, translatedContent, loadOverlaysFor } from './ingest';
import { isCellStale } from './staleness';
import { SlugsFileSchema } from './schema';
import { t } from './i18n';
import type { Country } from './schema';

export const SITE = 'https://dronekoll.com';

/** Hubbens sökväg per språk. Engelskans kanoniska hubb är "/" (se hubCluster). */
export const hubPath = (lang: string) => (lang === 'en' ? '/' : `/${lang}/`);

/** Appens 27 språk med nativt visningsnamn (språkväxlaren). */
export const LANGUAGES: Record<string, string> = {
  bg: 'Български',
  cs: 'Čeština',
  da: 'Dansk',
  de: 'Deutsch',
  el: 'Ελληνικά',
  en: 'English',
  es: 'Español',
  et: 'Eesti',
  fi: 'Suomi',
  fr: 'Français',
  hr: 'Hrvatski',
  hu: 'Magyar',
  is: 'Íslenska',
  it: 'Italiano',
  lt: 'Lietuvių',
  lv: 'Latviešu',
  mt: 'Malti',
  nl: 'Nederlands',
  no: 'Norsk',
  pl: 'Polski',
  pt: 'Português',
  ro: 'Română',
  sk: 'Slovenčina',
  sl: 'Slovenščina',
  sv: 'Svenska',
  tr: 'Türkçe',
  uk: 'Українська',
};
export const LANGUAGE_CODES = Object.keys(LANGUAGES);

export interface SlugPair {
  slug: string;
  name: string;
}
export interface SlugEntry {
  en: SlugPair;
  local: SlugPair;
}

let _slugs: Record<string, SlugEntry> | null = null;
export function loadSlugs(): Record<string, SlugEntry> {
  if (_slugs) return _slugs;
  const raw = JSON.parse(readFileSync(join(process.cwd(), 'data', 'slugs.json'), 'utf8'));
  const parsed = SlugsFileSchema.parse(raw);
  const out: Record<string, SlugEntry> = {};
  for (const [iso, entry] of Object.entries(parsed)) {
    if (iso.startsWith('_') || typeof entry === 'string') continue; // _comment
    out[iso] = entry as SlugEntry;
  }
  _slugs = out;
  return out;
}

/** Matris-slugs (data/slugs-matrix.json) — genererade celler (icke-en, icke-native). */
let _slugMatrix: Record<string, Record<string, SlugPair>> | null = null;
function loadSlugMatrix(): Record<string, Record<string, SlugPair>> {
  if (_slugMatrix) return _slugMatrix;
  const p = join(process.cwd(), 'data', 'slugs-matrix.json');
  _slugMatrix = {};
  if (existsSync(p)) {
    const raw = JSON.parse(readFileSync(p, 'utf8'));
    for (const [iso, byLang] of Object.entries(raw)) {
      if (iso.startsWith('_')) continue;
      _slugMatrix[iso] = byLang as Record<string, SlugPair>;
    }
  }
  return _slugMatrix;
}

/** slug + visningsnamn för (land, språk): slugs.json (en/native, fryst) → matris. */
function slugFor(iso: string, lang: string, country: Country): SlugPair | null {
  const s = loadSlugs()[iso];
  if (!s) return null;
  if (lang === 'en') return s.en;
  if (lang === country.languageCode) return s.local;
  return loadSlugMatrix()[iso]?.[lang] ?? null;
}

export interface Alternate {
  hreflang: string;
  href: string;
}

export interface PageEntry {
  iso: string;
  lang: string; // sidans språk
  slug: string;
  urlPath: string; // "/nl/nederland/"
  isLocalLang: boolean; // false = EN-sidan för ett icke-EN-land
  displayName: string; // landsnamn på sidans språk
  cluster: Alternate[]; // hreflang-kluster inkl. självreferens + x-default
  country: Country; // innehåll PÅ SIDANS SPRÅK (EN-overlay tillämpad för EN-sidor)
  /** Cellvakten (vakt/celler): översättningen är inaktuell mot källan
   *  (samma isCellStale som appens /api/cell, inklusive kedjeregeln). Sidan
   *  finns kvar, men regellistan, noterna och FAQ:ns regelsammanfattning
   *  döljs; i stället visas en rad med länkar till currentRules. Länkarna,
   *  behörighetsnamnet och friskrivningen kommer då inte ur cellen
   *  (staleSafeContent; friskrivningen blir sajtens mall i index.astro). */
  cellStale?: boolean;
  /** Färska versioner av samma land: landets eget språk först, sedan
   *  engelska när EN-cellen är färsk. Tom när sidan inte är stale. */
  currentRules?: { lang: string; urlPath: string }[];
}

/** Lokaliserat varumärke per språk (appName ur countries.json; en → DroneKoll). */
let _brands: Record<string, string> | null = null;
export function brandForLang(lang: string): string {
  if (!_brands) {
    _brands = {};
    for (const c of loadCountries()) {
      if (!_brands[c.languageCode]) _brands[c.languageCode] = c.appName;
    }
  }
  return _brands[lang] ?? 'DroneKoll';
}

// Artikel- och kasusformerna bor i country-forms.mjs (ren JS — delas med
// scripts/og-images.mjs, som körs med rå node och inte kan importera TS).
// Re-exporten håller varje befintlig importväg via model.ts oförändrad.
export { EN_ARTICLE_ISO, enArticle, fiCountryForm } from './country-forms.mjs';

/**
 * regulatoryBase → sidans språk (data/framework-phrases.json).
 *
 * Fältet är ETT globalt engelskt värde per land i countries.json (delas med
 * appen) → faktarutan "Framework" visade engelsk löptext på alla 27 språk,
 * t.ex. "+ national enforcement framework" mitt i en finsk sida, och rå
 * kyrilliska för UA. Här byts kända löptextfraser mot sidans språk medan
 * förordningarnas EGENNAMN lämnas orörda ("EU 2019/947", "14 CFR Part 107").
 * Längsta frasen först, så "Irish national enforcement framework" vinner över
 * "national enforcement framework". Okänd fras → oförändrad (syns i klartext
 * i stället för att tyst bli fel), vilket också gör nya länders värden
 * ofarliga tills någon lägger till frasen.
 *
 * Detekteringen i seo.ts (EASA-mallval) läser ALLTID råfältet, aldrig detta.
 */
let _fwPhrases: [string, Record<string, string>][] | null = null;
export function frameworkText(raw: string | null | undefined, lang: string): string {
  if (!raw) return '';
  if (!_fwPhrases) {
    const p = join(process.cwd(), 'data/framework-phrases.json');
    const obj = existsSync(p)
      ? (JSON.parse(readFileSync(p, 'utf8')) as Record<string, Record<string, string>>)
      : {};
    _fwPhrases = Object.entries(obj)
      .filter(([k]) => !k.startsWith('_'))
      .sort((a, b) => b[0].length - a[0].length);
  }
  let out = raw;
  for (const [phrase, translations] of _fwPhrases) {
    const target = translations[lang];
    if (target && out.includes(phrase)) out = out.replaceAll(phrase, target);
  }
  return out;
}

function countryUrl(lang: string, slug: string): string {
  return `/${lang}/${slug}/`;
}

/**
 * Cellvakten, del 2 (M1 i GRANSKNING_CELLER_3): en inaktuell cell bär gamla
 * regelfakta även utanför regellistan och noterna — länkbeskrivningarna
 * (avgifter, viktgränser), behörighetsnamnet och friskrivningen. Sidan får
 * därför landets EGNA värden (färska, på landets språk) i stället:
 *  - länkarna: landets titlar och ingen beskrivning. Cellens titlar sitter på
 *    index och kan ha hamnat på fel adress när länklistan ändrats.
 *  - behörighetsnamnet: landets (snabbfakta, FAQ-svaret och FAQPage).
 *  - friskrivningen: ingen ur cellen; index.astro visar sajtens mall.
 * /api/cell bygger eget innehåll och påverkas inte.
 */
function staleSafeContent(content: Country, native: Country): Country {
  const bare = (l: Country['primaryLinks'][number]) => ({ ...l, description: null });
  return {
    ...content,
    primaryLinks: native.primaryLinks.map(bare),
    secondaryLinks: native.secondaryLinks.map(bare),
    dronePilotCredentialName: native.dronePilotCredentialName,
    disclaimerText: null,
  };
}

let _pages: PageEntry[] | null = null;
/**
 * Alla landssidor — MATRISEN (it4): en sida per (land × språk) DÄR innehåll finns.
 * native (countries.json) + en (en-overlay) alltid; övriga språk ENDAST om en
 * översatt overlay finns (aldrig blandspråk). Fullt fylld: 55 × 27 = 1 485 sidor.
 */
export function allCountryPages(): PageEntry[] {
  if (_pages) return _pages;

  // Pass 1: samla alla celler som HAR innehåll (iso, lang, slug, name, country)
  interface Cell {
    iso: string;
    lang: string;
    slug: string;
    name: string;
    isLocalLang: boolean;
    country: Country;
    stale: boolean;
  }
  const cells: Cell[] = [];
  const clusterByIso = new Map<string, Alternate[]>();
  const freshByIso = new Map<string, { lang: string; urlPath: string }[]>();

  for (const country of loadCountries()) {
    const iso = country.isoCode.toUpperCase();
    if (!loadSlugs()[iso]) {
      console.warn(`⚠ ${iso} saknas i data/slugs.json — hoppas (append + granska)`);
      continue;
    }
    const isoCells: Cell[] = [];
    for (const lang of LANGUAGE_CODES) {
      let content: Country | null;
      if (lang === country.languageCode) content = country; // native
      else if (lang === 'en') content = englishContent(country); // en-overlay
      else content = translatedContent(country, lang); // matris-overlay eller null
      if (!content) continue; // ingen översättning → ingen sida (koherens)

      const sp = slugFor(iso, lang, country);
      if (!sp) continue;
      // Cellvakten: bara översatta celler kan vara inaktuella. Saknas overlayn
      // (EN i lokal dev) visar sidan landets eget innehåll — inget att dölja.
      let stale = false;
      if (lang !== country.languageCode) {
        const overlay = loadOverlaysFor(lang).get(iso);
        if (overlay) stale = isCellStale(overlay, country, lang);
      }
      if (stale) content = staleSafeContent(content, country);
      isoCells.push({
        iso,
        lang,
        slug: sp.slug,
        name: sp.name,
        isLocalLang: lang === country.languageCode,
        country: content,
        stale,
      });
    }
    // Kluster: alla språk som gav en sida för landet + x-default=en
    const enCell = isoCells.find((c) => c.lang === 'en');
    const alts: Alternate[] = isoCells.map((c) => ({
      hreflang: c.lang,
      href: SITE + countryUrl(c.lang, c.slug),
    }));
    if (enCell) alts.push({ hreflang: 'x-default', href: SITE + countryUrl('en', enCell.slug) });
    clusterByIso.set(iso, alts);
    freshByIso.set(iso, [
      ...isoCells.filter((x) => x.isLocalLang),
      ...isoCells.filter((x) => x.lang === 'en' && !x.isLocalLang && !x.stale),
    ].map((x) => ({ lang: x.lang, urlPath: countryUrl(x.lang, x.slug) })));
    cells.push(...isoCells);
  }

  // Pass 2: materialisera med kluster
  const pages: PageEntry[] = cells.map((c) => ({
    iso: c.iso,
    lang: c.lang,
    slug: c.slug,
    urlPath: countryUrl(c.lang, c.slug),
    isLocalLang: c.isLocalLang,
    displayName: c.name,
    cluster: clusterByIso.get(c.iso)!,
    country: c.country,
    cellStale: c.stale,
    currentRules: c.stale ? freshByIso.get(c.iso)!.filter((x) => x.lang !== c.lang) : [],
  }));

  // Slug-kollisionsvakt per språk
  const seen = new Set<string>();
  for (const p of pages) {
    const key = `${p.lang}:${p.slug}`;
    if (seen.has(key)) throw new Error(`Slug-kollision: ${key}`);
    seen.add(key);
  }

  _pages = pages;
  return pages;
}

/** Länder synliga på en språkhubb: de vars lokalspråk = hubbens språk. */
export function countriesForLang(lang: string): PageEntry[] {
  return allCountryPages().filter((p) => p.lang === lang);
}

/**
 * Geografiskt närmaste länder PÅ SIDANS SPRÅK — för "relaterade länder"-blocket
 * (B5, intern länkning). countriesForLang garanterar att varje länkmål har en
 * sida på sidans språk. Primärmått = AVSTÅND MELLAN BBOX-KANTER (0 om lådorna
 * överlappar/angränsar) — robust mot öterritorier som annars drar centroiden
 * ut i havet (PT:s bbox rymmer Azorerna → centroid mitt i Atlanten). Centroid-
 * avstånd bara som tiebreak mellan angränsande länder.
 *
 * INKOMMANDE GARANTI (SEO 2026-10-22): grannskapet är inte symmetriskt — Malta
 * och Sydafrika valde sina fyra grannar men ingen valde dem tillbaka, Island/
 * Nya Zeeland/Kanada fick en enda länk. Search Console 22/10 visade att just de
 * sidorna låg i »Upptäckt – inte indexerad« (Malta i 14 av 27 språk). Därför
 * fylls listorna på så att VARJE land länkas från minst MIN_INBOUND andra
 * landssidor på samma språk: ett underlänkat land läggs till hos sina närmaste
 * grannar (max MAX_RELATED kort per sida). Deterministiskt: samma data → samma
 * listor på alla språk.
 */
const MIN_INBOUND = 3;
const MAX_RELATED = 6;
const _relatedByLang = new Map<string, Map<string, PageEntry[]>>();

/** Alla andra länder på språket, närmast först (bbox-kantavstånd, centroid som tiebreak). */
function nearestCountries(page: PageEntry): PageEntry[] {
  const a = page.country;
  const acx = (a.latMin + a.latMax) / 2;
  const acy = (a.lonMin + a.lonMax) / 2;
  // Gap mellan två intervall: 0 om de överlappar, annars positivt avstånd.
  const gap = (lo1: number, hi1: number, lo2: number, hi2: number) =>
    lo1 > hi2 ? lo1 - hi2 : lo2 > hi1 ? lo2 - hi1 : 0;
  return countriesForLang(page.lang)
    .filter((p) => p.iso !== page.iso)
    .map((p) => {
      const b = p.country;
      const dLat = gap(a.latMin, a.latMax, b.latMin, b.latMax);
      const dLon = gap(a.lonMin, a.lonMax, b.lonMin, b.lonMax);
      const edge = dLat * dLat + dLon * dLon; // 0 = angränsande/överlappande
      const cent = ((b.latMin + b.latMax) / 2 - acx) ** 2 + ((b.lonMin + b.lonMax) / 2 - acy) ** 2;
      return { p, edge, cent };
    })
    .sort((x, y) => x.edge - y.edge || x.cent - y.cent || x.p.iso.localeCompare(y.p.iso))
    .map((x) => x.p);
}

function relatedMapFor(lang: string, n: number): Map<string, PageEntry[]> {
  const key = `${lang}:${n}`;
  const cached = _relatedByLang.get(key);
  if (cached) return cached;

  const pages = [...countriesForLang(lang)].sort((a, b) => a.iso.localeCompare(b.iso));
  const lists = new Map<string, PageEntry[]>();
  const inbound = new Map<string, number>();
  for (const p of pages) {
    lists.set(p.iso, nearestCountries(p).slice(0, n));
    inbound.set(p.iso, 0);
  }
  for (const list of lists.values())
    for (const p of list) inbound.set(p.iso, (inbound.get(p.iso) ?? 0) + 1);

  // Fyll på: underlänkade länder i ISO-ordning, hos sina närmaste grannar först.
  for (const p of pages) {
    for (const neighbour of nearestCountries(p)) {
      if ((inbound.get(p.iso) ?? 0) >= MIN_INBOUND) break;
      const list = lists.get(neighbour.iso)!;
      if (list.length >= MAX_RELATED || list.some((x) => x.iso === p.iso)) continue;
      list.push(p);
      inbound.set(p.iso, (inbound.get(p.iso) ?? 0) + 1);
    }
  }
  _relatedByLang.set(key, lists);
  return lists;
}

export function relatedCountries(page: PageEntry, n = 4): PageEntry[] {
  return relatedMapFor(page.lang, n).get(page.iso) ?? nearestCountries(page).slice(0, n);
}

/**
 * Hubb-kluster: alla 27 hubbar + x-default.
 *
 * ENGELSKAN PEKAR PÅ "/" — INTE "/en/". Sajten hade två engelska hubbar med
 * i praktiken samma innehåll (samma H1, ~1 % textskillnad), båda med egen
 * canonical. Google fick två kandidater för samma sökning och röster som borde
 * samlats på en URL delades på två. "/" är den valda kanoniska engelska hubben:
 * den är kortast, äldst och den som appen och butikslänkarna pekar på.
 *
 * En 301 vore renare men går inte — sajten ligger på GitHub Pages, som bara
 * lämnar ut färdiga filer och inte kan svara med en omdirigering. Därför
 * konsolideras det med canonical + hreflang i stället: /en/ ligger kvar och
 * pekar ut "/" som originalet, och ingen hreflang pekar längre på /en/.
 * hreflang MÅSTE peka på kanoniska URL:er — pekar de på en sida som
 * canonicalar bort sig själv ignorerar Google hela klustret.
 */
export function hubCluster(): Alternate[] {
  const alts: Alternate[] = LANGUAGE_CODES.map((l) => ({
    hreflang: l,
    href: l === 'en' ? `${SITE}/` : `${SITE}/${l}/`,
  }));
  alts.push({ hreflang: 'x-default', href: `${SITE}/` });
  return alts;
}

/* ── Feature-sidor (/{lang}/app/{slug}/) ─────────────────────────────────────
   Slugs = ENGELSKA för alla språk (produktnamnrymd; tour_tags oanvändbara som
   slugkälla — {0}-platshållare). Kluster = alla 27 språk, samma path-mönster. */

export interface FeatureDef {
  slug: string;
  order: number;
  deviceSlots: [string, string | null];
}

let _features: FeatureDef[] | null = null;
export function loadFeatures(): FeatureDef[] {
  if (_features) return _features;
  const raw = JSON.parse(
    readFileSync(join(process.cwd(), 'data', 'feature-slugs.json'), 'utf8'),
  ) as Record<string, { order: number; deviceSlots: [string, string | null] }>;
  _features = Object.entries(raw)
    .filter(([k]) => !k.startsWith('_'))
    .map(([slug, def]) => ({ slug, order: def.order, deviceSlots: def.deviceSlots }))
    .sort((a, b) => a.order - b.order);
  return _features;
}

/**
 * Språk som har EGEN text för en feature — inte engelsk reservtext.
 *
 * t() faller TYST tillbaka på engelska när ett språk saknas. För de fyra
 * ursprungliga funktionssidorna spelade det ingen roll: de föddes med alla 27
 * språk. En ny sida som rullas ut språk för språk skulle däremot rendera en
 * halvengelsk sida på de språk som inte hunnit med — rubrik på engelska, chrome
 * på svenska. Det är precis den blandspråksbugg resten av vakterna finns för.
 *
 * Därför genereras sidan bara för de språk som faktiskt har texten. Ett språk
 * utan text får ingen sida alls i stället för en halvöversatt — och eftersom
 * klustret byggs ur samma lista pekar ingen hreflang på en sida som inte finns.
 *
 * Bara BÄRANDE nycklar räknas. b1..b6 och faq1..faq4 utelämnas medvetet: mallen
 * filtrerar redan bort dem som saknas, så en sida med fyra punkter i stället för
 * sex är komplett på sitt språk, inte trasig.
 */
const FEATURE_CORE_KEYS = ['name', 'title', 'desc', 'h1.pre', 'h1.accent', 'lede'];

/**
 * Feature-sträng med sidans variabler ALLTID ifyllda: {brand} och {n}.
 *
 * Finns för att feature-strängar renderas på fem ställen — funktionssidan,
 * FeatureBand, AppCta, Footer och /app/-översikten — och bara sidan skickade
 * med parametrar. Första strängen med {brand} i sin `desc` läckte därför rå
 * text på 55 hubb- och app-sidor; platshållarvakten fångade det, men bara efter
 * att sidorna byggts. Går alla call sites genom den här funktionen kan buggen
 * inte återuppstå. Använd den i stället för t() för allt som börjar på "feat.".
 */
/**
 * Språk som har egen text för metodsidan (/{lang}/how-we-verify/).
 *
 * Samma princip som featureLangs, men mot web_strings: sidan finns bara där
 * texten finns. En metodsida vars poäng ÄR att inge förtroende får inte vara
 * halvengelsk — då motverkar den sig själv.
 */
const METHOD_CORE_KEYS = [
  'meta.title.method', 'meta.desc.method', 'method.bc', 'method.h1.pre',
  'method.h1.accent', 'method.lede', 'method.byline', 'method.author',
];

let _methodLangs: string[] | null = null;
export function methodLangs(): string[] {
  if (_methodLangs) return _methodLangs;
  const cat = JSON.parse(
    readFileSync(join(process.cwd(), 'data', 'web-strings', 'web_strings.json'), 'utf8'),
  ) as Record<string, Record<string, string>>;
  _methodLangs = LANGUAGE_CODES.filter((l) =>
    METHOD_CORE_KEYS.every((k) => {
      const v = cat[k]?.[l];
      return typeof v === 'string' && v.trim() !== '';
    }),
  );
  return _methodLangs;
}

/** hreflang-kluster för metodsidan — bara språk som har egen text. */
export function methodCluster(): Alternate[] {
  const langs = methodLangs();
  const alts: Alternate[] = langs.map((l) => ({
    hreflang: l,
    href: `${SITE}/${l}/how-we-verify/`,
  }));
  const xd = langs.includes('en') ? 'en' : langs[0];
  if (xd) alts.push({ hreflang: 'x-default', href: `${SITE}/${xd}/how-we-verify/` });
  return alts;
}

/**
 * Funktioner som ska LÄNKAS på ett visst språk.
 *
 * Lika viktig som featureLangs. Sidan kan vara korrekt grindad och ändå läcka:
 * FeatureBand, AppCta, Footer och /app/-översikten listar alla funktioner på
 * alla språk, så en sida som bara finns på sv+en skulle dyka upp som engelsk
 * rubrik i en bulgarisk sidfot — och länken hade pekat på en sida som inte
 * genererats. Menyerna visar därför bara det som faktiskt finns på språket.
 */
export function featuresForLang(lang: string): FeatureDef[] {
  return loadFeatures().filter((f) => featureLangs(f.slug).includes(lang));
}

export function tFeature(
  slug: string,
  key: string,
  lang: string,
  extra?: Record<string, string | number>,
): string {
  return t(`feat.${slug}.${key}`, lang, { brand: brandForLang(lang), ...siteCounts(), ...extra });
}

/**
 * Sajtens täckningssiffror — EN sanning, räknad ur datan vid varje bygge.
 *
 * Fanns inte tidigare: siffrorna stod som text i tio strängar × 27 språk och
 * åldrades tyst. Vid genomgången 2026-07-29 sa sajten "18 länder" med zonlager
 * medan datan sagt 19 ända sedan Tyskland fick sitt lager i 1.1.7 — sajten
 * underdrev alltså sin egen täckning i ett halvår, på alla språk samtidigt.
 *
 * notamExtra är HÄRLETT (notam − overlay) och därför det farligaste talet:
 * meningen "18 länder har zonlager, ytterligare 18 har NOTAM" bar två olika
 * begrepp som råkade ha samma värde. En svepande 18→19 hade gjort det andra
 * talet fel för alltid, tyst, på 27 språk. Det korrekta värdet var 17.
 *
 * ⚠️ Maltesiskan böjer räkneord: 11–19 kräver suffixet "-il" ("19-il pajjiż"),
 * 20 och uppåt gör det inte. Passerar overlay eller notamExtra 19 måste
 * mt-strängarna läsas om för hand — en platshållare kan inte fånga det.
 */
export interface SiteCounts {
  n: number;          // länder med publicerade sidor
  overlay: number;    // länder med officiellt zonlager
  notam: number;      // länder med NOTAM
  notamExtra: number; // NOTAM-länder UTÖVER dem som redan har zonlager
  langs: number;      // antal språk
}

let _counts: SiteCounts | null = null;
export function siteCounts(): SiteCounts {
  if (_counts) return _counts;
  const all = loadCountries();
  const overlayIso = new Set(
    all.filter((c) => c.hasAirspaceOverlay).map((c) => c.isoCode.toUpperCase()),
  );
  const notamIso = new Set(
    all.filter((c) => c.hasNotam).map((c) => c.isoCode.toUpperCase()),
  );
  _counts = {
    // n räknas ur SIDORNA, inte ur countries.json: ett land utan publicerad
    // sida ska inte räknas in i "regler för N länder". Datan har 56 poster,
    // 55 har sidor.
    n: new Set(allCountryPages().map((p) => p.iso)).size,
    overlay: overlayIso.size,
    notam: notamIso.size,
    notamExtra: [...notamIso].filter((iso) => !overlayIso.has(iso)).length,
    langs: LANGUAGE_CODES.length,
  };
  return _counts;
}

export function featureLangs(slug: string | null): string[] {
  if (!slug) return LANGUAGE_CODES; // /app/-översikten bor i web_strings, alltid 27
  const cat = JSON.parse(
    readFileSync(join(process.cwd(), 'data', 'feature-strings.json'), 'utf8'),
  ) as Record<string, Record<string, string>>;
  return LANGUAGE_CODES.filter((l) =>
    FEATURE_CORE_KEYS.every((k) => {
      const v = cat[`feat.${slug}.${k}`]?.[l];
      return typeof v === 'string' && v.trim() !== '';
    }),
  );
}

/** hreflang-kluster för en feature-sida — bara språk som har egen text. */
export function featureCluster(slug: string | null): Alternate[] {
  const path = slug ? `/app/${slug}/` : '/app/';
  const langs = featureLangs(slug);
  const alts: Alternate[] = langs.map((l) => ({
    hreflang: l,
    href: `${SITE}/${l}${path}`,
  }));
  // x-default = engelskan när den finns, annars första utrullade språket. En
  // sida vars engelska ännu inte skrivits ska inte peka x-default i tomma luften.
  const xd = langs.includes('en') ? 'en' : langs[0];
  if (xd) alts.push({ hreflang: 'x-default', href: `${SITE}/${xd}${path}` });
  return alts;
}

/** Förväntat sidantal (verify-build): landssidor + hubbar + app-sidor + hem + 404. */
export function expectedPageCount(): { countryPages: number; total: number } {
  const countryPages = allCountryPages().length;
  // Översikten finns på alla språk; varje feature bara på sina featureLangs
  // (språkgrinden). Spegel av verify-build.mjs:s sidantal — håll i synk.
  const appPages =
    LANGUAGE_CODES.length +
    loadFeatures().reduce((sum, f) => sum + featureLangs(f.slug).length, 0);
  // hubbar (27) + metodsidor + hem + 404 + go + privacy — samma termer som verify-build.
  return {
    countryPages,
    total: countryPages + LANGUAGE_CODES.length + appPages + methodLangs().length + 4,
  };
}
