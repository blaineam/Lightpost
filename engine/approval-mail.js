// The notes a person gets about their Lightpost Hosted account request: a link to confirm the address (English only until it is
// translated), that the request arrived, and that it was approved. Plain text, nine languages, with the optional-support note on the one that opens the service.

import { supportNote } from './support-note.js';

const TEXT = {
  en: { confirm: ['Confirm your email address for Lightpost Hosted', 'This address was given to ask for a Lightpost Hosted account. If you asked for it, open this link and press Confirm. The request is looked at after that:'], confirmEnd: 'The link works for 7 days. If you did not ask for an account, ignore this message and do not confirm: nothing happens without it.', received: ['We received your Lightpost Hosted request', 'Thanks for asking for a Lightpost Hosted account. Each request is approved by hand while we test the service, and nothing is available until yours is. We will email you here when it is approved, and we cannot say how long that will take.'], approved: ['Your Lightpost Hosted account is approved', 'Your Lightpost Hosted account is approved. Open the editor and sign in with your passkey to get started:'] },
  de: { received: ['Wir haben deine Lightpost-Hosted-Anfrage erhalten', 'Danke für deine Anfrage für ein Lightpost-Hosted-Konto. Jede Anfrage wird in der Testphase von Hand freigegeben, und bis dahin ist nichts verfügbar. Wir schreiben dir an diese Adresse, sobald deine freigegeben ist; wie lange das dauert, können wir nicht sagen.'], approved: ['Dein Lightpost-Hosted-Konto ist freigegeben', 'Dein Lightpost-Hosted-Konto ist freigegeben. Öffne den Editor und melde dich mit deinem Passkey an:'] },
  es: { received: ['Recibimos tu solicitud de Lightpost Hosted', 'Gracias por pedir una cuenta de Lightpost Hosted. Cada solicitud se aprueba a mano mientras probamos el servicio, y hasta entonces no hay nada disponible. Te escribiremos a esta dirección cuando se apruebe la tuya; no podemos decir cuánto tardará.'], approved: ['Tu cuenta de Lightpost Hosted está aprobada', 'Tu cuenta de Lightpost Hosted está aprobada. Abre el editor e inicia sesión con tu passkey para empezar:'] },
  fr: { received: ['Nous avons reçu votre demande Lightpost Hosted', 'Merci d\'avoir demandé un compte Lightpost Hosted. Chaque demande est approuvée à la main pendant la phase de test, et rien n\'est disponible avant. Nous vous écrirons à cette adresse dès que la vôtre le sera ; nous ne pouvons pas dire combien de temps cela prendra.'], approved: ['Votre compte Lightpost Hosted est approuvé', 'Votre compte Lightpost Hosted est approuvé. Ouvrez l\'éditeur et connectez-vous avec votre passkey pour commencer :'] },
  it: { received: ['Abbiamo ricevuto la tua richiesta per Lightpost Hosted', 'Grazie per aver chiesto un account Lightpost Hosted. Durante i test ogni richiesta viene approvata a mano e fino ad allora non è disponibile nulla. Ti scriveremo a questo indirizzo quando la tua sarà approvata; non possiamo dire quanto ci vorrà.'], approved: ['Il tuo account Lightpost Hosted è approvato', 'Il tuo account Lightpost Hosted è approvato. Apri l\'editor e accedi con la tua passkey per iniziare:'] },
  ja: { received: ['Lightpost Hosted のリクエストを受け付けました', 'Lightpost Hosted のアカウントをご希望いただきありがとうございます。テスト期間中、リクエストはすべて手作業で承認しており、承認されるまでは何もご利用いただけません。承認されましたら、このアドレスにご連絡します。時期はお約束できません。'], approved: ['Lightpost Hosted のアカウントが承認されました', 'Lightpost Hosted のアカウントが承認されました。エディタを開き、パスキーでサインインして始めましょう:'] },
  ko: { received: ['Lightpost Hosted 요청을 받았습니다', 'Lightpost Hosted 계정을 요청해 주셔서 감사합니다. 테스트 기간에는 모든 요청을 직접 승인하며, 승인되기 전에는 아무것도 사용할 수 없습니다. 승인되면 이 주소로 알려 드리겠습니다. 시간이 얼마나 걸릴지는 말씀드릴 수 없습니다.'], approved: ['Lightpost Hosted 계정이 승인되었습니다', 'Lightpost Hosted 계정이 승인되었습니다. 편집기를 열고 패스키로 로그인해 시작하세요:'] },
  'pt-BR': { received: ['Recebemos seu pedido do Lightpost Hosted', 'Obrigado por pedir uma conta do Lightpost Hosted. Cada pedido é aprovado manualmente enquanto testamos o serviço, e nada fica disponível até o seu ser aprovado. Escreveremos para este endereço quando for; não sabemos dizer quanto tempo vai levar.'], approved: ['Sua conta do Lightpost Hosted foi aprovada', 'Sua conta do Lightpost Hosted foi aprovada. Abra o editor e entre com sua passkey para começar:'] },
  'zh-Hans': { received: ['我们已收到你的 Lightpost Hosted 申请', '感谢你申请 Lightpost Hosted 账户。测试期间每个申请都由人工审批，批准之前无法使用任何功能。批准后我们会发邮件到这个地址，但无法说明需要多久。'], approved: ['你的 Lightpost Hosted 账户已获批准', '你的 Lightpost Hosted 账户已获批准。打开编辑器并用通行密钥登录即可开始:'] },
};

export const APPROVAL_LOCALES = Object.keys(TEXT);

/** @param {'confirm'|'received'|'approved'} kind */
export function approvalMail(kind, lang, { editorUrl = '', link = '' } = {}) {
  const code = TEXT[lang] ? lang : 'en';
  const [subject, body] = TEXT[code][kind] ?? TEXT.en[kind];
  const parts = [body];
  if (kind === 'confirm') parts.push(link, TEXT[code].confirmEnd ?? TEXT.en.confirmEnd);
  if (kind === 'approved') parts.push(editorUrl, supportNote(code));
  return { subject, text: parts.join('\n\n') };
}
