// Where Anthropic offers Claude: its Supported Regions Policy (effective 2026-11-12, read 2026-12-27), which covers anyone physically in a country not on its list.
// The same lists as this account's document-reading sample. A visitor whose country cannot be told (XX, or no word from Cloudflare) or who comes through Tor (T1) counts as not served.
// Read the list again when the policy changes: https://www.anthropic.com/supported-countries
const COUNTRIES = ("AL DZ AD AO AG AR AM AU AT AZ BS BH BD BB BE BZ BJ BT BO BA BW BR BN BG BF BI CV KH CM CA CF TD CL CO "
  + "KM CG CD CR CI HR CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FJ FI FR GA GM GE DE GH GR GD GT GN GW GY HT HN HU IS IN ID "
  + "IQ IE IL IT JM JP JO KZ KE KI KW KG LA LV LB LS LR LY LI LT LU MG MW MY MV ML MT MH MR MU MX FM MD MC MN ME MA MZ NA NR "
  + "NP NL NZ NI NE NG MK NO OM PK PW PS PA PG PY PE PH PL PT QA RO RW KN LC VC WS SM ST SA SN RS SC SL SG SK SI SO SB ZA KR "
  + "SS ES LK SD SR SE CH TW TJ TZ TH TL TG TO TT TN TR TM TV UG UA AE GB US UY UZ VU VA VN ZM ZW").split(" ");
/** "Territories and dependencies of a listed country are also supported": those of the United States, France, the United Kingdom, the Netherlands, Denmark, Norway, Finland, New Zealand and Australia. Not Hong Kong or Macau: China is not on the list. */
const TERRITORIES = ("PR GU VI AS MP UM GF GP MQ RE YT PF NC WF PM BL MF TF AI BM IO VG KY FK GI MS PN SH TC GS GG JE IM "
  + "AW CW SX BQ FO GL SJ BV AX TK CX CC NF HM").split(" ");
/** Ukraine is on the list except Crimea (with Sevastopol), Donetsk, Kherson, Luhansk and Zaporizhzhia: their ISO 3166-2 codes, as Cloudflare gives a region. */
const UKRAINE_NOT = new Set(["43", "40", "14", "65", "09", "23"]);
const SERVED = new Set([...COUNTRIES, ...TERRITORIES]);

/** `cf`: what Cloudflare says of where a request comes from. */
export function served(cf: { country?: unknown; regionCode?: unknown } | null | undefined): boolean {
  const { country, regionCode } = cf ?? {};
  if (typeof country !== "string" || !SERVED.has(country)) return false;
  return country !== "UA" || (typeof regionCode === "string" && regionCode !== "" && !UKRAINE_NOT.has(regionCode));
}
