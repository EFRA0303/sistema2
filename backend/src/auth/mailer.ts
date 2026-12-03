import { Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';

/**
 * Envío de correos por SMTP. En desarrollo apunta a Mailpit (contenedor `mailpit`, puerto 1025);
 * en producción se configuran SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS / SMTP_SECURE.
 */
@Injectable()
export class MailerService {
  private log = new Logger('Mailer');
  private transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'localhost',
    port: Number(process.env.SMTP_PORT || 1025),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || '' } : undefined,
    // Mailpit no usa TLS
    ignoreTLS: process.env.SMTP_SECURE !== 'true' && !process.env.SMTP_USER,
    connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 10000,
  });
  private from = process.env.SMTP_FROM || 'SPA <no-responder@spa.local>';

  /** Devuelve true si se envió. Nunca lanza: un fallo de correo no debe revelar si el usuario existe. */
  async send(to: string, subject: string, html: string, text: string): Promise<boolean> {
    try {
      await this.transport.sendMail({ from: this.from, to, subject, html, text });
      return true;
    } catch (e: any) {
      this.log.error(`No se pudo enviar correo a ${to}: ${e?.message}`);
      return false;
    }
  }
}

export function resetCodeEmail(company: string, name: string, code: string, minutes: number) {
  const subject = `${code} es tu código de recuperación — ${company}`;
  const text = `Hola ${name},\n\nTu código para recuperar la contraseña de ${company} es: ${code}\nVence en ${minutes} minutos.\n\nSi no lo solicitaste, ignora este correo: tu contraseña no cambiará.`;
  const html = `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:480px;margin:auto;padding:28px;background:#04302a;color:#eaf7f4;border-radius:18px">
<h2 style="margin:0 0 6px;color:#fff">${esc(company)}</h2>
<p style="color:#9bb7b1;margin:0 0 20px">Recuperación de contraseña</p>
<p>Hola <b>${esc(name)}</b>, usa este código para crear una nueva contraseña:</p>
<p style="font-size:34px;letter-spacing:10px;font-weight:800;text-align:center;background:#0d211e;color:#2dd4bf;border-radius:14px;padding:16px;margin:18px 0">${code}</p>
<p style="color:#9bb7b1;font-size:13px">El código vence en ${minutes} minutos y solo puede usarse una vez. Si no lo solicitaste, ignora este correo: tu contraseña no cambiará.</p></div>`;
  return { subject, text, html };
}
export function resetDoneEmail(company: string, name: string) {
  const subject = `Tu contraseña fue cambiada — ${company}`;
  const text = `Hola ${name},\n\nTu contraseña de ${company} se cambió correctamente. Si no fuiste tú, comunícate de inmediato con el administrador.`;
  const html = `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:480px;margin:auto;padding:28px"><h2>${esc(company)}</h2><p>Hola <b>${esc(name)}</b>, tu contraseña se cambió correctamente.</p><p style="color:#666;font-size:13px">Si no fuiste tú, comunícate de inmediato con el administrador.</p></div>`;
  return { subject, text, html };
}
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
