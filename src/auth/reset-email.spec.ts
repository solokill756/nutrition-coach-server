import { resetEmail } from "./reset-email";

const token = "ab+c/d=1234567890abcdef";

describe("resetEmail", () => {
  it.each([
    ["vi", "Nếu bạn không yêu cầu, hãy bỏ qua email này.", "30 phút"],
    ["ja", "お心当たりがない場合は、このメールを無視してください。", "30分"],
    ["en", "If you did not ask for this, please ignore this email.", "30 minutes"],
  ] as const)("writes the %s email", (language, ignore, lifetime) => {
    const { subject, text } = resetEmail(token, 30, language);
    const lines = text.split("\n");

    expect(subject).toContain("Nutrition Coach");
    expect(subject).not.toMatch(/[\r\n]/);
    expect(lines).toContain("calorie-counter-rn://recover?token=ab%2Bc%2Fd%3D1234567890abcdef");
    // The code alone on its line, so it can be copied.
    expect(lines).toContain(token);
    expect(text).toContain(lifetime);
    expect(text).toContain(ignore);
  });
});
