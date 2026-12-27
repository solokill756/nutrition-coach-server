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

  it.each([[""], ["   "], ["no object"], ["} {"], ['{"a":1']])("returns null for %j", (raw) => {
    expect(extractJsonObject(raw)).toBeNull();
  });
});
