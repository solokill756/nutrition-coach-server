import { BadRequestException, Type, ValidationPipe } from "@nestjs/common";
import { CreateExerciseLogDto } from "../../exercise-logs/dto/create-exercise-log.dto";
import { CreateFoodDto } from "../../meal-planning/dto/create-food.dto";
import { AddMealItemDto, CopyPreviousMealDto, CreateMealDto } from "../../meal-planning/dto/meal.dto";
import { CreateLogFoodDto } from "../../nutrition/dto/create-log-food.dto";
import { ConvertRecipeDto, CreateRecipeDto } from "../../recipe-builder/dto/recipe.dto";
import { AddWaterDto } from "../../water-log/dto/add-water.dto";

// Same options as main.ts.
const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });
const requestId = "6f1f7a3e-0b0e-4c55-9d2a-000000000001";

const bodies: [string, Type, object][] = [
  ["a diary entry", CreateLogFoodDto, { meal: "lunch", loggedOn: "2026-12-27", foodId: 1 }],
  ["water", AddWaterDto, { amountMl: 200 }],
  ["an exercise", CreateExerciseLogDto, { exerciseId: 1, minutesPerformed: 10 }],
  ["a food", CreateFoodDto, { category: "Pho" }],
  ["a meal", CreateMealDto, { name: "Dinner" }],
  ["a copied meal", CopyPreviousMealDto, { name: "Dinner" }],
  ["a food in a meal", AddMealItemDto, { foodId: 1 }],
  ["a recipe", CreateRecipeDto, {
    name: "Pho", servings: 1, prepMinutes: 1, cookMinutes: 1, difficulty: "easy", ingredients: [], steps: [],
  }],
  ["a recipe made into a meal", ConvertRecipeDto, {}],
];

describe.each(bodies)("the request id of %s", (_name, metatype, body) => {
  const read = (value: unknown) => pipe.transform(value, { type: "body", metatype });

  it("is optional", async () => {
    await expect(read(body)).resolves.toMatchObject(body);
    await expect(read({ ...body, requestId })).resolves.toMatchObject({ requestId });
  });

  it.each(["abc", "", 1, [requestId]])("is refused when it is %j", async (value) => {
    await expect(read({ ...body, requestId: value })).rejects.toBeInstanceOf(BadRequestException);
  });
});

it("makes a recipe into a meal without a body, as older apps ask for it", async () => {
  await expect(pipe.transform(undefined, { type: "body", metatype: ConvertRecipeDto })).resolves.toEqual({});
});
