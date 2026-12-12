declare module "nodemailer" {
  export interface TransportOptions {
    host: string;
    port: number;
    secure: boolean;
    auth: { user: string; pass: string };
    connectionTimeout?: number;
    greetingTimeout?: number;
    socketTimeout?: number;
  }

  export interface SentMessage {
    from: string;
    to: string;
    subject: string;
    html: string;
    text: string;
    replyTo?: string;
  }

  export interface Transport {
    sendMail(message: SentMessage): Promise<unknown>;
  }

  interface Nodemailer {
    createTransport(options: TransportOptions): Transport;
  }

  const nodemailer: Nodemailer;
  export default nodemailer;
}
