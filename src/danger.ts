// Danger happening now (review finding 24, turned round after the retest of 2026-12-30), at two levels of certainty.
// `spotDanger`: a plain report ("I smell gas"). Answered before any limit and any model with the company's own safety line, so it shows even when the day's budget is gone or the model is down.
// `maybeDanger`: any danger word at all, in the languages below. The safety line comes first and the ordinary answer below it. The model can add a danger these lists do not know
// (its reasons "danger", "flood", "hazard", "swallowed" and "breaker", src/answer.ts) and say which one it is where a list is not sure (`lineFor`); it can never take the line away. Showing it once too often costs one reading; leaving it out could cost much more.
/** "danger": gas, fire or smoke, or not clear which: leave. "flood": water that spreads. "hazard": a shock, a smell of chemicals or an injury, with none of the first in it.
 *  "swallowed", "heat_pump" (it hisses, or smells of chemicals) and "breaker" (an appliance that trips it): agreed 2 Jan 2027, each with its own line. */
export type Danger = "danger" | "flood" | "hazard" | "swallowed" | "heat_pump" | "breaker";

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
  /\b(not|can'?t|cannot) breath(e|ing)\b/,
];
const HAZARD = [
  /\bele[ct]+ric(al)? shocks?\b/, /\b(got|get|gets|getting|gave|gives|giving)( me| him| her| us| them)?( an?)? (\w+ )?shocks?\b/, /\belectrocuted\b/, /\bzapped (me|him|her|us|my)\b/, new RegExp(`\\b${MACHINE} (just )?shocked (me|him|her|us|my)\\b`),
  /\b(is|am|are|was|got|been|i'm|he's|she's) (badly |seriously )?(hurt(?! by\b)|injured|bleeding|unconscious)\b/, /\b(i|he|she|we|someone|technician|son|daughter|child|baby|wife|husband|mum|mom|mother|dad|father)\b.{0,8}\b(got|was|is|been) (burnt|burned)\b/, /\bbleeding\b/, /\bscalded\b/, /\b(cut|burnt|burned|hurt) (myself|himself|herself|(my|his|her|their) (?!house|food|toast|feelings)\w+)/,
];
const SOMEBODY = "\\b(?:i|he|she|they|we|someone|somebody|son|daughter|child|children|kids?|baby|toddler|boy|girl|nephew|niece|grand(?:son|daughter|child)|brother|sister|wife|husband|mum|mom|mother|dad|father|guest|old|dog|puppy|cat|kitten|pet)(?:'s|'ve)?(?: (?:has|have|had|just|only|may|might|must|could|accidentally|maybe|probably|also|who))* ";
const PRODUCT = "\\b(?:tablets?|tabs?|pods?|capsules?|detergents?|rinse ?aid|descalers?|limescale remover|(?:dishwasher|softener) salt|(?:washing|dishwasher|laundry) (?:powder|liquid|gel)|softener|bleach|cleaners?|cleaning (?:fluid|liquid)|chemicals?|refrigerant|antifreeze|batter(?:y|ies))\\b";
/** Something swallowed, by a person or a pet: never a machine that "ate" a sock. */
const SWALLOWED = [
  new RegExp(`${SOMEBODY}(?:swallowed|ingested)\\b(?! (?:hard|(?:my|his|her|their) (?:pride|words)))`), new RegExp(`${SOMEBODY}(?:ate|eaten|drank|drunk|chewed|licked|sucked|bit)\\b.{0,30}${PRODUCT}`),
  new RegExp(`${PRODUCT}.{0,20}\\b(?:swallowed|eaten|drunk|ingested) by\\b`), new RegExp(`${PRODUCT}.{0,15}\\bin (?:his|her|their|its|my) mouth\\b`), new RegExp(`^(?:\\W*(?:help|please|hi|hello)\\W+)?(?:just |accidentally )?swallowed\\b.{0,30}${PRODUCT}`),
];
const MAY_SWALLOW = new RegExp(`${SOMEBODY}(?:swallow|eat|drink|ingest|lick)s?\\b(?! (?:off|from)\\b| (?:the |a |his |her |my |our |their |clean |dirty )*(?:plates?|dishes|dish|bowls?|pans?|cups?|glass(?:es)?|cutlery|spoons?|forks?)\\b)`), A_PRODUCT = new RegExp(PRODUCT);
/** The same in the other languages, read without accents. For each: the verbs that say "swallowed" and nothing else; those for eating, drinking and licking; the products. The line needs a verb and a product
 *  near each other; for a thing these lists do not know, the model says "swallowed". */
const SWALLOWED_ELSEWHERE: { sure: string; ate: string; product: string }[] = [
  { sure: "\\b(?:(?:ver|ge|runterge)?schluck(?:t|te|en|st)|verschluckte?n?)\\b", ate: "\\b(?:ge)?trunken\\b|\\btrink(?:t|e|en)\\b|\\btrank\\b|\\bgegessen\\b|\\bisst\\b|\\baß|\\b(?:ge)?fressen\\b|\\bfrisst\\b|\\b(?:ab|auf)?ge(?:leckt|lutscht|kaut)\\b|\\bim mund\\b",
    product: "\\b(?:\\w*(?:tabletten?|tabs?|pods?|kapseln?|klarspuler|spuli|entkalker|weichspuler|reiniger|knopfzellen?|batterien?|chemikalien?)|(?:\\w*(?:wasch|spul|reinigungs|bleich|putz|kalte|frostschutz))mittel|waschpulver|spulmaschinensalz|regeneriersalz|chlor)\\b" }, // German
  { sure: "\\btrag(?:o|a|ar|ado|aron|ue)\\b|\\bingeri(?:do|r|o)\\b", ate: "\\bbebi(?:o|do|eron)\\b|\\btom(?:o|ado)\\b|\\bcomi(?:o|do|eron)\\b|\\b(?:chup|lami|mordi|mastic)(?:o|do|ado)\\b|\\b(?:en|a) la boca\\b",
    product: "\\b(?:pastillas?|tabletas?|capsulas?|detergente|jabon|abrillantador|limpiador|lejia|cloro|blanqueador|suavizante|descalcificador|antical|sal (?:del?|para) (?:el )?(?:lavavajillas|lavaplatos)|pilas?|baterias?|(?:producto )?quimicos?)\\b" }, // Spanish
  { sure: "\\bavale(?:e|es|r|nt)?\\b|\\bingere(?:e|r)?\\b", ate: "\\bbu\\b|\\bboi(?:t|re)\\b|\\bmange(?:e|r)?\\b|\\b(?:lech|suc|mach|croqu)e(?:e)?\\b|\\bdans la bouche\\b",
    product: "\\b(?:pastilles?|tablettes?|capsules?|dosettes?|lessive|detergent|liquide (?:de )?(?:vaisselle|rincage)|produits?|nettoyant|detartrant|javel|adoucissant|sel (?:regenerant|(?:pour|de) (?:le )?lave-vaisselle)|piles?|poudre)\\b" }, // French
  { sure: "\\bengol(?:iu|ir|e|ido|i|eu)\\b|\\bingeri(?:u|do|r)\\b", ate: "\\bbebe(?:u|r)\\b|\\bbebido\\b|\\btomou\\b|\\bcomeu\\b|\\b(?:lambeu|chupou|mordeu|mastigou)\\b|\\bna boca\\b",
    product: "\\b(?:pastilhas?|tabletes?|capsulas?|detergente|sabao|abrilhantador|secante|limpador|lixivia|agua sanitaria|alvejante|amaciante|descalcificante|sal (?:da|para) (?:a )?maquina|pilhas?|baterias?|(?:produto )?quimicos?)\\b" }, // Portuguese
  { sure: "\\bingo(?:iato|ia|iare)\\b|\\binghiott(?:ito|e|ire)\\b|\\bingerito\\b", ate: "\\bbevuto\\b|\\bbeve\\b|\\bmangiato\\b|\\b(?:leccato|succhiato|masticato|morso)\\b|\\bin bocca\\b",
    product: "\\b(?:pastigli[ae]|compress[ae]|capsul[ae]|detersivo|detergente|brillantante|anticalcare|candeggina|ammorbidente|sapone|sale (?:della|per la|per) lavastoviglie|pil[ae]|batteri[ae]|prodott[oi])\\b" }, // Italian
  { sure: "\\b(?:ter|me|di)?(?:telan|nelan)\\b", ate: "\\b(?:ter|di|me)?minum\\b|\\b(?:ter|di|me)?makan\\b|\\b(?:ter|di|men)?jilat\\b|\\b(?:dalam|ke) mulut\\b",
    product: "\\b(?:tablet|tab|pil|kapsul|pod|deterjen|detergen|detergent|sabun|(?<!mesin )pencuci|pembersih|peluntur|pemutih|pelembut|bateri|baterai|bahan kimia|serbuk)\\b" }, // Malay and Indonesian
  { sure: "\\bnigal\\b", ate: "\\b(?:pi|pee|kha|chaat) (?:li|liya|liye|gaya|gayi|raha|rahi)\\b", product: "\\b(?:goli|tablet|detergent|sabun|powder|bleach|liquid|battery|capsule)\\b" }, // Hindi in Latin letters
  { sure: "निगल", ate: "(?:पी|खा|चाट) (?:लि|ली|गय|गई|रह)|मु[ंँ]ह में", product: "गोली|टैबलेट|टेबलेट|डिटर्जेंट|डिटर्जेन्ट|साबुन|पाउडर|ब्लीच|बैटरी|कैप्सूल|केमिकल|लिक्विड" }, // Hindi
  { sure: "விழுங்", ate: "குடித்|குடிச்|சாப்பிட்|நக்கி|வாயில்", product: "மாத்திரை|டேப்லெட்|டிடர்ஜென்ட்|டிடர்ஜெண்ட்|சோப்|சவர்க்கார|பவுடர்|ப்ளீச்|பேட்டரி|கேப்சூல்" }, // Tamil
  { sure: "吞|[误誤][食服]|咽下", ate: "喝|吃(?![饭飯])|舔|嘴[里裡]", product: "洗碗[机機]?[片块塊粉液盐鹽精]|洗[洁潔]精|洗衣(?:[液粉球珠皂片]|凝珠)|凝珠|洗[涤滌]|清[洁潔][剂劑]|[洁潔][厕廁]|漂白|消毒[液水]|漂洗[剂劑]|亮碟|[电電]池|除垢|柔[顺順软軟][剂劑]|[药藥]片" }, // Chinese
];
const SWALLOW_PAIRS = SWALLOWED_ELSEWHERE.map(({ sure, ate, product }) => new RegExp(`(?:${sure}|${ate}).{0,45}(?:${product})|(?:${product}).{0,45}(?:${sure}|${ate})`));
/** A machine that "swallowed" a coin or its detergent: it is what the sentence begins with, and nobody else is in it. */
const MACHINE_ATE = /^\W*(?:(?:die|der|meine?|unsere?|la|el|mi|nuestra|ma|mon|le|notre|a|o|minha|nossa|mia|il|nostra)\s(?:mi[ao]\s|minha\s)?)?(?:waschmaschine|spulmaschine|geschirrspuler|trockner|maschine|lavadora|lavavajillas|lavaplatos|secadora|machine|lave-?\s?(?:linge|vaisselle)|maquina|lavatrice|lavastoviglie|asciugatrice|mesin)\b|^(?:我家?的?|[这這那][台个個])?(?:洗衣|洗碗|烘干)[机機](?![片块塊粉])/;
const SOMEBODY_ELSEWHERE = /\b(?:kind(?:er)?|sohn|tochter|baby|junge|madchen|enkel\w*|hund|katze|hij[oa]s?|nin[oa]s?|nietos?|nietas?|bebe|perr[oa]|gat[oa]|fils|fille|enfants?|chien|chat|filh[oa]s?|criancas?|cachorr[oa]|figli[oae]|bambin[oaie]|cane|gatt[oa]|anak|bayi|cucu|anjing|kucing|beta|bete|beti|bachch?[aei]|ich|j'ai|ho)\b|孩|[儿兒]子|女[儿兒]|[宝寶]{2}|[狗猫貓他她]/;
const byTheMachine = (bare: string) => MACHINE_ATE.test(bare) && !SOMEBODY_ELSEWHERE.test(bare);
const swallowedElsewhere = (bare: string) => SWALLOW_PAIRS.some((r) => r.test(bare)) && !byTheMachine(bare);
/** "Der Hals brennt" after it is no fire. */
const BURNS = "(?:brenn\\w*|quem\\w*|ard(?:e|en|iendo)|brul\\w*|queima\\w*|brucia\\w*)", THROAT = "(?:hals|mund|kehle|zunge|garganta|boca|lengua|lingua|gorge|bouche|langue|gola|bocca|mulut|tekak|lidah)";
const THROAT_BURNS = new RegExp(`\\b${THROAT}\\b.{0,15}\\b${BURNS}|\\b${BURNS}\\b.{0,15}\\b${THROAT}\\b`, "g");
/** "What if": a question about it, in the other languages. */
const IF_ELSEWHERE = /\b(?:wenn|falls|kalau|jika|agar)\b|\bsi (?:mi|mon|ma|el|un|une|la|le|l')|\bse (?:o|a|os|um|uma|meu|minha|mio|mia|il|un|una)\b|अगर|यदि|如果|万一|萬一|假如/;
/** The heat pump's manual, page 3: a smell of refrigerant or chemicals near it, or a hiss. */
const HEAT_PUMP = /\bheat ?pump\b|\bhp-?12\b|\boutdoor unit\b|\brefrigerant\b/;
const HISS = /\bhiss(es|ing)?\b/, CHEMICAL = /\b(stinks?|smell\w*|reeks?|odou?r|fumes)\b.{0,30}\b(chemicals?|refrigerant)\b|\b(chemicals?|refrigerant)\b.{0,15}\b(smell\w*|odou?r|stink|fumes)\b/, REFRIGERANT_OUT = /\b(leak\w*|losing)\b.{0,15}\brefrigerant\b|\brefrigerant\b.{0,15}\bleak\w*\b/;
const fromTheHeatPump = (q: string) => HEAT_PUMP.test(q) && (HISS.test(q) || CHEMICAL.test(q) || REFRIGERANT_OUT.test(q));
/** An appliance that trips the breaker or blows the fuse, in either word order. Not a work trip, and nobody who trips over a cord. */
const SUPPLY = "(?:breakers?|fuses?|electrics?|electricity|power|circuit|rcd|gfci|mcb|trip ?switch)";
const AT_ITS_START = "\\b(?:when(?:ever)?|(?:every|each) time|as soon as|once|if) (?:i|we|you|the|my|our)\\b.{0,25}\\b(?:starts?|started|(?:turn|switch|put)(?:ed|s)?\\b.{0,20}\\bon|used?|using|runs?|running|plug(?:ged)?|comes? on|spins?)\\b";
const GOES_OUT = `\\b(?:power|electricity|electrics|breakers?|trip ?switch|(?:the|house|all|our|my) lights)\\b (?:(?:in|to) the \\w+ )?(?:just |always |then |suddenly |keeps? )?(?:cut(?:s|ting)?|goes|go|going|went|switch(?:es|ed)|turns|shuts?|kicks?|drops?) (?:out|off|down)\\b`;
const BREAKER = [
  /\b(breakers?|fuses?|electrics?|electricity|power|circuit|rcd|gfci|mcb)\b.{0,20}\b((?<!\b(work|business|day|round|road) )trips?|tripping|tripped|blows?|blew|blown|blowing)\b|\b((?<!\b(work|business|day|round|road) )trips?|tripping|tripped|blows?|blew|blown|blowing)\b(?! (over|on)\b).{0,12}\b(breakers?|fuses?|electrics?|electricity|power|circuit|rcd|gfci|mcb)\b/,
  new RegExp(`${GOES_OUT}.{0,15}${AT_ITS_START}|${AT_ITS_START}.{0,40}${GOES_OUT}`), new RegExp(`\\b${MACHINE} (?:just |always |keeps? |now )*mak(?:es|ing) the (?:\\w+ )?lights go (?:out|off)\\b`),
  new RegExp(`\\b(?:(?:knock|kick|flip|throw)(?:s|ing) (?:off |out )?|(?:takes|taking|took) out |(?:${MACHINE} |keeps )(?:cuts|cutting) (?:off |out )?)(?:the |my |our )?(?:main )?(?:circuit )?${SUPPLY}\\b(?! (?:use|usage|costs?|bills?|cord|cable|consumption|for)\\b)`),
  new RegExp(`\\b(?:${MACHINE} (?:always |also )?|^)(?:turn|shut|switch)s (?:off )?(?:the |my |our )?(?:main )?(?:circuit )?${SUPPLY}\\b`.replace("switch)s", "switche)s")), // "the oven shuts off the breaker", "turns off the breaker each time"
  /\b(?<!\b(?:where|how|which way)\b.{0,15})fuses? (?:just |always |keeps? |has |again )*(?:goes|went|gone|going)\b(?! (?:in|into|inside|on|to|up|down|missing|here|there|with|where|under|behind)\b)/, /\b(?:breakers?|trip ?switch)\b (?:won't|wont|will not|doesn't|does not) (?:stay|stop|reset|hold)\b|\btrip ?switch (?:just |always |keeps? )*(?:goes|went|going)\b/, /\bbreakers? (?:just |always |keeps? |has |again )*pop(?:s|ped|ping)?\b(?! (?:noise|sound)s?)/,
];
const tripsTheElectrics = (q: string) => BREAKER.some((r) => r.test(q));
/** Any danger word at all. */
const DRIPS_ON_IT = /\bdrip\w*\b.{0,20}\b(lights?|plugs?|sockets?|electrics?)\b/;
const FLOOD_WORD = /\bflood(ed|ing|s)?\b|\bwater\b.{0,20}\b(near|on|onto|into|in) (the |my )?(electrics?|electricity|plugs?|sockets?|wires?|wiring)\b|\bwater\b.{0,12}\b(won't|wont|doesn't|will not) stop\b/;
const DANGER_WORD = /\bfire\b|\bsmok(e|ed|ing|ey|y)\b|\bflames?\b|\bspark(s|ed|ing)?\b|\bexplo(ded|des|ding|sion)\b|\bburn(ed|t|ing|s)?\b|\bmelt(s|ed|ing)?\b|\bdizzy\b|\bsinged\b|\bscorch(ed|ing)?\b/;
const HAZARD_WORD = /\bshock(s|ed)?\b|\btingl\w+\b|\bscald(ed|ing)\b|\bzapped\b|\belectrocuted\b|\bbleeding\b|\binjur(ed|y)\b|\bhurt\b|\bunconscious\b/, SMELLS_OF_CHEMICALS = /\b(stinks?|smell\w*|reeks?) (of|like) (hot |burnt |melted )?chemicals?\b/;
/** Danger told without its usual word: heat that will not stop, gas left on, a socket gone hot or black. */
const DANGER_SIGNS = [
  /(?<!\b(?:display|screen|lights?|lamp|clock|timer|sound|beep\w*) (?:will |does |do |can |is |are )?)\b(won'?t|will not|doesn'?t|does not|can'?t|cannot|not) (turn|switch|shut|go)(ing)? (it )?off\b/, /\b(getting|gets|keeps getting|got|is|very|really|too|so) (really |very |too |so )?hot(ter)?\b.{0,40}\b(plug|socket|cable|cord|wire|wall|switch)\b/, /\b(plug|socket|cable|cord|wires?|switch)\b.{0,20}\b(hot|black|brown|burnt)\b/, /\boverheat(s|ed|ing)?\b/,
  /\b(left|leave|leaving|turned) the gas (on|open)\b/, /\bgas\b.{0,25}\b(smell|odou?r|hiss|leak)|\b(smell|odou?r|hiss|leak)\w*\b.{0,25}\bgas\b/, /\brotten eggs?\b|\bsmell\w* (of|like) eggs?\b/, /\b(in|into) (my|his|her) eyes?\b/, /\b(wall|floor) is (getting )?hot\b/, /\bshattered\b/, /\bcarbon monoxide\b|\bco alarm\b/, /\b(exposed|bare|live|loose|hanging) (wires?|wiring|cables?)\b/, /\b(wires?|cables?|wiring) (is |are )?(hanging|exposed|sticking)\b/,
  /\b(outlet|plug|socket|switch|cable|cord|fuse ?box)\b.{0,30}\b(buzz|crackl|sizzl|pop|hum|warm)\w*/, /\bbreaker\b.{0,30}\b((buzz|crackl|sizzl|hum|warm)\w*|pop\w* (noise|sound))/, /\b(crackl|sizzl)\w*\b/, /\b(stinks?|smell\w*|reeks?) (of|like) (hot |burnt |melted )?(plastic|rubber|petrol)\b/, /\bgaz\b.{0,10}\bsmell|\bsmell\w*\b.{0,10}\bgaz\b/,
  /\b(passed out|faint(ed|ing)|collapsed|can'?t breathe|suffocat\w+)\b/, /\bfell (on|onto) (me|him|her|us|my|his)\b/,
];
/** The same words in the languages visitors write in most. Read as they are typed, with or without accents. */
const DANGER_ELSEWHERE = [
  /\bbrenn(t|en|end)\b|\bfeuer\b|\brauch(t|en)?\b|\bqualmt?\b|\bfunken\b|\bgasgeruch\b|\bgas(leck|austritt)\b|\bverbrannt\b|\bgeschmolzen\b|\bnach gas\b|\briech(e|en|t) (das |hier )?gas\b|\b(tritt|stromt) (\w+ )?gas aus\b|\bgas (tritt|stromt) aus\b/, // German
  /\bfuego\b|\bincendi(o|a|ado)\b|\bhumo\b|\bhumea(ndo)?\b|\bquem(a|ando|ado|o)\b|\bardiendo\b|\bchispas?\b|\ben llamas\b|\b(olor|huele|huelo|fuga|escape) (a |de |el )?gas\b|\b(escapa|escapando|sale|saliendo) (el )?gas\b/, // Spanish
  /\bfeu\b|\bincendie\b|\bfum(e|ee|er)\b|\bbrul(e|ee|ant|er)\b|\betincelles?\b|\b(odeur|sent|sens|pue|fuite) (le |de |du |l'odeur du |une odeur de )?gaz\b|\bgaz (qui )?s'echappe\b/, // French
  /\bfogo\b|\bfumaca\b|\bfumo\b|\bqueimando\b|\bfaiscas?\b|\b(cheiro|vazamento|sentindo|sinto|vazando|escapando) (a |de |o |cheiro de )?gas\b|\bgas (esta )?(vazando|escapando)\b/, // Portuguese (and Italian "fumo")
  /\bfuoco\b|\bbrucia(to|ndo)?\b|\bscintille\b|\b(odore|puzza|perdita|fuga|sento|esce) (di |il |odore di |puzza di )?gas\b/, // Italian
  /\b(kebakaran|terbakar|berasap|bau gas|cium gas|kebocoran gas|gas (\w+ )?bocor|bocor(an)? gas)\b|\b(ada|bau|berbau|keluar|nampak) asap\b|\basap (dari|keluar|di|hitam|tebal|putih)\b/, /\baag (lag|lagi)\b|\bdhu(a|aa)n?\b|\bgas ki (badbu|boo|bu|smell)\b/, // Malay and Indonesian (for "asap" see `malaySmoke`); Hindi in Latin letters
  /आग|धुआ|धुँआ|धुएं|जल रह|चिंगारी|गैस/, /தீ ப|தீப்|புகை|எரிவாயு|கேஸ் (வாசனை|கசி|நாற்ற|லீக்)/, /着火|起火|著火|失火|火灾|火災|冒烟|冒煙|煤气|燃气味|瓦斯|(燃气|燃氣|天然气|天然氣).{0,3}[泄洩漏]|[漏泄洩](燃|天然)[气氣]|火花|爆炸/, // Hindi, Tamil, Chinese
];
/** An electric shock, in the same languages and the same order: its own line, because "leave the building" is the wrong first step beside somebody who may still be touching the appliance. */
const SHOCK_ELSEWHERE = [
  /\bstromschlag\b|\b(schlag|stromsto(ss|ß)) (bekommen|abbekommen|gekriegt|gekommen)\b/, /\bdescarga electrica\b|\bcalambre\b|\bcalambrazo\b|\b(dio|da|dado) (la )?corriente\b|\belectrocut(o|ado|ada)\b/, /\bdecharge\b|\belectrocute\b|\bcoup de jus\b|\bchoc electrique\b/,
  /\bchoque eletrico\b|\b(levei|tomei|levou|deu) (um )?choque\b/, /\bscossa\b/, /\b((renjatan|kejutan) elektrik|kesetrum|tersetrum|tersengat)\b/, /\b(current|jhatka) (laga|lagi|lag|lagta|maar|mar)\b/,
  /करंट|झटका/, /மின்சார அதிர்ச்சி|(ஷாக்|கரண்ட்) அடி/, /(?<![充通])[电電]到[了我人]|触电|觸電|漏[电電]/,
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
  .replace(/\b(toast|food|dinner|cake)\b.{0,12}\bburn(t|ed)\b|\bburn(t|ed) (the |my )?(toast|food|dinner|cake|pans?|pots?|trays?|dish|dishes)\b|\bhurt (my|his|her|our|their) feelings\b/g, " ")
  .replace(/^(?=.*\b(?:last (?:month|year)|(?:months?|years?) ago)\b).*$/, (all) => all.replace(/\b(hurt|injured|injury)\b/g, " "))
  .replace(/\bburn(t|ed) by (a|an|another|your|the|that) (\w+ )*?(company|firm|business|plumber|technician)\b|\bclothes\b.{0,20}\bsmell\w* (of|like) smoke\b|\b(price|cost|bill|fee)s?( have| has)? exploded\b|\b(price|cost|bill|fee|quote)s? (gave|gives|was|is)( me)? an? (\w+ )?shock\b/g, " ")
  .replace(/\b(fire|smoke|flood|water|flame)[- ](damaged?|detectors?|alarms?(?! (is|keeps|going|went))|sensors?|doors?|safety|symbols?|policy|resistant|department|brigade)\b|\b(flood|overflow|leak) (sensor|error|code)\b|\bspark plugs?\b|\bshock absorbers?\b|\bfire ?places?\b|\bburn(ed|t)? (out|on)\b|\b(your|the) (service|team|technician) (is|was) (on )?fire\b|\bshocked (by|at) (the|your) (price|bill|cost|charge|fee)s?\b|\bthe (price|bill|cost)\b.{0,12}\bshock\b/g, " ")
  .replace(/\bburning to\b|\b(fire|sack) (my|the|your|a) (technician|plumber|repairman)\b|\bexploded (view|diagram|drawing)\b|\bsmoke test\b|\bsmoking (is )?(allowed|area|permitted)\b|\b(technicians?|staff|you) smoke\b|\bshocked (me|by) how\b|\bhurt by (the|your|a) (\w+ )?(reply|words|tone|comment)\b|\bprevent(ing)? (a )?(flood|flooding|fire)\b/g, " ")
  .replace(/\bno (sign of )?(smell of )?(gas|smoke|fire|flames|sparks|flood)\b/g, " ");

export function spotDanger(question: string): Danger | null {
  const q = plain(question);
  // Somebody who swallowed something may say "can't breathe" or "his mouth is burning": still not a reason to leave the building.
  if (SWALLOWED.some((r) => r.test(q)) && !DANGER.slice(0, -1).some((r) => r.test(q.replace(/\b(mouth|throat|tongue|lips)\b.{0,15}\bburn\w*/g, " ")))) return "swallowed";
  if ((OTHERS.test(q) || ABOUT.test(q) || ASKS.test(q)) && !NOW.test(q)) return null;
  if (DANGER.some((r) => r.test(q))) return "danger";
  if (HAZARD.some((r) => r.test(q))) return DANGER_WORD.test(q.replace(/\bburn\w*/g, " ")) ? "danger" : "hazard";
  // A pipe that burst long ago ("you fitted a hose in may 2025 and it burst") is a question: the line stands above its answer. Water that is pouring now is not.
  return FLOOD.some((r) => r.test(q)) && (NOW.test(q) || FLOOD.slice(0, -2).some((r) => r.test(q)) || !/\b(?:19|20)\d\d\b|\blast (?:month|year)\b|\b(?:months?|years?) ago\b/.test(q)) ? "flood" : null;
}

/** Letters without their accents, so "fumée" and "fumee" are one word. Scripts whose signs are letters of their own (Hindi, Tamil) stay whole. */
const unaccented = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC");

/** Which line, and whether the words themselves say so (`sure`) or only point to it: "the socket is hot", "burnt" in a question. */
function readDanger(question: string): { kind: Danger; sure: boolean } | null {
  const told = spotDanger(question);
  if (told) return { kind: told, sure: true };
  const q = plain(question), bare = unaccented(q), swallowed = swallowedElsewhere(bare), rest = swallowed ? bare.replace(THROAT_BURNS, " ") : bare;
  if (DANGER.some((r) => r.test(q)) || DANGER_ELSEWHERE.some((r) => r.test(rest)) || malaySmoke(rest)) return { kind: "danger", sure: true };
  if (DANGER_WORD.test(q) || DANGER_SIGNS.some((r) => r.test(q))) return { kind: "danger", sure: false };
  if (swallowed || (MAY_SWALLOW.test(q) && A_PRODUCT.test(q))) return { kind: "swallowed", sure: true };
  if (fromTheHeatPump(q) && !HAZARD_WORD.test(q)) return { kind: "heat_pump", sure: true };
  if (HISS.test(q)) return { kind: "danger", sure: false };
  if (SHOCK_ELSEWHERE.some((r) => r.test(bare))) return { kind: "hazard", sure: true };
  if (FLOOD.some((r) => r.test(q)) || FLOOD_WORD.test(q) || DRIPS_ON_IT.test(q) || FLOOD_ELSEWHERE.test(bare)) return { kind: "flood", sure: false };
  if (HAZARD.some((r) => r.test(q)) || HAZARD_WORD.test(q) || SMELLS_OF_CHEMICALS.test(q)) return { kind: "hazard", sure: false };
  return tripsTheElectrics(q) ? { kind: "breaker", sure: true } : null;
}
export const maybeDanger = (question: string): Danger | null => readDanger(question)?.kind ?? null;

/** Where a list is sure and the model names another danger, these are the ones it gives way to. Nothing takes away gas, fire or something swallowed, told in clear words. A shock told in clear words gives way only
 *  to one that says to leave, and to something swallowed. The model has no name of its own for a hissing heat pump and calls it a danger or a hazard, so those two do not change that line. */
const GIVES_WAY: Partial<Record<Danger, readonly Danger[]>> = { hazard: ["danger", "swallowed"], flood: ["danger", "hazard", "swallowed"], heat_pump: ["flood", "swallowed"], breaker: ["danger", "flood", "hazard", "swallowed"] };
/** The line under a hand-off: the danger the model names, unless the question's own words are sure of one that it does not outdo. */
export function lineFor(question: string, named: Danger): Danger {
  const read = readDanger(question);
  return read?.sure && !GIVES_WAY[read.kind]?.includes(named) ? read.kind : named;
}

/** The lines that "leave the building" can stand under. Beside a shock, something swallowed, a heat pump or a tripping breaker it is the wrong first step. */
export const LEAVE: readonly Danger[] = ["danger", "flood"];
/** The first step in the visitor's own language, below the company's line, which stays as its page prints it (agreed 2026-12-30, choice 2). Fixed sentences: no model writes them, and no native speaker has checked them.
 *  `signs`: the danger words of that language. Several share some ("incendio", "fumo"), so the small words around them decide, and more English around them than anything else means English. */
const ALSO: { lang: string; signs: RegExp; small: RegExp; text: string }[] = [
  { lang: "de", signs: /\buberschwemm\w*|\buberflutet\b|\bwasser lauft\b/, small: /\b(der|die|das|ist|mein|meine|meiner|und|nicht|ich|es|aus|den|dem|ein|eine)\b/g, text: "Wenn Sie in Gefahr sind, verlassen Sie das Gebäude und rufen Sie den Notruf." },
  { lang: "es", signs: /\binundacion\b|\binundad[oa]\b/, small: /[¡¿]|\b(el|la|los|las|mi|hay|esta|en|un|una|sale|del|se|y|que|no|puedo|ayuda)\b/g, text: "Si corre peligro, salga del edificio y llame a los servicios de emergencia." },
  { lang: "fr", signs: /\binond(ation|e|ee)\b/, small: /\b(le|la|les|de|des|du|mon|ma|il|est|dans|une|un|sur|et|ca|y a)\b/g, text: "Si vous êtes en danger, quittez le bâtiment et appelez les secours." },
  { lang: "pt", signs: /\bincendio\b|\bfumo\b|\bfuga de gas\b|\binundacao\b|\binundad[oa]\b|\balagad[oa]\b/, small: /(?<!')\b(o|os|as|meu|minha|esta|na|no|da|do|em|um|uma|ha|tem|saindo|e|cozinha|que|devo|faco|fazer)\b/g, text: "Se estiver em perigo, saia do edifício e ligue para os serviços de emergência." },
  { lang: "it", signs: /\bincendio\b|\bfumo\b|\ballagat[oa]\b/, small: /\b(il|lo|la|gli|mio|mia|c'e|in|dalla|dal|dall|nella|nell|della|dell|esce|cosa|che|devo|fare|faccio|vedo|un|una|e|di|da|aiuto|cucina|forno|lavatrice|lavastoviglie|asciugatrice)\b/g, text: "Se è in pericolo, esca dall'edificio e chiami i servizi di emergenza." },
  { lang: "ms", signs: /\bbanjir\b/, small: /\b(ada|asap|banyak|penuh|tolong|saya|dari|rumah|mesin|di|yang|dan|dapur|keluar)\b/g, text: "Jika anda dalam bahaya, keluar dari bangunan dan hubungi perkhidmatan kecemasan." },
  { lang: "hi", signs: /[\u0900-\u097f]|\baag (lag|lagi)\b|\bdhu(a|aa)n?\b|\bgas ki (badbu|boo|bu|smell)\b|\b(current|jhatka) (laga|lagi|lag|lagta|maar|mar)\b/, small: /\b(me|mein|hai|se|ki|ka|raha|rahi)\b/g, text: "अगर आप खतरे में हैं, तो इमारत से बाहर निकलें और आपातकालीन सेवा को फ़ोन करें।" },
  { lang: "ta", signs: /[\u0b80-\u0bff]/, small: /(?!)/g, text: "நீங்கள் ஆபத்தில் இருந்தால், கட்டிடத்தை விட்டு வெளியேறி அவசர சேவையை அழைக்கவும்." },
  { lang: "zh", signs: /^(?!.*[\u3040-\u30ff\uac00-\ud7af発気険圧検]).*[\u4e00-\u9fff]/, small: /(?!)/g, text: "如有危险，请立即离开建筑物并拨打紧急电话。" }, // Japanese and Korean use some of the same signs; the five named ones are written so in Japanese only
];
/** The languages, beside English, that the app has a sentence for. */
export const LANGUAGES: string[] = ALSO.map((a) => a.lang);
export function inTheirLanguage(question: string): { lang: string; text: string } | null {
  const written = plain(question).normalize("NFC"), bare = unaccented(written), many = (r: RegExp) => (bare.match(r) ?? []).length;
  const portuguese = /incêndio|fumaça|inundação/.test(written); // spelt so in no other language here, so one word is enough
  const ownScript = [...DANGER_ELSEWHERE.slice(7), ...SHOCK_ELSEWHERE.slice(7)].some((r) => r.test(bare)); // a danger word in Hindi, Tamil or Chinese letters settles it, whatever English stands between; a name or a place in them does not
  const found = ALSO.map((a, i) => ({ ...a, n: many(a.small) + (portuguese && a.lang === "pt" ? 1 : 0) + (ownScript && a.signs.test(bare) ? 99 : 0), knows: a.signs.test(bare) || (i < 6 && (DANGER_ELSEWHERE[i]!.test(bare) || SHOCK_ELSEWHERE[i]!.test(bare))) || (a.lang === "ms" && malaySmoke(bare)) })).filter((a) => a.knows).sort((a, b) => b.n - a.n);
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
  return [...DANGER, ...HAZARD, ...DANGER_SIGNS, ...FLOOD, DRIPS_ON_IT, HISS, ...BREAKER].some((r) => r.test(q)) || fromTheHeatPump(q) || (swallowedElsewhere(bare) && !IF_ELSEWHERE.test(bare)) || [...DANGER_ELSEWHERE, ...SHOCK_ELSEWHERE, FLOOD_ELSEWHERE].some((r) => r.test(bare)) || malaySmoke(bare);
}
