import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AdviceModule } from "../advice/advice.module";
import { AuthModule } from "../auth/auth.module";
import { AppUserEntity } from "../auth/entities/app-user.entity";
import { FoodNutritionEntity } from "../meal-planning/entities/food-nutrition.entity";
import { NutritionModule } from "../nutrition/nutrition.module";
import { MealSuggestionCleanupService } from "./meal-suggestion-cleanup.service";
import { MealSuggestionSchemaService } from "./meal-suggestion-schema.service";
import { MealSuggestionStoreService } from "./meal-suggestion-store.service";
import { MealSuggestionController } from "./meal-suggestion.controller";
import { MealSuggestionService } from "./meal-suggestion.service";
import { ScannedFoodsService } from "./scanned-foods.service";
import { ShopFoodService } from "./shop-items/shop-food.service";
import { SHOP_ITEMS } from "./shop-items/shop-items";
import { SuggestItemsService } from "./suggest-items.service";

@Module({
  imports: [
    AdviceModule,
    AuthModule,
    NutritionModule,
    TypeOrmModule.forFeature([AppUserEntity, FoodNutritionEntity]),
  ],
  controllers: [MealSuggestionController],
  providers: [
    MealSuggestionSchemaService,
    MealSuggestionStoreService,
    MealSuggestionCleanupService,
    MealSuggestionService,
    ShopFoodService,
    ScannedFoodsService,
    {
      provide: SuggestItemsService,
      inject: [ShopFoodService, ScannedFoodsService],
      useFactory: (foods: ShopFoodService, scanned: ScannedFoodsService) =>
        new SuggestItemsService(SHOP_ITEMS, foods, scanned),
    },
  ],
})
export class MealSuggestionModule {}
