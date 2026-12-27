import { ConfigService } from "@nestjs/config";
import { createTransport } from "nodemailer";
import { MailNotConfiguredError, MailService } from "./mail.service";

jest.mock("nodemailer", () => ({ createTransport: jest.fn() }));

const sendMail = jest.fn();
const build = (env: Record<string, string>) =>
  new MailService({ get: (key: string) => env[key] } as unknown as ConfigService);
const configured = { SMTP_URL: "smtp://user:secret@mail.test:587", MAIL_FROM: "App <no-reply@app.test>" };
const message = { to: "an@example.com", subject: "Hello", text: "Line 1\nLine 2" };

beforeEach(() => {
  jest.resetAllMocks();
  (createTransport as jest.Mock).mockReturnValue({ sendMail });
});

describe("MailService", () => {
  it("sends through SMTP_URL from MAIL_FROM to exactly one recipient", async () => {
    await build(configured).send(message);

    expect(createTransport).toHaveBeenCalledWith(configured.SMTP_URL);
    expect(sendMail).toHaveBeenCalledWith({
      from: configured.MAIL_FROM,
      to: { name: "", address: "an@example.com" },
      subject: "Hello",
      text: "Line 1\nLine 2",
    });
  });

  it.each([
    ["SMTP_URL", { MAIL_FROM: configured.MAIL_FROM }],
    ["MAIL_FROM", { SMTP_URL: configured.SMTP_URL }],
  ])("rejects as not configured without %s", async (_name, env) => {
    await expect(build(env).send(message)).rejects.toBeInstanceOf(MailNotConfiguredError);
    expect(createTransport).not.toHaveBeenCalled();
  });

  it.each([
    ["to", { ...message, to: "an@example.com\r\nBcc: x@evil.test" }],
    ["subject", { ...message, subject: "Hi\nBcc: x@evil.test" }],
  ])("refuses a line break in %s", async (_name, bad) => {
    await expect(build(configured).send(bad)).rejects.toThrow("line break");
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("refuses a line break in MAIL_FROM", async () => {
    const env = { ...configured, MAIL_FROM: "a@app.test\nBcc: x@evil.test" };
    await expect(build(env).send(message)).rejects.toThrow("line break");
    expect(sendMail).not.toHaveBeenCalled();
  });
});
