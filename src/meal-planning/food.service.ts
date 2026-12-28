import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { addOnce } from "../common/database/add-once";
import { phraseSearch } from "../common/text/search-fold";
import { requireViewerId, visibleFoodSql } from "../food-labels/visibility";
import { FoodNutritionEntity } from "./entities/food-nutrition.entity";
import { CreateFoodDto } from "./dto/create-food.dto";
import axios from "axios";
import { OllamaService } from "../ollama/ollama.service";
import { FOOD_PROMPTS } from "./constants/food-prompts";
import { UsdaFoodDataService } from "./usda-food-data.service";

export interface FoodNutrition {
  id: string;
  name: string;
  calories: number;
  protein: number;
  fat: number;
  carbs: number;
  sodium: number;
  servingSize: number;
}

@Injectable()
export class FoodService {
  constructor(
    @InjectRepository(FoodNutritionEntity)
    private readonly foodRepo: Repository<FoodNutritionEntity>,
    private readonly ollamaService: OllamaService,
    private readonly usda: UsdaFoodDataService,
  ) { }

  async createFood(userId: number, { requestId, ...dto }: CreateFoodDto): Promise<FoodNutritionEntity> {
    const row = this.newFood(userId, dto);
    if (!requestId) return this.foodRepo.save(row);
    return addOnce(this.foodRepo.manager, userId, { kind: "createFood", requestId, content: dto }, (manager) => manager.save(row));
  }

  private newFood(userId: number, dto: CreateFoodDto): FoodNutritionEntity {
    const foodName = (dto.category || dto.description || "Food").trim();
    const servingsPerContainer =
      dto.servingsPerContainer ?? dto.servingPerContainer ?? dto.servings_per_container ?? 1;
    return this.foodRepo.create({
      foodName,
      category: dto.brandName?.trim() || null,
      calories: dto.calories ?? 0,
      protein: dto.proteinG ?? 0,
      carbs: dto.totalCarbohydratesG ?? 0,
      fat: dto.totalFatG ?? 0,
      saturatedFat: dto.saturatedFatG ?? null,
      cholesterol: dto.cholesterolMg ?? null,
      fiber: dto.dietaryFibersG ?? 0,
      sugars: dto.sugarsG ?? null,
      sodium: dto.sodiumMg ?? 0,
      potassium: dto.potassiumMg ?? null,
      calcium: dto.calciumMg ?? null,
      iron: dto.ironMg ?? null,
      magnesium: dto.magnesiumMg ?? null,
      phosphorus: dto.phosphorusMg ?? null,
      zinc: dto.zincMg ?? null,
      vitaminA: dto.vitaminAUg ?? null,
      vitaminC: dto.vitaminCMg ?? null,
      vitaminD: dto.vitaminDUg ?? null,
      vitaminE: dto.vitaminEMg ?? null,
      vitaminK: dto.vitaminKUg ?? null,
      vitaminB6: dto.vitaminB6Mg ?? null,
      vitaminB12: dto.vitaminB12Ug ?? null,
      folateDfe: dto.folateDfeUg ?? null,
      servingSize: dto.servingSize ?? 100,
      servingUnit: dto.servingUnit?.trim() || "g",
      servingsPerContainer,
      userId,
      // User-created foods must be unverified until moderation.
      isVerified: false,
      delFlag: false,
    });
  }

  async searchFood(name: string, userId: number, skipAIEstimate = false): Promise<FoodNutritionEntity | null> {
    const viewerId = requireViewerId(userId);
    if (!name || name.trim().length < 2) return null;

    // 1. Ưu tiên tìm trong DB nội bộ
    // Nobody checks this pick, so accents count here: "bơ" (butter) is not "bò" (beef).
    const { where, rank, params, isExact } = phraseSearch("f.foodName", name);
    const food = await this.foodRepo
      .createQueryBuilder("f")
      .where(where, params)
      .andWhere("f.delFlag = :delFlag", { delFlag: false })
      .andWhere(visibleFoodSql("f", ":viewerId"), { viewerId })
      .orderBy(rank, "ASC")
      .addOrderBy("f.calories", "DESC")
      .addOrderBy("f.id", "ASC")
      .take(1)
      .getOne();

    // Salt or water has 0 kcal; under its exact name that is the answer. With carbs, fat or protein the 0 is a gap.
    const noEnergy = food && [food.carbs, food.fat, food.protein].every((grams) => !(Number(grams) > 0));
    if (food && (food.calories > 0 || (noEnergy && isExact(food.foodName)))) return food;

    // 2. Làm sạch tên và dịch sang tiếng Anh
    const cleanName = this.sanitizeQuery(name);
    const englishName = await this.translateToEnglish(cleanName);
    console.log(`[FOOD-SERVICE] 🌐 Translated '${cleanName}' -> '${englishName}'`);

    // 3. Nếu không có trong DB, tìm từ USDA FoodData Central
    const [usdaFood] = await this.usda.searchAndSync(englishName || cleanName, 1);
    if (usdaFood) return usdaFood;

    // 4. Cuối cùng mới dùng AI ước lượng
    if (skipAIEstimate) return null;
    return this.estimateNutritionWithAI(cleanName);
  }

  private async estimateNutritionWithAI(name: string): Promise<FoodNutritionEntity | null> {
    try {
      console.log(`[FOOD-SERVICE] 🤖 AI Estimating nutrition for: ${name}...`);
      const prompt = FOOD_PROMPTS.NUTRITION_ESTIMATION(name);

      const response = await this.ollamaService.chat([
        { role: "system", content: "You are a nutrition database. Return only JSON." },
        { role: "user", content: prompt }
      ]);

      const jsonMatch = response.match(/\{.*\}/);
      if (jsonMatch) {
        const data = JSON.parse(jsonMatch[0]);
        const nutritionData: Partial<FoodNutritionEntity> = {
          foodName: `[AI Estimate] ${name}`,
          category: "AI Estimated",
          calories: Number(data.calories) || 0,
          protein: Number(data.protein) || 0,
          carbs: Number(data.carbs) || 0,
          fat: Number(data.fat) || 0,
          sodium: Number(data.sodium) || 0,
          servingSize: 100,
          servingUnit: "g",
          servingsPerContainer: 1,
          isVerified: false,
          delFlag: false,
        };
        // Intentionally do not persist AI-estimated foods into DB.
        // We only return a transient entity for in-memory usage.
        return this.foodRepo.create(nutritionData);
      }
    } catch (error) {
      console.error("[FOOD-SERVICE] AI Nutrition Estimation failed:", error);
    }
    return null;
  }

  private sanitizeQuery(query: string): string {
    return query
      .replace(/\(.*\)/g, "") // Loại bỏ nội dung trong ngoặc đơn
      .replace(/with.*|such as.*|style.*/gi, "") // Loại bỏ các cụm ghi chú
      .replace(/fresh|roasted|grilled|steamed|boiled|cooked|raw|organic|large|small|medium/gi, "") // Loại bỏ tính từ
      .replace(/[,.;]/g, " ") // Thay thế dấu phẩy, chấm bằng khoảng trắng
      .replace(/\s+/g, " ") // Thu gọn khoảng trắng thừa
      .trim();
  }

  private async translateToEnglish(text: string): Promise<string> {
    // 1. Nếu đã là tiếng Anh, bỏ qua
    if (/^[a-zA-Z0-9\s]*$/.test(text) && text.split(' ').length > 0) {
      return text;
    }

    // 2. Thử dùng Google Translate "Free" endpoint (No API Key required)
    try {
      console.log("[FOOD-SERVICE] 🌐 Translating via Google (Free)...");
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=en&dt=t&q=${encodeURIComponent(text)}`;
      const response = await axios.get(url);
      // Cấu trúc phản hồi của endpoint này là mảng lồng nhau: [[["Dịch", "Gốc", null, null, 1]], null, "vi"]
      const translated = response.data?.[0]?.[0]?.[0];
      if (translated) return translated;
    } catch (error) {
      console.error("[FOOD-SERVICE] Google Free Translation failed:", (error as any).message);
    }

    // 3. Fallback via configured LLM (platform/gemini) if Google fails
    try {
      console.log("[FOOD-SERVICE] Translating via LLM fallback...");
      const response = await this.ollamaService.chat([
        { role: "user", content: FOOD_PROMPTS.TRANSLATION(text) },
      ]);

      return response.replace(/["']/g, "").trim();
    } catch (error) {
      console.error("[FOOD-SERVICE] LLM translation fallback failed:", error);
      return text;
    }
  }
}
