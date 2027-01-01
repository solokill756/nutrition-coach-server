import {
  BadGatewayException, GatewayTimeoutException, Injectable, Logger, UnprocessableEntityException,
} from "@nestjs/common";
import { GeminiVisionClient, InlineImage } from "../ollama/gemini-vision.client";
import { parseKind } from "./food-kind";
import { LABEL_PROMPT } from "./label-prompt";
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

  constructor(private readonly gemini: GeminiVisionClient) {}

  async read(images: InlineImage[]): Promise<ReadLabel> {
    const { answer, byBackup } = await this.ask(images);
    const reading = parseReading(answer);
    if (!reading) {
      throw new UnprocessableEntityException({
        errorKey: "foodLabels.errors.unreadable",
        message: "Could not read a food label from these photos.",
      });
    }
    // An allergen missing from a list of the backup model must never be shown as "not on the label".
    return { ...(byBackup ? { ...reading, ingredientsComplete: false } : reading), kind: parseKind(answer) };
  }

  private async ask(images: InlineImage[]): Promise<{ answer: string; byBackup: boolean }> {
    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(this.timeoutError()), TIMEOUT_MS);
    });
    try {
      // The race also handles a rejection that arrives after the deadline.
      return await Promise.race([
        this.askModels(images),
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
  private async askModels(images: InlineImage[]): Promise<{ answer: string; byBackup: boolean }> {
    const start = Date.now();
    try {
      return { answer: await this.gemini.generateWithImages(LABEL_PROMPT, images, { timeoutMs: TIMEOUT_MS }), byBackup: false };
    } catch (error: unknown) {
      const status = (error as { response?: { status?: number } } | null)?.response?.status;
      const timeoutMs = TIMEOUT_MS - (Date.now() - start);
      if (!status || !USE_BACKUP_AFTER.includes(status) || timeoutMs <= 0) throw error;
      this.logger.warn(`Label AI answered ${status}: asking ${BACKUP_MODEL}`);
      const answer = await this.gemini.generateWithImages(LABEL_PROMPT, images, { timeoutMs, model: BACKUP_MODEL });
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
