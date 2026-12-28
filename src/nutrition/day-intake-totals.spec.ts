import { sumDayIntake } from "./day-intake-totals";

describe("sumDayIntake", () => {
  it("sums snapshot strings and treats null or empty as 0", () => {
    const out = sumDayIntake([
      { calories: "300", proteinG: "20", totalCarbohydratesG: "30", totalFatG: "10", sodiumMg: "400",
        sugarsG: "4", saturatedFatG: "2", cholesterolMg: "50", potassiumMg: "300", dietaryFibersG: "5", phosphorusMg: "200" },
      { calories: "500", proteinG: null, totalCarbohydratesG: "", totalFatG: "5", sodiumMg: null,
        sugarsG: "6", saturatedFatG: null, cholesterolMg: null, potassiumMg: null, dietaryFibersG: null, phosphorusMg: null },
    ] as any);
    expect(out).toEqual({
      totalCalories: 800, totalProtein: 20, totalCarbs: 30, totalFat: 15, totalSodium: 400, totalSugar: 10,
      totalSaturatedFat: 2, totalCholesterol: 50, totalPotassium: 300, totalFiber: 5, totalPhosphorus: 200,
      incomplete: ["totalProtein", "totalSodium", "totalSaturatedFat", "totalCholesterol", "totalPotassium", "totalFiber", "totalPhosphorus"],
    });
  });

  it("counts the known part of a figure and says that it is only a part", () => {
    const known = { calories: "1", proteinG: "1", totalCarbohydratesG: "1", totalFatG: "1", sodiumMg: "1", sugarsG: "12", saturatedFatG: "1",
      cholesterolMg: "1", potassiumMg: "1", dietaryFibersG: "1", phosphorusMg: "1" };
    expect(sumDayIntake([{ ...known, incompleteNutrients: ["sugarsG"] }, { ...known, incompleteNutrients: null }] as any))
      .toMatchObject({ totalSugar: 24, incomplete: ["totalSugar"] });
  });

  it("returns zeros for no rows", () => {
    expect(Object.values(sumDayIntake([]))).toEqual(Array(11).fill(0));
  });
});
