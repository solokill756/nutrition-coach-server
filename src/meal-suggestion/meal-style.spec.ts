import type { DiaryEntry } from "../advice/advice-facts";
import { recentStyles, styleOfName } from "./meal-style";
import type { MainMeal, ShopItemStyle } from "./shop-items/types";

const TODAY = "2026-12-30";
const YESTERDAY = "2026-12-29";
const DAY_BEFORE = "2026-12-28";
const NO_FOODS: ReadonlyMap<number, ShopItemStyle> = new Map();

const entry = (dayKey: string, meal: DiaryEntry["meal"], name: string, fields: Partial<DiaryEntry> = {}): DiaryEntry => ({
  id: 1, meal, dayKey, foodId: null, name, savedMeal: false, calories: 300, proteinG: 10, sodiumMg: 0,
  saturatedFatG: 0, hasSaturatedFat: false, incompleteNutrients: [],
  loggedCreatedAt: new Date("2026-12-30T03:00:00Z"), label: null, labelScannedAt: null, ...fields,
});

const recent = (entries: DiaryEntry[], meal: MainMeal = "lunch", styles = NO_FOODS) =>
  recentStyles(entries, TODAY, meal, styles);

it.each<[string, ShopItemStyle | null]>([
  ["Bánh mì trứng", "bread"], ["Mì ly", "noodle"], ["Phở bò", "noodle"], ["焼きそばパン", "bread"], ["Cơm tấm", "rice"],
  ["鮭おにぎり", "rice"], ["Rice noodles", "noodle"], ["パンプキンスープ", null], ["Sữa chua", null],
])("reads the style of %s as %s", (name, style) => {
  expect(styleOfName(name)).toBe(style);
});

it.each<[string, ShopItemStyle | null]>([
  ["BÁNH MÌ", "bread"], ["Cơm".normalize("NFD"), "rice"], ["Bún chả".normalize("NFD"), "noodle"], ["ﾗｰﾒﾝ", "noodle"],
  ["パンナコッタ", null], ["Cơm của mình", "rice"], ["Phần của mình", null], ["Banh mi", null], ["Price", null],
])("matches whole words, in any case and form: %s is %s", (name, style) => {
  expect(styleOfName(name)).toBe(style);
});

it("looks back over a meal nobody logged, at most three meals", () => {
  const entries = [
    entry(DAY_BEFORE, "dinner", "Bánh mì"),
    entry(YESTERDAY, "breakfast", "Phở bò"),
    entry(YESTERDAY, "lunch", "Mì ly"),
    entry(YESTERDAY, "dinner", "Cơm tấm"),
  ];

  expect(recent(entries)).toEqual(["rice", "noodle", "noodle"]);
});

it("counts only the meals before this one, not snacks, and not past yesterday", () => {
  const entries = [
    entry(TODAY, "breakfast", "Bánh mì"),
    entry(TODAY, "lunch", "Phở"),
    entry(TODAY, "snack", "Mì ly"),
    entry(DAY_BEFORE, "dinner", "Cơm"),
  ];

  expect(recent(entries, "breakfast")).toEqual([]);
  expect(recent(entries, "lunch")).toEqual(["bread"]);
  expect(recent(entries, "dinner")).toEqual(["noodle", "bread"]);
});

it("counts a meal without a style as one of the three", () => {
  const entries = [
    entry(TODAY, "breakfast", "Sữa chua"),
    entry(YESTERDAY, "dinner", "Cơm"),
    entry(YESTERDAY, "lunch", "Mì"),
    entry(YESTERDAY, "breakfast", "Bánh mì"),
  ];

  expect(recent(entries)).toEqual(["rice", "noodle"]);
});

it("does not count a line without energy as a logged meal", () => {
  const entries = [
    entry(TODAY, "breakfast", "Nước", { calories: 0 }),
    entry(YESTERDAY, "dinner", "Cơm"),
    entry(YESTERDAY, "lunch", "Mì"),
    entry(YESTERDAY, "breakfast", "Bánh mì"),
  ];

  expect(recent(entries)).toEqual(["rice", "noodle", "bread"]);
});

it("takes the style of the biggest line that has one, from the food list first", () => {
  const styles = new Map<number, ShopItemStyle>([[1, "other"], [2, "bread"]]);
  const entries = [
    entry(TODAY, "breakfast", "Cơm chiên", { foodId: 1, calories: 600 }),
    entry(TODAY, "breakfast", "Sữa chua", { calories: 500 }),
    entry(TODAY, "breakfast", "Mì ly", { foodId: 2, calories: 400 }),
    entry(TODAY, "breakfast", "Phở", { calories: 100 }),
  ];

  expect(recent(entries, "lunch", styles)).toEqual(["bread"]);
});

it.each<[string, ShopItemStyle | null]>([
  ["ジャパン", null], ["パンチェッタ", null], ["パンプキン", null], ["パンナコッタ", null], ["ｼﾞｬﾊﾟﾝ", null],
  ["ジャパンのパン", "bread"],
  ["シャンパン", null], ["ｼｬﾝﾊﾟﾝ", null], ["フルーツパンチ", null], ["チキンのパン粉焼き", null],
  ["シャンパンとパン", "bread"], ["食パンチーズのせ", "bread"], ["食パンチキンサラダ添え", "bread"], ["食パンチョコ", "bread"],
  ["そば茶", null], ["そば粉", null], ["ざるそば", "noodle"],
  ["Bột mì", null], ["Lúa  mì", null], ["Bột mì".normalize("NFD"), null],
  ["Bánh mì lúa mì", "bread"], ["Mì lúa mạch", "noodle"],
  ["Sandwiches", "bread"], ["Breads", "bread"],
])("is not fooled by a word inside another: %s is %s", (name, style) => {
  expect(styleOfName(name)).toBe(style);
});
