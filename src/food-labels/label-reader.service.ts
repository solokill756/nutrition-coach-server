import {
  BadGatewayException, GatewayTimeoutException, Injectable, Logger, UnprocessableEntityException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { GeminiVisionClient, InlineImage } from "../ollama/gemini-vision.client";
import { parseKind } from "./food-kind";
import { LABEL_PROMPT, LABEL_PROMPT_WITH_KIND } from "./label-prompt";
import { parseReading } from "./parse-reading";
import type { ReadLabel } from "./types";

const TIMEOUT_MS = 45000;
// It has its own free limit. It reads less carefully: in a trial it left out a printed allergen.
export const BACKUP_MODEL = "gemini-3.5-flash-lite";
// Out of quota, or overloaded.
const USE_BACKUP_AFTER = [429, 503];
const TIMEOUT_CODES = ["ECONNABORTED", "ETIMEDOUT"];

@Injectable()
export class LabelReaderService {
  private readonly logger = new Logger(LabelReaderService.name);

  constructor(private readonly gemini: GeminiVisionClient, private readonly config: ConfigService) {}

  /** Only when it asks for the kind of the food does the reading have one. The setting decides, except in a trial. */
  async read(images: InlineImage[], asksKind = this.guessesKind()): Promise<ReadLabel> {
    const { answer, byBackup } = await this.ask(asksKind ? LABEL_PROMPT_WITH_KIND : LABEL_PROMPT, images);
    const reading = parseReading(answer);
    if (!reading) {
      throw new UnprocessableEntityException({
        errorKey: "foodLabels.errors.unreadable",
        message: "Could not read a food label from these photos.",
      });
    }
    // An allergen missing from a list of the backup model must never be shown as "not on the label".
    return {
      ...(byBackup ? { ...reading, ingredientsComplete: false } : reading), kind: asksKind ? parseKind(answer) : null,
    };
  }

  private guessesKind(): boolean {
    return this.config.get<string>("LABEL_KIND_GUESS")?.trim().toLowerCase() === "on";
  }

  private async ask(prompt: string, images: InlineImage[]): Promise<{ answer: string; byBackup: boolean }> {
    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(this.timeoutError()), TIMEOUT_MS);
    });
    try {
      // The race also handles a rejection that arrives after the deadline.
      return await Promise.race([
        this.askModels(prompt, images),
        deadline,
      ]);
    } catch (error: unknown) {
      if (error instanceof GatewayTimeoutException) throw error;
      // The error carries the photos in its request config: keep only its code.
      const code = (error as { code?: string } | null)?.code ?? "unknown";
      this.logger.warn(`Label AI call failed (code: ${code})`);
      if (TIMEOUT_CODES.includes(code)) throw this.timeoutError();
      throw new BadGatewayException({
        errorKey: "foodLabels.errors.ai",
        message: "Label AI is unavailable. Please try again later.",
      });
    } finally {
      clearTimeout(timer);
    }
  }

  /** The configured model first, then the backup in the time that is left. */
  private async askModels(prompt: string, images: InlineImage[]): Promise<{ answer: string; byBackup: boolean }> {
    const start = Date.now();
    try {
      return { answer: await this.gemini.generateWithImages(prompt, images, { timeoutMs: TIMEOUT_MS }), byBackup: false };
    } catch (error: unknown) {
      const status = (error as { response?: { status?: number } } | null)?.response?.status;
      const timeoutMs = TIMEOUT_MS - (Date.now() - start);
      if (!status || !USE_BACKUP_AFTER.includes(status) || timeoutMs <= 0) throw error;
      this.logger.warn(`Label AI answered ${status}: asking ${BACKUP_MODEL}`);
      const answer = await this.gemini.generateWithImages(prompt, images, { timeoutMs, model: BACKUP_MODEL });
      return { answer, byBackup: true };
    }
  }

  private timeoutError(): GatewayTimeoutException {
    return new GatewayTimeoutException({
      errorKey: "foodLabels.errors.timeout",
      message: "Reading the label took too long. Please try again.",
    });
  }
}
