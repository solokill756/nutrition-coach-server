import {
  BadGatewayException, GatewayTimeoutException, Injectable, Logger, UnprocessableEntityException,
} from "@nestjs/common";
import { GeminiVisionClient, InlineImage } from "../ollama/gemini-vision.client";
import { LABEL_PROMPT } from "./label-prompt";
import { parseReading } from "./parse-reading";
import type { LabelReading } from "./types";

const TIMEOUT_MS = 45000;
const TIMEOUT_CODES = ["ECONNABORTED", "ETIMEDOUT"];

@Injectable()
export class LabelReaderService {
  private readonly logger = new Logger(LabelReaderService.name);

  constructor(private readonly gemini: GeminiVisionClient) {}

  async read(images: InlineImage[]): Promise<LabelReading> {
    const reading = parseReading(await this.ask(images));
    if (!reading) {
      throw new UnprocessableEntityException({
        errorKey: "foodLabels.errors.unreadable",
        message: "Could not read a food label from these photos.",
      });
    }
    return reading;
  }

  private async ask(images: InlineImage[]): Promise<string> {
    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(this.timeoutError()), TIMEOUT_MS);
    });
    try {
      // The race also handles a rejection that arrives after the deadline.
      return await Promise.race([
        this.gemini.generateWithImages(LABEL_PROMPT, images, { timeoutMs: TIMEOUT_MS }),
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

  private timeoutError(): GatewayTimeoutException {
    return new GatewayTimeoutException({
      errorKey: "foodLabels.errors.timeout",
      message: "Reading the label took too long. Please try again.",
    });
  }
}
