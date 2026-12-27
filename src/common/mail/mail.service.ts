import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createTransport, Transporter } from "nodemailer";

export class MailNotConfiguredError extends Error {
  constructor() {
    super("SMTP_URL or MAIL_FROM is not set");
  }
}

@Injectable()
export class MailService {
  private transport: Transporter | null = null;

  constructor(private readonly config: ConfigService) {}

  async send(message: { to: string; subject: string; text: string }): Promise<void> {
    const url = this.config.get<string>("SMTP_URL");
    const from = this.config.get<string>("MAIL_FROM");
    if (!url || !from) {
      throw new MailNotConfiguredError();
    }
    // A line break in a header value would let it add more headers.
    if ([from, message.to, message.subject].some((value) => /[\r\n]/.test(value))) {
      throw new Error("Mail header contains a line break");
    }

    this.transport ??= createTransport(url);
    await this.transport.sendMail({
      from,
      // As an object, the address is never split into several recipients.
      to: { name: "", address: message.to },
      subject: message.subject,
      text: message.text,
    });
  }
}
