import { Logger } from "@nestjs/common";
import { ItemReferenceSchemaService } from "./item-reference-schema.service";

const build = (existing: string[], fail?: string) => {
  const added: string[] = [];
  const query = jest.fn(async (sql: string, parameters?: string[]) => {
    if (parameters) return existing.includes(parameters[0]) ? [{ found: 1 }] : [];
    if (fail && sql.includes(fail)) throw new Error("must be owner of table");
    added.push(sql);
    return [];
  });
  return { service: new ItemReferenceSchemaService({ query } as never), added };
};

describe("ItemReferenceSchemaService", () => {
  it("adds the missing keys without checking old rows", async () => {
    const { service, added } = build(['"UserStapleFood"']);
    await service.onApplicationBootstrap();
    expect(added).toEqual([
      'ALTER TABLE "LogFood" ADD CONSTRAINT "FK_LogFood_FoodId_item" FOREIGN KEY ("FoodId") REFERENCES "Food" ("Id") NOT VALID',
      'ALTER TABLE "MealFood" ADD CONSTRAINT "FK_MealFood_FoodId_item" FOREIGN KEY ("FoodId") REFERENCES "Food" ("Id") NOT VALID',
      'ALTER TABLE "ExerciseLog" ADD CONSTRAINT "FK_ExerciseLog_ExerciseId_item" FOREIGN KEY ("ExerciseId") REFERENCES "Exercise" ("Id") NOT VALID',
    ]);
  });

  it("starts the server and adds the other keys when one cannot be added", async () => {
    const warned = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    const { service, added } = build([], '"LogFood"');
    await expect(service.onApplicationBootstrap()).resolves.toBeUndefined();
    expect(added).toHaveLength(3);
    expect(warned).toHaveBeenCalledWith("LogFood.FoodId key not added: must be owner of table");
    warned.mockRestore();
  });
});
