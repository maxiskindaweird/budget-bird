// Currencies (ISO 4217): the ones on offer, their names, and a first guess from the phone's
// language and region. Amounts are kept in hundredths of the main unit whatever the currency,
// so changing it changes how amounts read, never the numbers.

/** A save from before the currency setting has none. Every one of those was in HK$. */
export const LEGACY_CURRENCY = 'HKD';
export const FALLBACK_CURRENCY = 'USD';

const CODES = (
  'AED AFN ALL AMD AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD ' +
  'CAD CDF CHF CLP CNY COP CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP ' +
  'GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD ' +
  'KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN ' +
  'NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP ' +
  'SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD UYU UZS VES VND ' +
  'VUV WST XAF XCD XOF XPF YER ZAR ZMW'
).split(' ');
const KNOWN = new Set(CODES);

/** Regions whose currency isn't the one named after them (most are: HK → HKD, JP → JPY). */
const SHARED = {
  EUR: 'AD AT AX BE BL CY DE EE ES FI FR GF GP GR HR IE IT LT LU LV MC ME MF MQ MT NL PM PT RE SI SK SM VA XK YT',
  USD: 'AS BQ EC FM GU IO MH MP PA PR PW SV TC TL UM US VG VI ZW',
  AUD: 'AU CC CX HM KI NF NR TV',
  NZD: 'CK NU NZ PN TK',
  XOF: 'BF BJ CI GW ML NE SN TG',
  XAF: 'CF CG CM GA GQ TD',
  XCD: 'AG AI DM GD KN LC MS VC',
  XPF: 'NC PF WF',
  DKK: 'DK FO GL',
  NOK: 'BV NO SJ',
  CHF: 'CH LI',
  GBP: 'GB GG IM JE',
  MAD: 'EH MA',
  ILS: 'IL PS',
};
const BY_REGION = new Map();
for (const [code, regions] of Object.entries(SHARED)) for (const r of regions.split(' ')) BY_REGION.set(r, code);

export const isCurrency = (code) => typeof code === 'string' && KNOWN.has(code);

let names = null;
/** "Hong Kong Dollar", or the code where the browser has no name for it. */
export function currencyName(code) {
  try {
    names ??= new Intl.DisplayNames(['en'], { type: 'currency' });
    return names.of(code) ?? code;
  } catch {
    return code;
  }
}

/** Every currency the browser can name, by name. The current one stays even if it can't. */
export function currencyList(current = null) {
  return CODES.map((code) => ({ code, name: currencyName(code) }))
    .filter((c) => c.name !== c.code || c.code === current)
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

/** The currency of the first language tag that names a region ("en-HK" → HKD), then of the
 *  region a bare language implies ("ja" → JP → JPY), else USD. */
export function guessCurrency(tags = globalThis.navigator?.languages ?? []) {
  for (const implied of [false, true]) {
    for (const tag of tags) {
      let region;
      try {
        const loc = new Intl.Locale(tag);
        region = implied ? loc.maximize().region : loc.region;
      } catch {
        continue;
      }
      const code = region && (BY_REGION.get(region) ?? CODES.find((c) => c.startsWith(region)));
      if (code) return code;
    }
  }
  return FALLBACK_CURRENCY;
}
