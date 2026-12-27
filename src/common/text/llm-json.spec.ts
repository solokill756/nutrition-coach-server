import { extractJsonObject } from "./llm-json";

describe("extractJsonObject", () => {
  it.each([
    ["plain JSON", ' {"a":1} ', '{"a":1}'],
    ["a json code fence", 'Here:\n```json\n{"a":1}\n```\nDone', '{"a":1}'],
    ["a bare code fence", '```\n{"a":1}\n```', '{"a":1}'],
    ["words around it", 'Sure! {"a":{"b":2}} Hope it helps', '{"a":{"b":2}}'],
    ["braces inside a string", '{"a":"{F1}."}', '{"a":"{F1}."}'],
  ])("finds the object in %s", (_name, raw, expected) => {
    expect(extractJsonObject(raw)).toBe(expected);
  });

  it.each([
    ["an upper case fence", '```JSON\n{"a":1}\n```', '{"a":1}'],
    ["a fence that is never closed", '```json\n{"a":1}', '{"a":1}'],
    ["the first of two fences", '```\n{"a":1}\n```\n```\n{"b":2}\n```', '{"a":1}'],
  ])("finds the object in %s", (_name, raw, expected) => {
    expect(extractJsonObject(raw)).toBe(expected);
  });

  it("is quick on a fence that is never closed", () => {
    const start = performance.now();
    expect(extractJsonObject("```" + "\n".repeat(8000) + "x")).toBeNull();
    expect(performance.now() - start).toBeLessThan(100);
  });

  it.each([[""], ["   "], ["no object"], ["} {"], ['{"a":1']])("returns null for %j", (raw) => {
    expect(extractJsonObject(raw)).toBeNull();
  });
});
