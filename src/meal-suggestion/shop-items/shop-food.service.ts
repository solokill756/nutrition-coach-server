import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Like, Repository } from "typeorm";
import { FoodNutritionEntity } from "../../meal-planning/entities/food-nutrition.entity";
import { SHOP_SOURCE_PREFIX } from "./shop-food-row";

@Injectable()
export class ShopFoodService {
  constructor(@InjectRepository(FoodNutritionEntity) private readonly foods: Repository<FoodNutritionEntity>) {}

  /** The food id of every shop food that is shown, by its code. */
  async foodIds(): Promise<Map<string, number>> {
    const rows = await this.foods.find({ where: { sourceCode: Like(`${SHOP_SOURCE_PREFIX}%`), delFlag: false } });
    return new Map(rows.map((row) => [row.sourceCode!, Number(row.id)]));
  }
}
