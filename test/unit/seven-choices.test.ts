import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import company from "../../config/company.json" with { type: "json" };
import { fillPage } from "../../scripts/page.ts";
import { PROMPT_VERSION } from "../../src/answer.ts";
import { inTheirLanguage, looksReported, maybeDanger, spotDanger } from "../../src/danger.ts";
import { parseDoc } from "../../corpus/format.ts";

// The seven choices agreed on 2026-12-30: the parts code decides. Screens: e2e/seven-choices.spec.ts. Server: test/worker/seven-choices.test.ts.
const html = readFileSync("public/index.html", "utf8"), js = readFileSync("public/app.js", "utf8");
type Doc = { id: number; title: string; pages: number; tag?: string; superseded_by?: number | null };
const docs = JSON.parse(readFileSync("public/docs/manifest.json", "utf8")) as Doc[];

describe("2. the first step in the visitor's own language", () => {
  it.each([
    ["der Trockner brennt", "de"], ["Meine Küche ist überschwemmt", "de"], ["Feuer!", "de"],
    ["sale humo de la lavadora", "es"], ["hay un incendio en la cocina", "es"], ["mi cocina está inundada", "es"],
    ["il y a de la fumée dans la cuisine", "fr"], ["ma cuisine est inondée", "fr"],
    ["minha secadora está pegando fogo", "pt"], ["há um incêndio na cozinha", "pt"], ["tem fumo na cozinha", "pt"],
    ["c'è un incendio in cucina", "it"], ["esce fumo dalla lavatrice", "it"], ["la cucina è allagata", "it"],
    ["mesin basuh saya terbakar", "ms"], ["ada asap keluar dari mesin", "ms"], ["rumah saya banjir", "ms"],
    ["मशीन में आग लगी है", "hi"], ["dryer me aag lagi hai", "hi"], ["அடுப்பில் புகை வருகிறது", "ta"], ["洗衣机着火了", "zh"],
    ["Incêndio!", "pt"], ["Socorro, incêndio!", "pt"], ["¡Incendio!", "es"], ["mi dishwasher está echando humo", "es"], ["der dryer brennt", "de"], ["fumée!", "fr"], ["tolong, asap!", "ms"], ["dryer banyak asap", "ms"], ["washer में आग लगी है", "hi"], ["dryer-ல் புகை", "ta"], ["我的 washer 着火了", "zh"], ["kitchen 冒烟了 help please", "zh"],
  ])("%s: %s", (q, lang) => { expect(maybeDanger(q)).not.toBeNull(); expect(inTheirLanguage(q)?.lang).toBe(lang); });
  it.each(["I smell gas", "I smell gas, come asap", "there’s smoke coming out of my dryer", "my dryer is on fire, my mum's café is next door", "the feu is out", "fire", "aircon got fume", "toxic fume in kitchen", "washer electrocute him", "Fumo restaurant dishwasher leaks", "El Fuego dryer on fire", "煙が出ています", "het ruikt naar gas", ""])("English, and a language there is no line for, get no second line: %s", (q) => expect(inTheirLanguage(q)).toBeNull());
  // An independent review, 2026-12-30.
  it.each([["c'è fumo", "it"], ["vedo fumo", "it"], ["fumo dall'asciugatrice", "it"], ["Aiuto, incendio!", "it"], ["fumo da lavastoviglie", "it"], ["incendio, no puedo salir", "es"], ["fuga de gas, no puedo respirar", "es"], ["a casa está inundada, que devo fazer?", "pt"], ["fuga de gás, que faço?", "pt"], ["incendio, cosa devo fare?", "it"], ["fumo, cosa devo fare", "it"], ["há uma fuga de gás", "pt"], ["fuga de gás na cozinha", "pt"], ["cozinha inundada", "pt"], ["dryer terbakar", "ms"], ["washer brennt", "de"], ["dryer brûle", "fr"], ["fuga de gas en la cocina", "es"], ["厨房 got 煤气 smell", "zh"]])("%s: %s", (q, lang) => expect(inTheirLanguage(q)?.lang).toBe(lang));
  it.each(["strong fume in laundry", "fume coming off machine", "I see fume", "My technician 李伟 said there is smoke in the kitchen", "I am in 牛车水 and I smell gas", "火災発生", "Incendio!", "Socorro, incendio!", "incendio a casa"])("no second line when the language is English, or not sure: %s", (q) => expect(inTheirLanguage(q)).toBeNull());
  it.each(["my dryer banyak asap", "dryer saya banyak asap, can someone come", "dapur penuh asap, need help", "banyak asap in my kitchen", "ketuhar asap", "my oven ada banyak asap", "dryer ada banyak asap, is it dangerous", "dryer saya asap, what to do", "mesin saya asap, boleh datang?", "dapur ada api dan asap, sila datang", "there is asap from the dryer", "please help dryer saya asap", "tolong help rumah saya asap", "technician dah datang mesin asap lagi", "my dryer got asap", "so much asap in my kitchen", "peti sejuk asap", "dryer dah asap", "asap dekat soket", "there is asap in my kitchen", "tolong datang cepat peti sejuk asap", "technician came my dryer still asap", "you fixed my dryer but the oven still asap"])("smoke in Malay among English words: %s", (q) => expect(maybeDanger(q)).toBe("danger"));
  it.each(["mesin basuh saya rosak, tolong datang asap", "tolong hantar technician asap", "saya nak refund asap", "tolong repair asap", "saya perlu technician asap", "Ada wants it fixed asap", "please repair my dryer asap", "i need a quote for my oven asap", "want this sorted asap", "get back to me asap", "book me in asap", "my fridge is not cooling, come today asap", "asap please", "how do i get a repair asap", "need my dryer fixed asap", "fix my washing machine asap", "price for a new hose asap"])("'asap' as 'soon' in a Malay request: %s", (q) => { expect(maybeDanger(q)).toBeNull(); expect(looksReported(q)).toBe(false); });
  // The review session's fourth test, 2026-12-30 (row 53): in doubt it is "soon", because people write that far more often.
  it.each(["asap", "ASAP please", "need my dryer looked at asap", "can someone visit us asap for the oven", "oven broken, asap", "is there any slot asap", "my washing machine must be running asap", "quote asap", "the dishwasher needs to work asap for a party", "earliest slot asap?", "when is the first window, asap if possible", "reply asap or i go elsewhere", "boleh datang asap", "perlu repair mesin basuh asap", "tolong baiki oven saya asap", "saya nak technician asap", "asap boleh datang?", "my fridge asap", "dryer repair asap how much", "need a quote asap for the washer", "asap repair fee?", "what does asap mean for an emergency call-out", "urgent: dishwasher asap", "is it possible to have it asap", "technician today asap", "E17 foam everywhere asap", "i need the invoice asap", "is a visit asap more expensive", "dryer asap", "washing machine asap, help", "my oven stopped working and i have guests asap", "saya nak tempah slot asap", "rumah saya perlu servis asap", "price for the hob asap in euros", "who do i ask about my invoice asap", "tolong call saya asap", "tolong reply saya asap", "minta technician datang ke rumah asap", "peti sejuk tak sejuk, tolong asap", "boleh servis dapur saya asap"])("'asap' as 'soon': %s", (x) => { expect(maybeDanger(x)).toBeNull(); expect(looksReported(x)).toBe(false); });
  it.each(["ada asap dari ketuhar", "asap keluar dari mesin basuh", "rumah saya berasap", "peti sejuk keluar asap", "mesin pengering berbau asap, tolong datang asap", "asap hitam", "oven saya asap", "dryer keluar asap banyak", "tolong baiki dapur penuh asap", "asap dalam rumah"])("'asap' as smoke: %s", (x) => expect(maybeDanger(x)).toBe("danger"));
  it.each(["you fitted a hose in may 2025 and it burst, who pays", "hose burst last month, was replaced, who pays", "do you clean smoke stains", "do you remove smoke stains from an oven"])("row 55: the line stands above the answer, it does not replace it: %s", (x) => expect(spotDanger(x)).toBeNull());
  it.each(["the hose burst and water is everywhere", "my hose just burst", "the dryer you repaired in may 2025 is smoking", "you fitted the oven in 2025 and now i smell gas", "a pipe burst", "water pouring from the washer you repaired last month", "the pipe you fitted in 2025 is flooding my kitchen"])("still answered at once: %s", (x) => expect(spotDanger(x)).not.toBeNull());
  it("'asap' in English is not smoke in Malay", () => {
    for (const q of ["can you come asap", "my dishwasher is leaking a bit, need someone asap", "price for a new hose asap please", "technician asap", "need Ada to call me asap", "Dan here, call me asap", "asap pls"]) { expect(maybeDanger(q), q).toBeNull(); expect(looksReported(q), q).toBe(false); }
    for (const q of ["dryer banyak asap", "dryer saya asap", "washer ada banyak asap", "oven saya ada banyak asap", "fridge saya penuh asap", "banyak asap, please help", "asap banyak dari mesin, help", "ada banyak asap", "mesin basuh saya mengeluarkan asap", "ada api dan asap", "dapur penuh asap", "banyak asap dekat dapur", "ada bunyi pelik dan asap", "mesin saya asap", "tolong, asap!", "ada sikit asap", "ada asap", "bau asap di dapur", "asap keluar dari ketuhar", "asap hitam dari mesin"]) expect(maybeDanger(q), q).toBe("danger");
  });
});

describe("3 and 7. the short line is the company's, with its page", () => {
  const tag = (s: string) => /<html [^>]*>/.exec(s)![0];
  it("the page carries it from the settings, linked to the page of the danger line", () => {
    const d = company.safety.danger, doc = docs.find((x) => x.id === d.doc_id)!;
    expect(company.safety_short).toBe("Smell gas, or in danger? Leave the building first, then call the gas utility or the emergency services from outside.");
    expect(tag(html)).toContain(`data-safety="${company.safety_short}"`);
    expect(tag(html)).toContain(`data-safety-source="${doc.title}, page ${d.page}"`);
    expect(tag(html)).toContain(`data-safety-href="/documents/${d.doc_id}/${d.page}?hl=${encodeURIComponent(d.text)}"`);
  });
  it("another company's page has its own words, or no line at all; no link to a page it does not have", () => {
    const own = tag(fillPage(html, { ...company, safety_short: "In danger? Ring the \"duty\" desk." }, [{ pages: 1 }]));
    expect(own).toContain('data-safety="In danger? Ring the &quot;duty&quot; desk."');
    expect(own).not.toContain("data-safety-href");
    // The settings still name Brightnook's document 6, page 3, and this company's document 6 is something else.
    expect(tag(fillPage(html, company, [{ id: 6, title: "Holiday rota", pages: 1 }]))).not.toContain("data-safety-href");
    const elsewhere = tag(fillPage(html, company, [{ id: 6, title: "Holiday rota", pages: 5 }], () => false));
    expect(elsewhere).toContain("data-safety="); expect(elsewhere).not.toMatch(/data-safety-(href|source)/);
    expect(tag(fillPage(html, { ...company, safety_short: undefined }, docs))).not.toContain("data-safety");
    expect(js.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, "")).not.toMatch(/Smell gas|gas utility|Booking policy/);
  });
});

describe("4. a document can say whom it is for", () => {
  it("the 2025 warranty says so, in its source and in the list the page reads", () => {
    const file = "03-warranty-policy-v2.md";
    expect(parseDoc(file, readFileSync(`corpus/src/${file}`, "utf8")).tag).toBe("For 2025 repairs");
    expect(docs.filter((d) => d.tag).map((d) => [d.id, d.tag])).toEqual([[3, "For 2025 repairs"]]);
  });
});

describe("5. the test report knows which version it scored", () => {
  it("app.js names the prompt the app runs now, so the line about an older version goes by itself once this one is scored", () => expect(/const APP_PROMPT = "(p\d+)"/.exec(js)?.[1]).toBe(PROMPT_VERSION));
});
