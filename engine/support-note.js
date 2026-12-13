// The note every paid surface shows: paid features are optional. Nine languages.
// Wording follows the portfolio's paywall note (one person, 24+ apps, spare time).

export const SUPPORT_NOTE = {
  en: 'Paid features are completely optional. Lightpost is one of more than 24 apps maintained by one person in their spare time, and they don’t earn enough to live on. Your support funds new features and the fixes each new device and software update requires. If you find Lightpost useful, it is appreciated, and the free version stays free either way.',
  de: 'Bezahlfunktionen sind völlig freiwillig. Lightpost ist eine von über 24 Apps, die eine einzelne Person in ihrer Freizeit pflegt, und sie verdient damit nicht genug zum Leben. Deine Unterstützung finanziert neue Funktionen und die Korrekturen, die jedes neue Gerät und jedes Software-Update erfordert. Wenn dir Lightpost nützt, freut sich das sehr, und die kostenlose Version bleibt in jedem Fall kostenlos.',
  es: 'Las funciones de pago son totalmente opcionales. Lightpost es una de más de 24 apps que mantiene una sola persona en su tiempo libre, y no gana lo suficiente para vivir. Tu apoyo financia nuevas funciones y las correcciones que exige cada dispositivo y cada actualización de software. Si Lightpost te resulta útil, se agradece, y la versión gratuita sigue siendo gratuita de todos modos.',
  fr: 'Les fonctions payantes sont entièrement facultatives. Lightpost est l’une des plus de 24 apps entretenues par une seule personne sur son temps libre, qui ne gagne pas de quoi vivre. Votre soutien finance de nouvelles fonctions et les correctifs que chaque nouvel appareil et chaque mise à jour logicielle exigent. Si Lightpost vous est utile, c’est apprécié, et la version gratuite reste gratuite dans tous les cas.',
  it: 'Le funzioni a pagamento sono del tutto facoltative. Lightpost è una delle oltre 24 app mantenute da una sola persona nel tempo libero, che non guadagna abbastanza per vivere. Il tuo sostegno finanzia nuove funzioni e le correzioni richieste da ogni nuovo dispositivo e aggiornamento software. Se Lightpost ti è utile, è apprezzato, e la versione gratuita resta gratuita in ogni caso.',
  ja: '有料機能はまったく任意です。Lightpost は、1 人が余暇に保守している 24 以上のアプリのひとつで、生活できるだけの収入にはなっていません。いただいた支援は、新機能と、新しいデバイスやソフトウェアのアップデートごとに必要となる修正に使われます。Lightpost がお役に立てたなら、応援をありがたく受け取ります。無料版はどちらの場合も無料のままです。',
  ko: '유료 기능은 전적으로 선택 사항입니다. Lightpost는 한 사람이 여가 시간에 관리하는 24개 이상의 앱 중 하나이며, 생계를 꾸릴 만큼의 수입은 되지 않습니다. 여러분의 후원은 새로운 기능과, 새 기기와 소프트웨어 업데이트마다 필요한 수정에 쓰입니다. Lightpost가 도움이 되셨다면 감사히 받겠습니다. 무료 버전은 어느 쪽이든 계속 무료입니다.',
  'pt-BR': 'Os recursos pagos são totalmente opcionais. O Lightpost é um de mais de 24 apps mantidos por uma única pessoa no tempo livre, que não ganha o suficiente para viver. Seu apoio financia novos recursos e as correções que cada novo dispositivo e atualização de software exigem. Se o Lightpost for útil para você, agradecemos, e a versão gratuita continua gratuita de qualquer forma.',
  'zh-Hans': '付费功能完全是可选的。Lightpost 是由一个人在业余时间维护的 24 多款应用之一，收入不足以维持生活。你的支持将用于开发新功能，以及每一款新设备和每一次软件更新所需的修复。如果 Lightpost 对你有帮助，我们十分感谢；无论如何，免费版都会一直免费。',
};

export const SUPPORT_LOCALES = Object.keys(SUPPORT_NOTE);

/** The note in a language, matching a full tag such as `de-AT` or `zh-Hans-CN`; English when unknown. */
export function supportNote(lang) {
  const tag = String(lang ?? '');
  if (SUPPORT_NOTE[tag]) return SUPPORT_NOTE[tag];
  const lower = tag.toLowerCase();
  if (lower.startsWith('pt')) return SUPPORT_NOTE['pt-BR'];
  if (lower.startsWith('zh')) return SUPPORT_NOTE['zh-Hans'];
  return SUPPORT_NOTE[lower.split(/[-_]/)[0]] ?? SUPPORT_NOTE.en;
}
