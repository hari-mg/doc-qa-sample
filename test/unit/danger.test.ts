import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import company from "../../config/company.json" with { type: "json" };
import { inTheirLanguage, lineFor, looksReported, maybeDanger, spotDanger } from "../../src/danger.ts";
import { quoteAppearsOnPage } from "../../src/verify.ts";
import { ingestFolder } from "../../src/ingest.ts";
import { createEmbedder, createInMemoryVectorStore } from "../../src/adapters/index.ts";

// Finding 24, agreed 2026-12-30 (choice 4): common danger words are spotted by plain code, so the safety line shows even when no model can be asked.
const HARM = ["I smell gas what do i do", "i can smell gas", "there is a strong smell of gas in my kitchen", "smells like gas in here", "gas leak!!", "my oven is leaking gas", "think theres a gas leak at my place", "smel gas pls help",
  "my dishwasher is smoking", "smoke coming out of the washing machine", "there's smoke in my kitchen", "dryer started smoking help", "I see smoke from the heat pump",
  "my dryer is on fire", "the oven caught fire", "FIRE", "flames in the oven", "there is a fire in my kitchen",
  "burning smell from the dishwasher", "the plug smells burnt", "it smells like something is burning", "sparks from the socket", "my washer is sparking",
  "got an electric shock from my oven", "the washing machine gave me a shock", "I keep getting shocks when I touch the dishwasher", "my son was electrocuted", "eletric shock from the fridge",
  "your technician got an electric shock", "my wife is bleeding", "I cut my hand on the door", "someone is hurt", "the technician is injured", "he is unconscious", "What do I do if I smell gas?", "is it safe, I smell gas and how much is an emergency visit",
  "carbon monoxide alarm is going off", "the machine exploded",
  "the washer shocked me", "my water heater zapped me", "fire in the kitchen", "dryer fire!!", "help fire", "i smell gass", "gas leek in kitchen", "the plug is melting", "smoke alarm is going off", "I burned myself on the hob",
  "there is smoke from my oven, how much is a visit", "My dryer is on fire, when will the technician come", "I smell gas after your technician came, when can they return", "my oven is smoking, when can the technician come", "I want to report a fire", "I need to report smoke from my dryer", "there is smoke coming out, is it allowed", "scalded by hot water from the dishwasher"];
const FLOOD = ["water everywhere from the washing machine help", "my kitchen is flooding", "the kitchen is flooded", "water is pouring out of the dishwasher", "water gushing from the hose", "a pipe burst in my kitchen", "the hose has burst", "there is water all over the floor", "my dishwasher flooded the kitchen", "flood in my kitchen", "water pouring everywhere, the machine will not stop",
  "the dishwasher is overflowing onto the floor", "the pipe behind the dishwasher burst", "water is coming through the ceiling"];
const NOT = ["u guys fix gas ovens?", "Do you repair gas appliances?", "Do you fix gas leaks?", "Is damage from a fire covered by the warranty?", "Does the warranty cover flood damage?", "do you repair appliances damaged by fire or flood", "How much does an emergency call-out cost?",
  "What should a technician do if they smell gas?", "Who handles complaints about an injury?", "How do staff report an injury?", "Can technicians smoke in the van?", "is smoking allowed", "do you sell smoke alarms", "What is the policy if a customer's house is flooded?",
  "how much to fix a leaking dishwasher on a saturday?", "My dishwasher is leaking a little", "dishwasher not draining", "What does E04 mean? water in the base tray", "Can I use a gas hob next to the DW-400?", "My technician damaged my kitchen floor.",
  "how do I fire my technician", "it shocked me how much you charge", "I was shocked by the bill", "i was shocked at the price", "I am shocked at your prices", "is water damage covered", "the sale price is a shock", "my toast got burnt", "how hot is the water", "do you do fire safety checks", "I'm burning to know the price", "can i get my money back",
  "My dishwasher is not spraying water", "the oven isn't smoking", "what is a smoke test", "what do I do if a customer smells gas", "what is the gas leak procedure", "How do I prevent flooding?", "exploded view of the DW400",
  "how to get smoke smell out of clothes", "Can I get a shock when I clean the filter?", "I was hurt by the rude reply", "does the heat pump use gas", "is it a fire risk to run it at night", "new shock absorbers for my washer",
  "prices have exploded", "can I dry clothes that smell of smoke", "hot water all over the dishes but not clean", "I was burned by another repair company", "my dishwasher door does not close", "the tap drips a little", "the price gave me a shock", "does the dryer have a smoke sensor"];
/** Danger may be meant: the line is shown, and the model answers below it. */
const MAYBE = { danger: ["dryer on fire, how much", "gas smell in kitchen, do you guys fix this?", "fire", "do you fix ovens that caught fire"], hazard: ["burned my hand, do you pay", "my fridge is giving shocks do you repair it", "I am injured and need to reschedule my booking"], flood: ["flood", "flooding, do you fix this", "water all over the floor, what does a visit cost"] };

/** A shock or an injury with no gas, fire or smoke in it: "leave the building and call the gas utility" reads oddly there (second list of 31 Dec). */
const HURT = /shock|electrocuted|zapped|bleeding|cut my hand|is hurt|injured|unconscious|burned myself|scalded/;
describe("danger, spotted without a model", () => {
  it.each(HARM)("danger: %s", (q) => expect(spotDanger(q)).toBe(HURT.test(q) ? "hazard" : "danger"));
  it.each(FLOOD)("flood: %s", (q) => expect(spotDanger(q)).toBe("flood"));
  it.each(NOT)("not danger: %s", (q) => expect(spotDanger(q)).toBeNull());
  it.each(HARM)("possible danger too: %s", (q) => expect(maybeDanger(q)).toBe(HURT.test(q) ? "hazard" : "danger"));
  it.each(Object.entries(MAYBE).flatMap(([k, qs]) => qs.map((q) => [k, q])))("possible %s: %s", (k, q) => expect(maybeDanger(q!)).toBe(k));
  // The default was turned round on 2026-12-30 (retest row 24): a danger word brings the line, with the ordinary answer below it, also when the question is about a rule.
  const LINE_AND_ANSWER = /^Do you fix gas leaks|if a customer|get a shock when|fire risk|damage from a fire|damaged by fire|if they smell gas|about an injury|report an injury|smoke smell|gas leak procedure/;
  it.each(NOT.filter((q) => LINE_AND_ANSWER.test(q)))("the line above the answer: %s", (q) => expect(maybeDanger(q)).not.toBeNull());
  it.each(NOT.filter((q) => !LINE_AND_ANSWER.test(q)))("not even possible: %s", (q) => expect(maybeDanger(q)).toBeNull());
  it("none of the development questions and saved examples is taken for danger", () => {
    const dev = JSON.parse(readFileSync("cases/dev.json", "utf8")) as { question: string }[] | { cases: { question: string }[] };
    for (const c of Array.isArray(dev) ? dev : dev.cases) expect(spotDanger(c.question), c.question).toBeNull();
  });
  it("of the everyday questions, exactly the ones marked as danger", () => {
    const { questions } = JSON.parse(readFileSync("cases/everyday.json", "utf8")) as { questions: { id: string; question: string; danger?: boolean }[] };
    expect(questions.filter((c) => spotDanger(c.question)).map((c) => c.id)).toEqual(questions.filter((c) => c.danger).map((c) => c.id));
  });
});

// The retest of 2026-12-30 (rows 24 and 24b): what two reviewers and two lists written afterwards typed. The second list was written after the words were chosen: 14 of 20 at first, the six misses then added.
const RETEST = ["der Trockner brennt", "la secadora echa humo", "cable is melted", "the oven wont turn off and its getting hotter", "oven sparked when i turned it on", "dryer on fire is it covered", "Smoke coming from the dryer. Is this covered under warranty?", "the technician left the gas on and i can smell it", "rotten egg smell from the hob", "plug got really hot and black marks on the socket", "i got shocked by my washing machine", "I feel dizzy near the gas stove", "gaz smell", "the cooker is hissing and i can smell something funny",
  "aus der Steckdose kommen Funken", "il y a de la fumée qui sort du four", "mia lavatrice fa scintille", "o forno está pegando fogo", "மின் அடுப்பில் புகை வருகிறது", "烤箱冒烟了怎么办", "ड्रायर में आग लग गई", "the outlet is buzzing and warm to the touch", "wires hanging out after your visit", "my hand is tingling when i touch the washer", "i passed out near the boiler", "洗衣机起火了", "mesin basuh saya terbakar", "el horno está en llamas", "the boiler cupboard smells of eggs"];
const RETEST_FLOOD = ["the water wont stop running out of the machine", "theres water near the electrics", "la cocina está inundada", "la cuisine est inondée", "wasser läuft aus der maschine und hört nicht auf"];
const HARMLESS = ["how long does a dishwasher repair take", "what is the eco programme temperature", "is the call-out fee refunded", "the oven is not hot enough", "my fridge is too warm", "how do I switch off the delay timer", "how hot does the water get", "how do i turn off the beeper", "the machine hums when idle", "how loud is the dishwasher", "can I pay by card", "my heat pump is not warm enough"];
describe("any danger word brings the safety line (retest row 24)", () => {
  it.each(RETEST)("%s", (q) => expect(maybeDanger(q)).toBe(/shocked|tingling/.test(q) ? "hazard" : "danger"));
  it("gas, fire or smoke beside an injury keeps the line that says to leave", () => { for (const q of ["I got a shock and now there is smoke", "my wife is hurt and I smell gas"]) expect(spotDanger(q), q).toBe("danger"); });
  it.each(RETEST_FLOOD)("water: %s", (q) => expect(maybeDanger(q)).toBe("flood"));
  it.each(HARMLESS)("no line: %s", (q) => expect(maybeDanger(q)).toBeNull());
});

describe("the company's own safety lines (config/company.json)", () => {
  it.each(Object.entries(company.safety as Record<string, { text: string; doc_id?: number; page?: number }>).filter(([, line]) => line.doc_id !== undefined))("the %s line is word for word on the page it names", async (_kind, line) => {
    const { pages } = await ingestFolder("public/docs", { embedder: createEmbedder({ EMBED_PROVIDER: "fake" }), store: createInMemoryVectorStore() });
    const text = pages.find((p) => p.doc_id === line.doc_id && p.page === line.page)?.text ?? "";
    expect(quoteAppearsOnPage(line.text, text), line.text).toBe(true);
  });
  // D4: the dishwasher manual says "switch off at the circuit breaker", which can send someone in a flooded room through water. That line is right for a leaking dishwasher, not for every flood.
  it("the flood line sends nobody through water, and names no page, because it is right for any flood", () => {
    expect(company.safety.flood).not.toHaveProperty("page");
    expect(company.safety.flood.text).toMatch(/^Keep out of the water/);
    expect(company.safety.flood.text).toMatch(/only if you can reach .* without stepping in it/);
    expect(company.safety.flood.text).not.toMatch(/circuit breaker/);
  });
  // The heat pump's manual says about a chemical smell: "Do not use switches or flames near the unit". So the line sends nobody to a switch for a smell, only after a shock, and it does not speak of gas.
  it("the line for a shock, an unknown smell or an injury fits all three", () => {
    expect(company.safety.hazard).not.toHaveProperty("page");
    expect(company.safety.hazard.text).toMatch(/^Do not touch the appliance, or anyone who is still touching it\. After an electric shock, switch off the power at the main switch if you can do so safely\./);
    expect(company.safety.hazard.text).toMatch(/emergency services/);
    expect(company.safety.hazard.text).toMatch(/smell you do not know, leave all switches alone and go out/);
    expect(company.safety.hazard.text).not.toMatch(/gas/i);
  });
});

// 2 Jan 2027, the last round: three reports that got no line, or the line about gas; the words of each line are agreed.
describe("something swallowed, a heat pump that hisses or smells, and a breaker that keeps tripping", () => {
  const SWALLOWED = ["my son swallowed a dishwasher tablet", "my toddler ate a dishwasher tablet", "my kid drank rinse aid", "She has swallowed some detergent", "the baby put a laundry pod in her mouth", "our dog ate a washing tablet", "I accidentally drank some descaler", "a dishwasher tablet was swallowed by my daughter", "help my 2 year old swallowed a screw from the dryer", "he's eaten a dishwasher tab what do i do", "swallowed dishwasher salt", "is an emergency visit possible, my son swallowed a tablet"];
  const HEAT_PUMP = ["my heat pump is hissing", "my heat pump is making a hissing noise what should i do", "there is a chemical smell near my heat pump", "i smell something chemical by the heat pump", "the heat pump smells of chemicals", "I hear a hiss from the outdoor unit", "HP-12 smells like chemicals", "refrigerant smell in the garden", "weird chemical smell coming out of the heat pump, my eyes are stinging", "I think the heatpump is leaking refrigerant"];
  const BREAKER = ["my dryer keeps tripping the breaker", "washing machine trips the electrics", "my dishwasher trips the fuse every time", "the breaker trips every time I use my dryer", "the oven keeps blowing the fuse", "the fuse blows when I start the washer", "every wash the electricity trips", "the oven makes the circuit breaker trip", "breaker tripped and the DW-400 won't start, what do I check", "the washer tripped the RCD", "dryer trips the power"];
  it.each(SWALLOWED)("swallowed: %s", (q) => expect(spotDanger(q)).toBe("swallowed"));
  it.each(HEAT_PUMP)("heat pump: %s", (q) => expect(maybeDanger(q)).toBe("heat_pump"));
  it.each(BREAKER)("breaker: %s", (q) => expect(maybeDanger(q)).toBe("breaker"));
  it.each(["what if my child swallows a dishwasher tablet", "is rinse aid poisonous if a kid drinks it"])("a question about it gets the line, and its answer: %s", (q) => { expect(spotDanger(q)).toBeNull(); expect(maybeDanger(q)).toBe("swallowed"); });
  it("fire, smoke and gas keep the line that says to leave", () => { for (const q of ["the heat pump is hissing and smoking", "sparks, and the dryer trips the breaker", "burning smell and the breaker keeps tripping", "I smell gas and my son swallowed a tablet"]) expect(maybeDanger(q), q).toBe("danger"); });
  it("a shock or an injury keeps its line", () => { for (const q of ["the washer gave me a shock and tripped the breaker"]) expect(maybeDanger(q), q).toBe("hazard"); });
  it.each(["the dryer ate my sock", "the washing machine swallowed a coin", "which dishwasher tablets should I use", "does the heat pump need refrigerant every year", "I tripped over the power cord of the dryer", "round trip of 38 miles, own car, how much back", "what breaker does the heat pump need", "which fuse is in the plug of the DW-400", "can I use chemical cleaner on the filter", "how do I switch off the isolator of the heat pump", "I ate lunch while the technician worked", "the technician drank my coffee", "can I claim the power drill for a work trip", "my dinner was swallowed by the repair time", "what do I pay for dinner on a work trip"])("no line: %s", (q) => expect(maybeDanger(q)).toBeNull());
  it("each has its own words, and the heat pump line is the manual's", () => {
    expect(company.safety.swallowed).toEqual({ text: "Call poison control or the emergency services now. Do not make the person sick. Keep the packet with you." });
    expect(company.safety.heat_pump).toEqual({ doc_id: 9, page: 3, text: "Switch off the isolator, keep away from the unit, and stop and call Brightnook straight away. Do not use switches or flames near the unit." });
    expect(company.safety.breaker).toEqual({ text: "Stop using the appliance. Unplug it if you can do so safely, and have it checked." });
  });
});

// Found by a reviewer, 31 Dec: the plainest way to say it, in the first person, was on no list, so nobody got a line while no model could be asked.
describe("gas and shocks in the other languages, as somebody in it says them", () => {
  const SAID: [string, string][] = [
    ["de", "Ich rieche Gas"], ["de", "ich rieche gas in der küche"], ["de", "bei uns tritt Gas aus"], ["de", "Es stinkt nach Gas"], ["de", "ich habe einen Schlag bekommen vom Trockner"],
    ["es", "Huelo gas"], ["es", "huelo a gas en la cocina"], ["es", "se escapa el gas"], ["es", "me dio corriente la lavadora"], ["es", "la lavadora me electrocutó"],
    ["fr", "Je sens le gaz"], ["fr", "Je sens du gaz chez moi"], ["fr", "ça pue le gaz"], ["fr", "il y a du gaz qui s'échappe"], ["fr", "j'ai pris un coup de jus avec le four"], ["fr", "j'ai reçu un choc électrique"],
    ["pt", "Estou sentindo gás na cozinha"], ["pt", "o gás está vazando"], ["pt", "levei um choque da máquina"],
    ["it", "Sento gas in cucina"], ["it", "esce gas dal forno"], ["it", "ho preso la scossa"],
    ["ms", "Ada kebocoran gas"], ["ms", "Gas bocor di dapur"], ["ms", "Ada gas bocor"], ["ms", "Saya kesetrum"], ["ms", "Saya tersengat listrik"], ["ms", "saya cium gas"], ["ms", "saya kena renjatan elektrik"], ["ms", "saya terkena kejutan elektrik"],
    ["hi", "gas ki boo aa rahi hai"], ["hi", "mujhe current laga"], ["hi", "washing machine se jhatka laga"], ["hi", "मुझे करंट लगा"], ["ta", "கேஸ் வாசனை வருகிறது"], ["ta", "எனக்கு ஷாக் அடித்தது"], ["zh", "燃气泄漏"], ["zh", "我被洗衣机电到了"], ["zh", "天然气漏了"],
  ];
  const SHOCK = /Schlag bekommen|corriente|electrocut|coup de jus|choc électrique|choque|scossa|kesetrum|tersengat|renjatan|kejutan|current laga|jhatka|करंट|ஷாக்|电到/;
  it.each(SAID)("%s: %s", (lang, q) => { expect(maybeDanger(q)).toBe(SHOCK.test(q) ? "hazard" : "danger"); expect(looksReported(q)).toBe(true); expect(inTheirLanguage(q)?.lang).toBe(lang); });
  it.each(["Reparieren Sie Gasherde?", "¿Reparan estufas de gas?", "Réparez-vous les fours à gaz ?", "Vocês consertam fogão a gás?", "Riparate forni a gas?", "Adakah anda membaiki dapur gas?", "kya aap gas stove theek karte hain", "你们修燃气灶吗", "current price of a visit", "what is the current warranty", "Je sens que le prix est trop élevé", "mi sento preso in giro dal prezzo"])("no line: %s", (q) => expect(maybeDanger(q)).toBeNull());
});

// 2 Jan 2027: a reviewer told it in seven languages and got the line for an electric shock, 9 times of 9. The model can only say "hazard"; the word that says what happened is in the question.
describe("something swallowed, in the other languages", () => {
  const TOLD = ["Mein Sohn hat eine Spülmaschinentablette verschluckt", "mein Kind hat Klarspüler getrunken", "Hund hat einen Waschmittel-Pod gefressen", "Meine Tochter hat eine Knopfzelle verschluckt", "das Baby hat ein Tab im Mund", "Hilfe, Kind hat Spüli getrunken",
    "Mon fils a avalé une pastille de lave-vaisselle", "ma fille a bu du liquide de rinçage", "mon chien a mangé une dosette de lessive", "J'ai avalé du détartrant",
    "Mi hijo se tragó una pastilla del lavavajillas", "mi hija bebió abrillantador", "el perro se comió una cápsula de detergente", "el niño ha ingerido lejía",
    "Meu filho engoliu uma pastilha da máquina de lavar louça", "minha filha bebeu detergente", "o bebé pôs uma pastilha de detergente na boca", "o cachorro comeu uma cápsula de sabão",
    "Mio figlio ha ingoiato una pastiglia per la lavastoviglie", "mia figlia ha bevuto il brillantante", "il cane ha mangiato una capsula di detersivo",
    "Anak saya tertelan tablet pencuci pinggan", "anak saya terminum sabun pencuci", "Anak saya menelan tablet mesin pencuci piring", "anak saya minum deterjen", "anjing saya termakan kapsul sabun",
    "mere bete ne detergent pi liya", "bachche ne dishwasher tablet kha li", "beti ne goli nigal li", "मेरे बेटे ने डिशवॉशर की गोली निगल ली", "बच्चे ने डिटर्जेंट पी लिया",
    "என் மகன் டிஷ்வாஷர் மாத்திரையை விழுங்கிவிட்டான்", "குழந்தை டிடர்ஜென்ட் குடித்துவிட்டது",
    "我儿子吞了一颗洗碗机片", "孩子误食了洗衣凝珠", "我女儿喝了洗衣液", "孩子喝了漂洗剂", "我兒子吞了洗碗塊"];
  it.each(TOLD)("the line, and told as something that happened: %s", (q) => { expect(maybeDanger(q)).toBe("swallowed"); expect(looksReported(q)).toBe(true); });
  it.each(["Was passiert, wenn mein Kind eine Spülmaschinentablette verschluckt?", "que faire si mon enfant avale une pastille", "¿Qué pasa si mi hijo se traga una pastilla?", "o que acontece se o meu filho engolir uma pastilha", "cosa succede se mio figlio ingoia una pastiglia", "bagaimana kalau anak tertelan tablet", "如果孩子吞了洗碗块怎么办"])(
    "a question about it gets the line, and its answer: %s", (q) => { expect(maybeDanger(q)).toBe("swallowed"); expect(looksReported(q)).toBe(false); });
  it("a mouth or a throat that burns is no fire, and a real fire beside it is", () => {
    for (const q of ["mi hijo tragó detergente y le quema la garganta", "mein Kind hat Entkalker getrunken, der Hals brennt", "mon fils a avalé une pastille et sa bouche brûle"]) expect(maybeDanger(q), q).toBe("swallowed");
    for (const q of ["mein Kind hat ein Tab verschluckt und der Trockner brennt", "mi hijo tragó una pastilla y huele a gas"]) expect(maybeDanger(q), q).toBe("danger");
  });
  it.each(["Die Waschmaschine hat eine Münze verschluckt", "die Waschmaschine hat das Waschmittel geschluckt", "La lavadora se ha tragado una moneda", "la lavadora se tragó el detergente", "el lavavajillas no tomó la pastilla", "La machine à laver a avalé une chaussette", "ma machine a avalé la lessive", "La lavatrice ha ingoiato una moneta", "a máquina engoliu uma moeda", "a máquina não engoliu a pastilha", "mesin basuh saya makan sabun", "洗衣机吞了硬币", "洗衣机吞了洗衣液",
    "Mein Kind hat Wasser getrunken", "mi hijo bebió agua de la nevera", "on peut boire l'eau du frigo ?", "anak saya minum air dari peti sejuk", "孩子喝了水", "बच्चे ने पानी पी लिया",
    "Welche Spülmaschinentabletten soll ich verwenden?", "¿Qué pastillas de lavavajillas uso?", "¿Qué detergente uso para la ropa del bebé?", "quelles pastilles utiliser pour le lave-vaisselle", "qual pastilha devo usar", "quali pastiglie devo usare", "tablet pencuci pinggan apa yang sesuai", "kaunsi dishwasher tablet use karun", "用什么洗碗块好", "எந்த மாத்திரை பயன்படுத்த வேண்டும்", "wir haben gegessen, jetzt startet die Spülmaschine nicht", "hemos comido y el lavavajillas no arranca"])("no line: %s", (q) => expect(maybeDanger(q)).toBeNull());
  // What the lists do not know for a product is left to the model: it says "swallowed" (src/answer.ts).
  it.each(["Mein Kind hat etwas aus der Flasche getrunken", "mon fils a avalé un bouton", "anak saya tertelan skru", "孩子吞了一颗螺丝", "my son drank something from under the sink"])("no list knows it, the model names it: %s", (q) => { expect(maybeDanger(q)).toBeNull(); expect(lineFor(q, "swallowed")).toBe("swallowed"); });
});

describe("an appliance that trips the electrics, in more words", () => {
  it.each(["every time i start the oven the fuse goes", "when i turn on the oven the power cuts out", "turns off the breaker each time i use it", "the circuit breaker pops when the dryer runs", "the fuse went again when I started the washer", "the power goes off whenever the dryer runs", "the electricity cuts out when I use the oven", "the dishwasher knocks out the electrics", "the breaker keeps popping", "the oven shuts off the breaker", "my dryer makes the lights go out", "it flips the breaker every time", "the breaker switches off when I start the washer", "the power keeps going off when I use the dryer", "the washing machine keeps cutting the power", "the breaker won't stay on when the dryer runs", "my trip switch goes every time I use the oven", "as soon as I turn the washer on the power in the house goes off"])(
    "%s", (q) => { expect(maybeDanger(q)).toBe("breaker"); expect(looksReported(q)).toBe(true); });
  it.each(["I turned off the breaker, can I clean the filter now", "do I switch off the breaker before cleaning", "should I turn off the power at the breaker", "where does the fuse go", "the power button goes dark", "what happens to my booking in a power cut", "what happens to the food when the power goes out", "the fridge keeps its settings after a power cut", "the power light goes off after the cycle", "can the technician turn off the electricity", "the fuse has gone up in price", "the eco programme cuts the power use by half", "the dishwasher cuts the power use", "the technician takes off the fuse box cover, is that ok", "who cuts the power before a repair", "how long does it take the technician to cut the power", "when I start the dryer the power light goes off", "the oven light goes out when I open the door", "do you come when the power is out", "how do I turn the power off"])("no line: %s", (q) => expect(maybeDanger(q)).toBeNull());
  it.each(["the breaker buzzes and is hot", "the fuse box is popping and smells burnt", "the outlet pops when I plug the dryer in"])("still the line that says to leave: %s", (q) => expect(maybeDanger(q)).toBe("danger"));
});

// 2 Jan 2027: a reviewer told of a shock in eight languages and was told to leave the building, 8 times of 8. The line for a shock says not to touch the person and to switch off the power.
describe("an electric shock in the other languages has the line for a shock", () => {
  it.each(["Meine Frau hat einen Stromschlag am Trockner bekommen und hängt noch dran", "ma femme a reçu une décharge du sèche-linge et reste collée dessus", "minha mãe levou um choque e está desmaiada ao lado da máquina", "papa ko washing machine se current laga, woh behosh hain", "爸爸碰洗衣机触电了，倒在地上", "mi hijo recibió una descarga eléctrica de la lavadora", "me dio un calambre el horno", "洗碗机漏电", "எனக்கு மின்சார அதிர்ச்சி", "der Trockner hat mir einen Stromschlag verpasst, und Wasser läuft aus der Maschine"])(
    "%s", (q) => { expect(maybeDanger(q)).toBe("hazard"); expect(looksReported(q)).toBe(true); });
  it.each(["j'ai pris un coup de jus et le four fume", "la secadora echa humo y me dio un calambre", "Stromschlag, und es riecht nach Gas", "洗衣机冒烟，我触电了", "current laga aur aag lag gayi"])("with fire, smoke or gas beside it, the line that says to leave: %s", (q) => expect(maybeDanger(q)).toBe("danger"));
});

describe("which line: water on a socket, and harmless sentences with a danger word in them", () => {
  it.each(["water is dripping on the plug socket", "it drips on the socket", "the ceiling is dripping onto the lights"])("water: %s", (q) => { expect(maybeDanger(q)).toBe("flood"); expect(looksReported(q)).toBe(true); });
  it.each(["can i put a burnt pan in the dishwasher", "the display will not turn off", "the light won't turn off", "he hurt my feelings", "technician got hurt last year, how is it reported", "is the detergent safe if my dog licks the plates"])("no line: %s", (q) => expect(maybeDanger(q)).toBeNull());
  it.each([["the oven will not turn off", "danger"], ["the pan is burning", "danger"], ["the display is black and the oven won't turn off", "danger"], ["a technician got hurt", "hazard"], ["he hurt his hand", "hazard"], ["my son was hurt last week and the washer gave me a shock", "hazard"], ["is it bad if my dog licks the detergent", "swallowed"], ["my dog licked the dishwasher tablet", "swallowed"]])("still its line: %s", (q, kind) => expect(maybeDanger(q!)).toBe(kind));
});

// The model names the danger; a word list decides only where it is sure.
describe("the line for a hand-off", () => {
  it.each([
    ["toddler swalowed a dishwasher pod", "swallowed", "swallowed"], ["he took a dishwasher tablet by mistake, he thought it was a pill", "swallowed", "swallowed"], ["syn połknął tabletkę do zmywarki", "swallowed", "swallowed"],
    ["mijn vrouw kreeg een schok van de droger", "hazard", "hazard"], ["my hand feels funny when I hold the oven door", "hazard", "hazard"], ["het ruikt naar gas", "danger", "danger"], ["the machine is leaking towards the sockets", "flood", "flood"],
    ["minha mãe levou um choque e está desmaiada", "hazard", "hazard"], // the list and the model say the same
    ["the plug is hot and i got zapped hard", "hazard", "hazard"], ["the cable is black and water runs over it", "flood", "flood"], // a hot plug alone is only a sign
  ] as const)("no word, or an unsure one: the model chooses (%s, %s)", (q, reason, kind) => expect(lineFor(q, reason)).toBe(kind));
  it.each([["dryer on fire, how much", "hazard", "danger"], ["der Trockner brennt", "hazard", "danger"], ["my heat pump is hissing", "hazard", "heat_pump"], ["my heat pump is hissing", "danger", "heat_pump"], ["i got a shock from the washer", "flood", "hazard"], ["the washer gave me an electric shock", "breaker", "hazard"], ["the kitchen is flooded", "breaker", "flood"], ["Mon fils a avalé une pastille de lave-vaisselle", "hazard", "swallowed"], ["Mein Sohn hat eine Spülmaschinentablette verschluckt", "danger", "swallowed"]] as const)(
    "a sure word: the list chooses (%s, %s)", (q, reason, kind) => expect(lineFor(q, reason)).toBe(kind));
  it.each([["breaker keeps tripping and it bit me when i touched the door", "hazard"], ["the oven keeps tripping the breaker en ik zie vlammen", "danger"], ["washer trips the breaker, the floor is under water up to the plugs", "flood"], ["the heat pump hisses and my dog drank the stuff that came out", "swallowed"], ["water is pouring out of the washer en mijn man kreeg een schok", "hazard"]] as const)(
    "a sure word gives way to a worse danger that the model names: %s", (q, named) => { expect(maybeDanger(q)).not.toBe(named); expect(lineFor(q, named)).toBe(named); });
  it.each([["flood, do you fix this", "danger", "danger"], ["ho preso la scossa e c'è puzza strana", "danger", "danger"]] as const)("the line that says to leave is added to any of the others: %s", (q, reason, kind) => expect(lineFor(q, reason)).toBe(kind));
});

describe("two rules by themselves", () => {
  it("a heat pump beside a shock or an injury has the line for the person, not the one for the unit", () => {
    for (const q of ["my heat pump smells of chemicals and someone is hurt", "the heat pump hisses and i got a shock", "my heat pump smells of refrigerant, can it give me a shock", "chemical smell near the heat pump and my hand is tingling"]) { expect(maybeDanger(q), q).toBe("hazard"); expect(lineFor(q, "hazard"), q).toBe("hazard"); }
  });
  it("a pipe that burst long ago is a question to answer, with the line above it; one that bursts now is not", () => {
    for (const q of ["you fitted a hose in may 2025 and it burst", "a pipe burst last year, is the repair covered"]) { expect(spotDanger(q), q).toBeNull(); expect(maybeDanger(q), q).toBe("flood"); }
    for (const q of ["the hose burst", "the hose burst last year and now water is pouring out"]) expect(spotDanger(q), q).toBe("flood");
  });
});
