import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { RetrievalService } from "./retrieval.service";
import { buildPersonalizedRagQuery, type PersonalizedRagQueryInput } from "./personalized-rag-query";
import { buildRagReferenceBlock } from "./rag-reference-block";
import { RAG_CONFIDENCE_THRESHOLD } from "./rag-confidence";
import { RAG_PROMPT_TOP_K_DEFAULT, RAG_REFERENCE_MAX_CHARS } from "./rag-prompt-config";
import type { RetrievalResult } from "./retrieval.types";

export type UserReferences = { text: string; used: RetrievalResult[] };

const noReferences = (): UserReferences => ({ text: "None.", used: [] });

/**
 * One RAG retrieval path for every LLM prompt (Dashboard AI, Recipe Builder,
 * Staple allocation): same query, top-K, score threshold and size cap.
 *
 * Off unless RAG_REFERENCES_ENABLED is true: the prompts then say that there are no references.
 */
@Injectable()
export class UserReferenceService {
  private readonly logger = new Logger(UserReferenceService.name);

  constructor(
    private readonly retrieval: RetrievalService,
    private readonly config: ConfigService,
  ) {}

  /** `skipCrossEncoder` drops the LLM rerank (a few seconds) for callers on a tight time budget. */
  async retrieve(
    input: PersonalizedRagQueryInput,
    options: { skipCrossEncoder?: boolean } = {},
  ): Promise<UserReferences> {
    if (this.config.get<string>("RAG_REFERENCES_ENABLED")?.trim().toLowerCase() !== "true") return noReferences();
    try {
      const query = buildPersonalizedRagQuery(input);
      const question = query.question;
      const hints = options.skipCrossEncoder ? { ...query.hints, skipCrossEncoder: true } : query.hints;
      const topK = Number(this.config.get("TOP_K")) || RAG_PROMPT_TOP_K_DEFAULT;
      const contexts = await this.retrieval.retrieve(question, topK, hints);
      const filtered = contexts.filter((c) => c.score >= RAG_CONFIDENCE_THRESHOLD);
      this.logger.log(
        `[RAG] RetrievalService.retrieve purpose=${input.purpose} ` +
          `rawHits=${contexts.length} usedAfterScore>=${RAG_CONFIDENCE_THRESHOLD}=${filtered.length} ` +
          `topScore=${contexts[0]?.score != null ? contexts[0].score.toFixed(3) : "n/a"}`,
      );
      if (contexts.length > 0 && filtered.length === 0) {
        this.logger.warn(
          `[RAG] All ${contexts.length} chunks scored below ${RAG_CONFIDENCE_THRESHOLD}; LLM prompt Reference section will be empty.`,
        );
      }
      return buildRagReferenceBlock(filtered, RAG_REFERENCE_MAX_CHARS);
    } catch {
      this.logger.warn("Retrieval failed. Continuing without references.");
      return noReferences();
    }
  }
}
