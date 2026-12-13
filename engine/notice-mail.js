// The few emails Lightpost Hosted can send: confirm an address, a takedown, a restore, a domain warning and a
// domain release. Nine languages. They say what happened and where to look, never the report's contents or who
// made it. Native-speaker review of the eight non-English versions is still wanted.
//
// Placeholders: {site} the site's name or id, {scope} "the whole site" or a file, {host} a domain, {link} an address.

const FOOTER = {
  en: 'You get this because you added this address for notices in the Lightpost editor. To stop, remove the address there. We never use it for anything else.',
  de: 'Du bekommst diese Nachricht, weil du diese Adresse im Lightpost-Editor für Hinweise angegeben hast. Zum Beenden entferne die Adresse dort. Wir nutzen sie für nichts anderes.',
  es: 'Recibes esto porque añadiste esta dirección para avisos en el editor de Lightpost. Para dejar de recibirlo, quita la dirección allí. No la usamos para nada más.',
  fr: 'Vous recevez ce message parce que vous avez ajouté cette adresse pour les avis dans l’éditeur Lightpost. Pour l’arrêter, supprimez l’adresse à cet endroit. Nous ne l’utilisons pour rien d’autre.',
  it: 'Ricevi questo messaggio perché hai aggiunto questo indirizzo per gli avvisi nell’editor di Lightpost. Per smettere, rimuovi l’indirizzo lì. Non lo usiamo per altro.',
  ja: 'このメールは、Lightpost のエディタでお知らせ用にこのアドレスを登録されたため送信されています。停止するには、エディタでアドレスを削除してください。他の目的には使用しません。',
  ko: '이 메일은 Lightpost 편집기에서 알림용으로 이 주소를 추가하셨기 때문에 발송되었습니다. 중단하려면 편집기에서 주소를 삭제하세요. 다른 용도로는 사용하지 않습니다.',
  'pt-BR': 'Você recebe isto porque adicionou este endereço para avisos no editor do Lightpost. Para parar, remova o endereço lá. Não o usamos para mais nada.',
  'zh-Hans': '您收到此邮件，是因为您在 Lightpost 编辑器中添加了此地址用于接收通知。如需停止，请在编辑器中删除该地址。我们不会将其用于其他任何用途。',
};

export const NOTICE_MAIL = {
  confirm: {
    en: ['Confirm your Lightpost notice address', 'Open this link to confirm that Lightpost may send you notices about your sites:\n\n{link}\n\nIf you did not ask for this, ignore it and nothing will be sent.'],
    de: ['Bestätige deine Lightpost-Benachrichtigungsadresse', 'Öffne diesen Link, um zu bestätigen, dass Lightpost dir Hinweise zu deinen Websites senden darf:\n\n{link}\n\nWenn du das nicht angefordert hast, ignoriere diese Nachricht; es wird nichts gesendet.'],
    es: ['Confirma tu dirección de avisos de Lightpost', 'Abre este enlace para confirmar que Lightpost puede enviarte avisos sobre tus sitios:\n\n{link}\n\nSi no lo pediste, ignóralo y no se enviará nada.'],
    fr: ['Confirmez votre adresse d’avis Lightpost', 'Ouvrez ce lien pour confirmer que Lightpost peut vous envoyer des avis concernant vos sites :\n\n{link}\n\nSi vous n’en êtes pas à l’origine, ignorez ce message : rien ne sera envoyé.'],
    it: ['Conferma il tuo indirizzo per gli avvisi di Lightpost', 'Apri questo link per confermare che Lightpost può inviarti avvisi sui tuoi siti:\n\n{link}\n\nSe non l’hai richiesto, ignora il messaggio e non verrà inviato nulla.'],
    ja: ['Lightpost のお知らせ用アドレスの確認', '次のリンクを開いて、Lightpost からサイトに関するお知らせを送ることに同意してください：\n\n{link}\n\n心当たりがない場合は、このメールを無視してください。何も送信されません。'],
    ko: ['Lightpost 알림 주소 확인', '다음 링크를 열어 Lightpost가 사이트에 관한 알림을 보내도 되는지 확인해 주세요:\n\n{link}\n\n요청하신 적이 없다면 무시하세요. 아무것도 발송되지 않습니다.'],
    'pt-BR': ['Confirme seu endereço de avisos do Lightpost', 'Abra este link para confirmar que o Lightpost pode enviar avisos sobre seus sites:\n\n{link}\n\nSe você não pediu isso, ignore e nada será enviado.'],
    'zh-Hans': ['确认您的 Lightpost 通知地址', '请打开此链接，确认 Lightpost 可以向您发送有关您网站的通知：\n\n{link}\n\n如果这不是您的操作，请忽略此邮件，不会发送任何内容。'],
  },
  takedown: {
    en: ['A notice about your Lightpost site', 'Part of your site {site} was taken down after a report: {scope}.\n\nSign in to the Lightpost editor to see why and how to respond: {editor}'],
    de: ['Ein Hinweis zu deiner Lightpost-Website', 'Ein Teil deiner Website {site} wurde nach einer Meldung entfernt: {scope}.\n\nMelde dich im Lightpost-Editor an, um den Grund zu sehen und zu erfahren, wie du reagieren kannst: {editor}'],
    es: ['Un aviso sobre tu sitio de Lightpost', 'Una parte de tu sitio {site} se retiró tras una denuncia: {scope}.\n\nInicia sesión en el editor de Lightpost para ver el motivo y cómo responder: {editor}'],
    fr: ['Un avis concernant votre site Lightpost', 'Une partie de votre site {site} a été retirée à la suite d’un signalement : {scope}.\n\nConnectez-vous à l’éditeur Lightpost pour voir pourquoi et comment répondre : {editor}'],
    it: ['Un avviso sul tuo sito Lightpost', 'Una parte del tuo sito {site} è stata rimossa dopo una segnalazione: {scope}.\n\nAccedi all’editor di Lightpost per vedere il motivo e come rispondere: {editor}'],
    ja: ['Lightpost のサイトに関するお知らせ', 'サイト {site} の一部が、報告を受けて削除されました：{scope}。\n\n理由と対応方法は、Lightpost エディタにサインインして確認してください：{editor}'],
    ko: ['Lightpost 사이트에 관한 알림', '신고에 따라 사이트 {site}의 일부가 삭제되었습니다: {scope}.\n\n이유와 대응 방법은 Lightpost 편집기에 로그인해 확인하세요: {editor}'],
    'pt-BR': ['Um aviso sobre seu site no Lightpost', 'Uma parte do seu site {site} foi removida após uma denúncia: {scope}.\n\nEntre no editor do Lightpost para ver o motivo e como responder: {editor}'],
    'zh-Hans': ['关于您的 Lightpost 网站的通知', '您的网站 {site} 的一部分在收到举报后被下架：{scope}。\n\n请登录 Lightpost 编辑器查看原因以及如何回应：{editor}'],
  },
  restored: {
    en: ['Your Lightpost site is back', 'What was taken down on your site {site} has been restored: {scope}.\n\nDetails are in the Lightpost editor: {editor}'],
    de: ['Deine Lightpost-Website ist wieder da', 'Was auf deiner Website {site} entfernt wurde, ist wiederhergestellt: {scope}.\n\nEinzelheiten findest du im Lightpost-Editor: {editor}'],
    es: ['Tu sitio de Lightpost ha vuelto', 'Lo que se retiró de tu sitio {site} se ha restaurado: {scope}.\n\nLos detalles están en el editor de Lightpost: {editor}'],
    fr: ['Votre site Lightpost est de retour', 'Ce qui avait été retiré de votre site {site} a été rétabli : {scope}.\n\nLes détails sont dans l’éditeur Lightpost : {editor}'],
    it: ['Il tuo sito Lightpost è tornato', 'Ciò che era stato rimosso dal tuo sito {site} è stato ripristinato: {scope}.\n\nI dettagli sono nell’editor di Lightpost: {editor}'],
    ja: ['Lightpost のサイトが復旧しました', 'サイト {site} で削除されていた内容が復元されました：{scope}。\n\n詳細は Lightpost エディタで確認できます：{editor}'],
    ko: ['Lightpost 사이트가 복구되었습니다', '사이트 {site}에서 삭제되었던 항목이 복원되었습니다: {scope}.\n\n자세한 내용은 Lightpost 편집기에서 확인하세요: {editor}'],
    'pt-BR': ['Seu site no Lightpost voltou', 'O que foi removido do seu site {site} foi restaurado: {scope}.\n\nOs detalhes estão no editor do Lightpost: {editor}'],
    'zh-Hans': ['您的 Lightpost 网站已恢复', '您的网站 {site} 上被下架的内容已恢复：{scope}。\n\n详情请见 Lightpost 编辑器：{editor}'],
  },
  domain_warning: {
    en: ['Your domain {host} needs attention', 'Lightpost could not find the verification record for {host} at its last check. Put the record back in your domain’s DNS settings, or the domain will be released from your site in a few days.\n\nThe record is shown in the Lightpost editor: {editor}'],
    de: ['Deine Domain {host} braucht Aufmerksamkeit', 'Lightpost konnte bei der letzten Prüfung den Bestätigungseintrag für {host} nicht finden. Setze den Eintrag in den DNS-Einstellungen deiner Domain wieder, sonst wird die Domain in wenigen Tagen von deiner Website gelöst.\n\nDen Eintrag findest du im Lightpost-Editor: {editor}'],
    es: ['Tu dominio {host} necesita atención', 'Lightpost no encontró el registro de verificación de {host} en su última comprobación. Vuelve a poner el registro en la configuración DNS de tu dominio o, en unos días, el dominio se desvinculará de tu sitio.\n\nEl registro aparece en el editor de Lightpost: {editor}'],
    fr: ['Votre domaine {host} demande votre attention', 'Lightpost n’a pas trouvé l’enregistrement de vérification de {host} lors de son dernier contrôle. Remettez l’enregistrement dans les paramètres DNS de votre domaine, sinon le domaine sera détaché de votre site dans quelques jours.\n\nL’enregistrement est indiqué dans l’éditeur Lightpost : {editor}'],
    it: ['Il tuo dominio {host} richiede attenzione', 'Lightpost non ha trovato il record di verifica per {host} nell’ultimo controllo. Rimetti il record nelle impostazioni DNS del tuo dominio, altrimenti tra pochi giorni il dominio verrà scollegato dal tuo sito.\n\nIl record è mostrato nell’editor di Lightpost: {editor}'],
    ja: ['ドメイン {host} の確認が必要です', '前回の確認で、{host} の認証用レコードが見つかりませんでした。ドメインの DNS 設定にレコードを戻さないと、数日後にこのドメインはサイトから外されます。\n\nレコードは Lightpost エディタに表示されています：{editor}'],
    ko: ['도메인 {host} 확인이 필요합니다', '마지막 확인에서 {host}의 인증 레코드를 찾지 못했습니다. 도메인의 DNS 설정에 레코드를 다시 추가하지 않으면 며칠 후 이 도메인이 사이트에서 해제됩니다.\n\n레코드는 Lightpost 편집기에 표시되어 있습니다: {editor}'],
    'pt-BR': ['Seu domínio {host} precisa de atenção', 'O Lightpost não encontrou o registro de verificação de {host} na última checagem. Coloque o registro de volta nas configurações de DNS do seu domínio ou, em alguns dias, o domínio será desvinculado do seu site.\n\nO registro aparece no editor do Lightpost: {editor}'],
    'zh-Hans': ['您的域名 {host} 需要处理', 'Lightpost 在上次检查时没有找到 {host} 的验证记录。请把记录重新添加到域名的 DNS 设置中，否则几天后该域名将从您的网站解除。\n\n记录显示在 Lightpost 编辑器中：{editor}'],
  },
  domain_released: {
    en: ['Your domain {host} was released', 'The verification record for {host} stayed missing for three days, so the domain was released from your site and it no longer shows your site. To use it again, add it in the Lightpost editor and verify it: {editor}'],
    de: ['Deine Domain {host} wurde gelöst', 'Der Bestätigungseintrag für {host} fehlte drei Tage lang, daher wurde die Domain von deiner Website gelöst und zeigt sie nicht mehr an. Um sie wieder zu verwenden, füge sie im Lightpost-Editor hinzu und bestätige sie: {editor}'],
    es: ['Tu dominio {host} se desvinculó', 'El registro de verificación de {host} faltó durante tres días, así que el dominio se desvinculó de tu sitio y ya no lo muestra. Para volver a usarlo, añádelo en el editor de Lightpost y verifícalo: {editor}'],
    fr: ['Votre domaine {host} a été détaché', 'L’enregistrement de vérification de {host} est resté absent pendant trois jours : le domaine a donc été détaché de votre site et n’affiche plus celui-ci. Pour le réutiliser, ajoutez-le dans l’éditeur Lightpost et vérifiez-le : {editor}'],
    it: ['Il tuo dominio {host} è stato scollegato', 'Il record di verifica per {host} è rimasto assente per tre giorni, quindi il dominio è stato scollegato dal tuo sito e non lo mostra più. Per usarlo di nuovo, aggiungilo nell’editor di Lightpost e verificalo: {editor}'],
    ja: ['ドメイン {host} が解除されました', '{host} の認証用レコードが3日間見つからなかったため、このドメインはサイトから外され、サイトは表示されなくなりました。再び使うには、Lightpost エディタで追加して確認してください：{editor}'],
    ko: ['도메인 {host}이(가) 해제되었습니다', '{host}의 인증 레코드가 3일 동안 없어서 이 도메인이 사이트에서 해제되었고 더 이상 사이트를 표시하지 않습니다. 다시 사용하려면 Lightpost 편집기에서 추가하고 확인하세요: {editor}'],
    'pt-BR': ['Seu domínio {host} foi desvinculado', 'O registro de verificação de {host} ficou ausente por três dias, então o domínio foi desvinculado do seu site e não o mostra mais. Para usá-lo de novo, adicione-o no editor do Lightpost e verifique: {editor}'],
    'zh-Hans': ['您的域名 {host} 已被解除', '{host} 的验证记录连续三天缺失，因此该域名已从您的网站解除，不再显示您的网站。如需再次使用，请在 Lightpost 编辑器中添加并验证：{editor}'],
  },
};

const WHOLE = { en: 'the whole site', de: 'die ganze Website', es: 'todo el sitio', fr: 'tout le site', it: 'tutto il sito', ja: 'サイト全体', ko: '사이트 전체', 'pt-BR': 'o site inteiro', 'zh-Hans': '整个网站' };

export const NOTICE_LOCALES = Object.keys(FOOTER);

const pick = (table, lang) => {
  const tag = String(lang ?? '');
  if (table[tag]) return table[tag];
  const lower = tag.toLowerCase();
  if (lower.startsWith('pt')) return table['pt-BR'];
  if (lower.startsWith('zh')) return table['zh-Hans'];
  return table[lower.split(/[-_]/)[0]] ?? table.en;
};
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ''));

/** {subject, text} for one kind of notice, in the closest language, with its values filled in and the footer added. */
export function noticeMail(kind, lang, input) {
  // A takedown names a file, or the whole site in the reader's language.
  const values = { ...input, scope: input.path || pick(WHOLE, lang) };
  const [subject, body] = pick(NOTICE_MAIL[kind], lang);
  return { subject: fill(subject, values), text: `${fill(body, values)}\n\n--\n${pick(FOOTER, lang)}` };
}
