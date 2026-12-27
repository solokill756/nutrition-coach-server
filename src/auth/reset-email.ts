type Language = "vi" | "ja" | "en";

const TEMPLATES: Record<Language, (link: string, token: string, minutes: number) => [string, string[]]> = {
  vi: (link, token, minutes) => [
    "Đặt lại mật khẩu Nutrition Coach",
    [
      "Chào bạn,",
      "",
      "Mở liên kết này trên điện thoại để đặt lại mật khẩu Nutrition Coach:",
      link,
      "",
      "Hoặc sao chép mã sau vào ứng dụng:",
      token,
      "",
      `Mã có hiệu lực trong ${minutes} phút.`,
      "Nếu bạn không yêu cầu, hãy bỏ qua email này.",
    ],
  ],
  ja: (link, token, minutes) => [
    "Nutrition Coach パスワードの再設定",
    [
      "こんにちは。",
      "",
      "スマートフォンで次のリンクを開くと、Nutrition Coach のパスワードを再設定できます。",
      link,
      "",
      "または、次のコードをコピーしてアプリに入力してください。",
      token,
      "",
      `コードの有効期限は${minutes}分です。`,
      "お心当たりがない場合は、このメールを無視してください。",
    ],
  ],
  en: (link, token, minutes) => [
    "Reset your Nutrition Coach password",
    [
      "Hello,",
      "",
      "Open this link on your phone to reset your Nutrition Coach password:",
      link,
      "",
      "Or copy this code into the app:",
      token,
      "",
      `The code is valid for ${minutes} minutes.`,
      "If you did not ask for this, please ignore this email.",
    ],
  ],
};

export function resetEmail(
  token: string,
  minutes: number,
  language: Language,
): { subject: string; text: string } {
  const link = `calorie-counter-rn://recover?token=${encodeURIComponent(token)}`;
  const [subject, lines] = TEMPLATES[language](link, token, minutes);
  return { subject, text: lines.join("\n") };
}
