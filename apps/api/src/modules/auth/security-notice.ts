import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';
import { EmailChannel } from '../notifications/channels';
import { emailUsable } from './email-rules';

type Kind = 'mfa_on' | 'mfa_off' | 'recovery_codes' | 'passkey_added' | 'passkey_removed';

const TEXT: Record<Kind, { ro: [string, string]; en: [string, string] }> = {
  mfa_on: {
    ro: ['Autentificarea în doi pași a fost pornită', 'Autentificarea în doi pași este acum pornită pentru contul tău UNRET. La conectare îți vom cere și codul din aplicația de autentificare.'],
    en: ['Two-step sign-in was turned on', 'Two-step sign-in is now on for your UNRET account. When you sign in we will also ask for the code from your authenticator app.'],
  },
  mfa_off: {
    ro: ['Autentificarea în doi pași a fost oprită', 'Autentificarea în doi pași a fost oprită pentru contul tău UNRET. Contul este acum protejat doar de parolă.'],
    en: ['Two-step sign-in was turned off', 'Two-step sign-in was turned off for your UNRET account. Your account is now protected by your password only.'],
  },
  recovery_codes: {
    ro: ['Coduri de rezervă noi', 'Ai creat coduri de rezervă noi pentru contul tău UNRET. Codurile vechi nu mai funcționează.'],
    en: ['New backup codes', 'You created new backup codes for your UNRET account. The old codes no longer work.'],
  },
  passkey_added: {
    ro: ['Cheie de acces nouă adăugată', 'O cheie de acces nouă („{name}”) a fost adăugată contului tău UNRET. Cu ea te poți conecta fără parolă.'],
    en: ['New passkey added', 'A new passkey ("{name}") was added to your UNRET account. It can be used to sign in without a password.'],
  },
  passkey_removed: {
    ro: ['Cheie de acces ștearsă', 'Cheia de acces „{name}” a fost ștearsă din contul tău UNRET.'],
    en: ['Passkey removed', 'The passkey "{name}" was removed from your UNRET account.'],
  },
};

/** Emails the account owner when its sign-in protection changes, so a change they did not make is noticed. */
@Injectable()
export class SecurityNotices {
  private log = new Logger('SecurityNotices');
  constructor(private prisma: PrismaService, private email: EmailChannel) {}

  async send(userId: string, kind: Kind, vars: { name?: string } = {}) {
    try {
      const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true, emailVerifiedAt: true, name: true, preferredLanguage: true } });
      if (!u || !emailUsable(u)) return;
      const ro = u.preferredLanguage !== 'en';
      const [subject, text] = TEXT[kind][ro ? 'ro' : 'en'];
      const tail = ro
        ? '\n\nDacă nu ai făcut tu această schimbare, schimbă-ți parola imediat și scrie-ne la asistența UNRET.'
        : '\n\nIf you did not make this change, change your password right away and contact UNRET support.';
      await this.email.send({
        to: u.email!, locale: u.preferredLanguage, subject,
        body: `${ro ? 'Salut' : 'Hi'} ${u.name},\n\n${text.replace('{name}', vars.name ?? '')}${tail}`,
      });
    } catch (e) {
      this.log.warn(`Security notice ${kind} for ${userId} not sent: ${(e as Error).message}`);
    }
  }
}
