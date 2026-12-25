/**
 * SEO-byggare: titlar/beskrivningar (via web-strängarna) + JSON-LD.
 * Regler: inget dateModified (kontrolldatumet visas inte sedan 2026-09-24) · FAQPage ENDAST för synligt renderade
 * Q/A · SoftwareApplication utan aggregateRating tills äkta betyg hämtas.
 */
import { t } from './i18n';
import { brandForLang, SITE, hubPath, type PageEntry } from './model';
// Kasusformerna (och H1-uppdelningen) bor i country-forms.mjs så att
// scripts/og-images.mjs kan dela exakt samma logik — se filens huvudkommentar.
import { capitalizeLeadingArticle, countryParams } from './country-forms.mjs';
// Titel-/desc-mallval + trunkering bor i title-builder.mjs av samma skäl:
// verify-build räknar om exakt samma strängar och vaktar 60/155-gränserna.
import { buildCountryTitle, buildCountryDescription, tierFor } from './title-builder.mjs';

export const APP_STORE_URL = 'https://apps.apple.com/app/dronekoll/id6761332194';

/** FLIPPAD 2026-07-30: Android-produktionssläppet är live på Google Play
 *  (publik listing verifierad HTTP 200) — badgen visas nu överallt. */
export const PLAY_STORE_URL: string | null =
  'https://play.google.com/store/apps/details?id=se.dronarkartan.dronarkartan';

/** Butiksattribution (2026-10-21). Apples kampanjlänk (pt = leverantörs-ID ur ASC:s
 *  kampanjlänk-generator, ct ≤ 40 tecken [A-Za-z0-9_-]) gör att App Store Connects
 *  rapporter r4/r225 (Campaign-kolumnen) kan tillskriva sajten installer och provstarter;
 *  Plays `referrer` ger UTM-källa i Play Console. Utan dessa syns sajtens installer
 *  ingenstans (GoatCounter mäter bara klicket). `placement` = samma värde som data-cta
 *  på knappen (hero/appblock/map), så butikssiffran kan läggas bredvid klicksiffran. */
export const APPLE_PT = '128716043';
const ctSafe = (s: string) => s.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
export function appStoreUrl(lang: string, placement: string): string {
  return `https://apps.apple.com/app/apple-store/id6761332194?pt=${APPLE_PT}&ct=${ctSafe(`web_${lang}_${placement}`)}&mt=8`;
}
export function playStoreUrl(lang: string, placement: string): string | null {
  if (!PLAY_STORE_URL) return null;
  const ref = encodeURIComponent(
    `utm_source=dronekoll&utm_medium=web&utm_campaign=${ctSafe(`${lang}_${placement}`)}`,
  );
  return `${PLAY_STORE_URL}&referrer=${ref}`;
}

/** GoatCounter-analys (cookiefri). GATED: null → ingen beacon, inget klick-spår.
 *  FLIP: när Kristoffer skapat gratiskontot, sätt subdomänen (t.ex. 'dronekoll' om
 *  sajten blir dronekoll.goatcounter.com), bygg om → beacon + iOS/Android-klick-events
 *  aktiveras site-wide. En GitHub Action drar sedan API:t → pappilappi/status-baren. */
export const GOATCOUNTER_CODE: string | null = 'dronekoll';

/** Google Search Console — HTML-taggs-verifiering. GATED: null → ingen tagg i
 *  <head>. FLIP: klistra in content-värdet Google visar (bara strängen inuti
 *  content="...", inte hela <meta>-taggen), bygg om och deploya → klicka
 *  "Verifiera" i Search Console. Taggen kan ligga kvar efteråt; tas den bort
 *  kan Google avverifiera propertyn senare. */
export const GOOGLE_SITE_VERIFICATION: string | null = 'UQ433BlMH-LUuu79Bm--u-J7AXBnYSH3wnKnHiX9a8k';

/** Socialt bevis (data/rating.json, manuellt underhållet). */
import { readFileSync as _rfs, existsSync as _ex } from 'node:fs';
import { join as _join } from 'node:path';
export interface Rating {
  value: number;
  source: string;
  count: number | null;
}
let _rating: Rating | null | undefined;
export function loadRating(): Rating | null {
  if (_rating !== undefined) return _rating;
  const p = _join(process.cwd(), 'data', 'rating.json');
  _rating = _ex(p) ? (JSON.parse(_rfs(p, 'utf8')) as Rating) : null;
  return _rating;
}

const YEAR = new Date().getFullYear(); // daglig rebuild håller årtalet ärligt

// Titeln och beskrivningen INLEDS av landsnamnet ({country} först i mallen) →
// engelskans artikel ska vara versal där. Se capitalizeLeadingArticle.
export function countryTitle(page: PageEntry): string {
  return capitalizeLeadingArticle(
    buildCountryTitle(page.lang, tierFor(page.country), {
      ...countryParams(page.iso, page.lang, page.displayName),
      year: YEAR,
      brand: brandForLang(page.lang),
    }),
  );
}

export function countryDescription(page: PageEntry): string {
  return capitalizeLeadingArticle(
    buildCountryDescription(page.lang, tierFor(page.country), {
      ...countryParams(page.iso, page.lang, page.displayName),
      year: YEAR,
    }),
  );
}

/** BreadcrumbList: Hem → hubb → land. */
export function breadcrumbLd(page: PageEntry) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: t('bc.home', page.lang), item: SITE + hubPath(page.lang) },
      { '@type': 'ListItem', position: 2, name: page.displayName, item: SITE + page.urlPath },
    ],
  };
}

/**
 * speakable BORTTAGET 2026-07-29. Det var tänkt som röst-/AI-extraktion mot
 * quick-answer-boxen, men Googles implementation av speakable gäller
 * betafunktionen för ENGELSKSPRÅKIGA NYHETSFRÅGOR I USA — den gör ingenting
 * för regelsidor på 27 språk. Schemat ska inte bära löften som inte infrias;
 * varje sådant fält är en påstådd egenskap som en granskare måste avfärda.
 * Vill man göra snabbsvaret maskinläsbart är vägen att göra SJÄLVA SVARET
 * konkret, inte att märka en generisk text som uppläsbar.
 */
export function webPageLd(page: PageEntry, title: string, description: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: title,
    description,
    url: SITE + page.urlPath,
    inLanguage: page.lang,
    // Inget dateModified ur lastVerified: kontrolldatumet togs bort från sidan
    // 2026-09-24 (lästes som "kontrollerat mot myndigheten") — schemat ska inte
    // bära det sidan medvetet slutat påstå.
    isPartOf: { '@type': 'WebSite', name: brandForLang(page.lang), url: SITE },
  };
}

export interface FaqItem {
  q: string;
  a: string;
  /** Stabil ankarnyckel → id="faq-{id}" i FaqBlock. Låter /go djuplänka till en
   *  enskild fråga (t.ex. #faq-visitor från appens turistpanel). Guldoverrides
   *  sätter den i sin JSON; mallvägen sätter den här. Saknas → inget id. */
  id?: string;
}

/** FAQPage-schema av EXAKT de Q/A som renderas synligt på sidan. */
export function faqLd(items: FaqItem[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((i) => ({
      '@type': 'Question',
      name: i.q,
      acceptedAnswer: { '@type': 'Answer', text: i.a },
    })),
  };
}

export function softwareAppLd(lang: string) {
  const r = loadRating();
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: brandForLang(lang),
    operatingSystem: 'iOS, Android',
    applicationCategory: 'UtilitiesApplication',
    url: APP_STORE_URL,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, // gratis att ladda ner
    // aggregateRating tänds FÖRST när rating.json.count fylls (Google kräver antal).
    ...(r && r.count != null
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: String(r.value),
            ratingCount: String(r.count),
          },
        }
      : {}),
  };
}

export function organizationLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'DroneKoll',
    url: SITE,
    logo: `${SITE}/favicon.svg`,
    description:
      'Independently compiled drone rules, no-fly zones and official sources for 55 countries in 27 languages.',
    sameAs: [APP_STORE_URL, ...(PLAY_STORE_URL ? [PLAY_STORE_URL] : [])],
  };
}

/** WebSite-entitet (saknades — bara inline isPartOf fanns). Ger sökmotorer +
 *  AI-svarsmotorer en tydlig sajt-entitet att hänga sidorna på. (SEO/GEO-audit) */
export function webSiteLd(lang: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: brandForLang(lang),
    url: SITE,
    inLanguage: lang,
    publisher: { '@type': 'Organization', name: 'DroneKoll', url: SITE },
  };
}

/**
 * FAQ i tre lager (iteration 3, WP-A — Kristoffers browsergenomgång):
 *   1. Guldoverride: src/content/faq-overrides/{ISO}.json (handskrivet, t.ex. SE)
 *   2. Mänskliga meningsmallar (faq.tpl.*) + regulators.json — hela meningar,
 *      ALDRIG fältdumpar, INGA råa URL:er, ingen keyRules-dubblering
 *   3. Koherens-vakt: språk vars mallar inte översatts än (Opus-grinden) får
 *      HELENGELSK FAQ (fråga+svar) — aldrig blandspråk
 */
import { faqOverride, credentialAnswer, loadRegulators, loadVisitorNotes } from './ingest';

/** Regelrad → mening: trimma, punktavsluta; gemener först för r2/r3 (ej akronymer). */
function ruleSentence(rule: string, lowerFirst: boolean): string {
  let s = rule.trim().replace(/[.;]\s*$/, '') + '.';
  if (lowerFirst && !/^[A-ZÅÄÖ]{2}/.test(s)) s = s.charAt(0).toLowerCase() + s.slice(1);
  return s;
}

export function buildFaq(page: PageEntry, opts: { interactiveMap?: boolean } = {}): FaqItem[] {
  const c = page.country;

  // Lager 1: guldoverride på sidans språk
  const gold = faqOverride(page.iso, page.lang);
  if (gold) return gold;

  // Lager 2: mänskliga mallar på sidans språk (faq.tpl.* finns nu ×27) +
  // lokaliserat landsnamn (page.displayName). Ingen koherens-vakt behövs.
  const lang = page.lang;
  // Engelsk bestämd artikel i löptext ("in the United States"): endast en-sidor,
  // flaggade ISO. Finska får dessutom {countryIn}/{countryGen} — dess mallar kan
  // inte använda nominativen i löptext (se countryParams).
  const cp = countryParams(page.iso, page.lang, page.displayName);
  const country = cp.country;
  const reg = loadRegulators()[page.iso.toUpperCase()];
  const items: FaqItem[] = [];

  // 1. Behörighet/licens. På en inaktuell sida är namnet landets eget
  //    (model.ts staleSafeContent), även i FAQPage-schemat.
  if (c.dronePilotCredentialName && reg) {
    const easa = page.iso.toUpperCase() !== 'GB' && /EASA|2019\/947/i.test(c.regulatoryBase ?? '');
    items.push({
      id: 'credential',
      q: t('faq.q.credential', lang, { ...cp }),
      a:
        credentialAnswer(page.iso, lang) ??
        t(easa ? 'faq.tpl.credential.easa' : 'faq.tpl.credential.other', lang, {
          ...cp,
          credential: c.dronePilotCredentialName,
          regulator: reg.regulator,
        }),
    });
  }

  // 2. Turist/utlänning — EASA-länder får enhetligt EU-svar + ev. nationell note
  //    (note APPENDAS i kod, aldrig via platshållare); icke-EASA får note-ram
  //    (faq.tpl.visitor.other) eller ärlig generisk fallback. note slås upp på
  //    EXAKT sidans språk (aldrig cross-lang-fallback) → aldrig blandspråk.
  if (reg) {
    const easaV = page.iso.toUpperCase() !== 'GB' && /EASA|2019\/947/i.test(c.regulatoryBase ?? '');
    const note = loadVisitorNotes()[page.iso.toUpperCase()]?.[lang];
    let a: string;
    if (easaV) {
      a = t('faq.tpl.visitor.easa', lang, { ...cp, regulator: reg.regulator });
      if (note) a += ' ' + note;
    } else if (note) {
      a = t('faq.tpl.visitor.other', lang, { ...cp, note, regulator: reg.regulator });
    } else {
      a = t('faq.tpl.visitor.generic', lang, { ...cp, regulator: reg.regulator });
    }
    items.push({ id: 'visitor', q: t('faq.q.visitor', lang, { ...cp }), a });
  }

  // 3. Viktigaste reglerna — SAMMANFATTNING av tre, aldrig hela listan igen.
  //    Inte när cellvakten slagit till: då är keyRules en inaktuell översättning
  //    och får inte heller nå FAQ:n eller FAQPage-schemat (vakt/celler).
  if (c.keyRules.length >= 3 && !page.cellStale) {
    items.push({
      id: 'rules',
      q: t('faq.q.rules', lang, { ...cp }),
      a: t('faq.tpl.rules.intro', lang, {
        ...cp,
        r1: ruleSentence(c.keyRules[0], false),
        // r2/r3 = false: injektionen kommer nu VERSALISERAD (mallen byter till
        // kolon-mönster "… : {r2}" så en versal standalone-mening passar). Fas 4.
        r2: ruleSentence(c.keyRules[1], false),
        r3: ruleSentence(c.keyRules[2], false),
      }),
    });
  }

  // 4. Var får jag inte flyga — TERNÄR + sidkarte-medveten (Cowork-QA R1 #1-2):
  // overlay-varianten lovar zoner "på denna sida" → kräver att sidkartan faktiskt
  // är interaktiv (annars ljög SE/ES-pending). NOTAM-länder lovar app-NOTAM;
  // bas-länder får inga app-datalöften alls. Går även in i FAQPage-JSON-LD.
  // notam/base-mallarna lovar "den officiella kartan under Källor" — utan
  // airspaceMapUrl (PH/ZA) finns ingen sådan länk, så de får nomap-varianten.
  const zonesKey =
    c.hasAirspaceOverlay && opts.interactiveMap
      ? 'faq.tpl.zones.overlay'
      : !c.airspaceMapUrl
        ? 'faq.tpl.zones.nomap'
        : c.hasNotam
          ? 'faq.tpl.zones.notam'
          : 'faq.tpl.zones.base';
  items.push({
    id: 'zones',
    q: t('faq.q.zones', lang, { ...cp }),
    a: t(zonesKey, lang, {
      ...cp,
      brand: brandForLang(lang),
    }),
  });

  // 5. Vem reglerar — regulators.json, ALDRIG dataSourceName/URL:er
  if (reg) {
    items.push({
      id: 'authority',
      q: t('faq.q.authority', lang, { ...cp }),
      a: reg.aviation
        ? t('faq.tpl.regulator.two', lang, { ...cp, regulator: reg.regulator, aviation: reg.aviation })
        : t('faq.tpl.regulator.one', lang, { ...cp, regulator: reg.regulator }),
    });
  }

  return items;
}
