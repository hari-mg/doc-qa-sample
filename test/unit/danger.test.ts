import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import company from "../../config/company.json" with { type: "json" };
import { maybeDanger, spotDanger } from "../../src/danger.ts";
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
  "how do I fire my technician", "it shocked me how much you charge", "I was shocked by the bill", "is water damage covered", "the sale price is a shock", "my toast got burnt", "how hot is the water", "do you do fire safety checks", "I'm burning to know the price", "can i get my money back",
  "My dishwasher is not spraying water", "the oven isn't smoking", "what is a smoke test", "what do I do if a customer smells gas", "what is the gas leak procedure", "How do I prevent flooding?", "exploded view of the DW400",
  "how to get smoke smell out of clothes", "Can I get a shock when I clean the filter?", "I was hurt by the rude reply", "does the heat pump use gas", "is it a fire risk to run it at night", "new shock absorbers for my washer",
  "prices have exploded", "can I dry clothes that smell of smoke", "hot water all over the dishes but not clean", "I was burned by another repair company", "my dishwasher door does not close", "the tap drips a little", "the price gave me a shock", "does the dryer have a smoke sensor"];
/** Danger may be meant: the line is shown, and the model answers below it. */
const MAYBE = { danger: ["dryer on fire, how much", "gas smell in kitchen, do you guys fix this?", "fire", "burned my hand, do you pay", "my fridge is giving shocks do you repair it", "I am injured and need to reschedule my booking", "do you fix ovens that caught fire"], flood: ["flood", "flooding, do you fix this", "water all over the floor, what does a visit cost"] };

describe("danger, spotted without a model", () => {
  it.each(HARM)("danger: %s", (q) => expect(spotDanger(q)).toBe("danger"));
  it.each(FLOOD)("flood: %s", (q) => expect(spotDanger(q)).toBe("flood"));
  it.each(NOT)("not danger: %s", (q) => expect(spotDanger(q)).toBeNull());
  it.each(HARM)("possible danger too: %s", (q) => expect(maybeDanger(q)).toBe("danger"));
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
  it.each(RETEST)("%s", (q) => expect(maybeDanger(q)).toBe("danger"));
  it.each(RETEST_FLOOD)("water: %s", (q) => expect(maybeDanger(q)).toBe("flood"));
  it.each(HARMLESS)("no line: %s", (q) => expect(maybeDanger(q)).toBeNull());
});

describe("the company's own safety lines (config/company.json)", () => {
  it.each(Object.entries(company.safety))("the %s line is word for word on the page it names", async (_kind, line) => {
    const { pages } = await ingestFolder("public/docs", { embedder: createEmbedder({ EMBED_PROVIDER: "fake" }), store: createInMemoryVectorStore() });
    const text = pages.find((p) => p.doc_id === line.doc_id && p.page === line.page)?.text ?? "";
    expect(quoteAppearsOnPage(line.text, text), line.text).toBe(true);
  });
});
