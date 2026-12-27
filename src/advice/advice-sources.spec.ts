import { readdirSync, readFileSync } from "fs";
import { join } from "path";

const DIR = join(__dirname, "../../docs/advice-sources");
const TOPICS = ["salt", "saturated_fat", "energy", "water", "habit"];
// How-to text only: no medicines, no diagnoses, no potassium or meal skipping.
const FORBIDDEN =
  /\b(medicines?|medications?|drugs?|statins?|insulin|metformin|amlodipine|diuretics?|supplements?|diagnos\w*|hypertension|diabet\w*|dyslipid\w*|cholesterol|kidney|stroke|disease|cure[sd]?|treatment|you have|potassium|skip\w*|fasting)\b/i;
// The AI must not pick up limits or target amounts from these files.
const AMOUNT = /\d\s*(%|percent|(g|mg|kg|ml|l|kcal|grams?|litres?|liters?|cups?)\b)/i;

const read = (name: string) => readFileSync(join(DIR, name), "utf8").replace(/\r\n/g, "\n");
const files = () => readdirSync(DIR).filter((name) => name.endsWith(".md") && name !== "README.md");

describe("advice source documents", () => {
  it("has six documents, three about salt", () => {
    const topics = files().map((name) => /^Topic: (\S+)$/m.exec(read(name))?.[1]);
    expect(topics).toHaveLength(6);
    expect(topics.filter((topic) => topic === "salt")).toHaveLength(3);
    expect(topics).toContain("saturated_fat");
  });

  it("has a README", () => {
    expect(read("README.md")).toContain("PDF");
  });

  describe.each(files())("%s", (name) => {
    const match = /^# (.+)\n\nSource: (\S+)\nAccessed: (\S+)\nTopic: (\S+)\n\n([\s\S]+)$/.exec(read(name));
    const [, title = "", source = "", accessed = "", topic = "", body = ""] = match ?? [];

    it("has a title, source, access date and topic", () => {
      expect(match).not.toBeNull();
      const url = new URL(source);
      expect(url.protocol).toBe("https:");
      expect(url.hostname.endsWith(".go.jp")).toBe(true);
      expect(accessed).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isNaN(Date.parse(accessed))).toBe(false);
      expect(TOPICS).toContain(topic);
    });

    it("has 80 to 400 English words", () => {
      const words = body.split(/\s+/).filter((word) => /[A-Za-z]/.test(word));
      expect(words.length).toBeGreaterThanOrEqual(80);
      expect(words.length).toBeLessThanOrEqual(400);
      expect(body).not.toMatch(/[\u3040-\u30ff\u4e00-\u9fff]/);
    });

    it("has no medicine names, diagnoses or target amounts", () => {
      const text = `${title}\n${body}`;
      expect(text).not.toMatch(FORBIDDEN);
      expect(text).not.toMatch(AMOUNT);
    });
  });
});
