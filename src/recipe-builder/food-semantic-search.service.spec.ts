import { ConfigService } from "@nestjs/config";
import { DataSource } from "typeorm";
import { phraseSearch } from "../common/text/search-fold";
import { visibleFoodSql } from "../food-labels/visibility";
import { notShopFoodSql } from "../meal-suggestion/shop-items/shop-source";
import { VectorService } from "../retrieval/vector.service";
import { FoodSemanticSearchService } from "./food-semantic-search.service";

describe("FoodSemanticSearchService", () => {
  function makeService(queryMock: jest.Mock) {
    const dataSource = { query: queryMock } as unknown as DataSource;
    const config = {
      get: jest.fn((key: string) => {
        if (key === "POSTGRES_SCHEMA") return "public";
        if (key === "POSTGRES_VECTOR_DIM") return "768";
        return undefined;
      }),
    } as unknown as ConfigService;
    const vector = {
      getFoodQueryEmbedding: jest.fn().mockResolvedValue([0.1, 0.2, 0.3]),
    } as unknown as VectorService;
    return new FoodSemanticSearchService(dataSource, config, vector);
  }

  it("embeds food queries with the food embedding method", async () => {
    const queryMock = jest.fn().mockResolvedValue([]);
    const service = makeService(queryMock);
    await service.searchIngredient("chicken", 7, 5);
    expect((service as any).vectorService.getFoodQueryEmbedding).toHaveBeenCalledWith("chicken");
  });

  it("maps semantic food candidates", async () => {
    const queryMock = jest.fn().mockResolvedValue([
      {
        foodId: "12",
        foodName: "Chicken Breast",
        brandName: "Poultry",
        servingSize: "100",
        servingUnit: "g",
        calories: "165",
        proteinG: "31",
        totalCarbohydratesG: "0",
        totalFatG: "3.6",
        sodiumMg: "74",
        isVerified: true,
        score: "0.91",
      },
    ]);
    const service = makeService(queryMock);

    await expect(service.searchIngredient("chicken", 7, 5)).resolves.toEqual([
      {
        foodId: 12,
        foodName: "Chicken Breast",
        brandName: "Poultry",
        servingSize: 100,
        servingUnit: "g",
        calories: 165,
        proteinG: 31,
        totalCarbohydratesG: 0,
        totalFatG: 3.6,
        sodiumMg: 74,
        isVerified: true,
        score: 0.91,
      },
    ]);
  });

  it("falls back to keyword search when semantic query fails", async () => {
    const queryMock = jest
      .fn()
      .mockRejectedValueOnce(new Error("vector unavailable"))
      .mockResolvedValueOnce([
        {
          foodId: 5,
          foodName: "Egg",
          brandName: "",
          servingSize: 1,
          servingUnit: "egg",
          calories: 70,
          proteinG: 6,
          totalCarbohydratesG: 1,
          totalFatG: 5,
          sodiumMg: 65,
          isVerified: true,
          score: 0.68,
        },
      ]);
    const service = makeService(queryMock);

    const result = await service.searchIngredient("egg", 7, 5);

    expect(result[0].foodId).toBe(5);
    expect(queryMock).toHaveBeenCalledTimes(2);
  });

  /** A database where the vector query finds `near` and the name query finds what `named` has for the name. */
  function database({ near = [] as any[], named = {} as Record<string, any[]> }) {
    return jest.fn(async (sql: string, parameters: unknown[]) => {
      if (sql.includes("<=>")) return near;
      return Object.entries(named).find(([name]) => parameters.includes(name))?.[1] ?? [];
    });
  }

  it("puts foods with the name before foods that only have a near vector, each once", async () => {
    const query = database({
      near: [{ foodId: 1, foodName: "Butter" }, { foodId: 8, foodName: "Trứng gà sống (卵)" }, { foodId: 2, foodName: "Milk" }],
      named: { 卵: [{ foodId: 8, foodName: "Trứng gà sống (卵)" }, { foodId: 9, foodName: "Trứng gà luộc (卵)" }] },
    });
    const result = await makeService(query).searchIngredient("卵", 7, 3);
    expect(result.map((food) => food.foodId)).toEqual([8, 9, 1]);
  });

  it("does the same for each ingredient of a batch", async () => {
    const query = database({
      near: [
        { ingredient_name: "卵", foodId: 1 }, { ingredient_name: "egg", foodId: 1 }, { ingredient_name: "egg", foodId: 2 },
      ],
      named: { 卵: [{ foodId: 8 }] },
    });
    const result = await makeService(query).batchSearchIngredients([{ name: "卵" }, { name: " egg " }, { name: "x" }], 7, 3);
    expect(result.map(({ candidates }) => candidates.map((food) => food.foodId))).toEqual([[8, 1], [1, 2], []]);
  });

  it("looks for the name, with its accents, in every name of a food", async () => {
    const query = database({});
    // Without accents mít would find mật, and the first candidate is what the app offers.
    await makeService(query).searchIngredient("mít", 7, 3);
    const [sql] = query.mock.calls.find(([text]) => !text.includes("<=>"))!;
    const { where } = phraseSearch('f."food_name"', 'f."SearchNames"', "mít");
    expect(sql).toContain(`WHERE ${where.replace(/:nameExact/g, "$1")}\n`);
    expect(sql).not.toMatch(/:name/);
  });

  it("leaves hidden foods out of all three queries", async () => {
    const query = database({});
    const service = makeService(query);
    await service.searchIngredient("egg", 7, 3);
    await service.batchSearchIngredients([{ name: "egg" }], 7, 3);
    const texts = query.mock.calls.map(([text]) => text);
    expect(texts).toHaveLength(4);
    for (const text of texts) expect(text).toMatch(/f2?\."DelFlag" = false/);
  });

  it("leaves shop foods out of all three queries, before they are cut to the first few", async () => {
    const query = database({});
    const service = makeService(query);
    await service.searchIngredient("egg", 7, 3);
    await service.batchSearchIngredients([{ name: "egg" }], 7, 3);
    const texts = query.mock.calls.map(([text]) => text);
    expect(texts).toHaveLength(4);
    for (const text of texts) {
      const condition = notShopFoodSql(text.includes("LATERAL") ? "f2" : "f");
      expect(text).toContain(condition);
      expect(text.indexOf(condition)).toBeLessThan(text.indexOf("LIMIT $"));
    }
  });

  describe("visibility of scanned foods", () => {
    /** Every $n of the query has a parameter and every parameter is used. */
    function expectPlaceholdersToMatch(sql: string, parameters: unknown[]) {
      const used = [...new Set([...sql.matchAll(/\$(\d+)/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);
      expect(used).toEqual(parameters.map((_, i) => i + 1));
    }

    const lateralOf = (sql: string) => sql.slice(sql.indexOf("LATERAL ("), sql.indexOf(") fe\n"));

    it("filters the single vector query", async () => {
      const queryMock = jest.fn().mockResolvedValue([{ foodId: 1 }]);
      await makeService(queryMock).searchIngredient("chicken", 7, 4);

      const [sql, parameters] = queryMock.mock.calls[0];
      expect(sql).toContain('FROM "FoodLabel"');
      expect(sql).toContain(visibleFoodSql("f", "$3"));
      expect(sql.indexOf(visibleFoodSql("f", "$3"))).toBeLessThan(sql.indexOf("LIMIT $2"));
      expect(parameters).toEqual(["[0.1,0.2,0.3]", 4, 7]);
      expectPlaceholdersToMatch(sql, parameters);
    });

    it("filters the keyword query with the same user", async () => {
      const queryMock = jest.fn().mockResolvedValue([]);
      await makeService(queryMock).searchIngredient("egg", 7, 4);

      expect(queryMock).toHaveBeenCalledTimes(2);
      const [sql, parameters] = queryMock.mock.calls[1];
      expect(sql).toContain('FROM "FoodLabel"');
      expect(sql).toContain(visibleFoodSql("f", "$3"));
      expect(parameters).toEqual(["egg", 4, 7]);
      expectPlaceholdersToMatch(sql, parameters);
    });

    it("filters the batch query inside LATERAL, before its LIMIT", async () => {
      const queryMock = jest.fn().mockResolvedValue([]);
      await makeService(queryMock).batchSearchIngredients([{ name: "egg" }, { name: "rice" }], 7, 4);

      const [sql, parameters] = queryMock.mock.calls[0];
      const lateral = lateralOf(sql);
      expect(lateral).toContain('FROM "FoodLabel"');
      expect(lateral).toContain(visibleFoodSql("f2", "$4"));
      expect(lateral.indexOf(visibleFoodSql("f2", "$4"))).toBeLessThan(lateral.indexOf("LIMIT $3"));
      expect(parameters.slice(1)).toEqual([["egg", "rice"], 4, 7]);
      expectPlaceholdersToMatch(sql, parameters);
      // The search by name of each ingredient.
      expect(queryMock.mock.calls.slice(1).map((call) => call[1].at(-1))).toEqual([7, 7]);
    });

    it("keeps the user when the batch falls back to single searches", async () => {
      const queryMock = jest.fn().mockRejectedValueOnce(new Error("no batch")).mockResolvedValue([]);
      await makeService(queryMock).batchSearchIngredients([{ name: "egg" }], 7, 4);

      expect(queryMock.mock.calls.slice(1).map(([, parameters]) => parameters.at(-1))).toEqual([7, 7]);
    });

    it.each([undefined, null, 0, NaN])("searches nothing for the user id %p", async (value) => {
      const userId = value as unknown as number;
      const queryMock = jest.fn().mockResolvedValue([]);
      const service = makeService(queryMock);

      await expect(service.searchIngredient("egg", userId)).rejects.toThrow("A user id is required");
      await expect(service.searchIngredients([{ name: "egg" }], userId)).rejects.toThrow("A user id is required");
      await expect(service.batchSearchIngredients([{ name: "egg" }], userId))
        .rejects.toThrow("A user id is required");

      expect(queryMock).not.toHaveBeenCalled();
    });
  });
});
