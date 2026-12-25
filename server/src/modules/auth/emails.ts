import type { Language } from '@pace/shared';
import type { AppContext } from '../../context';
import { toApi } from '../../lib/enums';

interface ResetText {
  subject: string;
  body: (name: string, link: string) => string;
}

// Server-side texts are limited to emails; everything else is translated in the client.
const RESET: Record<Language, ResetText> = {
  en: {
    subject: 'Reset your Grindlog password',
    body: (n, l) =>
      `Hi ${n},\n\nUse this link to choose a new password. It is valid for 30 minutes and can be used once:\n\n${l}\n\nDidn't ask for this? Then you can ignore this email; your password stays the same.\n\nGrindlog`,
  },
  nl: {
    subject: 'Stel je Grindlog-wachtwoord opnieuw in',
    body: (n, l) =>
      `Hoi ${n},\n\nMet deze link kies je een nieuw wachtwoord. Hij is 30 minuten geldig en werkt één keer:\n\n${l}\n\nHeb je dit niet aangevraagd? Dan kun je deze e-mail negeren; je wachtwoord blijft hetzelfde.\n\nGrindlog`,
  },
  de: {
    subject: 'Setze dein Grindlog-Passwort zurück',
    body: (n, l) =>
      `Hallo ${n},\n\nMit diesem Link wählst du ein neues Passwort. Er ist 30 Minuten gültig und funktioniert einmal:\n\n${l}\n\nDu hast das nicht angefordert? Dann ignoriere diese E-Mail; dein Passwort bleibt unverändert.\n\nGrindlog`,
  },
  fr: {
    subject: 'Réinitialise ton mot de passe Grindlog',
    body: (n, l) =>
      `Bonjour ${n},\n\nUtilise ce lien pour choisir un nouveau mot de passe. Il est valable 30 minutes et ne fonctionne qu'une fois :\n\n${l}\n\nTu n'as rien demandé ? Ignore simplement cet e-mail ; ton mot de passe reste inchangé.\n\nGrindlog`,
  },
  pt: {
    subject: 'Redefine a tua palavra-passe do Grindlog',
    body: (n, l) =>
      `Olá ${n},\n\nUsa esta ligação para escolher uma nova palavra-passe. É válida durante 30 minutos e só funciona uma vez:\n\n${l}\n\nNão pediste isto? Ignora este e-mail; a tua palavra-passe continua igual.\n\nGrindlog`,
  },
  it: {
    subject: 'Reimposta la tua password di Grindlog',
    body: (n, l) =>
      `Ciao ${n},\n\nUsa questo link per scegliere una nuova password. È valido per 30 minuti e funziona una sola volta:\n\n${l}\n\nNon l'hai richiesto tu? Ignora questa email; la tua password resta invariata.\n\nGrindlog`,
  },
  es: {
    subject: 'Restablece tu contraseña de Grindlog',
    body: (n, l) =>
      `Hola ${n}:\n\nUsa este enlace para elegir una nueva contraseña. Es válido durante 30 minutos y solo funciona una vez:\n\n${l}\n\n¿No lo has pedido tú? Ignora este correo; tu contraseña no cambia.\n\nGrindlog`,
  },
};

export function resetPasswordEmail(language: Language, name: string, link: string) {
  const t = RESET[language];
  return { subject: t.subject, text: t.body(name, link) };
}

type Notice = 'passwordChanged' | 'emailChanged';

// Sent after a change, so the owner notices when someone else made it.
const NOTICES: Record<Language, Record<Notice, [subject: string, text: string]>> = {
  en: {
    passwordChanged: [
      'Your Grindlog password was changed',
      "The password of your account was just changed.\n\nWasn't this you? Then choose a new password right away with “Forgot your password?” on the login page.",
    ],
    emailChanged: [
      'Your Grindlog email address was changed',
      "Your account now uses a different email address. This address no longer works for logging in.\n\nWasn't this you? Then reply to this email right away.",
    ],
  },
  nl: {
    passwordChanged: [
      'Je Grindlog-wachtwoord is gewijzigd',
      'Het wachtwoord van je account is zojuist gewijzigd.\n\nWas jij dit niet? Kies dan meteen een nieuw wachtwoord via “Wachtwoord vergeten?” op de inlogpagina.',
    ],
    emailChanged: [
      'Je Grindlog-e-mailadres is gewijzigd',
      'Je account gebruikt nu een ander e-mailadres. Met dit adres kun je niet meer inloggen.\n\nWas jij dit niet? Beantwoord dan meteen deze e-mail.',
    ],
  },
  de: {
    passwordChanged: [
      'Dein Grindlog-Passwort wurde geändert',
      'Das Passwort deines Kontos wurde gerade geändert.\n\nWarst du das nicht? Dann wähle sofort über „Passwort vergessen?“ auf der Anmeldeseite ein neues.',
    ],
    emailChanged: [
      'Deine Grindlog-E-Mail-Adresse wurde geändert',
      'Dein Konto verwendet jetzt eine andere E-Mail-Adresse. Mit dieser Adresse kannst du dich nicht mehr anmelden.\n\nWarst du das nicht? Dann antworte sofort auf diese E-Mail.',
    ],
  },
  fr: {
    passwordChanged: [
      'Ton mot de passe Grindlog a été modifié',
      "Le mot de passe de ton compte vient d'être modifié.\n\nCe n'était pas toi ? Choisis tout de suite un nouveau mot de passe via « Mot de passe oublié ? » sur la page de connexion.",
    ],
    emailChanged: [
      'Ton adresse e-mail Grindlog a été modifiée',
      "Ton compte utilise maintenant une autre adresse e-mail. Cette adresse ne permet plus de se connecter.\n\nCe n'était pas toi ? Réponds tout de suite à cet e-mail.",
    ],
  },
  pt: {
    passwordChanged: [
      'A tua palavra-passe do Grindlog foi alterada',
      'A palavra-passe da tua conta acabou de ser alterada.\n\nNão foste tu? Escolhe já uma nova em “Esqueceste-te da palavra-passe?” na página de início de sessão.',
    ],
    emailChanged: [
      'O teu e-mail do Grindlog foi alterado',
      'A tua conta usa agora outro endereço de e-mail. Este endereço já não serve para iniciar sessão.\n\nNão foste tu? Responde já a este e-mail.',
    ],
  },
  it: {
    passwordChanged: [
      'La tua password di Grindlog è stata cambiata',
      'La password del tuo account è appena stata cambiata.\n\nNon sei stato tu? Scegli subito una nuova password con “Password dimenticata?” nella pagina di accesso.',
    ],
    emailChanged: [
      'Il tuo indirizzo email di Grindlog è stato cambiato',
      'Il tuo account ora usa un altro indirizzo email. Con questo indirizzo non puoi più accedere.\n\nNon sei stato tu? Rispondi subito a questa email.',
    ],
  },
  es: {
    passwordChanged: [
      'Se ha cambiado tu contraseña de Grindlog',
      'La contraseña de tu cuenta se acaba de cambiar.\n\n¿No has sido tú? Elige ahora mismo una nueva con “¿Has olvidado tu contraseña?” en la página de inicio de sesión.',
    ],
    emailChanged: [
      'Se ha cambiado tu correo de Grindlog',
      'Tu cuenta usa ahora otra dirección de correo. Con esta dirección ya no puedes iniciar sesión.\n\n¿No has sido tú? Responde ahora mismo a este correo.',
    ],
  },
};

/** Never fails: the change itself is already saved and answered. */
export async function sendSecurityNotice(
  ctx: AppContext,
  userId: string,
  notice: Notice,
  to?: string,
) {
  try {
    const user = await ctx.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, preferences: { select: { language: true } } },
    });
    if (!user) return;
    const [subject, text] = NOTICES[toApi<Language>(user.preferences?.language ?? 'EN')][notice];
    await ctx.mailer.send({ to: to ?? user.email, subject, text: `${text}\n\nGrindlog` });
  } catch (err) {
    ctx.logger.error({ code: (err as { code?: string })?.code }, 'Security email failed');
  }
}
