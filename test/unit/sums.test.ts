// A1: Claude may work something out from figures it quotes and figures in the question; code does the sum again. Two promises: a right sum is not thrown away because of how somebody wrote a figure,
// and a wrong result, or a figure that nobody gave, never passes. Each line reads "figure{the words it was copied from}"; without braces the words are the figure itself.
import { describe, expect, it } from "vitest";
import type { Value } from "../../src/figures.ts";
import { checkSum, type Step } from "../../src/sums.ts";

const TODAY = new Date("2026-12-31T04:00:00Z");
const PRICES = "Evening or Saturday call-out $119. Standard call-out $89. Labour after the first 30 minutes $95 per hour, in 15-minute steps. Labour for a heat pump engineer $120 per hour. 50% of the call-out fee. plus 15% handling. 90 days. 12 months. 10 business days. $25 for each further 15 minutes. 24 hours before";
const SIGN = / (\+|-|×|÷|to|of|round up) (?![^{]*\})/;
const step = (sum: string, gives: string): Step => {
  const bits = sum.split(SIGN), figures = bits.filter((_, i) => i % 2 === 0).map((f) => { const m = /^([^{]*)\{(.*)\}$/.exec(f); return m ? { is: m[1]!, from: m[2]! } : { is: f, from: f }; });
  return { do: bits[1] ?? "+", figures, gives };
};
const PAGES = "How long is my repair covered? A repair completed on the day of the visit, an appliance fitted or bought from us, an appointment, a booking, an installation, an invoice, tomorrow, more than 24 hours, older than 15 years, a new part.";
const sum = (s: string, gives: string, question = "", quotes = [PRICES], before: Value[] = []) => checkSum(step(s, gives), { quotes, pages: PAGES + quotes.join(" "), question, today: TODAY, before });
const right = (...a: Parameters<typeof sum>) => expect(sum(...a), `${a[0]} = ${a[1]}`).toMatchObject({ ok: true });
const wrong = (...a: Parameters<typeof sum>) => expect(sum(...a), `${a[0]} = ${a[1]}`).toMatchObject({ ok: false, what: "wrong" });
const strange = (...a: Parameters<typeof sum>) => expect(sum(...a), `${a[0]} = ${a[1]}`).toMatchObject({ ok: false, what: "strange" });
const unread = (...a: Parameters<typeof sum>) => expect(sum(...a), `${a[0]} = ${a[1]}`).toMatchObject({ ok: false, what: "unread" });
const refused = (...a: Parameters<typeof sum>) => expect(sum(...a), `${a[0]} = ${a[1]}`).toMatchObject({ ok: false });
const shown = (...a: Parameters<typeof sum>) => { const r = sum(...a); return r.ok ? r.shown : r.why; };

describe("sums that are right, from figures that are shown", () => {
  it("adds prices", () => { right("$119 + $95", "$214"); right("$119 + $95 + $95", "$309"); });
  it("takes a share", () => { right("50% of $119", "$59.50"); right("$89 × 50%", "$44.50"); right("50% × $400", "$200", "deposit on a $400 part"); });
  it("multiplies an hourly rate and a number of visits", () => { right("$120 per hour × 2 hours", "$240", "heat pump engineer for 2 hours"); right("$95 per hour × 1.5 hours{90 minutes}", "$142.50", "it took 90 minutes"); right("2{Two} × $119", "$238", "Two evening visits, how much in call-out fees?"); right("$95 × 1.5 hours{90 minutes}", "$142.50", "it took 90 minutes"); right("$95 per hour × 1.75{1h45}", "$166.25", "he was there 1h45"); });
  it("a price for each 15 minutes", () => { right("$25 per 15 minutes × 30 minutes{waited 45}".replace("30 minutes{waited 45}", "45 minutes"), "$75", "waited 45 minutes"); right("45 minutes ÷ 15 minutes", "3", "waited 45 minutes"); });
  it("rounds up to whole steps", () => { right("40 minutes round up 15 minutes{in 15-minute steps}", "45 minutes", "he took 40 minutes"); wrong("40 minutes round up 15 minutes{in 15-minute steps}", "30 minutes", "he took 40 minutes");
    right("20 minutes round up 15 minutes{in 15-minute steps}", "30 minutes", "he took 20 minutes"); wrong("20 minutes round up 15 minutes{in 15-minute steps}", "15 minutes", "he took 20 minutes"); }); // up, and not to the nearest step
  it("reads a figure in a few words of the visitor, not in a whole story", () => {
    const at = (from: string) => sum(`24 December 2025{${from}} + 12 months`, "24 December 2026", `you fixed it on ${from}, is it covered`);
    expect(at("christmas eve 2025")).toMatchObject({ ok: true }); expect(at("christmas eve 2025 in the morning before lunch time at our old house")).toMatchObject({ ok: false, what: "strange" });
  });
  it("counts dates", () => { right("10 March 2026 + 90 days", "8 June 2026", "You fixed it on 10 March 2026"); right("10 March 2026 + 12 months", "10 March 2027", "You fixed it on 10 March 2026"); right("1 December 2026{1 December} + 10 business days", "15 December 2026", "part ordered 1 December"); right("23 November 2026 + 1 day{the day after}", "24 November 2026", "on 23 November 2026"); });
  it("counts months", () => { right("June 2025 + 12 months", "June 2026", "changed in June 2025"); right("October 2025{last October} + 1 month{a month}", "November 2025", "fixed last October, a month ago"); wrong("June 2025 + 12 months", "July 2026", "changed in June 2025"); strange("May 2021{June 2025} + 12 months", "May 2022", "changed in June 2025"); });
  it("a month's last day stays in the month", () => right("31 January 2026 + 1 month", "28 February 2026", "fixed on 31 January 2026", ["1 month"]));
  it("works out an age and the hours between two times", () => { right("2026{today} - 2008", "18 years", "My oven is from 2008"); right("2026{today} - 2008", "18", "My oven is from 2008"); right("6 pm to 8 am", "14 hours", "It's 6 pm now and my visit is tomorrow at 8 am"); right("3 March 2026 to 31 December 2026{today}", "303 days", "fixed on 3 March 2026"); right("31 December 2026{today} - 3 March 2026", "303 days", "fixed on 3 March 2026"); });
  it("uses an earlier result", () => { const before: Value[] = [{ kind: "money", n: 190 }, { kind: "time", n: 105, unit: "hour" }]; right("$89 + $190{step 1}", "$279", "", [PRICES], before); right("$95 per hour × 1.75{step 2}", "$166.25", "", [PRICES], before); right("$95 per hour × 1 hour 45 minutes{step 2}", "$166.25", "", [PRICES], before); strange("$89 + $180{step 1}", "$269", "", [PRICES], before); });
  it("minutes in hours, in either unit", () => { right("90 minutes - 30 minutes", "1 hour", "a visit that takes 90 minutes"); right("1.5 hours{90 minutes} - 30 minutes", "60 minutes", "a visit that takes 90 minutes"); });
  it("takes a figure whose unit was left off", () => { right("90 - 30{30 minutes}", "60 minutes", "a visit that takes 90 minutes"); right("89 + 95", "$184"); right("90 minutes - 30", "1 hour", "a visit that takes 90 minutes"); refused("89 + 96", "$185"); refused("90 - 30", "$60", "a visit that takes 90 minutes"); });
  it("takes hours off a time of day, or adds them, and says which day that is", () => {
    right("Saturday 10 am - 24 hours", "10 am Friday", "my window starts saturday 10 am");
    right("10 am on Saturday{saturday 10 am} - 24 hours", "Friday 10 am", "my window starts saturday 10 am");
    right("8 am - 24 hours", "8 am the day before", "my slot is at 8 am");
    right("8 am tomorrow{8 tomorrow} - 24 hours", "8 am today", "my booking is at 8 tomorrow");
    right("9 pm + 12 hours", "9 am the next day", "you came at 9 pm, 12 hours ago");
    right("3 pm + 4 hours", "7 pm", "booked at 3 pm, you come within 4 hours");
    right("1 March 2027 9 am{1 March 2027} - 24 hours", "28 February 2027 9 am", "visit on 1 March 2027, 9 am");
    right("Monday - 24 hours", "Sunday", "a visit on monday");
    right("Thursday + 3 business days", "Tuesday", "you approved it on thursday, 3 business days");
  });
  it("a weekday the visitor named in another language", () => {
    for (const [q, w] of [["mi cita es el jueves a las 10 am", "jueves a las 10 am"], ["mon créneau commence jeudi à 10 h", "jeudi à 10 h"], ["mein Termin ist am Donnerstag um 10 Uhr", "Donnerstag um 10 Uhr"], ["मेरी बुकिंग गुरुवार सुबह 10 बजे है", "गुरुवार सुबह 10 बजे"], ["我的预约是星期四上午10点", "星期四上午10点"], ["என் முன்பதிவு வியாழக்கிழமை காலை 10 மணிக்கு", "வியாழக்கிழமை காலை 10"]] as const) right(`Thursday 10 am{${w}} - 24 hours`, "Wednesday 10 am", q);
    right("Saturday 10 am{sabado a las 10 am} - 24 hours", "Friday 10 am", "mi cita es el sabado a las 10 am");
    right("Tuesday 2 pm{martedì alle 14} - 24 hours", "Monday 2 pm", "la mia visita è martedì alle 14"); strange("Tuesday 3 pm{martedì alle 14} - 24 hours", "Monday 3 pm", "la mia visita è martedì alle 14");
    strange("Friday 10 am{jueves a las 10 am} - 24 hours", "Thursday 10 am", "mi cita es el jueves a las 10 am");
  });
  it("counts the hours between two named days", () => {
    right("Monday 6 pm{monday at 6 pm} to Tuesday 4 pm", "22 hours", "i cancel monday at 6 pm, the window starts tuesday 4 pm");
    right("Tuesday 4 pm - Sunday 6 pm{sunday at 6 pm}", "46 hours", "i cancel sunday at 6 pm, the window starts tuesday 4 pm");
    right("Saturday 6 pm to Monday 8 am", "38 hours", "it is saturday 6 pm and my visit is monday 8 am");
    wrong("Sunday 6 pm{sunday at 6 pm} to Tuesday 4 pm", "22 hours", "i cancel sunday at 6 pm, the window starts tuesday 4 pm");
    refused("Monday to Tuesday 4 pm", "40 hours", "i cancel monday, the window starts tuesday 4 pm");
  });
  it("a wrong time or day, or a day that is left out", () => {
    wrong("Saturday 10 am - 24 hours", "10 am Thursday", "my window starts saturday 10 am");
    wrong("Saturday 10 am - 24 hours", "11 am Friday", "my window starts saturday 10 am");
    wrong("8 am - 24 hours", "8 am", "my slot is at 8 am");
    wrong("8 am - 24 hours", "8 am Friday", "my slot is at 8 am");
    strange("Sunday 10 am{saturday 10 am} - 24 hours", "10 am Saturday", "my window starts saturday 10 am");
    strange("9 am tomorrow{8 tomorrow} - 24 hours".replace("9 am tomorrow{8 tomorrow}", "9 am{8 tomorrow}"), "9 am the day before", "my booking is at 8 tomorrow");
  });
  it("is shown the same way each time, made from its figures", () => { expect(shown("$119 × 50%", "$59.5")).toBe("50% of $119 = $59.50"); expect(shown("1.75 hours{1h45} - 30 minutes", "75 minutes", "he was here 1h45")).toBe("1 hour 45 minutes − 30 minutes = 75 minutes"); });
  it("rounds to the cent", () => right("15% of $33.33", "$5", "a $33.33 part"));
});

describe("how somebody wrote a figure does not matter (31 Dec, the second list)", () => {
  it("a length in two units, or in words", () => {
    for (const [words, is] of [["1 hour 45 minutes", "1 hour 45 minutes"], ["1h45", "1 hour 45 minutes"], ["1 hr 45", "105 minutes"], ["1:45 h", "1 hour 45 minutes"], ["one and three quarter hours", "1.75 hours"], ["1¾ hours", "1.75 hours"], ["1 3/4 hours", "1.75 hours"], ["105 mins", "1 hour 45 minutes"], ["1.75h", "105 minutes"]] as const) right(`${is}{${words}} - 30 minutes`, "1 hour 15 minutes", `the man was here ${words} and i said no`);
    right("2.5 hours{2 and a half hours} - 30 minutes", "2 hours", "he stayed 2 and a half hours"); right("2.5 hours{two hours and a half} - 30 minutes", "120 minutes", "he stayed two hours and a half"); right("1.5 hours{an hour and a half} - 30 minutes", "1 hour", "it took an hour and a half");
    right("30 minutes{half an hour} + 90 minutes{1.5 hrs}", "2 hours", "half an hour, then 1.5 hrs"); right("45 minutes{three quarters of an hour} - 30 minutes", "15 minutes", "he needed three quarters of an hour");
  });
  it("a date as it was typed, and the date Claude put right", () => {
    for (const w of ["12th of Febuary 2026", "12 Feburary 2026", "12 feb 2026", "Feb 12th 2026", "12/02/2026", "02/12/2026", "12.2.26", "2026-02-12", "the 12th of february"]) right(`12 February 2026{${w}} + 12 months`, "12 February 2027", `My repair was done on ${w}, how long is it covered`);
    right("12 February 2026{12th of February 2026} + 12 months", "12 February 2027", "done on the 12th of Febuary 2026"); // copied, and the slip put right in the copy
    right("5 June 2026{05/06/2026} + 90 days", "3 September 2026", "fixed 05/06/2026"); right("6 May 2026{05/06/2026} + 90 days", "4 August 2026", "fixed 05/06/2026"); // both readings, for the answer to name
    right("30 December 2026{yesterday} + 30 days", "29 January 2027", "it broke yesterday, 30 days"); right("10 December 2026{3 weeks ago} + 30 days", "9 January 2027", "it broke 3 weeks ago, 30 days");
    right("2 December 2026{2 décembre} + 30 days", "1 January 2027", "J'ai remarqué la panne le 2 décembre", ["30 days"]); right("5 May 2026{5 de mayo de 2026} + 12 months", "5 May 2027", "Reparación terminada el 5 de mayo de 2026");
  });
  it("a date the words do not give", () => {
    strange("13 February 2026{12th of Febuary 2026} + 12 months", "13 February 2027", "done on the 12th of Febuary 2026"); strange("12 March 2026{12th of Febuary 2026} + 12 months", "12 March 2027", "done on the 12th of Febuary 2026");
    strange("12 February 2025{12 feb 2026} + 12 months", "12 February 2026", "done on 12 feb 2026"); strange("12 April 2026{12/02/2026} + 12 months", "12 April 2027", "done on 12/02/2026");
    strange("11 March 2026{10 March 2026} + 90 days", "9 June 2026", "fixed 10 March 2026"); strange("28 December 2026{yesterday} + 30 days", "27 January 2027", "it broke yesterday, 30 days"); strange("10 March 2026{my repair} + 90 days", "8 June 2026", "how long is my repair covered");
    strange("5 June 2026{5 de mayo de 2026} + 12 months", "5 June 2027", "Reparación terminada el 5 de mayo de 2026");
  });
  it("a percent as the result", () => {
    right("$30 ÷ $119", "25.2%", "how much is $30 of $119"); right("$30 ÷ $119", "about 25%", "how much is $30 of $119"); right("$30 ÷ $119", "25%", "how much is $30 of $119"); right("0.748{step 1} × 100", "74.8%", "", [PRICES], [{ kind: "number", n: 0.748, decimals: 3 }]); right("$89 ÷ $119", "0.75");
    wrong("$30 ÷ $119", "26%", "how much is $30 of $119"); wrong("$30 ÷ $119", "25.3%", "how much is $30 of $119"); wrong("$30 ÷ $119", "24%", "how much is $30 of $119"); wrong("$89 ÷ $119", "$0.75");
  });
  it("a unit the code has never heard of", () => { right("6 loads{6 loads a week} × 11.5 litres", "69 litres", "6 loads a week", ["Water per cycle: 11.5 litres"]); right("6 × 11.5 litres", "69", "6 loads", ["11.5 litres"]); right("64 miles × $0.67 per mile{$0.67 a mile}", "$42.88", "I drove 64 miles", ["$0.67 a mile"]); right("35 °C - 7 °C", "28 °C", "", ["7 to 35 °C"]); wrong("6 loads × 11.5 litres", "70 litres", "6 loads a week", ["11.5 litres"]); refused("6 loads × 11.5 litres", "$69", "6 loads a week", ["11.5 litres"]); });
  it("a time as it was typed, and the weekday that comes out", () => {
    right("2 pm{2 to 4} - 24 hours", "2 pm the day before", "my slot is 2 to 4"); right("Monday 2 pm{monday 2 to 4} - 24 hours", "Sunday 2 pm", "booked for monday 2 to 4"); right("9:00{9 to 11.15} to 11:15{9 to 11.15}", "2 hours 15 minutes", "he was here 9 to 11.15"); right("Tuesday 6 pm{tuesday at 6} - 24 hours", "Monday 6 pm", "my visit is tuesday at 6");
    right("Friday 8 am{fri 8-10} - 24 hours", "Thursday 8 am", "my slot is fri 8-10"); right("Wednesday 9:30{wensday 9.30} - 24 hours", "Tuesday 9:30 am", "visit on wensday 9.30"); right("Friday 1 January 2027{tomorrow} + 3 business days", "Wednesday 6 January 2027", "ordered tomorrow, 3 business days");
    strange("3 pm{2 to 4} - 24 hours", "3 pm the day before", "my slot is 2 to 4"); strange("2 am{2 pm} - 24 hours", "2 am the day before", "my slot is 2 pm"); strange("Monday 2 pm{tuesday 2 to 4} - 24 hours", "Sunday 2 pm", "booked for tuesday 2 to 4"); wrong("Monday 2 pm{monday 2 to 4} - 24 hours", "Saturday 2 pm", "booked for monday 2 to 4");
  });
  it("another language", () => {
    const de = "Der Techniker war 1 Stunde 45 Minuten da, Reparatur abgelehnt"; right("1 hour 45 minutes{1 Stunde 45 Minuten} - 30 minutes", "1 hour 15 minutes", de); strange("2 hours 45 minutes{1 Stunde 45 Minuten} - 30 minutes", "2 hours 15 minutes", de);
    right("2{zwei Besuche} × $89", "$178", "Was kosten zwei Besuche unter der Woche"); right("$89 × 50%{50 %}", "$44.50", "¿Pago el 50 % de la visita?"); right("3 hours{3 heures} - 30 minutes", "2.5 hours", "Le technicien est resté 3 heures"); right("2.5 hours{2,5 Stunden} - 30 minutes", "2 hours", "er war 2,5 Stunden da");
  });
  it("months between two days, years and months, halves", () => {
    right("1 March 2026{1 march} to 31 December 2026", "10 months", "i started on 1 march", ["The leave year runs from 1 January to 31 December."]); right("1 April 2026{1 april} to 31 December 2026{today}", "9 months", "i started on 1 april"); right("10 May 2026{10 may} to 31 December 2026{today}", "7 months", "i started on 10 may"); wrong("10 May 2026{10 may} to 31 December 2026{today}", "9 months", "i started on 10 may");
    right("31 March 2009 to 31 December 2026{today}", "17 years 9 months", "bought on 31 March 2009"); right("31 March 2009 to 31 December 2026{today}", "17 years", "bought on 31 March 2009"); wrong("31 March 2009 to 31 December 2026{today}", "18 years", "bought on 31 March 2009"); right("31 March 2009 to 31 December 2026{today}", "about 18 years", "bought on 31 March 2009");
    right("50%{Half} of $119", "$59.50", "Half of the evening fee is what"); right("$119 × 50%{½}", "$59.50", "½ of the evening fee"); right("$119 ÷ 2{half}", "$59.50", "half of the evening fee"); right("20 working days × 75%{step 1}", "15 working days", "", ["20 working days a year"], [{ kind: "percent", n: 75 }]); right("9 months{step 1} ÷ 12 months{a year}", "75%", "", ["20 working days a year"], [{ kind: "months", n: 9 }]);
  });
  it("days counted with both ends are allowed, and the line says so", () => { right("3 March 2026 to 7 March 2026", "4 days", "from 3 March 2026 to 7 March 2026"); expect(shown("3 March 2026 to 7 March 2026", "5 days", "from 3 March 2026 to 7 March 2026")).toBe("3 March 2026 to 7 March 2026 = 5 days, both days counted"); });
  it("words that Claude copied wrongly are read where they stand", () => strange("12 June 2026{12th of June} + 12 months", "12 June 2027", "done on 12 Feb"));
  it("a price typed without its sign", () => { right("15% of $212{212}", "$31.80", "the part costs 212 at list"); right("5 nights × $128 per night{128 a night}", "$640", "5 nights, hotel 128 a night"); right("15% of $1,250{1.250}", "$187.50", "Das Teil kostet 1.250"); strange("15% of $212{212 minutes}", "$31.80", "it took 212 minutes"); });
  it("an hour and a half in the visitor's own language, and a year printed as its two ends", () => {
    for (const [q, w] of [["una visita de 1 hora y media, cuanto", "1 hora y media"], ["combien pour 1 heure et demie de travail", "1 heure et demie"], ["quanto costa 1 ora e mezza di lavoro", "1 ora e mezza"]]) {
      right(`1 hour 30 minutes{${w}} - 30 minutes`, "1 hour", q, ["first 30 minutes"]); right(`1.5 hours{${w}} - 30 minutes`, "1 hour", q, ["first 30 minutes"]); refused(`2 hours 30 minutes{${w}} - 30 minutes`, "2 hours", q, ["first 30 minutes"]); refused(`1 hour 40 minutes{${w}} - 30 minutes`, "1 hour 10 minutes", q, ["first 30 minutes"]);
    }
    refused("1 hour 30 minutes{1 hora} - 30 minutes", "1 hour", "una visita de 1 hora, cuanto cuesta", ["first 30 minutes"]);
    const y = ["The leave year runs from 1 January to 31 December"]; right("20 working days{20 working days} ÷ 12 months{1 January to 31 December}", "1.67 working days", "", ["20 working days a year", ...y]); refused("20 working days{20 working days} ÷ 11 months{1 January to 31 December}", "1.82 working days", "", ["20 working days a year", ...y]);
  });
  it("the day from the visitor and the hour from the table of windows; noon with its number", () => {
    const Q = "My appointment is on 12 January 2027 at 9 am, until when can I cancel", T = ["More than 24 hours before the window starts", "Monday to Friday 8-10, 10-12, 12-2, 2-4, 4-6"];
    right("12 January 2027 8 am{12 January 2027} - 24 hours", "11 January 2027 8 am", Q, T); refused("12 January 2027 7 am{12 January 2027} - 24 hours", "11 January 2027 7 am", Q, T); refused("12 January 2027 8 am{12 January 2027} - 24 hours", "11 January 2027 8 am", Q, T.slice(0, 1));
    right("Tuesday 8 am{tuesday} - 24 hours", "Monday 8 am", "my visit is tuesday at 9", T); refused("Tuesday 7 am{tuesday} - 24 hours", "Monday 7 am", "my visit is tuesday at 9", T);
    for (const w of ["12:00 noon, 1 January 2027", "1 January 2027 12 noon", "1 January 2027 noon"]) right(`${w}{tomorrow at noon} - 24 hours`, "31 December 2026 12 noon", "tomorrow at noon is my visit, can i still cancel", T);
  });
  it("a price with a part of a cent, and rounding to the cent, need no words for the cent", () => {
    const T = ["plus 15% handling"], Q = "what does a part listed at 64.50 cost me";
    const r = checkSum({ do: "+", figures: [{ is: "$64.50", from: "64.50" }, { is: "$9.675", from: "step 1" }], gives: "$74.18" }, { quotes: T, question: Q, today: new Date("2026-12-31T04:00:00Z"), before: [{ kind: "money", n: 9.675 }] });
    expect(r).toMatchObject({ ok: true }); expect((r as { ways: string[] }).ways).toContain("$74.175");
    expect(checkSum({ do: "round up", figures: [{ is: "$74.175", from: "step 2" }, { is: "$0.01", from: "" }], gives: "$74.18" }, { quotes: T, question: Q, today: new Date("2026-12-31T04:00:00Z"), before: [{ kind: "money", n: 74.175 }] })).toMatchObject({ ok: true, shown: "" });
    expect(checkSum({ do: "round up", figures: [{ is: "$74.175", from: "step 2" }, { is: "$0.01", from: "" }], gives: "$74.20" }, { quotes: T, question: Q, today: new Date("2026-12-31T04:00:00Z"), before: [{ kind: "money", n: 74.175 }] })).toMatchObject({ ok: false });
  });
  it("an hour said without its day is today's, beside a moment with a day", () => {
    const Q = "im booked for tomorrow 2 to 4 and its now 5 in the afternoon", T = ["24 hours or less before the window starts"];
    for (const [a, b] of [["31 December 2026 5 pm", "1 January 2027 2 pm"], ["today 5 pm", "tomorrow 2 pm"], ["5 pm", "2 pm tomorrow"]]) { right(`${a}{5 in the afternoon} to ${b}{tomorrow 2 to 4}`, "21 hours", Q, T); refused(`${a}{5 in the afternoon} to ${b}{tomorrow 2 to 4}`, "19 hours", Q, T); }
    refused("30 December 2026 5 pm{5 in the afternoon} to 1 January 2027 2 pm{tomorrow 2 to 4}", "45 hours", Q, T); refused("today 6 pm{5 in the afternoon} to tomorrow 2 pm{tomorrow 2 to 4}", "20 hours", Q, T);
  });
  it("a day without its year: its hour counts, no year is made up, and a result with a year settles it", () => {
    const Q = "my appointment is on 9 january from 1 to 3pm, cancel for free until?", T = ["24 hours or less before the window starts"], W = "9 january from 1 to 3pm";
    const ok = (is: string, gives: string, q = Q, w = W) => { const r = checkSum({ do: "-", figures: [{ is, from: w }, { is: "24 hours", from: "24 hours or less" }], gives }, { quotes: T, question: q, today: TODAY, before: [] }); return r.ok ? { shown: r.shown, days: r.days } : r.what; };
    for (const h of ["2 pm", "4 pm", "1 am"]) for (const g of [`8 January ${h}`, `${h} on 8 January`, `8 January 2027 ${h}`]) expect(ok("9 January 1 pm", g), g).toBe("wrong");
    expect(ok("9 January 1 pm", "8 January 1 pm")).toEqual({ shown: "9 January, 1 pm − 24 hours = 8 January, 1 pm", days: ["saturday", "friday"] });
    expect(ok("9 January 1 pm", "8 January 2027 1 pm")).toMatchObject({ shown: "9 January 2027, 1 pm − 24 hours = 8 January 2027, 1 pm" });
    // 8 January 2026 was a Thursday; the one meant here is nine days away, a Friday.
    expect(ok("9 January 1 pm", "Friday 1 pm")).not.toBe("wrong"); expect(ok("9 January 1 pm", "Thursday 1 pm")).toBe("wrong");
    // A repair "on 12 January" lies behind us: the end of its cover says which one.
    const cover = (gives: string) => checkSum({ do: "+", figures: [{ is: "12 January", from: "12 january" }, { is: "12 months", from: "12 months" }], gives }, { quotes: ["Labour 12 months"], question: "repaired 12 january, covered until when", today: TODAY, before: [] });
    expect(cover("12 January 2027")).toMatchObject({ ok: true, shown: "12 January 2026 + 12 months = 12 January 2027" });
    expect(cover("12 February 2027")).toMatchObject({ ok: false, what: "wrong" }); expect(cover("12 January 2030")).toMatchObject({ ok: false, what: "wrong" });
  });
  it("two days without a year run on into the next year", () => { right("3 November{3 november} to 5 January{5 january}", "63 days", "survey on 3 november and the install on 5 january"); right("1 March{1 march} to 5 April{5 april}", "35 days", "from 1 march to 5 april"); wrong("3 November{3 november} to 5 January{5 january}", "302 days", "survey on 3 november and the install on 5 january"); });
  it("a result is rounded, not cut off", () => { right("20 working days ÷ 3", "6.67 working days", "3 of us", ["20 working days"]); right("20 working days ÷ 3", "6.7 working days", "3 of us", ["20 working days"]); wrong("20 working days ÷ 3", "6.60 working days", "3 of us", ["20 working days"]); wrong("20 working days ÷ 3", "6.6 working days", "3 of us", ["20 working days"]); });
  it("a rounded step goes on with the whole figure, and a unit may be left off a result", () => {
    const a = sum("$890 ÷ $4,850", "0.18", "", ["$890 and $4,850"]); expect(a).toMatchObject({ ok: true }); const before = a.ok ? [a.result] : [];
    right("0.18{step 1} × 100%", "18.35%", "", ["$890"], before); right("0.18{step 1} × 100", "18.4%", "", ["$890"], before); wrong("0.18{step 1} × 100", "19%", "", ["$890"], before);
    right("20 working days × 9 months{step 1}", "180", "", ["20 working days"], [{ kind: "months", n: 9 }]); wrong("20 working days × 9 months{step 1}", "190", "", ["20 working days"], [{ kind: "months", n: 9 }]); right("$119 + $95", "214"); expect(shown("$119 + $95", "214")).toBe("$119 + $95 = $214");
  });
  it("a rate without its sign", () => { right("18.50 per hour{18.50/h} × 6 hours{6 hrs}", "111.00", "6 hrs at 18.50/h"); right("18.50 per hour{18.50/h} × 6 hours{6 hrs}", "$111", "6 hrs at 18.50/h"); wrong("18.50 per hour{18.50/h} × 6 hours{6 hrs}", "$112", "6 hrs at 18.50/h"); });
  it("a yearly amount shared out over months, in two steps", () => { const y = ["20 working days a year"], b: Value[] = [{ kind: "months", n: 9 }, { kind: "months", n: 12 }]; right("20 working days × 9 months{step 1}", "180 working days", "", y, b); right("180 working days{step 3} ÷ 12 months{step 2}", "15 working days", "", y, [...b, { kind: "business", n: 180 }]); wrong("180 working days{step 3} ÷ 12 months{step 2}", "16 working days", "", y, [...b, { kind: "business", n: 180 }]); });
  it("a share for each month", () => { right("1.5% per month{1.5% a month} × 2 months{two months}", "3%", "two months late", ["interest at 1.5% a month"]); right("$9.60 × 2 months{two months}", "$19.20", "two months late", ["$9.60"]); });
});

describe("sums that must not get through", () => {
  it("a wrong result", () => { wrong("$119 + $95", "$215"); wrong("50% of $119", "$60"); wrong("50% of $119", "about $60"); wrong("50% of $119", "$59"); wrong("10 March 2026 + 90 days", "10 June 2026", "fixed 10 March 2026"); wrong("2026{today} - 2008", "17 years", "from 2008"); wrong("6 pm to 8 am", "2 hours", "6 pm now, 8 am tomorrow"); wrong("90 minutes - 30 minutes", "2 hours", "took 90 minutes"); wrong("2.25 hours{2h15} - 30 minutes", "1.5 hours", "he took 2h15"); });
  it("a figure that nobody gave", () => { strange("$119 + $75", "$194"); strange("40% of $119", "$47.60"); strange("3{Two evening visits} × $119", "$357", "Two evening visits"); strange("10 March 2026 + 60 days", "9 May 2026", "fixed 10 March 2026"); strange("$119 + $75{evening visit}", "$194", "an evening visit"); });
  it("a number that only changes units is no count of anything", () => { for (const n of [7, 12, 24, 52, 60, 100]) { strange(`${n} × $89`, `$${89 * n}`, "how much are my visits", ["Standard call-out $89"]); strange(`$89 + ${n}`, `$${89 + n}`, "how much are my visits", ["Standard call-out $89"]); } right("12{12 visits} × $89", "$1,068", "how much are 12 visits"); right("15 minutes ÷ 60", "0.25 hours"); right("$95 per hour ÷ 60", "$1.58"); });
  it("a unit that the words deny", () => { strange("3 days{3 visits} + 90 days", "93 days", "I had 3 visits this year, how long"); strange("3 months{3 days} + 12 months", "15 months", "it broke after 3 days"); strange("$30{30 minutes} + $89", "$119"); strange("2 hours{2 minutes} - 30 minutes", "90 minutes", "it took 2 minutes"); strange("3 business days{3 days} + 10 business days", "13 business days", "it took 3 days"); });
  it("things that cannot be put together", () => { unread("$119 + 90 days", "$209"); unread("$119 × $95", "$11305"); unread("$119 + 50%", "$178.50"); unread("$119 + $95 per hour", "$214"); });
  it("the right number in the wrong kind", () => { wrong("$119 + $95", "214 days"); wrong("90 minutes - 30 minutes", "$60", "takes 90 minutes"); });
  it("cannot be read, or nothing at all: the reason names a form that passes", () => {
    for (const [f, g] of [["the usual fee + $95", "$214"], ["$119 + alert(1)", "$120"], ["$119 + ", "$119"], ["$119 + $95", ""], ["$119 + $95", "$214 or so, maybe $500"]] as const) refused(f, g);
    const r = sum("the usual fee + $95", "$214"); expect(r).toMatchObject({ what: "unread" }); expect(!r.ok && r.why).toMatch(/"the usual fee" cannot be read: .*"\$95 per hour".*"1 hour 45 minutes".*"10 March 2026"/);
  });
  it("says what the sum really gives, and which words are missing", () => { const r = sum("$119 + $95", "$215"); expect(!r.ok && r.why).toMatch(/\$119 \+ \$95 gives \$214, not "\$215"/); const s = sum("13 June 2026{13th of June} + 12 months", "13 June 2027", "done on 12 Feb"); expect(!s.ok && s.why).toMatch(/"13th of June".*are in none of its quotes and not in the question/); });
  it("Claude's own words never reach the line the visitor reads", () => { expect(shown("6 call me on now × $89", "$534", "6 visits")).not.toMatch(/undefined/); unread("6 loads of the best stuff ever made × $89", "$534", "6 loads"); });
});

describe("a month whose day nobody said", () => {
  it("and a number of days ends in one of two months", () => { right("March 2025 + 90 days", "June 2025", "repaired in march 2025"); right("March 2025 + 90 days", "May 2025", "repaired in march 2025"); wrong("March 2025 + 90 days", "July 2025", "repaired in march 2025"); wrong("March 2025 + 90 days", "April 2025", "repaired in march 2025"); });
  it("is shown as about", () => expect(shown("March 2025 + 90 days", "June 2025", "repaired in march 2025")).toBe("March 2025 + 90 days = about June 2025"));
});

// 31 Dec, part 2: right sums of a visitor's own questions that were refused.
describe("a thing counted over days, a day said as last Monday, and more than a share", () => {
  const W = "how many litres a week if I run it every day", Q = ["Eco 11.5 litres"];
  it("litres for each run, over days", () => {
    right("11.5 litres × 7 days{a week}", "80.5 litres", W, Q); right("11.5 litres × 7{every day}", "80.5 litres", W, Q); wrong("11.5 litres × 7 days{a week}", "81.5 litres", W, Q);
    strange("11.5 litres × 7{every day}", "80.5 litres", "how many litres does it use", Q); wrong("11.5 litres × 7 days{a week}", "$80.50", W, Q);
  });
  it("seven is a number of prices only for one that is paid each day of a week", () => { right("$89 × 7{every day}", "$623", "what does a visit cost if I need one every day of the week"); strange("$89 × 7{every day}", "$623", "what does a visit cost if I need one every day"); strange("$89 × 7", "$623", "what does a visit next week cost"); strange("$95 per hour × 7", "$665", "every day this week"); });
  it("the days since last Monday", () => { right("31 December 2026{today} - 3 days{last Monday}", "28 December 2026", "he came last monday"); strange("31 December 2026{today} - 4 days{last Monday}", "27 December 2026", "he came last monday"); });
  it("10% above is 110% of it", () => { const q = ["more than 10% above the quote"]; right("110%{more than 10% above} of $280", "$308", "quote was $280", q); strange("120%{more than 10% above} of $280", "$336", "quote was $280", q); strange("90%{more than 10% above} of $280", "$252", "quote was $280", q); strange("150%{50% of the call-out fee} of $119", "$178.50"); });
});
describe("times and hours that are no numbers (31 Dec, part 2)", () => {
  it("two times of day typed with a point are not taken as decimals", () => { unread("11.15 - 9", "2.15", "he came at 9 and left at 11.15"); right("11:15 am{11.15} - 9 am{9}", "2 hours 15 minutes", "he came at 9 and left at 11.15"); right("9 am{9} to 11:15 am{11.15}", "2 hours 15 minutes", "he came at 9 and left at 11.15"); });
  it("an hour or a day is never 60 or 24 times a price", () => { strange("60{an hour} × $89", "$5,340", "what do I pay for an hour"); strange("24{a day} × $89", "$2,136", "what do I pay for a day"); right("12{a year} × $25", "$300", "I pay $25 each month, what is that in a year"); });
});
describe("a stretch of time between two days, in more than one unit (31 Dec, part 2)", () => {
  const T = "31 December 2026{today}", Q = "repair was 3 march 2026", b: Value[] = [{ kind: "date", n: Date.UTC(2027, 2, 3) }];
  it("months and days", () => {
    for (const g of ["2 months and 3 days", "2 months 3 days", "2 months, 3 days"]) right(`${T} to 3 March 2027{step 1}`, g, Q, undefined, b);
    right(`3 March 2026{3 march 2026} to ${T}`, "9 months 28 days", Q); right("3 March 2025{3 march 2025} to 31 December 2026{today}", "1 year 9 months 28 days", "repair was 3 march 2025");
    for (const g of ["2 months and 4 days", "3 months and 3 days", "1 month and 3 days", "about 2 months and 9 days", "1 year 2 months 3 days"]) wrong(`${T} to 3 March 2027{step 1}`, g, Q, undefined, b);
    expect(shown(`${T} to 3 March 2027{step 1}`, "2 months and 3 days", Q, undefined, b)).toBe("31 December 2026 to 3 March 2027 = 2 months 3 days");
  });
  it("months and days before or after a day", () => { const q = "it broke 2 months and 3 days after 31 december 2026"; right("31 December 2026{31 december 2026} + 2 months 3 days{2 months and 3 days}", "3 March 2027", q); wrong("31 December 2026{31 december 2026} + 2 months 3 days{2 months and 3 days}", "28 February 2027", q); strange("31 December 2026{31 december 2026} + 2 months 5 days{2 months and 3 days}", "5 March 2027", q); unread("$89 × 2 months 3 days{2 months and 3 days}", "$180", q); });
  it("working days", () => { const q = "ordered 7 December 2026"; right("7 December 2026 to 31 December 2026{today}", "18 business days", q); wrong("7 December 2026 to 31 December 2026{today}", "20 business days", q); wrong("7 December 2026 to 31 December 2026{today}", "24 business days", q); expect(shown("7 December 2026 to 31 December 2026{today}", "18 business days", q)).toBe("7 December 2026 to 31 December 2026 = 18 business days"); });
  it("minutes left without their unit after the hours", () => { right("1 hour 30 minutes{1 hour 30 labour} - 30 minutes", "1 hour", "sunday and 1 hour 30 labour, all in?"); right("2 hours 45 minutes{2 hrs 45 of work} - 30 minutes", "2 hours 15 minutes", "2 hrs 45 of work"); strange("1 hour 20 minutes{1 hour 30 labour} - 30 minutes", "50 minutes", "1 hour 30 labour"); strange("1 hour 30 minutes{1 hour, 30 dollars} - 30 minutes", "1 hour", "it was 1 hour, 30 dollars for the part"); });
});

// 31 Dec, the third list. "A figure of the visitor's own is an assumption: when the code cannot confirm it and the words do not clearly say another one, show how it was read and go on."
describe("the visitor's own figure, read by Claude and not by this code", () => {
  const taken = (s: string, gives: string, question: string, words: string) => expect(shown(s, gives, question), s).toMatch(new RegExp(`, taking ${words}$`));
  it("a day with a name", () => {
    taken("24 December 2025{christmas eve 2025} + 90 days", "24 March 2026", "my dryer was fixed on christmas eve 2025", "“christmas eve 2025” as 24 December 2025");
    taken("14 February 2026{valentine's day 2026} + 12 months", "14 February 2027", "repair was done on valentine's day 2026", "“valentine's day 2026” as 14 February 2026");
    taken("31 October 2026{Halloween} + 12 months", "31 October 2027", "repair was on Halloween this year", "“Halloween” as 31 October 2026");
    taken("6 January 2026{día de Reyes de 2026} + 12 months", "6 January 2027", "la reparación fue el día de Reyes de 2026", "“día de Reyes de 2026” as 6 January 2026");
    taken("27 November 2026{the day after thanksgiving 2026} + 12 months", "27 November 2027", "you repaired it the day after thanksgiving 2026", "“the day after thanksgiving 2026” as 27 November 2026");
    right("1 January 2027 10 am{new years day at 10 am} - 24 hours", "31 December 2026 10 am", "my visit is on new years day at 10 am"); right("1 January 2027{New Year's Day 2027} + 12 months", "1 January 2028", "it is booked for New Year's Day 2027");
  });
  it("a day named with its month: the first of April is a day there, not the edge of a month", () => {
    taken("1 April 2026{april fools day 2026} + 12 months", "1 April 2027", "fridge fixed on april fools day 2026", "“april fools day 2026” as 1 April 2026");
    taken("1 May 2026{may day 2026} + 12 months", "1 May 2027", "you repaired it on may day 2026", "“may day 2026” as 1 May 2026");
    taken("31 August 2026{the august bank holiday} + 12 months", "31 August 2027", "it was mended on the august bank holiday", "“the august bank holiday” as 31 August 2026");
    strange("4 May 2026{april fools day 2026} + 12 months", "4 May 2027", "fridge fixed on april fools day 2026");
    for (const words of ["one day in april 2026", "april one day 2026", "some day april 2026", "the last day of april 2026"]) expect(shown(`14 April 2026{${words}} + 12 months`, "14 April 2027", `fridge fixed ${words}`), words).not.toMatch(/taking/);
    expect(sum("1 April 2026{april 2026} + 12 months", "1 April 2027", "fridge fixed in april 2026")).toMatchObject({ ok: true, limit: true });
  });
  it("the weekday, or the day, before or after a day that is named", () => {
    right("21 December 2026{the monday before christmas 2026} + 12 months", "21 December 2027", "you repaired it the monday before christmas 2026"); right("4 January 2027{the monday after new year's day 2027} + 12 months", "4 January 2028", "booked the monday after new year's day 2027");
    right("9 March 2026{the day before 10 march 2026} + 12 months", "9 March 2027", "fixed the day before 10 march 2026"); right("18 December 2026{a week before christmas} + 12 months", "18 December 2027", "fixed a week before christmas");
    strange("14 December 2026{the monday before christmas 2026} + 12 months", "14 December 2027", "you repaired it the monday before christmas 2026"); strange("28 December 2026{the monday before christmas 2026} + 12 months", "28 December 2027", "you repaired it the monday before christmas 2026");
    strange("22 December 2026{the monday before christmas 2026} + 12 months", "22 December 2027", "you repaired it the monday before christmas 2026"); strange("11 March 2026{the day before 10 march 2026} + 12 months", "11 March 2027", "fixed the day before 10 march 2026");
  });
  it("the start of a window from the page, on the one day the question names", () => {
    const q = "my slot's on monday half ten, when do i have to cancel by", windows = ["Monday to Friday 8-10, 10-12, 12-2"]; right("Monday 10 am{10-12} - 24 hours{24 hours}", "Sunday 10 am", `${q}, 24 hours?`, windows);
    strange("Tuesday 10 am{10-12} - 24 hours{24 hours}", "Monday 10 am", `${q}, 24 hours?`, windows); strange("Monday 9 am{10-12} - 24 hours{24 hours}", "Sunday 9 am", `${q}, 24 hours?`, windows);
    strange("Monday 10 am{10-12} - 24 hours{24 hours}", "Sunday 10 am", "is it monday or tuesday, my slot is half ten, 24 hours?", windows); strange("Monday 10 am{10-12} - 24 hours{24 hours}", "Sunday 10 am", "my slot is half ten, 24 hours?", windows);
  });
  it("so many hours in each week", () => {
    const q = "i work 4 extra hours every week, how many is that in a year"; right("4 hours per week{4 extra hours every week} × 52 weeks", "208 hours", q); wrong("4 hours per week{4 extra hours every week} × 52 weeks", "48 hours", q);
    strange("4 minutes per week{4 extra hours every week} × 52 weeks", "208 minutes", q); wrong("4 hours per week{4 extra hours every week} × 52 weeks", "208 minutes", q);
  });
  it("so many times, or loads, in each day, week or month", () => {
    const q = "how many times a year do i clean the filter, once a week? i run 2 loads per day";
    right("1 time per week{once a week} × 52 weeks", "52 times", q); right("2 loads per day{2 loads per day} × 7 days", "14 loads", q); right("2 loads per day{2 loads per day} × 1 week{a week}", "14 loads", "i run 2 loads per day, how many is that a week?");
    wrong("1 time per week{once a week} × 52 weeks", "12 times", q); wrong("2 loads per day{2 loads per day} × 7 days", "2 loads", q); strange("3 loads per day{2 loads per day} × 7 days", "21 loads", q);
  });
  it("thousands with a dot, an age from a year, a short year, an hour and ten", () => {
    taken("50% of $1,200{1.200 dollars}", "$600", "the part costs 1.200 dollars", "“1.200 dollars” as \\$1,200");
    taken("17 years{2009} - 15 years{older than 15}", "2 years", "older than 15? I bought it in 2009", "“2009” as 17 years");
    taken("2026{today} - 2008{'08}", "18 years", "bought it back in '08", "“08” as 2008");
    taken("1 hour 10 minutes{hour and ten} - 30 minutes", "40 minutes", "he took a full hour and ten", "“hour and ten” as 1 hour 10 minutes");
  });
  it("a day in slang, an hour in words, working days as weekdays", () => {
    taken("1 January 2027 9 am{tomoz at 9} - 24 hours", "31 December 2026 9 am", "visit tomoz at 9, free to cancel?", "“tomoz at 9” as 1 January 2027, 9 am");
    taken("1 January 2027 3 pm{2moro 3pm} - 24 hours", "31 December 2026 3 pm", "visit 2moro 3pm, free to cancel?", "“2moro 3pm” as 1 January 2027, 3 pm");
    taken("2:10 pm{ten past 2} to 3:40 pm{20 to 4}", "1 hour 30 minutes", "he came at ten past 2 and left at 20 to 4", "“ten past 2” as 2:10 pm and “20 to 4” as 3:40 pm");
    taken("2:15 pm{viertel nach zwei} to 4 pm{4}", "1 hour 45 minutes", "Er war von viertel nach zwei bis 4 hier", "“viertel nach zwei” as 2:15 pm");
    taken("Tuesday 2:10 pm{tuesday ten past 2} - 24 hours", "Monday 2:10 pm", "my slot is tuesday ten past 2", "“tuesday ten past 2” as Tuesday 2:10 pm");
    right("1 December 2026{1 December} to 31 December 2026{today}", "22 weekdays", "cancelled on 1 December, how many working days is that today"); wrong("1 December 2026{1 December} to 31 December 2026{today}", "25 weekdays", "cancelled on 1 December");
  });
  it("an hour in words that says another hour is refused", () => {
    strange("2:40 pm{ten past 2} to 4 pm", "1 hour 20 minutes", "he came at ten past 2 and left at 4 pm"); strange("1:50 pm{ten past 2} to 4 pm", "2 hours 10 minutes", "he came at ten past 2 and left at 4 pm");
    strange("2:20 pm{20 to 4} to 4 pm", "1 hour 40 minutes", "he came at 20 to 4, now 4 pm"); strange("6 pm{evening} to 8 pm", "2 hours", "an evening visit until 8 pm"); strange("Wednesday 2:10 pm{tuesday ten past 2} - 24 hours", "Tuesday 2:10 pm", "my slot is tuesday ten past 2");
    strange("2:10 pm{2} to 4 pm", "1 hour 50 minutes", "he came at 2 and left at 4 pm");
  });
  it("words that say another figure refuse it", () => {
    strange("24 December 2025{christmas eve 2024} + 90 days", "24 March 2026", "fixed on christmas eve 2024");
    strange("5 March 2026{last spring} + 90 days", "3 June 2026", "it was fixed last spring"); // a season is no day
    strange("5 April 2026{easter monday 2026} + 90 days", "4 July 2026", "fixed on easter monday 2026"); // a Sunday
    strange("15 March 2026{the ides of april} + 90 days", "13 June 2026", "fixed on the ides of april");
    strange("1 January 2027 9 am{new years day at 10 am} - 24 hours", "31 December 2026 9 am", "my visit is on new years day at 10 am");
    strange("50% of $1,300{1.200 dollars}", "$650", "the part costs 1.200 dollars"); strange("50% of $6,450{64.50}", "$3,225", "it costs 64.50"); strange("50% of $800{80 dollars}", "$400", "it costs 80 dollars");
    strange("12 years{2009} - 5 years{5}", "7 years", "bought in 2009, 5 years of cover"); strange("1 hour 20 minutes{hour and ten} - 30 minutes", "50 minutes", "he took an hour and ten");
  });
  it("words that hold no figure prove none: a price, a share, an hour or a day of ours never comes in this way", () => {
    strange("$189{emergency call out on sunday} + $95", "$284", "emergency call out on sunday, all in?"); strange("40%{late cancelling} of $89", "$35.60", "what does late cancelling cost");
    strange("8 am{my visit} - 24 hours", "8 am the day before", "when must I cancel my visit"); strange("1 January 2026{my repair} + 12 months", "1 January 2027", "how long is my repair covered"); strange("1 March 2026{the visit} + 12 months", "1 March 2027", "covered after the visit?");
    strange("5 years{warranty on labour} - 1 year", "4 years", "what is the warranty on labour");
  });
  it("never from words of a page", () => strange("25 May 2026{Memorial Day} + 90 days", "23 August 2026", "how long is it covered", ["We close on Memorial Day. 90 days"]));
});
describe("a week, a month, a year (31 Dec, the third list)", () => {
  const Q = ["Eco 50 11.5 litres. Clean the filter every week. Intensive 2 h 45 min. $189 each year"];
  it("changes a rate, and shows how a month was counted", () => {
    expect(shown("11.5 litres × 365{a year}", "4197.5 litres", "one eco wash a day, how many litres is that in a year", Q)).toBe("11.5 litres × 365 days = 4197.5 litres");
    expect(shown("11.5 litres × 30 days{a month}", "345 litres", "eco 50 every day, how many litres a month", Q)).toBe("11.5 litres × 30 days = 345 litres");
    right("11.5 litres × 30 days{par mois}", "345 litres", "combien de litres par mois avec un lavage eco par jour ?", Q);
    right("34.5 litres × 52 weeks{a year}", "1794 litres", "three eco washes a week, how much water in a year", Q, [{ kind: "number", n: 34.5, unit: "litres" }]);
    right("365 days{a year} ÷ 7 days{every week}", "about 52", "how many times a year do i clean the filter", Q); right("52 weeks{a year} ÷ 1 week{every week}", "52", "how many times a year do i clean the filter", Q);
    for (const seven of ["7", "7 days"]) right(`2 hours 45 minutes{2 h 45 min} × ${seven}{a week}`, "19.25 hours", "i run intensive 70 every evening, how many hours is that a week", Q);
    right("2 weeks × 7", "14 days", "2 weeks from now", Q);
  });
  it("only for the longer time the question asks for, and never for a figure of ours", () => {
    strange("11.5 litres × 365{a year}", "4197.5 litres", "how many litres is that", Q); strange("11.5 litres × 30 days{a week}", "345 litres", "how many litres a week", Q); strange("11.5 litres × 25 days{a month}", "287.5 litres", "how many litres a month", Q);
    strange("$189 × 12{a year}", "$2,268", "what is the service", Q); wrong("11.5 litres × 365{a year}", "4297.5 litres", "how many litres in a year", Q);
  });
});

// 31 Dec, the engineer's review: with 6 in place of 0.006 no test failed, so a figure a few dollars away from an earlier result would have passed as that result.
it("a figure said to come from an earlier step is that step's result, to the cent", () => {
  const before: Value[] = [{ kind: "money", n: 279 }];
  right("$279{step 1} + $95", "$374", "", [PRICES], before);
  for (const near of [280, 284, 278.9, 279.02]) refused(`$${near}{step 1} + $95`, `$${near + 95}`, "", [PRICES], before);
});
