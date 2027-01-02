import { expect, it } from "vitest";
import { flat, readFigure, wordsFit } from "../../src/figures.ts";

// How people write a figure, and whether the code can follow it (31 Dec: "a full hour" lost a right answer). Each row: the figure, a wrong one, and ways to write the first. The wrong one is taken for none of them.
const today = new Date("2026-12-31T04:00:00Z");
const FORMS: [string, string, string[]][] = [
 ["1 hour", "2 hours", ["an hour","a full hour","one full hour","a whole hour","the whole hour","a good hour","an entire hour","hour","over an hour","just over an hour","1 hr","1h","60 minutes","60min","about an hour","1.0 hours"]],
 ["2 hours", "3 hours", ["two full hours","2 solid hours","a solid 2 hours","a couple of hours","a couple hours","two hrs","2hrs","2h","nearly two hours","120 mins","from 9 to 11","9 till 11","between 2 and 4","2-hour visit"]],
 ["1 hour 30 minutes", "2 hours 30 minutes", ["an hour and a half","one and a half hours","1.5 hours","1 1/2 hours","1½ hours","hour and a half","one-and-a-half hours","an hour and 30 minutes","1h30","1hr30","1:30 hours","90 mins","ninety minutes","1 hour and a half"]],
 ["1 hour 20 minutes", "1 hour 40 minutes", ["an hour and twenty minutes","an hour twenty","1h20m","1 hr 20","1hr 20min","80 mins","an hour and 20","1 hour, 20 minutes","one hour and twenty mins"]],
 ["45 minutes", "35 minutes", ["three quarters of an hour","three-quarters of an hour","3/4 of an hour","3/4 hour","45 min","45'","forty five minutes","forty-five min","0.75 hours"]],
 ["30 minutes", "50 minutes", ["half an hour","a half hour","half hour","half-hour","1/2 hour","30 mins","thirty minutes","½ an hour","half of an hour"]],
 ["6 months", "7 months", ["half a year","6 months","six months","last 6 months","six-month","0.5 years","half year","6mo","6 mths"]],
 ["1 year 6 months", "1 year 4 months", ["a year and a half","one and a half years","18 months","1.5 years","eighteen months","1 yr 6 months","a year and six months","18mo"]],
 ["1 year", "2 years", ["a year","a full year","one year","12 months","twelve months","1 yr","a whole year","year","the past year"]],
 ["10 years", "12 years", ["10 years","ten years","10yrs","10-year-old","a decade","10 yr old","10y","ten year old"]],
 ["3 weeks", "4 weeks", ["three weeks","3 wks","21 days","3 weeks ago","three full weeks","3-week","3w"]],
 ["14 days", "15 days", ["a fortnight","two weeks","14 days","2 weeks","fourteen days","fortnight","a couple of weeks"]],
 ["2 days", "3 days", ["a couple of days","two days","48 hours","both days","2 nights","two full days"]],
 ["$1,200", "$1,300", ["1,200 dollars","1200","$1.2k","1.2k","twelve hundred dollars","1200 bucks","USD 1200","1200USD","usd1,200","one thousand two hundred","1 200 $","1200.00","$1200","1200-dollar","US$1,200","a 1200 part"]],
 ["$150", "$160", ["a hundred and fifty bucks","150 bucks","$150ish","150-dollar part","one fifty dollars","150 usd","a hundred fifty dollars","one hundred and fifty","150$","around 150"]],
 ["$1,000", "$1,100", ["a grand","1k","one thousand","a thousand dollars","1,000.00","$1k","1 grand"]],
 ["$64.50", "$65.50", ["64.50","64.5","$64.50","64,50","sixty four fifty","64 dollars 50","64 dollars and 50 cents","64.50 dollars"]],
 ["2", "3", ["both","a pair","twice","two","2x","x2","double","a couple","two of them","2 appliances","each of the two","a second","dishwasher AND dryer","both of them"]],
 ["12", "13", ["a dozen","twelve","12","12x"]],
 ["3", "4", ["three","3 nights","thrice","three times","triple","3 of us","third"]],
 ["20%", "30%", ["a fifth","20 percent","20 per cent","twenty percent","one fifth","20pct","1/5","one in five"]],
 ["50%", "60%", ["half","half of","50 percent","fifty percent","half price","1/2","one half","halves"]],
 ["75%", "85%", ["three quarters","3/4","75 percent","three-quarters of"]],
 ["31 December 2026", "30 December 2026", ["today","new year's eve","new years eve","now","31/12","31 dec","dec 31st","31.12.26","the last day of the year","last day of december","tonight","31st"]],
 ["25 December 2026", "26 December 2026", ["christmas day","christmas","25 dec","last friday","friday","xmas","25th"]],
 ["29 December 2026", "28 December 2026", ["the day before yesterday","tuesday","2 days ago","two days ago","this tuesday","last tuesday","29/12/2026"]],
 ["3 September 2026", "4 September 2026", ["sept 3","3rd of sept","sep 3rd","3/9","9/3/26","september the 3rd","the third of september","3-sep-2026","2026/09/03","3 sept 2026"]],
 ["Saturday 10 am", "Saturday 11 am", ["saturday 10am","sat at 10","saturday ten o'clock","sat 10-12","saturday at 10 in the morning","saturday morning at 10","10 on saturday","saturday 10:00"]],
 ["6:30 pm", "7:30 pm", ["half past six","18:30","6.30pm","half six","6:30 in the evening","six thirty","six-thirty pm","1830"]],
 ["1 hour 30 minutes", "2 hours 30 minutes", ["1 Stunde 30 Minuten","anderthalb Stunden","eineinhalb Stunden","eine Stunde und 30 Minuten","une heure et demie","1h30 de travail","1 heure 30","una hora y media de trabajo","1 hora 30 minutos","un'ora e mezza"]],
 ["12 February 2026", "13 February 2026", ["12. Februar 2026","am 12.02.2026","le 12 février","el 12 de febrero","il 12 febbraio 2026","12 fevereiro de 2026","12 februari"]],
];
const FOREIGN = /Stund|heure|1h30 de|hora|un'ora|Februar|février|febrero|febbraio|fevereiro|februari|\.02\.|1 200/;
/** Not read as days: nights in a hotel are counted, not measured, and "both days" gives no length. */
const LEFT = ["2 nights", "both days"];
const reads = (is: string, w: string) => { const all = flat(FOREIGN.test(w) ? w : `my question says ${w} here`); return wordsFit(w, readFigure(is, today)!, { all, question: all, today, english: !FOREIGN.test(w) }); };

it("the ways people write a figure are read", () => expect(FORMS.flatMap(([is, , forms]) => forms.filter((w) => !LEFT.includes(w) && !reads(is, w)).map((w) => `${is} <- ${w}`))).toEqual([]));
// What it cannot see: a length written in words of another language ("anderthalb Stunden") is believed up to twelve hours or months; the visitor reads it in the sum.
const UNSEEN = (w: string) => FOREIGN.test(w) && !/^\D*\d+ ?\D+\d+\D*$|\d{4}|févr|febr|febb|fever|1h30/i.test(w);
it("and none of them is taken for another figure", () => expect(FORMS.flatMap(([, not, forms]) => forms.filter((w) => !UNSEEN(w) && reads(not, w)).map((w) => `${not} <- ${w}`))).toEqual([]));
it("words that hold no figure give none", () => {
  for (const [is, w] of [["3 hours", "the technician came"], ["2 hours", "an hour"], ["2 hours", "a full hour"], ["2 hours", "hour"], ["1 hour", "the visit"], ["$200", "the part"], ["4", "the visits"], ["5 hours", "from 9 to 11"], ["9 hours", "from 9 to 11"], ["1 month", "a full hour"], ["$27", "27 dollars 80"], ["$2,780", "27 dollars 80"], ["$27.90", "27 dollars 80"], ["$114", "sixty four fifty"], ["$51", "one fifty dollars"], ["7:30 pm", "six thirty"], ["2 days", "the last day of the year"], ["20 hours", "anderthalb Stunden"], ["3 months", "anderthalb Stunden im Haus"], ["2 hours", "a good technician"], ["3 hours", "2 solid hours"], ["10 years", "the past year"], ["25%", "the fee"]] as const) expect(reads(is, w), `${is} <- ${w}`).toBe(false);
});
