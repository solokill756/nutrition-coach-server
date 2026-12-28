import { Module } from "@nestjs/common";
import { FoodController } from "./food.controller";
import { OllamaModule } from "../ollama/ollama.module";
import { FoodSourceSchemaService } from "./food-source-schema.service";
import { FoodService } from "./food.service";
import { UsdaFoodDataService } from "./usda-food-data.service";
import { NutritionModule } from "../nutrition/nutrition.module";
import { MealsController } from "./meals.controller";
import { MealsService } from "./meals.service";

import { FoodNutritionEntity } from "./entities/food-nutrition.entity";
import { TypeOrmModule } from "@nestjs/typeorm";
import { MealEntity } from "./entities/meal.entity";
import { MealFoodEntity } from "./entities/meal-food.entity";
import { AppUserEntity } from "../auth/entities/app-user.entity";
import { FoodLabelEntity } from "../food-labels/entities/food-label.entity";

@Module({
  imports: [
    OllamaModule,
    NutritionModule,
    TypeOrmModule.forFeature([FoodNutritionEntity, FoodLabelEntity, MealEntity, MealFoodEntity, AppUserEntity]),
  ],
  controllers: [FoodController, MealsController],
  providers: [FoodSourceSchemaService, FoodService, MealsService, UsdaFoodDataService],
  exports: [FoodService, MealsService],
})
export class MealPlanningModule {}
