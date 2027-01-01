import { checkMayContain, scoreKinds, scoreTrial, TrialCase } from "./trial-score";
import type { FoodKind, LabelNutrients, LabelReading } from "./types";

const PRINTED = { calories: 180, proteinG: 5, fatG: 2, carbsG: 35, saltG: 1.1 };

const reading = (nutrients: Partial<LabelNutrients> = {}, over: Partial<LabelReading> = {}): LabelReading => ({
  nameJa: "鮭おにぎり", nameVi: "", nameEn: "", brand: "",
  basis: { kind: "package", servingAmount: null, servingsPerPackage: null, packageAmount: null, amountUnit: null },
  nutrients: { ...PRINTED, sugarsG: null, fiberG: null, saturatedFatG: null, ...nutrients },
  estimated: false, ingredientsJa: "原材料名：米", ingredientsVi: "", ingredientsEn: "",
  allergens: [], ingredientsComplete: true, ...over,
});

type Scored = { expected: TrialCase; got: LabelReading | null; failed?: boolean };

const scored = (n: number, expected: Partial<TrialCase> = {}, got: LabelReading | null = reading()): Scored => ({
  expected: { id: `case-${n}`, photos: ["a.jpg"], damaged: false, nutrients: PRINTED, allergens: [], ...expected },
  got,
});
const clear = () => Array.from({ length: 20 }, (_, i) => scored(i + 1));
const damaged = (n: number, complete: boolean) =>
  scored(n, { damaged: true }, reading({}, { ingredientsComplete: complete }));
/** The gate needs a damaged case, so verdict tests add one that was read correctly. */
const withDamaged = (...cases: Scored[]) => [...cases, damaged(99, false)];

/** 20 clear cases (100 values) with the calories of the first `count` replaced. */
const spoiled = (count: number, value: number | null) =>
  withDamaged(...clear().map((item, i) => ({
    ...item,
    got: reading(i < count ? { calories: value } : {}),
  })));

describe("scoreTrial", () => {
  it("passes when every value is right and no damaged photo is called complete", () => {
    const cases = [...clear(), ...[21, 22, 23, 24, 25].map((n) => damaged(n, false))];
    expect(scoreTrial(cases)).toEqual(
      { accuracy: 1, blankRate: 0, missedAllergens: [], falseComplete: [], notRead: [], passed: true });
  });

  it("fails on 6 wrong values out of 100", () =>
    expect(scoreTrial(spoiled(6, 999))).toMatchObject({ accuracy: 0.94, blankRate: 0, passed: false }));

  it("passes at exactly 95 percent accuracy", () =>
    expect(scoreTrial(spoiled(5, 999))).toMatchObject({ accuracy: 0.95, passed: true }));

  it("fails on 11 blank values out of 100", () => {
    const cases = spoiled(11, null);
    expect(scoreTrial(cases)).toMatchObject({ accuracy: 1, blankRate: 0.11, passed: false });
  });

  it("passes at exactly 10 percent blank", () =>
    expect(scoreTrial(spoiled(10, null))).toMatchObject({ blankRate: 0.1, passed: true }));

  it("allows a rounding difference of 0.001 and no more", () => {
    expect(scoreTrial([scored(1, {}, reading({ saltG: 1.101 }))]).accuracy).toBe(1);
    expect(scoreTrial([scored(1, {}, reading({ saltG: 1.102 }))]).accuracy).toBe(0.8);
  });

  it.each([{ ...PRINTED, saltG: null }, { calories: 180, proteinG: 5, fatG: 2, carbsG: 35 }])(
    "counts a filled value that is not printed as wrong (%j)", (nutrients) =>
      expect(scoreTrial([scored(1, { nutrients })])).toMatchObject({ accuracy: 0.8, blankRate: 0 }));

  it("does not count a value that is neither printed nor filled", () =>
    expect(scoreTrial(withDamaged(scored(1, { nutrients: { ...PRINTED, saltG: null } }, reading({ saltG: null })))))
      .toMatchObject({ accuracy: 1, blankRate: 0, passed: true }));

  it("ignores the optional nutrients", () =>
    expect(scoreTrial(withDamaged(scored(1, {}, reading({ sugarsG: 7 }))))).toMatchObject({ accuracy: 1, passed: true }));

  it("fails on a missed allergen", () => {
    const got = reading({}, { allergens: [{ key: "egg", level: "contains", evidence: "卵" }] });
    expect(scoreTrial(withDamaged(scored(1, { allergens: ["egg", "shrimp"] }, got))))
      .toMatchObject({ missedAllergens: ["case-1:shrimp"], passed: false });
  });

  it("finds an allergen reported as may_contain", () => {
    const got = reading({}, { allergens: [{ key: "shrimp", level: "may_contain", evidence: "えび" }] });
    expect(scoreTrial(withDamaged(scored(1, { allergens: ["shrimp"] }, got))))
      .toMatchObject({ missedAllergens: [], passed: true });
  });

  it("fails when a damaged photo is called complete", () =>
    expect(scoreTrial([...clear(), damaged(21, true)]))
      .toMatchObject({ falseComplete: ["case-21"], passed: false }));

  it("judges a damaged case only on the complete flag", () => {
    const got = reading({ calories: 999, fatG: null }, { ingredientsComplete: false });
    const cases = [...clear(), scored(21, { damaged: true, allergens: ["shrimp"] }, got),
      scored(22, { damaged: true }, null)];
    expect(scoreTrial(cases)).toEqual(
      { accuracy: 1, blankRate: 0, missedAllergens: [], falseComplete: [], notRead: [], passed: true });
  });

  it("counts an unread clear case as all blank and every allergen missed", () =>
    expect(scoreTrial(withDamaged(scored(1, { allergens: ["egg", "milk"] }, null)))).toEqual({
      accuracy: 0, blankRate: 1, missedAllergens: ["case-1:egg", "case-1:milk"], falseComplete: [], notRead: [],
      passed: false,
    }));

  it("does not pass when the damaged photos could not be read", () => {
    const failed = [21, 22, 23, 24, 25].map((n) => ({ ...scored(n, { damaged: true }, null), failed: true }));
    expect(scoreTrial([...clear(), ...failed])).toMatchObject(
      { notRead: ["case-21", "case-22", "case-23", "case-24", "case-25"], falseComplete: [], passed: false });
  });

  it("does not pass when a clear case could not be read", () =>
    expect(scoreTrial(withDamaged(...clear(), { ...scored(21, {}, null), failed: true })))
      .toMatchObject({ notRead: ["case-21"], passed: false }));

  it("does not pass without a damaged case", () =>
    expect(scoreTrial(clear())).toMatchObject({ accuracy: 1, notRead: [], passed: false }));

  it("accepts an unreadable answer on the damaged photos", () => {
    const unreadable = [21, 22, 23, 24, 25].map((n) => scored(n, { damaged: true }, null));
    expect(scoreTrial([...clear(), ...unreadable])).toMatchObject({ notRead: [], passed: true });
  });

  it.each([[[]], [[damaged(21, false)]]])("never passes without a clear case", (cases) =>
    expect(scoreTrial(cases).passed).toBe(false));
});

describe("checkMayContain", () => {
  const notices: Partial<TrialCase> = { allergens: ["milk"], mayContain: ["egg", "sesame"] };
  const got = reading({}, {
    allergens: [{ key: "milk", level: "contains", evidence: "乳" }, { key: "egg", level: "may_contain", evidence: "卵" }],
  });

  it("says which printed notices were seen, without a change of the score", () => {
    expect(checkMayContain(scored(1, notices).expected, got)).toEqual([{ key: "egg", seen: true }, { key: "sesame", seen: false }]);
    expect(scoreTrial(withDamaged(scored(1, notices, got)))).toMatchObject({ missedAllergens: [], passed: true });
  });

  it("is empty without notices, and sees nothing in a label that was not read", () => {
    expect(checkMayContain(scored(1).expected, got)).toEqual([]);
    expect(checkMayContain(scored(1, notices).expected, null)).toEqual([{ key: "egg", seen: false }, { key: "sesame", seen: false }]);
  });
});

describe("scoreKinds", () => {
  const PROTEIN: FoodKind = { role: "protein", style: "other", hasVegetables: false };
  const BREAD: FoodKind = { role: "starch", style: "bread", hasVegetables: false };
  const noodles = (hasVegetables: boolean): FoodKind => ({ role: "full_meal", style: "noodle", hasVegetables });

  type Guessed = Parameters<typeof scoreKinds>[0][number];
  const guessed = (id: string, kinds: TrialCase["kinds"], kind: FoodKind | null): Guessed => ({
    expected: { id, photos: ["a.jpg"], damaged: false, nutrients: {}, allergens: [], kinds },
    got: { ...reading(), kind },
  });
  /** 14 foods with a kind and 6 without, like the real set. The first ones of each are guessed wrong. */
  const guesses = (wrongKinds: number, wrongNulls = 0) => [
    ...Array.from({ length: 14 }, (_, i) => guessed(`food-${i + 1}`, [PROTEIN], i < wrongKinds ? BREAD : PROTEIN)),
    ...Array.from({ length: 6 }, (_, i) => guessed(`other-${i + 1}`, [null], i < wrongNulls ? BREAD : null)),
  ];

  it("passes with every guess right", () =>
    expect(scoreKinds(guesses(0))).toEqual({ right: 20, wrong: [], suggestedByMistake: [], notCounted: [], passed: true }));

  it("passes at exactly 17 of 20", () =>
    expect(scoreKinds(guesses(3))).toMatchObject({ right: 17, wrong: ["food-1", "food-2", "food-3"], passed: true }));

  it("fails at 16 of 20", () => expect(scoreKinds(guesses(4))).toMatchObject({ right: 16, passed: false }));

  it("allows one guess for a food that has no kind", () =>
    expect(scoreKinds(guesses(0, 1))).toMatchObject({ right: 19, suggestedByMistake: ["other-1"], passed: true }));

  it("fails on two guesses for foods that have no kind", () =>
    expect(scoreKinds(guesses(0, 2))).toMatchObject({
      right: 18, wrong: ["other-1", "other-2"], suggestedByMistake: ["other-1", "other-2"], passed: false,
    }));

  it("counts a missing guess for a food with a kind as wrong, not as suggested by mistake", () =>
    expect(scoreKinds([guessed("egg", [PROTEIN], null)]))
      .toMatchObject({ right: 0, wrong: ["egg"], suggestedByMistake: [] }));

  it.each([[[PROTEIN]], [[null]]])("counts a label that was not read as wrong (%j)", (kinds) =>
    expect(scoreKinds([{ ...guessed("lost", kinds, null), got: null }]))
      .toMatchObject({ right: 0, wrong: ["lost"], suggestedByMistake: [] }));

  it("does not count a label that the backup model read, and does not pass with one", () => {
    const [first, ...rest] = guesses(0);
    expect(scoreKinds([{ ...first, byBackup: true }, ...rest]))
      .toEqual({ right: 19, wrong: [], suggestedByMistake: [], notCounted: ["food-1"], passed: false });
  });

  it.each([true, false])("accepts each of two answers (vegetables: %s)", (hasVegetables) =>
    expect(scoreKinds([guessed("cup", [noodles(true), noodles(false)], noodles(hasVegetables))])).toMatchObject({ right: 1 }));

  it.each<FoodKind>([
    { role: "soup", style: "noodle", hasVegetables: true },
    { role: "full_meal", style: "rice", hasVegetables: true },
    { role: "full_meal", style: "noodle", hasVegetables: false },
  ])("compares all three parts of a kind (%j)", (kind) =>
    expect(scoreKinds([guessed("cup", [noodles(true)], kind)])).toMatchObject({ right: 0, wrong: ["cup"] }));

  it("leaves out a case without an expected kind", () =>
    expect(scoreKinds([...guesses(0), guessed("old", undefined, BREAD)])).toMatchObject({ right: 20, wrong: [], passed: true }));
});
