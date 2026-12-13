// The plain sentence every hosted paywall and price page shows beside the price: the plan does not include a domain.
// Nine languages. Native-speaker review of the eight non-English versions is still wanted.

import { supportNote } from './support-note.js';

export const DOMAIN_NOTE = {
  en: 'The plan price does not include a domain. Bring your own, or buy one through Lightpost: a domain is a separate yearly purchase, and its price is shown before you pay.',
  de: 'Der Planpreis enthält keine Domain. Bring deine eigene mit oder kaufe eine über Lightpost: Eine Domain ist ein separater Jahreskauf, und ihr Preis wird vor der Zahlung angezeigt.',
  es: 'El precio del plan no incluye un dominio. Trae el tuyo o compra uno con Lightpost: un dominio es una compra anual aparte y su precio se muestra antes de pagar.',
  fr: 'Le prix de l’offre n’inclut pas de nom de domaine. Apportez le vôtre ou achetez-en un via Lightpost : un domaine est un achat annuel distinct, et son prix est affiché avant le paiement.',
  it: 'Il prezzo del piano non include un dominio. Usa il tuo o acquistane uno tramite Lightpost: il dominio è un acquisto annuale a parte e il suo prezzo è mostrato prima del pagamento.',
  ja: 'プランの料金にドメインは含まれません。お持ちのドメインを使うか、Lightpost 経由で購入できます。ドメインは年ごとの別購入で、お支払い前に金額が表示されます。',
  ko: '요금제 가격에는 도메인이 포함되어 있지 않습니다. 가지고 계신 도메인을 사용하거나 Lightpost를 통해 구매할 수 있습니다. 도메인은 연 단위로 따로 구매하며, 결제 전에 가격이 표시됩니다.',
  'pt-BR': 'O preço do plano não inclui um domínio. Use o seu ou compre um pelo Lightpost: o domínio é uma compra anual separada, e o preço aparece antes de você pagar.',
  'zh-Hans': '套餐价格不含域名。您可以使用自己的域名，也可以通过 Lightpost 购买：域名按年单独购买，付款前会显示价格。',
};

export const DOMAIN_LOCALES = Object.keys(DOMAIN_NOTE);

/** The note in the closest language, English when there is none; the same tag rules as the support note. */
export function domainNote(lang) {
  const tag = String(lang ?? '');
  if (DOMAIN_NOTE[tag]) return DOMAIN_NOTE[tag];
  const lower = tag.toLowerCase();
  if (lower.startsWith('pt')) return DOMAIN_NOTE['pt-BR'];
  if (lower.startsWith('zh')) return DOMAIN_NOTE['zh-Hans'];
  return DOMAIN_NOTE[lower.split(/[-_]/)[0]] ?? DOMAIN_NOTE.en;
}

/** Everything a paywall states beside the price, in one language. */
export const paywallNotes = (lang) => ({ domain: domainNote(lang), support: supportNote(lang) });
