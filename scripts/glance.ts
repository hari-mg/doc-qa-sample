// The key figures at the top of the case study (a customer-story page opens with them). Before a release run exists they are the inputs, each a count of something in this repo;
// once a release run is published they lead with what was measured, taken from that run and nothing else.
export type RunReport = { meta: { release?: boolean }; marks: { name: string; value: string; pass: boolean }[] };
export function glanceFacts(reports: RunReport[]): [string, string][] {
  const release = reports.find((r) => r.meta.release);
  if (!release) return [["14", "made-up documents, 60 pages"], ["80", "test questions, 40 held back for the final run"], ["7", "pass marks, set before any run"], ["1 tap", "from an answer to the quoted page"]];
  const met = release.marks.filter((m) => m.pass).length;
  const accuracy = release.marks.find((m) => /^Answerable questions answered correctly/.test(m.name));
  const cost = release.marks.find((m) => /^Median cost per question/.test(m.name));
  return [
    [`${met} of ${release.marks.length}`, "pass marks met on the held-out questions"],
    ...(accuracy ? [[accuracy.value, "of answerable questions answered with a correct source"] as [string, string]] : []),
    ...(cost ? [[cost.value, "Neurons for a median question"] as [string, string]] : []),
    ["1 tap", "from an answer to the quoted page"],
  ];
}
