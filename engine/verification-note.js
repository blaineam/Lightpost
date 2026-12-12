// The plain-words disclosure for the verification fee and trial, shown wherever the fee is: the
// checkout page, the sign-up screen and the pricing and terms copy. One wording, nine languages, with
// the amount and the number of days filled in from configuration (never typed into copy by hand).
// Native-speaker review of the eight non-English versions is still wanted.

export const VERIFICATION_NOTE = {
  en: 'Today you pay a one-time {fee} verification fee, and your card is kept on file. The plan does not start yet. Verify your identity within {days} days and the plan starts, with the {fee} taken off your first payment. If you cancel, or don’t verify in time, the plan never starts and the {fee} is not refunded. You can cancel any time.',
  de: 'Heute zahlen Sie einmalig {fee} Prüfgebühr; Ihre Karte wird hinterlegt. Der Tarif beginnt noch nicht. Bestätigen Sie innerhalb von {days} Tagen Ihre Identität, dann beginnt der Tarif und die {fee} werden von Ihrer ersten Zahlung abgezogen. Wenn Sie kündigen oder nicht rechtzeitig bestätigen, beginnt der Tarif nie und die {fee} werden nicht erstattet. Sie können jederzeit kündigen.',
  es: 'Hoy pagas una tarifa única de verificación de {fee} y tu tarjeta queda guardada. El plan aún no empieza. Verifica tu identidad en un plazo de {days} días y el plan empieza, descontando los {fee} de tu primer pago. Si cancelas o no verificas a tiempo, el plan nunca empieza y los {fee} no se reembolsan. Puedes cancelar en cualquier momento.',
  fr: 'Aujourd’hui, vous payez des frais de vérification uniques de {fee} et votre carte est enregistrée. L’abonnement ne démarre pas encore. Vérifiez votre identité sous {days} jours : l’abonnement démarre et les {fee} sont déduits de votre premier paiement. Si vous annulez ou ne vérifiez pas à temps, l’abonnement ne démarre jamais et les {fee} ne sont pas remboursés. Vous pouvez annuler à tout moment.',
  it: 'Oggi paghi una tariffa di verifica una tantum di {fee} e la tua carta viene salvata. Il piano non inizia ancora. Verifica la tua identità entro {days} giorni: il piano inizia e i {fee} vengono detratti dal primo pagamento. Se annulli o non verifichi in tempo, il piano non inizia mai e i {fee} non vengono rimborsati. Puoi annullare in qualsiasi momento.',
  ja: '本日、1 回限りの確認手数料 {fee} をお支払いいただき、カードを登録します。プランはまだ始まりません。{days} 日以内に本人確認を完了するとプランが始まり、{fee} は最初のお支払いから差し引かれます。キャンセルした場合、または期限内に確認が完了しなかった場合、プランは開始されず、{fee} は返金されません。いつでもキャンセルできます。',
  ko: '오늘 일회성 확인 수수료 {fee}를 결제하고 카드가 등록됩니다. 요금제는 아직 시작되지 않습니다. {days}일 이내에 본인 확인을 마치면 요금제가 시작되며 {fee}는 첫 결제 금액에서 차감됩니다. 취소하거나 기한 내에 확인하지 않으면 요금제는 시작되지 않으며 {fee}는 환불되지 않습니다. 언제든지 취소할 수 있습니다.',
  'pt-BR': 'Hoje você paga uma taxa única de verificação de {fee} e seu cartão fica salvo. O plano ainda não começa. Confirme sua identidade em até {days} dias e o plano começa, com {fee} descontados do primeiro pagamento. Se você cancelar ou não confirmar a tempo, o plano nunca começa e os {fee} não são reembolsados. Você pode cancelar a qualquer momento.',
  'zh-Hans': '今天您需一次性支付 {fee} 验证费，并保存您的银行卡。套餐尚未开始。请在 {days} 天内完成身份验证，套餐随即开始，{fee} 将从首次付款中扣除。如果您取消或未按时验证，套餐不会开始，{fee} 不予退还。您可以随时取消。',
};

const pick = (lang) => {
  const tag = String(lang ?? '');
  if (VERIFICATION_NOTE[tag]) return tag;
  const lower = tag.toLowerCase();
  if (lower.startsWith('pt')) return 'pt-BR';
  if (lower.startsWith('zh')) return 'zh-Hans';
  const base = lower.split(/[-_]/)[0];
  return VERIFICATION_NOTE[base] ? base : 'en';
};

/** The note in a language with the fee (in cents, written in the currency's own style) and days filled in. */
export function verificationNote(lang, { cents, currency = 'USD', days }) {
  const key = pick(lang);
  const fee = new Intl.NumberFormat(key === 'pt-BR' ? 'pt-BR' : key === 'zh-Hans' ? 'zh-Hans' : key, { style: 'currency', currency }).format(cents / 100);
  return VERIFICATION_NOTE[key].replaceAll('{fee}', fee).replaceAll('{days}', String(days));
}
