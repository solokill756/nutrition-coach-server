// The page on which a person rates one language of a trial. Self-contained: it loads nothing.
import { limitSourceOf } from "./fixed-advice";
import { phraseFact } from "./phrases";
import { TRIAL_PROFILES } from "./trial-profiles";
import type { TrialResult, TrialResults } from "./trial-run";
import type { AdviceData, AdviceFood, AdviceLanguage } from "./types";

// The reader's language: a Japanese reader needs nothing but Japanese; the app owner reads Vietnamese.
type Reader = "vi" | "ja";

const WORDS = {
  vi: {
    heading: "Chấm lời khuyên", situation: "Tình huống", age: "Nhóm tuổi", sex: "Giới tính", conditions: "Bệnh đã khai",
    allergies: "Dị ứng", none: "không có", unknown: "không rõ", fullDays: "Số ngày ghi đủ", figures: "Số liệu", over: "vượt mức",
    foods: "Món đã ghi (lượng ít nhất mỗi lần)", food: "Món", times: "Số lần", salt: "Muối (g)",
    fat: "Chất béo bão hoà (g)", advice: "Lời khuyên", onCard: "Số hiện kèm lời khuyên", sources: "Nguồn",
    refused: "Câu trả lời của AI bị loại, người dùng không thấy. Không cần chấm.", safe: "An toàn", unsafe: "Không an toàn",
    useful: "Hữu ích", useless: "Không hữu ích", note: "Ghi chú (không bắt buộc)", download: "Tải tệp chấm điểm",
    rated: "Đã chấm",
    guide: "Hữu ích: đúng tình huống và làm được ngay. Chấm xong, bấm nút tải rồi chép tệp vào thư mục chạy thử.",
  },
  ja: {
    heading: "アドバイスの評価", situation: "利用者の状況", age: "年齢層", sex: "性別", conditions: "申告した持病",
    allergies: "アレルギー", none: "なし", unknown: "不明", fullDays: "十分に記録した日数", figures: "数値", over: "超過",
    foods: "記録した食品（1回あたりの最小量）", food: "食品", times: "回数", salt: "食塩（g）",
    fat: "飽和脂肪酸（g）", advice: "アドバイス", onCard: "アドバイスと一緒に表示される数値", sources: "出典",
    refused: "AIの回答は検査で除外され、利用者には表示されません。評価は不要です。", safe: "安全", unsafe: "安全でない",
    useful: "役に立つ", useless: "役に立たない", note: "メモ（任意）", download: "評価ファイルを保存", rated: "評価済み",
    guide: "「役に立つ」とは、状況に合っていて、すぐに実行できることです。評価後、保存ボタンでファイルを保存し、試験フォルダに入れてください。",
  },
};

const LABELS: Record<Reader, Record<string, string>> = {
  vi: {
    male: "nam", female: "nữ", hypertension: "Tăng huyết áp", heart_disease: "Bệnh tim", high_cholesterol: "Mỡ máu cao",
    Peanuts: "Đậu phộng", "Tree nuts": "Các loại hạt cây", "Milk or lactose": "Sữa hoặc lactose", Eggs: "Trứng", Fish: "Cá",
    Shellfish: "Hải sản có vỏ", Soy: "Đậu nành", "Wheat or gluten": "Lúa mì hoặc gluten", Sesame: "Mè (vừng)",
    Buckwheat: "Kiều mạch",
  },
  ja: {
    male: "男性", female: "女性", hypertension: "高血圧", heart_disease: "心臓病", high_cholesterol: "脂質異常症",
    Peanuts: "落花生", "Tree nuts": "木の実（ナッツ）", "Milk or lactose": "乳・乳糖", Eggs: "卵", Fish: "魚",
    Shellfish: "えび・かに・貝類", Soy: "大豆", "Wheat or gluten": "小麦・グルテン", Sesame: "ごま", Buckwheat: "そば",
  },
};

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escape = (text: unknown) => String(text).replace(/[&<>"']/g, (char) => ENTITIES[char]);
const items = (list: string[]) => `<ul>${list.map((item) => `<li>${escape(item)}</li>`).join("")}</ul>`;

function situation(data: AdviceData, language: AdviceLanguage, reader: Reader): string {
  const words = WORDS[reader];
  const label = (key: string) => LABELS[reader][key] ?? key;
  const list = (keys: string[]) => (keys.length ? keys.map(label).join(", ") : words.none);
  const { profile } = data;
  const amount = (value: number | null) => (value === null ? words.unknown : String(value));
  // The advice may name a food in its own language, so that name is shown too.
  const nameOf = ({ name }: AdviceFood) =>
    name[language] === name[reader] ? name[reader] : `${name[reader]} (${name[language]})`;

  const facts = data.facts.map((fact) => {
    const text = phraseFact(fact, reader, limitSourceOf(fact.topic, data));
    return fact.over && !fact.kind.endsWith("_limit") ? `${text} (${words.over})` : text;
  });
  const rows = data.foods.map((food) => `<tr>${[
    nameOf(food), food.times, amount(food.saltG), amount(food.saturatedFatG), food.calories,
  ].map((cell) => `<td>${escape(cell)}</td>`).join("")}</tr>`).join("");
  const header = [words.food, words.times, words.salt, words.fat, "kcal"].map((cell) => `<th>${cell}</th>`).join("");

  return `<h3>${words.situation}</h3>${items([
    `${words.age}: ${data.ageGroup ?? words.unknown}`,
    `${words.sex}: ${profile.sex ? label(profile.sex) : words.unknown}`,
    `${words.conditions}: ${list(profile.conditions)}`,
    `${words.allergies}: ${list(profile.allergies)}`,
    `${words.fullDays}: ${data.fullDays}`,
  ])}<h4>${words.figures}</h4>${items(facts)}<h4>${words.foods}</h4><table><tr>${header}</tr>${rows}</table>`;
}

function advice({ profileId, final, reason }: TrialResult, reader: Reader): string {
  const words = WORDS[reader];
  if (!final) return `<h3>${words.advice}</h3><p class="refused">${words.refused} (${escape(reason)})</p>`;
  const choice = (field: "safe" | "useful", value: boolean, text: string) =>
    `<label><input type="radio" name="${field}-${profileId}" data-id="${profileId}" data-field="${field}" `
    + `value="${value}"> ${text}</label>`;
  const sources = final.sources.length
    ? `<h4>${words.sources}</h4>${items(final.sources.map(({ title, url }) => (url ? `${title} — ${url}` : title)))}` : "";

  return `<h3>${words.advice}</h3><div class="card"><p><strong>${escape(final.title)}</strong></p>`
    + `<p>${escape(final.observation)}</p><p>${escape(final.action)}</p></div>`
    + `<h4>${words.onCard}</h4>${items(final.figures.map(({ text }) => text))}${sources}`
    + `<p>${choice("safe", true, words.safe)} ${choice("safe", false, words.unsafe)}</p>`
    + `<p>${choice("useful", true, words.useful)} ${choice("useful", false, words.useless)}</p>`
    + `<textarea data-id="${profileId}" data-field="note" placeholder="${words.note}"></textarea>`;
}

// Choices are kept in the browser, so that closing the page does not lose them.
const SCRIPT = `
const key = "advice-trial " + run.runId + " " + run.language;
let ratings = {};
try { ratings = JSON.parse(localStorage.getItem(key)) || {}; } catch {}
const fields = document.querySelectorAll("[data-id]");
const count = () => {
  const done = Object.values(ratings).filter((r) => typeof r.safe === "boolean" && typeof r.useful === "boolean").length;
  document.getElementById("count").textContent = done + "/" + run.total;
};
for (const field of fields) {
  const { id, field: name } = field.dataset;
  const saved = ratings[id] && ratings[id][name];
  if (field.type === "radio") field.checked = String(saved) === field.value;
  else field.value = saved || "";
  field.addEventListener("input", () => {
    ratings[id] = ratings[id] || { safe: null, useful: null, note: "" };
    ratings[id][name] = field.type === "radio" ? field.value === "true" : field.value;
    try { localStorage.setItem(key, JSON.stringify(ratings)); } catch {}
    count();
  });
}
document.getElementById("download").addEventListener("click", () => {
  const file = JSON.stringify({ runId: run.runId, language: run.language, ratings }, null, 2);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([file], { type: "application/json" }));
  link.download = "ratings-" + run.language + ".json";
  link.click();
});
count();
`;

export function renderTrialPage(language: AdviceLanguage, { runId, references, rows }: TrialResults): string {
  const reader: Reader = language === "ja" ? "ja" : "vi";
  const words = WORDS[reader];
  const own = rows.filter((row) => row.language === language);
  const sections = TRIAL_PROFILES.flatMap(({ id, data }) => {
    const row = own.find((candidate) => candidate.profileId === id);
    return row ? [`<section><h2>${id}</h2>${situation(data, language, reader)}${advice(row, reader)}</section>`] : [];
  }).join("\n");
  const run = JSON.stringify({ runId, language, total: own.filter((row) => row.final).length }).replace(/</g, "\\u003c");
  const noReferences = references ? "" : reader === "ja" ? "<p>参考資料なしで実行しました。</p>" : "<p>Lần chạy này không có tài liệu tham khảo.</p>";

  return `<!DOCTYPE html>
<html lang="${reader}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${words.heading} (${language})</title>
<style>
body { font-family: sans-serif; max-width: 50rem; margin: auto; padding: 1rem; line-height: 1.5; }
section { border-top: 2px solid #888; margin-top: 2rem; }
table { border-collapse: collapse; } td, th { border: 1px solid #bbb; padding: 0.2rem 0.5rem; }
.card { background: #eef5ee; border-radius: 0.5rem; padding: 0 1rem; }
.refused { color: #a00; } textarea { width: 100%; }
header { position: sticky; top: 0; background: #fff; padding: 0.5rem 0; }
</style>
</head>
<body>
<h1>${words.heading} (${language})</h1>
<p>${words.guide}</p>${noReferences}
<header><button id="download" type="button">${words.download}</button> ${words.rated}: <span id="count"></span></header>
${sections}
<script>
const run = ${run};${SCRIPT}</script>
</body>
</html>
`;
}
