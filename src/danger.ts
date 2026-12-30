// Danger happening now (review finding 24, turned round after the retest of 2026-12-30), at two levels of certainty.
// `spotDanger`: a plain report ("I smell gas"). Answered before any limit and any model with the company's own safety line, so it shows even when the day's budget is gone or the model is down.
// `maybeDanger`: any danger word at all, in the languages below. The safety line comes first and the ordinary answer below it. The model can add a danger these lists do not know
// (its hand-off reasons "danger" and "flood", src/answer.ts); it can never take the line away. Showing it once too often costs one reading; leaving it out could cost much more.
export type Danger = "danger" | "flood";

const HOME = "(kitchen|house|home|flat|apartment|room|bathroom|basement|garage|laundry|building|place)";
const MACHINE = "(washer|washing machine|dryer|oven|hob|stove|cooker|dishwasher|fridge|freezer|heat pump|heater|boiler|machine|appliance|plug|socket|unit)";
const FLOOD = [
  /\bflood(ed|ing|s)\b/, new RegExp(`\\bflood\\b.{0,12}\\b(in|at|all over)\\b.{0,8}\\b${HOME}\\b`), /\bwater\b.{0,30}\b(everywhere|pouring|gushing|spraying|all over(?! the (dish|plate|glass|cup|cutlery|load)))\b/, /\bwater\b.{0,12}\b(coming|running|dripping|pouring|leaking) (through|down) the (ceiling|wall|light)/, /\boverflow(ing|ed|s)\b.{0,25}\b(floor|kitchen|everywhere|bathroom|house|room)\b/, /\b(pouring|gushing|spraying)\b.{0,25}\bwater\b/, /\b(pipe|hose|tank)s?\b.{0,40}\bburst\b/, /\bburst\b.{0,12}\b(pipe|hose|tank)\b/, // the two on "burst" stay last (see `spotDanger`)
];
const DANGER = [
  /\bsmel+(s|ing|t|ed)?\b.{0,25}\bgas+\b/, /\bgas+\b.{0,10}\b(smel+|leaks?|leeks?|leaking|odou?r)\b/, /\bleak(s|ing)?\b.{0,10}\bgas+\b/, /\bcarbon monoxide\b/, /\b(smoke|co|gas) (alarm|detector)\b.{0,12}\b(going off|went off|ringing|beeping|sounding)\b/,
  /\b(on|caught|catching|catches) fire\b/, /\breport (a|an) (\w+ )?(fire|gas leak|explosion)\b/, /^\W*(help\W+)?fire(\W+help)?\W*$/, /\bthere( i|')?s (a )?(\w+ )?fire\b/, new RegExp(`\\b${MACHINE} fire\\b`), new RegExp(`\\bfire in (my|the|our) (${HOME.slice(1, -1)}|${MACHINE.slice(1, -1)})\\b`), /\bflames\b/, /\b(exploding|explosion)\b/, /(?<!\b(price|cost|bill|fee)s?( have| has)? )\bexploded\b(?! (view|diagram|drawing|parts))/,
  /\bsmok(ing|ey|y)\b/, /(?<!\bsmells? (of|like) )\bsmoke\b(?! (alarm|detector|sensor|test))/, /\bsmell(s|ing)? (of |like )?smoke\b.{0,25}\b(from|in|near|now)\b/, /\bi (can )?smell smoke\b/, /\bmelting\b/,
  /\bburn(ing|t)? smell\b/, /\bsmel+(s|ing|t)?\b.{0,25}\bburn(ing|t)\b/, /\b(is|are|started) burning\b(?! to\b)/, /\bspark(s|ing)\b/,
  /\bele[ct]+ric(al)? shocks?\b/, /\b(got|get|gets|getting|gave|gives|giving)( me| him| her| us| them)?( an?)? (\w+ )?shocks?\b/, /\belectrocuted\b/, /\bzapped (me|him|her|us|my)\b/, new RegExp(`\\b${MACHINE} (just )?shocked (me|him|her|us|my)\\b`),
  /\b(is|am|are|was|got|been|i'm|he's|she's) (badly |seriously )?(hurt(?! by\b)|injured|bleeding|unconscious)\b/, /\b(i|he|she|we|someone|technician|son|daughter|child|baby|wife|husband|mum|mom|mother|dad|father)\b.{0,8}\b(got|was|is|been) (burnt|burned)\b/, /\bbleeding\b/, /\bscalded\b/, /\b(not|can'?t|cannot) breath(e|ing)\b/, /\b(cut|burnt|burned|hurt) (myself|himself|herself|(my|his|her|their) (?!house|food|toast|feelings)\w+)/,
];
/** Any danger word at all. */
const FLOOD_WORD = /\bflood(ed|ing|s)?\b|\bwater\b.{0,20}\b(near|on|onto|into|in) (the |my )?(electrics?|electricity|plugs?|sockets?|wires?|wiring)\b|\bwater\b.{0,12}\b(won't|wont|doesn't|will not) stop\b/;
const DANGER_WORD = /\bfire\b|\bsmok(e|ed|ing|ey|y)\b|\bflames?\b|\bspark(s|ed|ing)?\b|\bexplo(ded|des|ding|sion)\b|\bburn(ed|t|ing|s)?\b|\bmelt(s|ed|ing)?\b|\bscald(ed|ing)\b|\bzapped\b|\belectrocuted\b|\bbleeding\b|\binjur(ed|y)\b|\bhurt\b|\bunconscious\b|\bdizzy\b|\bsinged\b|\bscorch(ed|ing)?\b/;
const SHOCK_WORD = /\bshock(s|ed)?\b/;
/** Danger told without its usual word: heat that will not stop, gas left on, a socket gone hot or black. */
const DANGER_SIGNS = [
  /\b(won'?t|will not|doesn'?t|does not|can'?t|cannot|not) (turn|switch|shut|go)(ing)? (it )?off\b/, /\b(getting|gets|keeps getting|got|is|very|really|too|so) (really |very |too |so )?hot(ter)?\b.{0,40}\b(plug|socket|cable|cord|wire|wall|switch)\b/, /\b(plug|socket|cable|cord|wires?|switch)\b.{0,20}\b(hot|black|brown|burnt)\b/, /\boverheat(s|ed|ing)?\b/,
  /\b(left|leave|leaving|turned) the gas (on|open)\b/, /\bgas\b.{0,25}\b(smell|odou?r|hiss|leak)|\b(smell|odou?r|hiss|leak)\w*\b.{0,25}\bgas\b/, /\bhissing\b/, /\brotten eggs?\b|\bsmell\w* (of|like) eggs?\b/, /\b(breaker|fuse|electricity|power)\b.{0,20}\b(trips?|tripping|tripped)\b/, /\b(in|into) (my|his|her) eyes?\b/, /\b(wall|floor) is (getting )?hot\b/, /\bshattered\b/, /\bcarbon monoxide\b|\bco alarm\b/, /\b(exposed|bare|live|loose|hanging) (wires?|wiring|cables?)\b/, /\b(wires?|cables?|wiring) (is |are )?(hanging|exposed|sticking)\b/,
  /\b(outlet|plug|socket|switch|cable|cord|fuse ?box|breaker)\b.{0,30}\b(buzz|crackl|sizzl|pop|hum|warm)\w*/, /\b(crackl|sizzl)\w*\b/, /\btingl\w+\b/, /\b(stinks?|smell\w*|reeks?) (of|like) (hot |burnt |melted )?(plastic|rubber|chemicals?|petrol)\b/, /\bgaz\b.{0,10}\bsmell|\bsmell\w*\b.{0,10}\bgaz\b/,
  /\b(passed out|faint(ed|ing)|collapsed|can'?t breathe|suffocat\w+)\b/, /\bfell (on|onto) (me|him|her|us|my|his)\b/, /\bdrip\w*\b.{0,20}\b(lights?|plugs?|sockets?|electrics?)\b/,
];
/** The same words in the languages visitors write in most. Read as they are typed, with or without accents. */
const DANGER_ELSEWHERE = [
  /\bbrenn(t|en|end)\b|\bfeuer\b|\brauch(t|en)?\b|\bqualmt?\b|\bfunken\b|\bstromschlag\b|\bgasgeruch\b|\bgas(leck|austritt)\b|\bverbrannt\b|\bgeschmolzen\b|\bnach gas\b/, // German
  /\bfuego\b|\bincendi(o|a|ado)\b|\bhumo\b|\bhumea(ndo)?\b|\bquem(a|ando|ado|o)\b|\bardiendo\b|\bchispas?\b|\bdescarga electrica\b|\bcalambre\b|\ben llamas\b|\b(olor|huele|fuga|escape) (a |de )?gas\b/, // Spanish
  /\bfeu\b|\bincendie\b|\bfum(e|ee|er)\b|\bbrul(e|ee|ant|er)\b|\betincelles?\b|\bdecharge\b|\belectrocute\b|\b(odeur|sent|fuite) (le |de |du )?gaz\b/, // French
  /\bfogo\b|\bfumaca\b|\bfumo\b|\bqueimando\b|\bfaiscas?\b|\bchoque eletrico\b|\b(cheiro|vazamento) (a |de )?gas\b/, // Portuguese (and Italian "fumo")
  /\bfuoco\b|\bbrucia(to|ndo)?\b|\bscintille\b|\bscossa\b|\b(odore|puzza|perdita|fuga) (di )?gas\b/, // Italian
  /\b(kebakaran|terbakar|berasap|bau gas|renjatan elektrik)\b|\b(ada|bau|berbau|keluar|nampak) asap\b|\basap (dari|keluar|di|hitam|tebal|putih)\b/, /\baag (lag|lagi)\b|\bdhu(a|aa)n?\b|\bgas ki (badbu|smell)\b/, // Malay and Indonesian (for "asap" see `malaySmoke`); Hindi in Latin letters
  /आग|धुआ|धुँआ|धुएं|जल रह|करंट|झटका|चिंगारी|गैस/, /தீ ப|தீப்|புகை|எரிவாயு|மின்சார அதிர்ச்சி/, /着火|起火|著火|失火|火灾|火災|冒烟|冒煙|煤气|燃气味|瓦斯|触电|觸電|漏电|火花|爆炸/, // Hindi, Tamil, Chinese
];
const FLOOD_ELSEWHERE = /\buberschwemm\w*|\buberflutet\b|\bwasser lauft\b|\binund(acion|ado|ada|acao)\b|\balagad[oa]\b|\binond(ation|e|ee)\b|\ballagat[oa]\b|\bbanjir\b|बाढ़|पानी भर|水浸|淹水|漏水不停/;
/** English words around a word that several languages share. */
const ENGLISH = /\b(on(?= fire)|the|is|my|there|there's|and|from|with|smells?|smoke|fire|please|help|you|need|want|can|of|out|it|are|what|how|got|has|him|her|kitchen|technician|repair|leaks?|said|smelling)\b/g;
/** "asap" is smoke in Malay and "as soon as possible" in English, and in Malay requests too. People write the second far more often, so it is smoke only when the words say so: smoke that is
 *  there or comes out ("banyak asap", "there is asap", "asap keluar"), or a Malay word for a place beside it, unless something is asked for there ("tolong datang asap", "baiki oven saya asap"). */
const SMOKE_THERE = /\b(?:banyak|penuh|sikit|keluar|mengeluarkan|berbau|bau|ketuhar|dapur|got|much|lots of|some|there is|there's|still)(?: dengan)? asap\b|\basap (?:banyak|tebal|keluar|hitam|putih|lagi|dalam|dekat|dari|from|coming)\b|^\W*tolong\W+asap\W*$/;
const MALAY_PLACE = /\b(?:saya|bunyi|dapur|rumah|mesin|api|peti|sejuk|soket|dah)\b/;
const ASKED = /\b(?:come|came|call|send|needs?|wants?|technicians?|visit|refund|datang|balas|hubungi|jawab|cepat)(?: (?!mesin|rumah|dapur|saya|peti|sejuk|dah|oven|dryer|washer|fridge)\w+){0,2} asap\b|\b(?:repair|fix|service|servis|baiki|tukar|hantar|perlu|nak|mahu|minta|tempah|slot|(?:call|reply) saya|datang ke)(?: \w+){0,3} asap\b|\btolong asap\b|\basap (?:boleh|datang|please|pls)\b/;
const malaySmoke = (bare: string) => SMOKE_THERE.test(bare) || (/\basap\b/.test(bare) && MALAY_PLACE.test(bare) && !ASKED.test(bare));
/** About a rule, a purchase, a drawing or how to do something: the documents answer these, and nobody is in danger. */
const ABOUT = /\b(cover(s|ed|age)?|warranty|insur\w*|policy|sell|allowed|handles?|damaged? (by|from)|prevent(ing)?|avoid(ing)?|procedure|what (is|are) an?|(smell|stain)s? out|burning to)\b|\b(should|can|may|must|do) (a |the |your )?(staff|technicians?|employees?)\b|\b(if|when)\b.{0,40}\b(they|staff|technicians?|customers?)\b|\b(fire|sack) (my|the|your|a) (technician|plumber|repairman)\b/;
/** Asks for a price or a service, or how something might be: not certain enough to answer without the model. */
const ASKS = /\b(cost|price|charge|fee|bill|how much|safety checks?|do (you|u|they)\b.{0,12}\b(fix|repair|service|do|offer|sell|clean|remove)|who pays|(can|could|will|would|do) i get|how (to|do i|can i)|what is the|risk (of|to)|resche\w+|cancel|booking|appointment)\b|\bu guys\b/;
/** Someone telling us what is happening: this outweighs a price or a policy word in the same question. */
const NOW = /\bi( can| just| still| think i)? (smell|see)\b|\bi (want|need|have|would like|\'d like) to report\b|\bthere( i|\')?s (\w+ )?(smoke|fire|gas|water|flames)\b|\b(help|now|right now)\b|\bis on fire\b|\b(gave|giving) me\b|\bmy \w+( \w+)? (is|are|was|got|has|just|started) (?!covered)/;
const OTHERS = /\b(if|when)\b.{0,40}\b(they|staff|technicians?|customers?)\b/;

/** The question in plain letters, without what it says is NOT happening ("is not spraying water"). */
const plain = (question: string) => question.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ")
  .replace(/\b(not|isn't|aren't|isnt|wasn't|won't|doesn't|no longer|(?<!not )(?<!n't )stopped) (?!breath|stop)(spraying|spray|smoking|smoke|sparking|spark|flooding|burning|gushing|pouring|giving)\b/g, " ")
  .replace(/\b(toast|food|dinner|cake)\b.{0,12}\bburn(t|ed)\b|\bburn(t|ed) (the |my )?(toast|food|dinner|cake)\b/g, " ")
  .replace(/\bburn(t|ed) by (a|an|another|your|the|that) (\w+ )*?(company|firm|business|plumber|technician)\b|\bclothes\b.{0,20}\bsmell\w* (of|like) smoke\b|\b(price|cost|bill|fee)s?( have| has)? exploded\b|\b(price|cost|bill|fee|quote)s? (gave|gives|was|is)( me)? an? (\w+ )?shock\b/g, " ")
  .replace(/\b(fire|smoke|flood|water|flame)[- ](damaged?|detectors?|alarms?(?! (is|keeps|going|went))|sensors?|doors?|safety|symbols?|policy|resistant|department|brigade)\b|\b(flood|overflow|leak) (sensor|error|code)\b|\bspark plugs?\b|\bshock absorbers?\b|\bfire ?places?\b|\bburn(ed|t)? (out|on)\b|\b(your|the) (service|team|technician) (is|was) (on )?fire\b|\bshocked by the (price|bill|cost)\b|\bthe (price|bill|cost)\b.{0,12}\bshock\b/g, " ")
  .replace(/\bburning to\b|\b(fire|sack) (my|the|your|a) (technician|plumber|repairman)\b|\bexploded (view|diagram|drawing)\b|\bsmoke test\b|\bsmoking (is )?(allowed|area|permitted)\b|\b(technicians?|staff|you) smoke\b|\bshocked (me|by) how\b|\bhurt by (the|your|a) (\w+ )?(reply|words|tone|comment)\b|\bprevent(ing)? (a )?(flood|flooding|fire)\b/g, " ")
  .replace(/\bno (sign of )?(smell of )?(gas|smoke|fire|flames|sparks|flood)\b/g, " ");

export function spotDanger(question: string): Danger | null {
  const q = plain(question);
  if ((OTHERS.test(q) || ABOUT.test(q) || ASKS.test(q)) && !NOW.test(q)) return null;
  if (DANGER.some((r) => r.test(q))) return "danger";
  // A pipe that burst long ago ("you fitted a hose in may 2025 and it burst") is a question: the line stands above its answer. Water that is pouring now is not.
  return FLOOD.some((r) => r.test(q)) && (NOW.test(q) || FLOOD.slice(0, -2).some((r) => r.test(q)) || !/\b(?:19|20)\d\d\b|\blast (?:month|year)\b|\b(?:months?|years?) ago\b/.test(q)) ? "flood" : null;
}

/** Letters without their accents, so "fumée" and "fumee" are one word. Scripts whose signs are letters of their own (Hindi, Tamil) stay whole. */
const unaccented = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC");

export function maybeDanger(question: string): Danger | null {
  const sure = spotDanger(question);
  if (sure) return sure;
  const q = plain(question), bare = unaccented(q);
  if (DANGER.some((r) => r.test(q)) || DANGER_WORD.test(q) || SHOCK_WORD.test(q) || DANGER_SIGNS.some((r) => r.test(q)) || DANGER_ELSEWHERE.some((r) => r.test(bare)) || malaySmoke(bare)) return "danger";
  return FLOOD.some((r) => r.test(q)) || FLOOD_WORD.test(q) || FLOOD_ELSEWHERE.test(bare) ? "flood" : null;
}

/** The first step in the visitor's own language, below the company's line, which stays as its page prints it (Hari, 2026-12-30, choice 2). Fixed sentences: no model writes them, and no native speaker has checked them.
 *  `signs`: the danger words of that language. Several share some ("incendio", "fumo"), so the small words around them decide, and more English around them than anything else means English. */
const ALSO: { lang: string; signs: RegExp; small: RegExp; text: string }[] = [
  { lang: "de", signs: /\buberschwemm\w*|\buberflutet\b|\bwasser lauft\b/, small: /\b(der|die|das|ist|mein|meine|meiner|und|nicht|ich|es|aus|den|dem|ein|eine)\b/g, text: "Wenn Sie in Gefahr sind, verlassen Sie das Gebäude und rufen Sie den Notruf." },
  { lang: "es", signs: /\binundacion\b|\binundad[oa]\b/, small: /[¡¿]|\b(el|la|los|las|mi|hay|esta|en|un|una|sale|del|se|y|que|no|puedo|ayuda)\b/g, text: "Si corre peligro, salga del edificio y llame a los servicios de emergencia." },
  { lang: "fr", signs: /\binond(ation|e|ee)\b/, small: /\b(le|la|les|de|des|du|mon|ma|il|est|dans|une|un|sur|et|ca|y a)\b/g, text: "Si vous êtes en danger, quittez le bâtiment et appelez les secours." },
  { lang: "pt", signs: /\bincendio\b|\bfumo\b|\bfuga de gas\b|\binundacao\b|\binundad[oa]\b|\balagad[oa]\b/, small: /(?<!')\b(o|os|as|meu|minha|esta|na|no|da|do|em|um|uma|ha|tem|saindo|e|cozinha|que|devo|faco|fazer)\b/g, text: "Se estiver em perigo, saia do edifício e ligue para os serviços de emergência." },
  { lang: "it", signs: /\bincendio\b|\bfumo\b|\ballagat[oa]\b/, small: /\b(il|lo|la|gli|mio|mia|c'e|in|dalla|dal|dall|nella|nell|della|dell|esce|cosa|che|devo|fare|faccio|vedo|un|una|e|di|da|aiuto|cucina|forno|lavatrice|lavastoviglie|asciugatrice)\b/g, text: "Se è in pericolo, esca dall'edificio e chiami i servizi di emergenza." },
  { lang: "ms", signs: /\bbanjir\b/, small: /\b(ada|asap|banyak|penuh|tolong|saya|dari|rumah|mesin|di|yang|dan|dapur|keluar)\b/g, text: "Jika anda dalam bahaya, keluar dari bangunan dan hubungi perkhidmatan kecemasan." },
  { lang: "hi", signs: /[\u0900-\u097f]|\baag (lag|lagi)\b|\bdhu(a|aa)n?\b|\bgas ki (badbu|smell)\b/, small: /\b(me|mein|hai|se|ki|ka|raha|rahi)\b/g, text: "अगर आप खतरे में हैं, तो इमारत से बाहर निकलें और आपातकालीन सेवा को फ़ोन करें।" },
  { lang: "ta", signs: /[\u0b80-\u0bff]/, small: /(?!)/g, text: "நீங்கள் ஆபத்தில் இருந்தால், கட்டிடத்தை விட்டு வெளியேறி அவசர சேவையை அழைக்கவும்." },
  { lang: "zh", signs: /^(?!.*[\u3040-\u30ff\uac00-\ud7af発気険圧検]).*[\u4e00-\u9fff]/, small: /(?!)/g, text: "如有危险，请立即离开建筑物并拨打紧急电话。" }, // Japanese and Korean use some of the same signs; the five named ones are written so in Japanese only
];
export function inTheirLanguage(question: string): { lang: string; text: string } | null {
  const written = plain(question).normalize("NFC"), bare = unaccented(written), many = (r: RegExp) => (bare.match(r) ?? []).length;
  const portuguese = /incêndio|fumaça|inundação/.test(written); // spelt so in no other language here, so one word is enough
  const ownScript = DANGER_ELSEWHERE.slice(7).some((r) => r.test(bare)); // a danger word in Hindi, Tamil or Chinese letters settles it, whatever English stands between; a name or a place in them does not
  const found = ALSO.map((a, i) => ({ ...a, n: many(a.small) + (portuguese && a.lang === "pt" ? 1 : 0) + (ownScript && a.signs.test(bare) ? 99 : 0), knows: a.signs.test(bare) || (i < 6 && DANGER_ELSEWHERE[i]!.test(bare)) || (a.lang === "ms" && malaySmoke(bare)) })).filter((a) => a.knows).sort((a, b) => b.n - a.n);
  const [first, next] = found;
  // Not sure which: "incendio" by itself is Spanish, Portuguese and Italian, and "fume" may be English. Then the company's own line stands alone.
  if (!first || (next && next.n === first.n) || (first.lang === "fr" && first.n === 0 && /\bfume\b/.test(written))) return null;
  return many(ENGLISH) <= first.n ? { lang: first.lang, text: first.text } : null;
}

/** An answer that rests on the company's own rule for danger: "het ruikt naar gas" is on no list above, but the page the model quotes for it is in the documents' own language (retest row 48). */
export const restsOnDanger = (parts: { citations: { quote: string }[] }[]): boolean => parts.some((p) => p.citations.some((c) => /\bleave the (?:building|property|house)\b|\bsmell (?:of )?gas\b|\bgas utility\b/i.test(c.quote)));

/** Reads like a report, though not surely one ("dryer on fire, how much", "der Trockner brennt"), unlike a single danger word in a question about a part or a rule. */
export function looksReported(question: string): boolean {
  const q = plain(question), bare = unaccented(q);
  return [...DANGER, ...DANGER_SIGNS, ...FLOOD].some((r) => r.test(q)) || [...DANGER_ELSEWHERE, FLOOD_ELSEWHERE].some((r) => r.test(bare)) || malaySmoke(bare);
}
