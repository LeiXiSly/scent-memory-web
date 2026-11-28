export type ScentMemory = { season: string; place: string; scent: string; details: string };
export type Choice = "first" | "second";
export type Dimension = "place" | "scent" | "time";
export type Overrides = Partial<Record<Dimension, Choice>>;

const rules: Record<Dimension, [RegExp, RegExp]> = {
  place: [/(室内|屋里|房间|厨房|卧室|教室|屋内|indoors?|inside|room|kitchen|bedroom|house|cafe|café|office)/i, /(室外|户外|屋外|花园|森林|海边|山|outdoors?|outside|garden|forest|beach|shore|park|field|mountain|street)/i],
  scent: [/(自然|植物|花|树|泥土|雨|草|木|果|natural|forest|flower|tree|wood|earth|soil|rain|grass|leaf|leaves|pear)/i, /(人造|人工|塑料|汽油|香水|金属|机器|油漆|烟|artificial|plastic|gasoline|petrol|perfume|metal|machine|paint|smoke|concrete)/i],
  time: [/(白天|早晨|早上|中午|下午|日出|阳光|daytime|daylight|morning|noon|afternoon|sunrise|sunlight)/i, /(夜晚|夜里|晚上|深夜|午夜|黄昏|傍晚|日落|夜色|night|midnight|evening|dusk|sunset|moonlight)/i],
};

export function inferChoice(text: string, dimension: Dimension): Choice | null {
  const [first, second] = rules[dimension].map(pattern => pattern.test(text));
  return first === second ? null : first ? "first" : "second";
}

export function selectScents(memory: ScentMemory, overrides: Overrides = {}) {
  const season = ["Spring", "Summer", "Autumn", "Winter"].indexOf(memory.season);
  const selections = {
    place: overrides.place ?? inferChoice(memory.place, "place"),
    scent: overrides.scent ?? inferChoice(memory.scent, "scent"),
    time: overrides.time ?? inferChoice(memory.details, "time"),
  };
  return { selections, channels: [season < 0 ? null : season + 1,
    selections.place === null ? null : selections.place === "first" ? 5 : 6,
    selections.scent === null ? null : selections.scent === "first" ? 7 : 8,
    selections.time === null ? null : selections.time === "first" ? 9 : 10] };
}
