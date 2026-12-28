import { ConfigService } from "@nestjs/config";
import axios from "axios";
import { createDecipheriv, pbkdf2Sync } from "crypto";
import { OllamaService } from "./ollama.service";
import { DEFAULT_GEMINI_MODEL } from "./gemini-model.util";

jest.mock("axios");

const mockedAxios = axios as jest.Mocked<typeof axios>;

function config(values: Record<string, string | undefined>): ConfigService {
  return {
    get: jest.fn((key: string) => values[key])
  } as unknown as ConfigService;
}

function decryptPlatformData(encryptedData: string, secretKey: string): string {
  const buffer = Buffer.from(encryptedData, "base64");
  const salt = buffer.subarray(0, 16);
  const iv = buffer.subarray(16, 28);
  const encrypted = buffer.subarray(28);
  const ciphertext = encrypted.subarray(0, encrypted.length - 16);
  const authTag = encrypted.subarray(encrypted.length - 16);
  const key = pbkdf2Sync(secretKey, salt, 100000, 32, "sha256");
  const decipher = createDecipheriv("aes-256-gcm", key, iv, {
    authTagLength: 16
  });
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  const payload = JSON.parse(decrypted) as { data: string };
  return payload.data;
}

describe("OllamaService platform provider", () => {
  beforeEach(() => {
    mockedAxios.post.mockReset();
    jest.spyOn(console, "log").mockImplementation(() => undefined);
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("sends encrypted platform curl with Gemini key placeholder and ignores local Gemini API key", async () => {
    mockedAxios.post.mockResolvedValueOnce({
      data: {
        candidates: [
          {
            content: {
              parts: [{ text: "Hello " }, { text: "from Gemini" }]
            }
          }
        ]
      }
    });

    const service = new OllamaService(
      config({
        LLM_PROVIDER: "platform",
        AI_API_URL: "http://platform.example/",
        AI_APP_NAME: "calorie",
        AI_SECRET_KEY: "test-secret",
        GEMINI_API_KEY: "AIza-local-test-key",
        GEMINI_MODEL: "gemini-3-flash-preview"
      })
    );

    const result = await service.chat([
      { role: "system", content: "You are concise." },
      { role: "user", content: "Explain AI." }
    ]);

    expect(result).toBe("Hello from Gemini");
    expect(mockedAxios.post).toHaveBeenCalledTimes(1);
    expect(mockedAxios.post).toHaveBeenCalledWith(
      "http://platform.example/api",
      {
        appName: "calorie",
        data: expect.any(String)
      },
      {
        headers: {
          "Content-Type": "application/json"
        },
        timeout: 180000
      }
    );

    const requestBody = mockedAxios.post.mock.calls[0][1] as { data: string };
    const curlCommand = decryptPlatformData(requestBody.data, "test-secret");

    expect(curlCommand).toContain(`https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_GEMINI_MODEL}:generateContent`);
    expect(curlCommand).toContain('-H "Content-Type: application/json"');
    expect(curlCommand).toContain('-H "x-goog-api-key: $GEMINI_API_KEY"');
    expect(curlCommand).not.toContain("AIza-local-test-key");
    expect(curlCommand).toContain(" -d '{");
    expect(curlCommand).toContain("system: You are concise.");
    expect(curlCommand).toContain("user: Explain AI.");
  });

  it("throws when platform secret is missing", async () => {
    const service = new OllamaService(
      config({
        LLM_PROVIDER: "platform",
        AI_API_URL: "http://platform.example"
      })
    );

    await expect(service.chat([{ role: "user", content: "hello" }])).rejects.toThrow(
      "AI_SECRET_KEY is required when LLM_PROVIDER=platform"
    );
  });

  it("sends platform curl with Gemini key placeholder when no local Gemini key is configured", async () => {
    mockedAxios.post.mockResolvedValueOnce({
      data: {
        candidates: [
          {
            content: {
              parts: [{ text: "platform managed key" }]
            }
          }
        ]
      }
    });

    const service = new OllamaService(
      config({
        LLM_PROVIDER: "platform",
        AI_API_URL: "http://platform.example",
        AI_SECRET_KEY: "test-secret",
        GEMINI_MODEL: "gemini-3-flash-preview"
      })
    );

    await expect(service.chat([{ role: "user", content: "hello" }])).resolves.toBe(
      "platform managed key"
    );

    const requestBody = mockedAxios.post.mock.calls[0][1] as { data: string };
    const curlCommand = decryptPlatformData(requestBody.data, "test-secret");

    expect(curlCommand).toContain(`https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_GEMINI_MODEL}:generateContent`);
    expect(curlCommand).toContain('-H "Content-Type: application/json"');
    expect(curlCommand).toContain('-H "x-goog-api-key: $GEMINI_API_KEY"');
  });

  it("throws when Gemini response has no text", async () => {
    mockedAxios.post.mockResolvedValueOnce({
      data: {
        candidates: [
          {
            content: {
              parts: []
            }
          }
        ]
      }
    });

    const service = new OllamaService(
      config({
        LLM_PROVIDER: "platform",
        AI_API_URL: "http://platform.example",
        AI_SECRET_KEY: "test-secret",
        GEMINI_API_KEY: "gemini-test-key"
      })
    );

    await expect(service.chat([{ role: "user", content: "hello" }])).rejects.toThrow(
      "Gemini returned empty response"
    );
  });

  it("calls Gemini API directly when provider is gemini", async () => {
    mockedAxios.post.mockResolvedValueOnce({
      data: {
        candidates: [
          {
            content: {
              parts: [{ text: "{\"message\":\"hello\"}" }]
            }
          }
        ]
      }
    });

    const service = new OllamaService(
      config({
        LLM_PROVIDER: "gemini",
        GEMINI_API_KEY: "gemini-test-key",
        GEMINI_MODEL: "gemini-2.5-flash"
      })
    );

    const result = await service.chat([
      { role: "system", content: "Return JSON only." },
      { role: "user", content: "Say hello." }
    ]);

    expect(result).toBe("{\"message\":\"hello\"}");
    expect(mockedAxios.post).toHaveBeenCalledTimes(1);
    expect(mockedAxios.post).toHaveBeenCalledWith(
      `https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_GEMINI_MODEL}:generateContent`,
      {
        contents: [
          {
            role: "user",
            parts: [
              {
                text: "Say hello."
              }
            ]
          }
        ],
        systemInstruction: {
          parts: [
            {
              text: "Return JSON only."
            }
          ]
        },
        generationConfig: {
          responseMimeType: "application/json"
        }
      },
      {
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": "gemini-test-key"
        },
        timeout: 180000
      }
    );
  });

  it("throws when Gemini direct API key is missing", async () => {
    const service = new OllamaService(
      config({
        LLM_PROVIDER: "gemini",
        GEMINI_MODEL: "gemini-2.5-flash"
      })
    );

    await expect(service.chat([{ role: "user", content: "hello" }])).rejects.toThrow(
      "GEMINI_API_KEY is required when LLM_PROVIDER=gemini"
    );
  });

  it("throws a sanitized Gemini API error when direct API returns an error body", async () => {
    mockedAxios.post.mockRejectedValueOnce({
      message: "Request failed with status code 400",
      response: {
        status: 400,
        data: {
          error: {
            status: "INVALID_ARGUMENT",
            message: "API key not valid. Please pass a valid API key."
          }
        }
      }
    });

    const service = new OllamaService(
      config({
        LLM_PROVIDER: "gemini",
        GEMINI_API_KEY: "gemini-test-key",
        GEMINI_MODEL: "gemini-2.5-flash"
      })
    );

    await expect(service.chat([{ role: "user", content: "hello" }])).rejects.toThrow(
      "Gemini HTTP 400: INVALID_ARGUMENT: API key not valid. Please pass a valid API key."
    );
  });

  it("rejects LLM_PROVIDER=ollama", async () => {
    const service = new OllamaService(
      config({
        LLM_PROVIDER: "ollama",
      }),
    );

    await expect(service.chat([{ role: "user", content: "hello" }])).rejects.toThrow(
      "LLM_PROVIDER=ollama is no longer supported",
    );
  });
});

describe("OllamaService sensitive RAG prompts", () => {
  afterEach(() => jest.restoreAllMocks());

  it.each(["platform", "gemini"])("keeps %s error details out of logs", async (provider) => {
    const privateText = "private-health-marker";
    const service = new OllamaService(config({
      LLM_PROVIDER: provider,
      AI_API_URL: "https://platform.example",
      AI_SECRET_KEY: "test-secret",
      GEMINI_API_KEY: "test-key",
    }));
    const log = jest.spyOn(console, "error").mockImplementation(() => undefined);
    mockedAxios.post.mockReset().mockRejectedValue(Object.assign(new Error(privateText), {
      response: {
        status: 400,
        data: { error: { message: `Invalid JSON payload received. Root element must be a message. ${privateText}` } },
      },
    }));

    await expect(service.chat([{ role: "user", content: privateText }], { sensitive: true }))
      .rejects.toThrow(provider === "platform" ? "Platform LLM request failed" : "Gemini request failed");
    expect(JSON.stringify(log.mock.calls)).not.toContain(privateText);
    expect(JSON.stringify(log.mock.calls)).toContain("400");
    if (provider === "platform") expect(mockedAxios.post).toHaveBeenCalledTimes(2);
  });
});

describe("OllamaService with a caller that has little time", () => {
  const MESSAGES = [{ role: "user" as const, content: "hello" }];
  const build = (provider: string) => new OllamaService(config({
    LLM_PROVIDER: provider, AI_API_URL: "https://platform.example", AI_SECRET_KEY: "test-secret", GEMINI_API_KEY: "test-key",
  }));
  const failure = (status: number, message = "") =>
    Object.assign(new Error("failed"), { response: { status, data: { error: { message } } } });
  const BAD_JSON = failure(400, "Invalid JSON payload received. Root element must be a message.");

  beforeEach(() => {
    mockedAxios.post.mockReset();
    for (const level of ["log", "warn", "error"] as const) jest.spyOn(console, level).mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it.each(["platform", "gemini"])("passes the signal to the %s request", async (provider) => {
    mockedAxios.post.mockResolvedValue({ data: { candidates: [{ content: { parts: [{ text: "hi" }] } }] } });
    const { signal } = new AbortController();
    await build(provider).chat(MESSAGES, { signal });
    expect(mockedAxios.post.mock.calls[0][2]).toMatchObject({ timeout: 180000, signal });
  });

  it.each(["platform", "gemini"])("sends nothing to %s when the signal has already ended", async (provider) => {
    await expect(build(provider).chat(MESSAGES, { signal: AbortSignal.abort() })).rejects.toThrow();
    expect(mockedAxios.post).not.toHaveBeenCalled();
  });

  it.each<[string, Error]>([["platform", BAD_JSON], ["gemini", failure(429)]])("asks %s only once without retries", async (provider, error) => {
    mockedAxios.post.mockRejectedValue(error);
    await expect(build(provider).chat(MESSAGES, { retry: false })).rejects.toThrow();
    expect(mockedAxios.post).toHaveBeenCalledTimes(1);
  });

  it("ends the wait after a 429 with the signal", async () => {
    mockedAxios.post.mockRejectedValue(failure(429));
    const stop = new AbortController();
    const answer = build("gemini").chat(MESSAGES, { signal: stop.signal });
    setTimeout(() => stop.abort(), 10);
    await expect(answer).rejects.toThrow();
    expect(mockedAxios.post).toHaveBeenCalledTimes(1);
  });

  it("does not repeat a platform request that the signal ended", async () => {
    const stop = new AbortController();
    mockedAxios.post.mockImplementation(async () => {
      stop.abort();
      throw BAD_JSON;
    });
    await expect(build("platform").chat(MESSAGES, { signal: stop.signal })).rejects.toThrow();
    expect(mockedAxios.post).toHaveBeenCalledTimes(1);
  });

  it("still waits 5 seconds and retries a 429 for other callers", async () => {
    jest.useFakeTimers();
    try {
      mockedAxios.post.mockRejectedValueOnce(failure(429))
        .mockResolvedValue({ data: { candidates: [{ content: { parts: [{ text: "hi" }] } }] } });
      const answer = build("gemini").chat(MESSAGES);
      await jest.advanceTimersByTimeAsync(4999);
      expect(mockedAxios.post).toHaveBeenCalledTimes(1);
      await jest.advanceTimersByTimeAsync(1);
      await expect(answer).resolves.toBe("hi");
    } finally {
      jest.useRealTimers();
    }
  });
});
