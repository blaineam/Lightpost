// Terms of service and acceptable use for Lightpost Hosted, as one page. English is the binding text; the other
// eight languages carry a short summary so a customer can see what they are agreeing to before they read on.
// Numbers that change (the price, the verification fee and its days) are never written here: the page points to
// the place that shows them before payment. Who runs the service, how to reach them and the copyright agent are
// filled in from configuration, and a line is left out when its setting is empty.

import { HEAD_BITS, MARK, PAGE_CSS } from './shell.js';

export const TERMS_VERSION = '2026-12-31';
export const TERMS_LOCALES = ['en', 'de', 'es', 'fr', 'it', 'ja', 'ko', 'pt-BR', 'zh-Hans'];

export const SUMMARY = {
  en: { title: 'In short', note: 'The English text below is the one that applies.', points: [
    'Lightpost Hosted stores and serves your website. The free editor, the Helper app and publishing to your own account are not covered here.',
    'Your content stays yours. You let us store it and show it to visitors, and you promise you have the right to use it.',
    'Not allowed: child sexual abuse material, pornography, hateful or threatening content, terrorism, gambling, illegal goods and services (including drugs), phishing and malware, and copied work. A person reads every report; nothing is scanned. Content can be taken down, and you can answer a notice.',
    'The price is shown before you pay. If a plan has a verification fee, it is taken off your first payment once you verify your identity, and is not refunded if you cancel or do not verify. You can cancel at any time; your site then stays up read-only for 30 days so you can export it.',
    'Each site has fair-use limits on storage and traffic, and you bring your own domain.',
    'Applying for an account is free and needs no identity check. We approve accounts by hand, and nothing is available until yours is approved. You verify your identity when you publish: a site cannot go live without it.'] },
  de: { title: 'Kurz gesagt', note: 'Maßgeblich ist der englische Text unten.', points: [
    'Lightpost Hosted speichert und liefert deine Website aus. Der kostenlose Editor, die Helper-App und das Veröffentlichen in deinem eigenen Konto gehören nicht dazu.',
    'Deine Inhalte bleiben deine. Du erlaubst uns, sie zu speichern und Besuchern zu zeigen, und versicherst, dass du dazu berechtigt bist.',
    'Nicht erlaubt: Darstellungen sexuellen Kindesmissbrauchs, Pornografie, hasserfüllte oder drohende Inhalte, Terrorismus, Glücksspiel, illegale Waren und Dienste (auch Drogen), Phishing und Schadsoftware sowie kopierte Werke. Eine Person liest jede Meldung; es wird nichts automatisch durchsucht. Inhalte können entfernt werden, und du kannst auf eine Mitteilung antworten.',
    'Der Preis wird vor der Zahlung angezeigt. Fällt eine Prüfgebühr an, wird sie bei der ersten Zahlung abgezogen, sobald du deine Identität bestätigt hast; sie wird nicht erstattet, wenn du kündigst oder nicht bestätigst. Du kannst jederzeit kündigen; deine Website bleibt danach 30 Tage schreibgeschützt online, damit du sie exportieren kannst.',
    'Für jede Website gelten angemessene Grenzen für Speicher und Datenverkehr, und du bringst deine eigene Domain mit.',
    'Ein Konto zu beantragen ist kostenlos und braucht keine Identitätsprüfung. Wir geben Konten von Hand frei, und bis dahin ist nichts verfügbar. Deine Identität bestätigst du beim Veröffentlichen: Ohne sie geht keine Website online.'] },
  es: { title: 'En resumen', note: 'Se aplica el texto en inglés de abajo.', points: [
    'Lightpost Hosted almacena y sirve tu sitio web. El editor gratuito, la app Helper y publicar en tu propia cuenta no están incluidos aquí.',
    'Tu contenido sigue siendo tuyo. Nos permites almacenarlo y mostrarlo a los visitantes, y aseguras que tienes derecho a usarlo.',
    'No se permite: material de abuso sexual infantil, pornografía, contenido de odio o amenazante, terrorismo, juegos de azar, bienes y servicios ilegales (incluidas las drogas), phishing y malware, ni obras copiadas. Una persona lee cada denuncia; no se analiza nada automáticamente. El contenido puede retirarse y puedes responder a un aviso.',
    'El precio se muestra antes de pagar. Si un plan tiene una tarifa de verificación, se descuenta de tu primer pago cuando verificas tu identidad, y no se reembolsa si cancelas o no verificas. Puedes cancelar en cualquier momento; tu sitio sigue en línea 30 días solo de lectura para que puedas exportarlo.',
    'Cada sitio tiene límites de uso justo de almacenamiento y tráfico, y tú aportas tu propio dominio.',
    'Solicitar una cuenta es gratis y no requiere verificar tu identidad. Aprobamos las cuentas a mano y no hay nada disponible hasta entonces. Verificas tu identidad al publicar: sin ello ningún sitio sale en línea.'] },
  fr: { title: 'En bref', note: 'Le texte anglais ci-dessous est celui qui s’applique.', points: [
    'Lightpost Hosted stocke et diffuse votre site web. L’éditeur gratuit, l’application Helper et la publication sur votre propre compte ne sont pas concernés ici.',
    'Votre contenu reste le vôtre. Vous nous autorisez à le stocker et à le montrer aux visiteurs, et vous garantissez en avoir le droit.',
    'Interdits : contenus d’abus sexuels sur mineurs, pornographie, contenus haineux ou menaçants, terrorisme, jeux d’argent, biens et services illégaux (y compris les drogues), hameçonnage et logiciels malveillants, œuvres copiées. Une personne lit chaque signalement ; rien n’est analysé automatiquement. Un contenu peut être retiré et vous pouvez répondre à un avis.',
    'Le prix est affiché avant le paiement. Si un abonnement comporte des frais de vérification, ils sont déduits de votre premier paiement une fois votre identité vérifiée, et ne sont pas remboursés si vous annulez ou ne vérifiez pas. Vous pouvez annuler à tout moment ; votre site reste alors en ligne en lecture seule pendant 30 jours pour que vous puissiez l’exporter.',
    'Chaque site a des limites d’usage raisonnable pour le stockage et le trafic, et vous apportez votre propre domaine.',
    'Demander un compte est gratuit et ne nécessite aucune vérification d’identité. Nous approuvons les comptes à la main, et rien n’est disponible avant. Vous vérifiez votre identité au moment de publier : sans cela, aucun site ne peut être mis en ligne.'] },
  it: { title: 'In breve', note: 'Vale il testo inglese qui sotto.', points: [
    'Lightpost Hosted archivia e pubblica il tuo sito web. L’editor gratuito, l’app Helper e la pubblicazione sul tuo account non sono inclusi qui.',
    'I tuoi contenuti restano tuoi. Ci permetti di archiviarli e mostrarli ai visitatori e garantisci di averne il diritto.',
    'Non è consentito: materiale di abuso sessuale su minori, pornografia, contenuti d’odio o minacciosi, terrorismo, gioco d’azzardo, beni e servizi illegali (comprese le droghe), phishing e malware, opere copiate. Una persona legge ogni segnalazione; nulla viene analizzato automaticamente. I contenuti possono essere rimossi e puoi rispondere a un avviso.',
    'Il prezzo è mostrato prima del pagamento. Se un piano prevede una tariffa di verifica, viene detratta dal primo pagamento quando verifichi la tua identità e non viene rimborsata se annulli o non verifichi. Puoi annullare in qualsiasi momento; il sito resta online in sola lettura per 30 giorni così puoi esportarlo.',
    'Ogni sito ha limiti di uso equo per spazio e traffico, e porti il tuo dominio.',
    'Richiedere un account è gratuito e non richiede la verifica dell’identità. Approviamo gli account a mano e fino ad allora non è disponibile nulla. Verifichi la tua identità quando pubblichi: senza di essa nessun sito va online.'] },
  ja: { title: '要点', note: '下の英語の本文が適用されます。', points: [
    'Lightpost Hosted はあなたのウェブサイトを保管して配信します。無料のエディタ、Helper アプリ、ご自身のアカウントへの公開はここには含まれません。',
    'コンテンツの権利はあなたのものです。保管して訪問者に表示することを許可いただき、その権利があることを保証していただきます。',
    '禁止事項：児童性的虐待コンテンツ、ポルノ、憎悪や脅迫の内容、テロ、賭博、違法な物品・サービス（薬物を含む）、フィッシングとマルウェア、他者の作品の無断複製。通報はすべて人が読み、自動的な内容検査は行いません。コンテンツは削除されることがあり、通知に対して異議を申し立てられます。',
    '料金は支払い前に表示されます。確認手数料があるプランでは、本人確認が完了すると最初のお支払いから差し引かれ、解約または未確認の場合は返金されません。いつでも解約でき、その後 30 日間はサイトが閲覧専用で公開されるため、書き出しができます。',
    '各サイトにはストレージとトラフィックの公正利用の上限があり、ドメインはご自身でご用意いただきます。',
    'アカウントの申請は無料で、本人確認は不要です。アカウントは手作業で承認しており、承認されるまで何もご利用いただけません。本人確認は公開するときに行い、それがなければサイトを公開できません。'] },
  ko: { title: '요약', note: '아래 영어 본문이 적용됩니다.', points: [
    'Lightpost Hosted는 웹사이트를 저장하고 제공합니다. 무료 편집기, Helper 앱, 본인 계정으로의 게시는 여기에 포함되지 않습니다.',
    '콘텐츠의 권리는 귀하에게 있습니다. 귀하는 저희가 이를 저장하고 방문자에게 보여 주는 것을 허용하며, 그럴 권리가 있음을 보증합니다.',
    '금지: 아동 성착취물, 음란물, 혐오 또는 위협 콘텐츠, 테러, 도박, 불법 상품과 서비스(마약 포함), 피싱과 악성코드, 무단 복제물. 모든 신고는 사람이 읽으며 자동으로 검사하지 않습니다. 콘텐츠는 삭제될 수 있고 통지에 이의를 제기할 수 있습니다.',
    '가격은 결제 전에 표시됩니다. 요금제에 확인 수수료가 있으면 본인 확인을 마친 뒤 첫 결제에서 차감되며, 취소하거나 확인하지 않으면 환불되지 않습니다. 언제든 취소할 수 있고, 그 후 30일 동안 사이트가 읽기 전용으로 유지되어 내보낼 수 있습니다.',
    '각 사이트에는 저장 공간과 트래픽의 공정 사용 한도가 있으며, 도메인은 직접 준비하셔야 합니다.',
    '계정 신청은 무료이며 신원 확인이 필요 없습니다. 계정은 직접 승인하며, 승인되기 전에는 아무것도 사용할 수 없습니다. 신원 확인은 게시할 때 하며, 확인 없이는 사이트를 공개할 수 없습니다.'] },
  'pt-BR': { title: 'Em resumo', note: 'O texto em inglês abaixo é o que vale.', points: [
    'O Lightpost Hosted armazena e publica o seu site. O editor gratuito, o app Helper e a publicação na sua própria conta não estão incluídos aqui.',
    'Seu conteúdo continua sendo seu. Você nos permite armazená-lo e mostrá-lo aos visitantes e garante que tem o direito de usá-lo.',
    'Não é permitido: material de abuso sexual infantil, pornografia, conteúdo de ódio ou ameaçador, terrorismo, jogos de azar, bens e serviços ilegais (incluindo drogas), phishing e malware, e obras copiadas. Uma pessoa lê cada denúncia; nada é analisado automaticamente. O conteúdo pode ser removido e você pode responder a um aviso.',
    'O preço é mostrado antes de pagar. Se um plano tiver taxa de verificação, ela é descontada do primeiro pagamento quando você verifica sua identidade e não é reembolsada se você cancelar ou não verificar. Você pode cancelar a qualquer momento; seu site fica no ar somente para leitura por 30 dias para você exportá-lo.',
    'Cada site tem limites de uso justo de armazenamento e tráfego, e você traz seu próprio domínio.',
    'Pedir uma conta é grátis e não exige verificação de identidade. Aprovamos as contas manualmente e nada fica disponível até lá. Você verifica sua identidade ao publicar: sem isso, nenhum site entra no ar.'] },
  'zh-Hans': { title: '要点', note: '以下英文正文为准。', points: [
    'Lightpost Hosted 为您存储并提供网站服务。免费编辑器、Helper 应用以及发布到您自己的账户不在此范围内。',
    '内容归您所有。您允许我们存储并向访问者展示，并保证您有权使用这些内容。',
    '禁止：儿童性虐待内容、色情、仇恨或威胁内容、恐怖主义、赌博、非法商品和服务（包括毒品）、网络钓鱼和恶意软件，以及抄袭他人作品。每一份举报都由人工阅读，不会自动扫描内容。内容可能被移除，您可以对通知作出回应。',
    '价格在付款前显示。若套餐有验证费，完成身份验证后将从首次付款中扣除；如果您取消或未验证，则不予退还。您可随时取消，之后网站会以只读方式保留 30 天，供您导出。',
    '每个网站对存储和流量有合理使用上限，域名需由您自备。',
    '申请账户免费，无需身份验证。账户由我们人工审批，批准前无法使用任何功能。身份验证在发布时进行，未通过验证的站点无法上线。'] },
};

/** The full English text: sections of paragraphs and lists, with the id each can be linked by. */
export const SECTIONS = [
  { id: 'scope', heading: 'What this covers', body: [
    'These terms are for Lightpost Hosted: we store your website and serve it to visitors. They do not cover the free editor, the Helper app or publishing to your own GitHub, Cloudflare or S3 account; those are open-source software under their own licence and cost nothing.',
    'By paying for Lightpost Hosted you agree to these terms, and to the acceptable-use rules below.'] },
  { id: 'account', heading: 'Your account', body: [
    'You sign in with a passkey, and you are given a recovery code. Keep both safe: we cannot get into your account for you. You are responsible for what happens under your account.',
    'You must be old enough to enter a binding contract where you live.',
    'Applying for an account is free and needs no identity check. We approve accounts by hand, and nothing is available until yours is approved. We may refuse or withdraw an account. You verify your identity when you publish: a site cannot go live until the account is approved and its owner has been verified.'] },
  { id: 'content', heading: 'Your site and your content', body: [
    'What you publish is yours. You allow us to store it, copy it as needed to run and back up the service, and show it to the people who visit your site. You promise you have the right to publish it, including the words, photos, video and anything you embed.',
    'We do not scan your content. A person looks at a page only when it is reported or when we have to keep the service working.'] },
  { id: 'acceptable-use', heading: 'Acceptable use', body: [
    'You may not use Lightpost Hosted for:',
    { list: [
      'anything that sexually exploits children (this is reported to the authorities as the law requires);',
      'pornography or other sexually explicit content;',
      'hateful, abusive, harassing or threatening content, or content that promotes terrorism or violence;',
      'gambling;',
      'illegal goods or services, including drugs, and anything else that is against the law where you or your visitors are;',
      'phishing, malware, scams, impersonating another person or organisation, or tricking visitors in any other way;',
      'copying other people’s work without the right to do so;',
      'spam, or anything that attacks or overloads other systems;',
      'getting around the limits, the sign-in, the identity check or a takedown.'] }] },
  { id: 'reports', heading: 'Reports, takedowns and your reply', body: [
    'Anyone can report a page without an account. A person reads every report, and reports about children’s safety are read first. Nothing is removed automatically.',
    'If a report is right we take down one file or the whole site. A file taken down stays down even if you upload it again. Visitors see that the page was removed after a report. We tell you what was taken down and why, in the editor and, if you gave us an address, by email.',
    'You can answer a takedown with a counter-notice or an appeal. A person decides, and a file that should not have been removed is restored. Every decision is written to a tamper-evident record.',
    'We may suspend or end the account of someone who repeatedly breaks these rules, and may do so straight away for the most serious cases.'] },
  { id: 'limits', heading: 'Fair-use limits', body: [
    'Each site includes storage, a number of files and monthly traffic set out in the editor, where you can see how much you have used. We never charge for going over and we never delete anything because of it: new uploads are refused when storage is full, and a site that has served its whole month’s traffic pauses until the month turns. You can ask us for more.'] },
  { id: 'domains', heading: 'Your domain', body: [
    'Lightpost Hosted does not include a domain. You use your own, and you prove you control it by adding a DNS record we give you. We check again about once a day, and a domain whose proof has gone for three checks in a row is released from your site, with a warning first.'] },
  { id: 'payment', heading: 'Plans and payment', body: [
    'The price, the billing period and any one-off verification fee are shown to you in the editor before you pay, and again by our payment provider. Plans renew until you cancel. Payments, cards and receipts are handled by Stripe; we never see your card number.',
    'If a plan starts with a verification fee, you pay that fee now, your plan starts when you have verified your identity within the number of days shown, and the fee is taken off your first payment. If you cancel or do not verify in time, the plan does not start and the fee is not refunded.',
    'Your site cannot go live until your identity is verified. The check is run by Stripe, and we are told only whether it passed.',
    'You can cancel at any time from the billing page in the editor. Your site then stays online read-only for 30 days, during which you can export everything, and is removed after that.'] },
  { id: 'privacy', heading: 'What we keep', body: [
    'Only what running the service needs: your passkey’s public key, the email address you gave when you asked for an account, your sites and their files, whether your plan is active and your identity verified, and the optional address for notices. For visitors we count bytes served, never who they are.',
    'If you report a page, we keep what you wrote and, only if you gave it, your email address, so that we can answer you. For a copyright report the site’s owner is shown that address, because they need it to reply. For any other report the owner is not told who sent it.'] },
  { id: 'service', heading: 'The service and our responsibility', body: [
    'We work to keep Lightpost Hosted running and your sites safe, but we cannot promise it will never be interrupted or lose data, so keep your own copy: your project also lives in your editor, and you can export it whenever you like.',
    'The service is provided as it is. As far as the law allows, we are not responsible for indirect or lost-profit losses, and our responsibility for any claim is limited to what you paid us for Lightpost Hosted in the twelve months before it. Nothing here limits what the law does not let us limit.'] },
  { id: 'changes', heading: 'Changes and ending', body: [
    'We may change these terms or the service. For a change that matters, we tell you in the editor (and by email when you gave us an address) before it applies; if you keep using the service afterwards you accept it, and you may cancel instead.',
    'You can stop at any time. We may end the service to you if you break these terms, giving notice when we can.'] },
];

const pick = (lang) => {
  const tag = String(lang ?? '');
  if (SUMMARY[tag]) return tag;
  const lower = tag.toLowerCase();
  if (lower.startsWith('pt')) return 'pt-BR';
  if (lower.startsWith('zh')) return 'zh-Hans';
  const base = lower.split(/[-_]/)[0];
  return SUMMARY[base] ? base : 'en';
};

const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** The language to use: ?lang=, then the first language the browser asks for. */
export function termsLanguage(queryLang, acceptLanguage) {
  const asked = queryLang || String(acceptLanguage ?? '').split(',')[0].split(';')[0].trim();
  return pick(asked);
}

/** The whole page. `contact`, `operator` and `copyrightAgent` are optional text from configuration. */
export function termsPage(lang, { operator = '', contact = '', copyrightAgent = '', copyrightAddress = '', reportUrl = '/report' } = {}) {
  const key = pick(lang);
  const summary = SUMMARY[key];
  const block = (item) => (typeof item === 'string' ? `<p>${escape(item)}</p>` : `<ul>${item.list.map((li) => `<li>${escape(li)}</li>`).join('')}</ul>`);
  // Only the report line carries a link; everything that comes from configuration is escaped.
  const contactLines = [
    operator && `<p>${escape(`Lightpost Hosted is run by ${operator}.`)}</p>`,
    `<p>To report a page, use <a href="${escape(reportUrl)}">the report form</a>.</p>`,
    contact && `<p>${escape(`Questions about these terms or your account: ${contact}.`)}</p>`,
    copyrightAgent && `<p>${escape(`Copyright notices go to our designated agent: ${copyrightAgent}.`)}</p>`,
    copyrightAgent && copyrightAddress && `<p>${escape(`Postal address for copyright notices: ${copyrightAddress}.`)}</p>`,
  ].filter(Boolean);
  return `<!doctype html><html lang="${escape(key)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${HEAD_BITS}<title>Lightpost Hosted: terms of service and acceptable use</title><style>${PAGE_CSS}</style></head>
<body><a class="skip" href="#main">Skip to content</a><header class="top"><div class="wrap"><a class="brand" href="/">${MARK}Lightpost <span style="font-weight:500;color:var(--faint)">Hosted</span></a></div></header>
<div class="wrap"><div class="prose"><h1>Lightpost Hosted: terms of service and acceptable use</h1>
<p><small>Version ${TERMS_VERSION}</small></p>
<aside lang="${escape(key)}"><h2>${escape(summary.title)}</h2><ul>${summary.points.map((p) => `<li>${escape(p)}</li>`).join('')}</ul><p><small>${escape(summary.note)}</small></p></aside>
<nav class="toc" lang="en" aria-label="Sections">${SECTIONS.map((s) => `<a href="#${s.id}">${escape(s.heading)}</a>`).join('')}</nav>
<main id="main" lang="en">${SECTIONS.map((s) => `<section id="${s.id}"><h2>${escape(s.heading)}</h2>${s.body.map(block).join('')}</section>`).join('\n')}
<section id="contact"><h2>Who we are and how to reach us</h2>${contactLines.join('')}</section></main></div></div></body></html>`;
}
