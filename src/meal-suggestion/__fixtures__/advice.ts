import type { AdviceData, AdviceFact, AdviceFood } from "../../advice/types";

type Name = AdviceFood["name"];

export const CUP_NOODLES: Name = { vi: "Mì ly", ja: "カップ麺", en: "Cup noodles" };

const over = (kind: "salt_avg" | "sat_fat_avg"): AdviceFact =>
  ({ id: "F1", kind, topic: kind === "salt_avg" ? "salt" : "saturated_fat", value: 12, days: 3, over: true });

const top = (topic: "salt" | "saturated_fat", name: Name): AdviceFood =>
  ({ id: "M1", name, calories: 350, saltG: 5, saturatedFatG: 6, times: 3, topFor: [topic] });

/** The parts of the advice data that suggestions read. */
export const advice = (changes: Partial<AdviceData> = {}) =>
  ({ fullDays: 3, facts: [], foods: [], ...changes }) as AdviceData;

/** Three full days with too much salt, mostly from one food. */
export const saltyDays = (name: Name = CUP_NOODLES, fullDays = 3) =>
  advice({ fullDays, facts: [over("salt_avg")], foods: [top("salt", name)] });

/** The same for saturated fat. */
export const fattyDays = (name: Name = CUP_NOODLES, fullDays = 3) =>
  advice({ fullDays, facts: [over("sat_fat_avg")], foods: [top("saturated_fat", name)] });
