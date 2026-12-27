import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AppUserEntity } from "../auth/entities/app-user.entity";
import { FoodNutritionEntity } from "../meal-planning/entities/food-nutrition.entity";
import { OllamaModule } from "../ollama/ollama.module";
import { FoodLabelEntity } from "./entities/food-label.entity";
import { FoodLabelSchemaService } from "./food-label-schema.service";
import { FoodLabelsController } from "./food-labels.controller";
import { FoodLabelsService } from "./food-labels.service";
import { LabelReaderService } from "./label-reader.service";

@Module({
  imports: [OllamaModule, TypeOrmModule.forFeature([FoodLabelEntity, FoodNutritionEntity, AppUserEntity])],
  controllers: [FoodLabelsController],
  providers: [FoodLabelSchemaService, FoodLabelsService, LabelReaderService],
  exports: [FoodLabelsService],
})
export class FoodLabelsModule {}
