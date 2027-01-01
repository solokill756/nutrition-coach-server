import type { AllergenKey } from "../../food-labels/types";
import { sodiumMgToSaltG } from "../../nutrition/japan-limits";
import { mextFood, namesOf, round } from "./combine";
import { allergensOfTexts } from "./ingredients";
import { SHOP_ITEMS } from "./shop-items";
import { SIMPLE_ITEMS } from "./simple-items";
import type { MainMeal, ShopItem, ShopItemRole } from "./types";

// The words and their order are those the owner reads. A role or an allergen without a word is a type error.
const ROLES: Record<ShopItemRole, string> = {
  starch: "Tinh bột", full_meal: "Món trọn bữa", protein: "Đạm", vegetable: "Rau", soup: "Canh, súp",
  fruit_dairy: "Trái cây, sữa",
};
const ALLERGENS: Record<AllergenKey, string> = {
  shrimp: "tôm", crab: "cua", walnut: "óc chó", wheat: "lúa mì", buckwheat: "kiều mạch", egg: "trứng", milk: "sữa",
  peanut: "đậu phộng", cashew: "hạt điều", soy: "đậu nành", sesame: "mè (vừng)", fish: "cá", mollusc: "nhuyễn thể (mực, ốc, sò)",
  barley_rye: "lúa mạch", other_nut: "hạt cây khác",
};
const MEALS: Record<MainMeal, string> = { breakfast: "sáng", lunch: "trưa", dinner: "tối" };

const NONE = "—";
const UNKNOWN = "chưa rõ";

/** At most so many decimals, with a comma as the decimal mark. null: not measured. */
const figure = (value: number | null, decimals: number) =>
  value === null ? UNKNOWN : String(round(value, decimals)).replace(".", ",");

/** In the order of ALLERGENS, so that the same allergen stands in the same place in every row. */
const allergenWords = (keys: AllergenKey[]) =>
  (Object.keys(ALLERGENS) as AllergenKey[]).filter((key) => keys.includes(key)).map((key) => ALLERGENS[key]).join(", ")
  || NONE;

const row = (cells: string[]) => `| ${cells.map((cell) => cell.replace(/\|/g, "\\|")).join(" | ")} |`;

/** One table per role, in the order of ROLES. */
function tablesByRole(columns: string[], cellsOf: (item: ShopItem) => string[]): string[] {
  return (Object.keys(ROLES) as ShopItemRole[]).flatMap((role) => {
    const items = SHOP_ITEMS.filter((item) => item.role === role);
    if (items.length === 0) return [];
    return [
      `### ${ROLES[role]}`,
      [row(columns), row(columns.map(() => "---")), ...items.map((item) => row(cellsOf(item)))].join("\n"),
    ];
  });
}

function foodCells({ name, portion, portionGrams, nutrients, allergens, meals, highPotassium }: ShopItem): string[] {
  return [
    name.vi, name.ja, portion.vi, figure(portionGrams, 0),
    figure(nutrients.calories, 0), figure(nutrients.proteinG, 1), figure(nutrients.fatG, 1), figure(nutrients.carbsG, 1),
    figure(nutrients.saltG, 2), figure(nutrients.saturatedFatG, 1),
    allergenWords(allergens), meals.map((meal) => MEALS[meal]).join(", "), highPotassium ? "nhiều kali" : NONE,
  ];
}

function sourceCells({ code, name }: ShopItem): string[] {
  const simple = SIMPLE_ITEMS.find((item) => item.code === code);
  if (!simple) throw new Error(`${code}: no simple item`);
  const food = mextFood(code, simple.mext);
  return [
    name.vi, food.code, `${food.nameVi} — ${food.original}`,
    figure(food.calories, 0), figure(sodiumMgToSaltG(food.sodium), 2),
    figure(food.potassium === null ? null : (food.potassium * simple.grams) / 100, 0),
    allergenWords(allergensOfTexts(namesOf(simple, food))), allergenWords(simple.contains ?? []),
  ];
}

/** The list of shop foods as Markdown, for the owner of the app to approve. */
export function reviewTable(): string {
  return [
    "# Danh sách món mua ở cửa hàng",
    `Số món: ${SHOP_ITEMS.length}.`,
    "Khẩu phần và số gam là do chúng tôi chọn theo cỡ gói thường gặp, không phải cân đo. Số dinh dưỡng được tính cho "
      + "số gam đó từ bảng thành phần thực phẩm của Bộ Giáo dục Nhật (MEXT).",
    "Chất dị ứng ghi tay là hiểu biết chung về loại món đó; khi có nhãn thật thì nhãn luôn đúng hơn.",
    `Dấu "${NONE}" nghĩa là không ghi gì, không có nghĩa là chắc chắn không có. "${UNKNOWN}" nghĩa là bảng không có số.`,
    `"nhiều kali" được ghi theo loại món (chuối, khoai tây và món thường có chúng), không theo lượng kali, nên dấu "${NONE}" `
      + "ở cột Kali không có nghĩa là món ít kali.",
    "## Bảng 1: Món",
    "Số liệu tính cho một khẩu phần.",
    ...tablesByRole([
      "Tên món", "Tên tiếng Nhật", "Khẩu phần", "Gam", "Năng lượng (kcal)", "Đạm (g)", "Béo (g)", "Bột đường (g)",
      "Muối (g)", "Béo bão hoà (g)", "Dị ứng", "Bữa", "Kali",
    ], foodCells),
    "## Bảng 2: Nguồn số liệu",
    "Năng lượng và muối tính cho 100 g, kali tính cho một khẩu phần. "
      + "Cột dị ứng ở bảng 1 gộp hai cột dị ứng ở bảng này.",
    ...tablesByRole([
      "Tên món", "Mã MEXT", "Tên trong bảng MEXT", "Năng lượng / 100 g (kcal)", "Muối / 100 g (g)",
      "Kali một phần (mg)", "Dị ứng tìm theo tên", "Dị ứng ghi tay",
    ], sourceCells),
  ].join("\n\n") + "\n";
}
