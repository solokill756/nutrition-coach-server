import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { DataSource } from "typeorm";
import { isNameToSearch, phraseSearch } from "../common/text/search-fold";
import { requireViewerId, visibleFoodSql } from "../food-labels/visibility";
import { notShopFoodSql } from "../meal-suggestion/shop-items/shop-source";
import { VectorService } from "../retrieval/vector.service";

export type FoodCandidate = {
  foodId: number;
  foodName: string;
  brandName: string;
  servingSize: number;
  servingUnit: string;
  calories: number;
  proteinG: number;
  totalCarbohydratesG: number;
  totalFatG: number;
  sodiumMg: number;
  isVerified: boolean;
  score: number;
};

@Injectable()
export class FoodSemanticSearchService implements OnModuleInit {
  private readonly logger = new Logger(FoodSemanticSearchService.name);
  private readonly tableName = "food_embeddings";

  constructor(
    private readonly dataSource: DataSource,
    private readonly config: ConfigService,
    private readonly vectorService: VectorService,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.ensureSchema();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`food_embeddings schema not ready; foods will be searched by name only. ${message}`);
    }
  }

  async searchIngredient(name: string, userId: number, topK = 5): Promise<FoodCandidate[]> {
    // Checked outside the try blocks: a missing user must fail, not fall back to another query.
    const viewerId = requireViewerId(userId);
    const query = name.trim();
    if (!isNameToSearch(query)) {
      return [];
    }
    const safeTopK = Math.min(Math.max(Number(topK) || 5, 3), 5);

    let near: FoodCandidate[] = [];
    try {
      const embedding = await this.vectorService.getFoodQueryEmbedding(query);
      const rows = await this.dataSource.query(
        `
          SELECT
            f."Id" AS "foodId",
            f."food_name" AS "foodName",
            COALESCE(f."Category", '') AS "brandName",
            COALESCE(f."ServingSize", 100) AS "servingSize",
            COALESCE(f."ServingUnit", 'g') AS "servingUnit",
            COALESCE(f."Calories", 0) AS "calories",
            COALESCE(f."ProteinG", 0) AS "proteinG",
            COALESCE(f."TotalCarbohydratesG", 0) AS "totalCarbohydratesG",
            COALESCE(f."TotalFatG", 0) AS "totalFatG",
            COALESCE(f."SodiumMg", 0) AS "sodiumMg",
            COALESCE(f."IsVerified", false) AS "isVerified",
            GREATEST(0, 1 - (e.embedding <=> $1::vector)) AS "score"
          FROM ${this.tableRef(this.tableName)} e
          JOIN "Food" f ON f."Id" = e.food_id
          WHERE COALESCE(f."Category", '') NOT ILIKE '%AI Estimated%'
            AND f."DelFlag" = false
            AND ${visibleFoodSql("f", "$3")}
            AND ${notShopFoodSql("f")}
          ORDER BY e.embedding <=> $1::vector
          LIMIT $2
        `,
        [this.vectorLiteral(embedding), safeTopK, viewerId],
      );

      near = rows.map((row: Record<string, unknown>) => this.toCandidate(row));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Semantic food search failed for "${query}"; searching by name only. ${message}`);
    }

    return this.namedFirst(await this.searchByName(query, viewerId, safeTopK), near, safeTopK);
  }

  /** A near vector is a guess, and foods without one are never near, so foods that have the name come first. */
  private namedFirst(named: FoodCandidate[], near: FoodCandidate[], topK: number): FoodCandidate[] {
    const ids = new Set(named.map((food) => food.foodId));
    return [...named, ...near.filter((food) => !ids.has(food.foodId))].slice(0, topK);
  }

  async searchIngredients(
    ingredients: Array<{ clientIngredientId?: string; name: string; confidence?: number; notes?: string }>,
    userId: number,
    topK = 5,
  ) {
    requireViewerId(userId);
    return Promise.all(
      ingredients.map(async (ingredient, index) => ({
        clientIngredientId: ingredient.clientIngredientId || `ingredient-${index + 1}`,
        detectedName: ingredient.name,
        confidence: ingredient.confidence ?? 1,
        ...(ingredient.notes ? { notes: ingredient.notes } : {}),
        candidates: await this.searchIngredient(ingredient.name, userId, topK),
      })),
    );
  }

  async batchSearchIngredients(
    ingredients: Array<{ clientIngredientId?: string; name: string; confidence?: number; notes?: string }>,
    userId: number,
    topK = 5,
  ) {
    const viewerId = requireViewerId(userId);
    const safeTopK = Math.min(Math.max(Number(topK) || 5, 3), 5);

    try {
      // Step 1: Generate all embeddings in parallel
      const embeddings = await Promise.all(
        ingredients.map(({ name }) => this.vectorService.getFoodQueryEmbedding(name.trim())),
      );

      // Step 2: Single batch query
      const table = this.tableRef(this.tableName);
      const sql = `
        WITH input_queries AS (
          SELECT
            unnest($1::vector(768)[]) AS query_vec,
            unnest($2::text[]) AS ingredient_name
        )
        SELECT
          iq.ingredient_name,
          fe.food_id,
          f."food_name" AS "foodName",
          COALESCE(f."Category", '') AS "brandName",
          COALESCE(f."ServingSize", 100) AS "servingSize",
          COALESCE(f."ServingUnit", 'g') AS "servingUnit",
          COALESCE(f."Calories", 0) AS "calories",
          COALESCE(f."ProteinG", 0) AS "proteinG",
          COALESCE(f."TotalCarbohydratesG", 0) AS "totalCarbohydratesG",
          COALESCE(f."TotalFatG", 0) AS "totalFatG",
          COALESCE(f."SodiumMg", 0) AS "sodiumMg",
          COALESCE(f."IsVerified", false) AS "isVerified",
          GREATEST(0, 1 - (fe.embedding <=> iq.query_vec)) AS "score"
        FROM input_queries iq
        CROSS JOIN LATERAL (
          SELECT fe2.food_id, fe2.embedding
          FROM ${table} fe2
          JOIN "Food" f2 ON f2."Id" = fe2.food_id
          WHERE f2."DelFlag" = false AND ${visibleFoodSql("f2", "$4")} AND ${notShopFoodSql("f2")}
          ORDER BY fe2.embedding <=> iq.query_vec
          LIMIT $3
        ) fe
        JOIN "Food" f ON f."Id" = fe.food_id
        WHERE COALESCE(f."Category", '') NOT ILIKE '%AI Estimated%'
        ORDER BY iq.ingredient_name, fe.embedding <=> iq.query_vec
      `;

      const rows = await this.dataSource.query(sql, [
        `[${embeddings.map(v => `[${v.join(",")}]`).join(",")}]`,
        ingredients.map(i => i.name.trim()),
        safeTopK,
        viewerId,
      ]);

      // Step 3: Group results by ingredient_name
      const byVector = this.groupBatchResults(ingredients, rows);
      return await Promise.all(byVector.map(async (ingredient) => {
        const named = await this.searchByName(ingredient.detectedName, viewerId, safeTopK);
        return { ...ingredient, candidates: this.namedFirst(named, ingredient.candidates, safeTopK) };
      }));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Batch semantic search failed; falling back to individual queries. ${message}`);
      return this.searchIngredients(ingredients, viewerId, topK);
    }
  }

  private groupBatchResults(
    ingredients: Array<{ clientIngredientId?: string; name: string; confidence?: number; notes?: string }>,
    rows: Record<string, unknown>[],
  ) {
    const grouped = new Map<string, FoodCandidate[]>();
    for (const row of rows) {
      const name = String(row.ingredient_name ?? "");
      if (!grouped.has(name)) {
        grouped.set(name, []);
      }
      grouped.get(name)!.push(this.toCandidate(row));
    }

    return ingredients.map((ingredient, index) => ({
      clientIngredientId: ingredient.clientIngredientId || `ingredient-${index + 1}`,
      detectedName: ingredient.name,
      confidence: ingredient.confidence ?? 1,
      ...(ingredient.notes ? { notes: ingredient.notes } : {}),
      candidates: grouped.get(ingredient.name.trim()) ?? [],
    }));
  }

  private async ensureSchema(): Promise<void> {
    const dim = Number(this.config.get<string>("POSTGRES_VECTOR_DIM") || 768);
    const indexType = String(this.config.get<string>("POSTGRES_VECTOR_INDEX_TYPE") || "hnsw").toLowerCase();
    const table = this.tableRef(this.tableName);

    await this.dataSource.query("CREATE EXTENSION IF NOT EXISTS vector");
    await this.dataSource.query(`
      CREATE TABLE IF NOT EXISTS ${table} (
        food_id bigint PRIMARY KEY REFERENCES "Food"("Id") ON DELETE CASCADE,
        embedding vector(${dim}) NOT NULL,
        model text NOT NULL DEFAULT 'nomic-embed-text',
        content_hash text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    if (indexType === "ivfflat") {
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_food_embeddings_vector_ivfflat
        ON ${table}
        USING ivfflat (embedding vector_cosine_ops)
        WITH (lists = 100)
      `);
    } else {
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_food_embeddings_vector_hnsw
        ON ${table}
        USING hnsw (embedding vector_cosine_ops)
        WITH (m = 16, ef_construction = 64)
      `);
    }

    await this.dataSource.query(`CREATE INDEX IF NOT EXISTS idx_food_embeddings_model ON ${table}(model)`);
    await this.dataSource.query(`CREATE INDEX IF NOT EXISTS idx_food_embeddings_updated_at ON ${table}(updated_at DESC)`);
  }

  private async searchByName(name: string, viewerId: number, topK: number): Promise<FoodCandidate[]> {
    if (!isNameToSearch(name)) return [];
    const { where, rank, params } = phraseSearch('f."food_name"', 'f."SearchNames"', name);
    const numbered = (sql: string) => sql.replace(/:nameExact/g, "$1");
    const rows = await this.dataSource.query(
      `
        SELECT
          f."Id" AS "foodId",
          f."food_name" AS "foodName",
          COALESCE(f."Category", '') AS "brandName",
          COALESCE(f."ServingSize", 100) AS "servingSize",
          COALESCE(f."ServingUnit", 'g') AS "servingUnit",
          COALESCE(f."Calories", 0) AS "calories",
          COALESCE(f."ProteinG", 0) AS "proteinG",
          COALESCE(f."TotalCarbohydratesG", 0) AS "totalCarbohydratesG",
          COALESCE(f."TotalFatG", 0) AS "totalFatG",
          COALESCE(f."SodiumMg", 0) AS "sodiumMg",
          COALESCE(f."IsVerified", false) AS "isVerified",
          CASE WHEN ${numbered(rank)} = 0 THEN 0.78 ELSE 0.6 END AS "score"
        FROM "Food" f
        WHERE ${numbered(where)}
          AND COALESCE(f."Category", '') NOT ILIKE '%AI Estimated%'
          AND f."DelFlag" = false
          AND ${visibleFoodSql("f", "$3")}
          AND ${notShopFoodSql("f")}
        ORDER BY ${numbered(rank)}, f."Id" ASC
        LIMIT $2
      `,
      [params.nameExact, topK, viewerId],
    );
    return rows.map((row: Record<string, unknown>) => this.toCandidate(row));
  }

  private toCandidate(row: Record<string, unknown>): FoodCandidate {
    return {
      foodId: Number(row.foodId ?? 0),
      foodName: String(row.foodName ?? ""),
      brandName: String(row.brandName ?? ""),
      servingSize: Number(row.servingSize ?? 100),
      servingUnit: String(row.servingUnit ?? "g"),
      calories: Number(row.calories ?? 0),
      proteinG: Number(row.proteinG ?? 0),
      totalCarbohydratesG: Number(row.totalCarbohydratesG ?? 0),
      totalFatG: Number(row.totalFatG ?? 0),
      sodiumMg: Number(row.sodiumMg ?? 0),
      isVerified: Boolean(row.isVerified),
      score: Number(row.score ?? 0),
    };
  }

  private quoteIdent(name: string): string {
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) {
      throw new Error(`Invalid SQL identifier: ${name}`);
    }
    return `"${name}"`;
  }

  private tableRef(tableName: string): string {
    const schema = this.config.get<string>("POSTGRES_SCHEMA") || "public";
    return `${this.quoteIdent(schema)}.${this.quoteIdent(tableName)}`;
  }

  private vectorLiteral(embedding: number[]): string {
    return `[${embedding.join(",")}]`;
  }
}

