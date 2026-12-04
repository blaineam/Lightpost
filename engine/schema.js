import { BACKGROUND_CHOICES, BACKGROUND_ICONS } from './backdrops.js';
// One description per section type. It drives defaults, clean-up of loaded
// files, and the forms in the editor, so the three cannot drift apart.

import { ICON_NAMES } from './icons.js';
import { playSections } from './play-schema.js';
import { recipeSections } from './recipe-schema.js';

const f = (key, type, label, extra = {}) => ({ key, type, label, ...extra });
const text = (key, label, extra) => f(key, 'text', label, extra);
const video = (key, label, extra) => f(key, 'video', label, extra);
const area = (key, label, extra) => f(key, 'textarea', label, extra);
const rich = (key, label, extra) =>
  f(key, 'markdown', label, { help: '**bold**, *italic*, [link text](https://…), lines starting with "- " make a list.', ...extra });
const link = (key, label, extra) => f(key, 'link', label, extra);
const image = (key, label, extra) => f(key, 'image', label, extra);
const toggle = (key, label, fallback = false, extra = {}) => f(key, 'toggle', label, { default: fallback, ...extra });
const select = (key, label, options, extra) =>
  f(key, 'select', label, { options, default: options[0][0], ...extra });
const list = (key, label, itemName, fields, extra) => f(key, 'list', label, { itemName, fields, ...extra });

const color = (key, label, extra) => f(key, 'color', label, extra);

const iconField = (key = 'icon') =>
  select(key, 'Icon', [['', 'None'], ...ICON_NAMES.map((n) => [n, n[0].toUpperCase() + n.slice(1)])]);

const heading = text('heading', 'Heading', { accent: true, help: 'Select a few words and press Highlight to make them stand out.' });
const intro = area('intro', 'Short introduction');
const columns = select('columns', 'Columns on wide screens', [['3', 'Three'], ['2', 'Two'], ['4', 'Four']]);

const buttons = list('buttons', 'Buttons', 'button', [
  text('label', 'Button text'),
  link('href', 'Goes to'),
  select('style', 'Look', [['primary', 'Main button'], ['secondary', 'Second button'], ['link', 'Small text link']]),
], { max: 5 });

const FRAMES = [['', 'Nothing'], ['phone', 'A phone'], ['tablet', 'A tablet'], ['window', 'A computer window'], ['watch', 'A watch']];
const frame = select('frame', 'Show the picture inside', FRAMES, { help: 'Perfect for app and website screenshots.' });

/** Who may see a section or a page. Anything but "everyone" is kept on the owner's own server, never in the published files. */
export const ACCESS_MODES = [['', 'Everyone'], ['members', 'Signed-in members'], ['tier', 'Members on a level or higher'], ['group', 'Members in a group'], ['product', 'People who bought something']];
/** For one post: its own setting, the section's, or free whatever the section says. */
export const POST_ACCESS = [['', 'Same as the section'], ['free', 'Free for everyone'], ...ACCESS_MODES.slice(1)];
export const ACCESS_FIELDS = [
  select('access', 'Who can see this', ACCESS_MODES, { help: 'Locked words, photos and files are not published with your site. They stay on your own Lightpost server and are handed only to people who may open them. Needs the members area (Grow tab).' }),
  text('accessName', 'Level, group or product name', { placeholder: 'For example: plus', help: 'Letters, numbers and dashes. Several names with commas mean any of them. Levels are set up in the Grow tab.' }),
];

/** A page's own menu: for a product, project or event with its own front door. */
export const PAGE_MENU_FIELDS = [
  text('name', 'Name shown at the top of this page', { placeholder: 'For example: the product’s name' }),
  image('logo', 'Small icon beside it'),
  list('links', 'Menu links', 'link', [text('label', 'Words'), link('href', 'Goes to')], { max: 8 }),
  text('ctaLabel', 'Button text'),
  link('ctaHref', 'Button goes to'),
  toggle('tools', 'Show the site’s search and light/dark switch', false),
  text('floatLabel', 'Floating button text (optional)'),
  link('floatHref', 'Floating button goes to'),
  select('floatStyle', 'Floating button look', [['primary', 'Bright'], ['soft', 'Soft and dark']]),
  text('footerText', 'Footer line on this page'),
  list('footerLinks', 'Footer links on this page', 'link', [text('label', 'Words'), link('href', 'Goes to')], { max: 40 }),
];

/**
 * The site's main menu, when the page list is not enough. Each entry is a plain
 * link, a simple dropdown, or a mega menu: a wide panel of columns, each with a
 * heading and links (to pages of this site or to any other website), and an
 * optional featured picture. Order is the order of the lists.
 */
export const MENU_FIELDS = [
  list('items', 'Menu entries', 'menu entry', [
    text('label', 'Name in the menu'),
    select('panel', 'What it opens', [['none', 'Nothing: it is a plain link'], ['list', 'A simple dropdown list'], ['mega', 'A mega menu with columns']], { help: 'Pick a plain link to send visitors straight to a page, or a panel to show more links.' }),
    link('href', 'Plain link goes to', { help: 'Only used when the entry is a plain link.' }),
    select('width', 'Mega menu width', [['wide', 'As wide as its columns'], ['full', 'The whole width of the page']]),
    select('align', 'Where it opens', [['start', 'Lined up with the left'], ['center', 'Centred'], ['end', 'Lined up with the right']]),
    list('groups', 'Columns', 'column', [
      text('title', 'Column heading (optional)'),
      list('links', 'Links', 'link', [
        text('label', 'Words'),
        link('href', 'Goes to'),
        text('description', 'A few words under it (optional)'),
      ], { max: 12 }),
    ], { max: 6 }),
    image('image', 'Featured picture (mega menu only)'),
    text('featureTitle', 'Featured heading'),
    text('featureText', 'Featured words'),
    text('featureLabel', 'Featured button text'),
    link('featureHref', 'Featured button goes to'),
  ], { max: 8 }),
];

export const SECTIONS = {
  hero: {
    label: 'Welcome banner', icon: 'sparkle', description: 'The big first thing visitors see.',
    fields: [
      select('layout', 'Layout', [['center', 'Centred'], ['split', 'Words beside picture'], ['cover', 'Words over a full photo'], ['editorial', 'Magazine: huge headline'], ['glass', 'Frosted card over a photo'], ['fade', 'Words on the left, photo fading in'], ['simple', 'Small and simple']]),
      image('icon', 'Icon or round photo above the words'),
      select('iconShape', 'Its shape', [['app', 'App icon'], ['circle', 'Circle'], ['plain', 'As uploaded']]),
      text('greeting', 'Handwritten line above it all (optional)', { placeholder: 'Hello, I’m Sam' }),
      text('eyebrow', 'Small line above the heading'),
      heading,
      area('text', 'Supporting sentence', { help: 'Links work too: [words](https://…).' }),
      image('image', 'Picture', { help: 'Leave empty and we paint artwork in your brand colours.' }),
      frame,
      toggle('peek', 'Let the picture run off the bottom edge', false),
      toggle('low', 'Set the words low and to the left (full photo only)', false),
      buttons,
      list('jumps', 'Quick links under the buttons', 'link', [text('label', 'Words'), link('href', 'Goes to')], { max: 6 }),
      list('facts', 'Numbers under the buttons', 'number', [text('value', 'Number', { placeholder: '25+' }), text('label', 'What it counts', { placeholder: 'Happy customers' })], { max: 4 }),
    ],
    sample: { heading: 'Welcome', text: 'Say in one sentence what you do and who it is for.' },
  },
  text: {
    label: 'Text', icon: 'message', description: 'A heading with paragraphs.',
    fields: [heading, rich('body', 'Text'), select('align2', 'Layout', [['left', 'Reading column'], ['center', 'Centred'], ['statement', 'One big statement']])],
    sample: { heading: 'About', body: 'Tell your story here.' },
  },
  media: {
    label: 'Picture and text', icon: 'camera', description: 'A photo next to a few paragraphs.',
    fields: [
      text('eyebrow', 'Small line above the heading', { placeholder: '01 · Photos' }),
      heading, rich('body', 'Text'), image('image', 'Picture'), frame,
      text('caption', 'Caption under the picture'),
      toggle('boxed', 'Put it all in one card', false),
      select('side', 'Picture goes on the', [['left', 'Left'], ['right', 'Right']]),
      select('shape', 'Picture shape', [['natural', 'As uploaded'], ['square', 'Square'], ['circle', 'Circle'], ['tall', 'Tall']]),
      buttons,
    ],
    sample: { heading: 'Meet us', body: 'A few friendly paragraphs about the people behind this.' },
  },
  gallery: {
    label: 'Photo gallery', icon: 'camera', description: 'Many photos, with a full-screen viewer.',
    fields: [
      heading, intro,
      select('layout', 'Layout', [['masonry', 'Staggered (keeps photo shapes)'], ['grid', 'Even squares'], ['feature', 'One large, rest small'], ['strip', 'Sideways scroll']]),
      columns,
      toggle('lightbox', 'Open photos full screen when tapped', true),
      toggle('filters', 'Let visitors filter by category', false),
      toggle('sorting', 'Let visitors sort the photos', false),
      toggle('slideshow', 'Add a “Play slideshow” button', false),
      toggle('captions', 'Show captions under the photos', true),
      select('filterStyle', 'Category buttons look like', [['chips', 'Separate buttons'], ['segmented', 'One rounded group']]),
      select('first', 'Photos shown at first', [['', 'All of them'], ['8', '8'], ['12', '12'], ['16', '16'], ['24', '24']]),
      buttons,
      list('items', 'Photos', 'photo', [image('image', 'Photo'), text('caption', 'Caption (optional)'), text('category', 'Category (optional)')], { bulkImages: true }),
    ],
    sample: { heading: 'Gallery' },
  },
  tabs: {
    label: 'Tabs', icon: 'sparkle', description: 'Several panels in one space, switched by tapping a tab.',
    fields: [
      heading, intro,
      list('items', 'Tabs', 'tab', [text('title', 'Tab name'), rich('text', 'Words'), image('image', 'Picture (optional)')], { max: 8 }),
    ],
    sample: {
      heading: 'Take a *closer look*',
      items: [
        { title: 'For homes', text: 'Say what you do for people at home.' },
        { title: 'For businesses', text: 'Say what you do for companies.' },
        { title: 'How we work', text: 'Say what happens after someone gets in touch.' },
      ],
    },
  },
  cards: {
    label: 'Cards', icon: 'star', description: 'Services, features or team members side by side.',
    fields: [
      text('eyebrow', 'Small line above the heading'),
      heading, intro, columns,
      select('style', 'Card style', [['card', 'Boxed'], ['bento', 'Mosaic (first one large)'], ['numbered', 'Numbered'], ['showcase', 'Showcase: projects with a soft glow of their picture'], ['quicklinks', 'Quiet link tiles'], ['facts', 'A line of short facts'], ['apps', 'App grid (centred icons)'], ['tiles', 'Tiles with small icons'], ['rows', 'Compact rows with icons'], ['strip', 'A single line of badges'], ['plain', 'Open'], ['people', 'People (round photos)']]),
      list('items', 'Cards', 'card', [iconField(), text('emoji', 'Or an emoji'), image('image', 'Picture or app icon'), text('title', 'Title'), area('text', 'Text'), text('tags', 'Small tags (separated by commas)'), link('href', 'Link (optional)'), text('linkLabel', 'Link text')]),
      buttons,
    ],
    sample: {
      heading: 'What we offer',
      items: [
        { icon: 'star', title: 'First thing', text: 'Describe it in a sentence or two.' },
        { icon: 'heart', title: 'Second thing', text: 'Describe it in a sentence or two.' },
        { icon: 'sparkle', title: 'Third thing', text: 'Describe it in a sentence or two.' },
      ],
    },
  },
  links: {
    label: 'Link list', icon: 'link', description: 'Big tappable buttons, like a link-in-bio page.',
    fields: [
      image('avatar', 'Round picture or logo'),
      heading, area('text', 'Short bio'),
      select('style', 'How the links look', [['buttons', 'Big buttons'], ['tiles', 'Square tiles'], ['quiet', 'Quiet list']]),
      toggle('showSocial', 'Show my social icons here', true),
      list('items', 'Links', 'link', [text('label', 'Title'), link('href', 'Goes to'), text('note', 'Small second line'), iconField(), toggle('featured', 'Highlight this one')]),
    ],
    sample: { heading: '@yourname', text: 'All my links in one place.', items: [{ label: 'My latest thing', href: 'https://example.com', featured: true }] },
  },
  posts: {
    label: 'News and blog', icon: 'book', description: 'Posts with a page of their own each, a list, a feed people can follow and search.',
    fields: [
      heading, intro,
      select('layout', 'Look', [['cards', 'Cards with pictures'], ['list', 'Simple list']]),
      select('show', 'Show on this page', [['all', 'Every post'], ['3', 'The newest 3'], ['6', 'The newest 6'], ['12', 'The newest 12']], { help: 'Every post always has its own page, and “All posts” lists them all.' }),
      toggle('dates', 'Show the date and who wrote it', true),
      toggle('feed', 'Offer a feed people can follow (RSS)', true),
      toggle('comments', 'Let signed-in members comment on each post', false),
      list('items', 'Posts', 'post', [
        text('title', 'Title'),
        text('date', 'Date', { placeholder: '2027-06-14', help: 'Year-month-day. A post dated in the future stays hidden until the first time you publish on or after that day.' }),
        text('author', 'Written by'),
        area('summary', 'Short summary (shown in the list)'),
        image('image', 'Picture'),
        text('tags', 'Tags', { placeholder: 'news, events', help: 'Separate with commas.' }),
        rich('body', 'The post', { help: 'For a post only subscribers can finish, write a line with just [paywall]. What comes before it is the free teaser; what comes after is kept on your own server for subscribers.' }),
        select('access', 'Who can read the whole post', POST_ACCESS, { help: 'The teaser, the title and the summary are always public. “Same as the section” follows the setting “Who can see this” on this News section.' }),
        text('accessName', 'Level, group or product name', { placeholder: 'paid' }),
        text('release', 'Opens for subscribers on', { placeholder: '2027-06-14', help: 'Optional. Until this day (year-month-day) the post is closed even to subscribers.' }),
        text('drip', 'Opens this many days after someone joins', { placeholder: '7', help: 'Optional, for a course: lesson 2 opens a week after the person signed up.' }),
        toggle('draft', 'Keep this as a draft (not published)'),
      ]),
      text('archiveDays', 'Posts older than this many days are for subscribers', { placeholder: '90', help: 'Optional. When you publish, older posts that have no setting of their own are kept for signed-in members.' }),
    ],
    sample: { heading: 'News', items: [{ title: 'Our first post', date: '2027-01-15', summary: 'What is new, in a sentence or two.', body: 'Write the whole post here. **Bold**, *italic* and [links](https://example.com) work.' }] },
  },
  products: {
    label: 'Shop', icon: 'cart', description: 'Products with Stripe or PayPal buy buttons.',
    fields: [
      heading, intro, columns,
      toggle('filters', 'Let shoppers search and filter by category', false),
      toggle('detailPages', 'Give each product its own page', false),
      list('items', 'Products', 'product', [
        text('name', 'Name'),
        text('price', 'Price', { placeholder: '18.00', help: 'Numbers only get your currency symbol. You can also write “From $20”.' }),
        text('category', 'Category', { placeholder: 'Mugs' }),
        area('description', 'Short description'),
        rich('details', 'Full details (shown on the product’s own page)'),
        image('image', 'Photo'),
        list('photos', 'More photos', 'photo', [image('image', 'Photo')], { bulkImages: true, max: 20 }),
        link('url', 'Payment link', { help: 'Paste a Stripe Payment Link or a PayPal link. Never paste a secret key.', checkout: true }),
        text('buttonLabel', 'Button text', { placeholder: 'Buy now' }),
        list('options', 'Choices with their own payment link', 'choice', [text('label', 'Choice (for example “Large”)'), link('url', 'Payment link', { checkout: true })]),
        text('badge', 'Badge', { placeholder: 'New' }),
        toggle('soldOut', 'Sold out'),
      ]),
      area('note', 'Small print', { placeholder: 'Shipping, returns, pickup…' }),
    ],
    sample: { heading: 'Shop', items: [{ name: 'Sample product', price: '18.00', description: 'What it is and why it is lovely.' }] },
  },
  slideshow: {
    label: 'Slideshow', icon: 'camera', description: 'Swipeable slides: photos, announcements or featured work.',
    fields: [
      heading, intro,
      select('style', 'Style', [['full', 'Edge-to-edge banner'], ['framed', 'Framed photos with captions'], ['carousel', 'Several side by side']]),
      select('transition', 'Change slides by', [['slide', 'Sliding'], ['fade', 'Fading (banner and framed)']]),
      select('ratio', 'Slide shape', [['wide', 'Wide'], ['classic', 'Classic'], ['tall', 'Tall'], ['screen', 'Fill the screen']]),
      toggle('autoplay', 'Move on by itself (visitors can pause it)', false),
      select('seconds', 'Seconds per slide', [['6', '6'], ['4', '4'], ['8', '8'], ['12', '12']]),
      list('items', 'Slides', 'slide', [image('image', 'Photo'), text('title', 'Title (optional)'), area('text', 'Words (optional)'), link('href', 'Button goes to'), text('linkLabel', 'Button text')], { bulkImages: true }),
    ],
    sample: {
      items: [
        { title: 'Your first slide', text: 'Add a photo, a few words and a button.' },
        { title: 'Your second slide', text: 'Visitors can swipe or use the arrows.' },
      ],
    },
  },
  compare: {
    label: 'Before and after', icon: 'camera', description: 'Drag a handle to compare two photos.',
    fields: [heading, intro, image('before', 'Before photo'), image('after', 'After photo'), text('beforeLabel', 'Label for the first', { placeholder: 'Before' }), text('afterLabel', 'Label for the second', { placeholder: 'After' }), text('caption', 'Caption')],
    sample: { heading: 'See the *difference*' },
  },
  plans: {
    label: 'Packages and pricing', icon: 'gift', description: 'Compare offers side by side, each with a button.',
    fields: [
      heading, intro,
      select('style', 'Layout', [['cards', 'Cards side by side'], ['rows', 'Rows']]),
      columns,
      list('items', 'Packages', 'package', [
        text('name', 'Name'), text('price', 'Price'), text('period', 'Per what?', { placeholder: 'per month' }),
        text('description', 'Who it is for'), area('features', 'What is included (one per line)'),
        text('buttonLabel', 'Button text'), link('href', 'Button goes to', { help: 'A payment link, booking page or contact link.' }),
        toggle('highlight', 'Mark as the recommended choice'), text('badge', 'Badge', { placeholder: 'Most popular' }),
      ], { max: 6 }),
      area('note', 'Small print'),
    ],
    sample: {
      heading: 'Choose your *package*',
      items: [
        { name: 'Starter', price: '49', features: 'One thing\nAnother thing', buttonLabel: 'Choose Starter', href: '#contact' },
        { name: 'Complete', price: '99', features: 'Everything in Starter\nSomething extra\nPriority replies', buttonLabel: 'Choose Complete', href: '#contact', highlight: true, badge: 'Most popular' },
        { name: 'Custom', price: 'Let’s talk', features: 'Built around you', buttonLabel: 'Ask us', href: '#contact' },
      ],
    },
  },
  steps: {
    label: 'Steps and timeline', icon: 'calendar', description: 'How it works, a schedule or your story over time.',
    fields: [
      heading, intro,
      select('style', 'Style', [['numbered', 'Numbered steps'], ['timeline', 'Timeline with times or dates'], ['grouped', 'Grouped by year, opens on tap'], ['archive', 'Year beside a grid, earlier ones behind a button']]),
      select('first', 'Show at first (year-beside-grid only)', [['', 'Everything'], ['6', '6'], ['9', '9'], ['12', '12']]),
      list('items', 'Steps', 'step', [text('label', 'Time, date or year (timelines only)'), text('title', 'Title'), area('text', 'Details'), image('image', 'Small picture (grouped by year only)'), area('story', 'More, shown when tapped (year-beside-grid only)')]),
    ],
    sample: {
      heading: 'How it *works*',
      items: [
        { title: 'Say hello', text: 'Tell us what you have in mind.' },
        { title: 'We plan together', text: 'You get a clear plan and price.' },
        { title: 'Enjoy the result', text: 'We deliver, and follow up.' },
      ],
    },
  },
  ribbon: {
    label: 'Moving word band', icon: 'sparkle', description: 'A big strip of words that glides as visitors scroll.',
    fields: [list('items', 'Words', 'word', [text('text', 'Word or short phrase')]), select('size', 'Size', [['large', 'Large'], ['medium', 'Medium']])],
    sample: { items: [{ text: 'Made with care' }, { text: 'Open daily' }, { text: 'Come say hello' }] },
  },
  signup: {
    label: 'Email sign-up', icon: 'email', description: 'Grow a mailing list or give away a free download.',
    fields: [
      text('eyebrow', 'Small line above the heading'), heading, area('text', 'Why should someone sign up?'),
      area('benefits', 'What they get (one per line)'),
      image('image', 'Picture (optional)'),
      link('formAction', 'Your mailing service’s form address', { help: 'From Buttondown, Mailchimp, Kit, MailerLite and others. See the guide “Funnels and email lists”.' }),
      text('emailField', 'Email field name', { placeholder: 'email', help: 'Your service’s guide says what it is. Mailchimp uses EMAIL.' }),
      toggle('askName', 'Also ask for a first name', false),
      text('nameField', 'Name field name', { placeholder: 'first_name' }),
      toggle('useEdge', 'Collect sign-ups on my own Lightpost server', false, { help: 'Set up in the Grow tab under “Forms, sign-ups and visit counts”. Then you do not need a mailing service address above; sign-ups are kept in your own Cloudflare account and can be passed on to your mailing service.' }),
      text('buttonLabel', 'Button text', { placeholder: 'Sign me up' }),
      area('consent', 'Permission sentence people must tick', { placeholder: 'Yes, email me news. I can unsubscribe at any time.' }),
      text('fineprint', 'Reassurance under the button', { placeholder: 'No spam. Unsubscribe any time.' }),
    ],
    sample: { heading: 'Get the *good stuff* first', text: 'Occasional news and offers, straight to your inbox.', consent: 'Yes, email me news. I can unsubscribe at any time.' },
  },
  countdown: {
    label: 'Countdown', icon: 'clock', description: 'Time left until a real date: a launch, event or deadline.',
    fields: [
      heading, area('text', 'What happens then?'),
      text('date', 'Date and time', { placeholder: '2027-06-14 17:00', help: 'Year-month-day hour:minute.' }),
      select('zone', 'Time zone offset', [['', 'The visitor’s own time'], ...['-10:00', '-09:00', '-08:00', '-07:00', '-06:00', '-05:00', '-04:00', '-03:00', '+00:00', '+01:00', '+02:00', '+03:00', '+05:30', '+08:00', '+09:00', '+10:00', '+12:00'].map((z) => [z, `UTC${z}`])]),
      text('done', 'Words shown once it has passed', { placeholder: 'It’s here!' }),
      buttons,
    ],
    sample: { heading: 'Doors open *soon*', date: '2027-06-14 17:00', done: 'It’s here!' },
  },
  unlock: {
    label: 'Locked download', icon: 'download', description: 'Sell a file. Only people with a key or code can open it.',
    fields: [
      heading, area('text', 'What buyers get'),
      f('good', 'good', 'The file to protect'),
      image('image', 'Cover picture'),
      text('price', 'Price'),
      link('buyUrl', 'Payment link', { help: 'Stripe or PayPal. After payment, send buyers to your unlock link.', checkout: true }),
      text('buttonLabel', 'Buy button text', { placeholder: 'Buy now' }),
    ],
    sample: { heading: 'Your *download*', text: 'Describe what is inside.' },
  },
  html: {
    label: 'Custom HTML embed', icon: 'link', description: 'Advanced: paste a widget’s code. It runs in a sealed box, never in the editor.',
    fields: [
      heading,
      f('code', 'code', 'Embed code', { help: 'Only paste code from services you trust. It is not run inside the editor.' }),
      text('title', 'Describe it (for screen readers)'),
      select('size', 'Height', [['medium', 'Medium'], ['small', 'Small'], ['large', 'Large'], ['xlarge', 'Very large']]),
    ],
    sample: { heading: '' },
  },
  table: {
    label: 'Comparison table', icon: 'star', description: 'Compare plans, products or you against the alternatives.',
    fields: [
      heading, intro,
      area('columns', 'Column names (one per line)', { placeholder: 'Us\nOthers' }),
      select('highlight', 'Highlight column', [['1', 'First'], ['2', 'Second'], ['3', 'Third'], ['4', 'Fourth'], ['0', 'None']]),
      list('items', 'Rows', 'row', [text('label', 'What is compared'), text('values', 'One answer per column, separated by |', { placeholder: 'yes | no | $5 a month' })]),
      text('note', 'Small print'),
    ],
    sample: {
      heading: 'How we *compare*', columns: 'Us\nThe usual way',
      items: [{ label: 'Free to start', values: 'yes | no' }, { label: 'Works offline', values: 'yes | partly' }, { label: 'Price', values: 'Free | $20 a month' }],
    },
  },
  datatable: {
    label: 'Table', icon: 'star', description: 'Rows and columns of words or numbers. Paste straight from a spreadsheet.',
    fields: [
      heading, intro,
      text('caption', 'Table title (read aloud by screen readers)', { placeholder: 'For example: Opening hours' }),
      area('data', 'The table', { rows: 8, help: 'Paste from a spreadsheet or a CSV file, or type one row per line with | between the cells. The first row is the header.', placeholder: 'Day | Opens | Closes\nMonday | 9:00 | 17:00' }),
      toggle('header', 'First row is the header', true),
      toggle('rowHeads', 'First column names each row', false),
      toggle('striped', 'Shade every other row', false),
      toggle('filterable', 'Let visitors search the table', false, { help: 'Adds a box that hides the rows that do not match.' }),
      toggle('pinFirst', 'Keep the first column in view when scrolling sideways', false, { help: 'Helps on phones when the table is wider than the screen.' }),
      toggle('totals', 'Last row is a total', false, { help: 'It stays at the bottom when visitors sort or search.' }),
      toggle('sortable', 'Let visitors sort by a column', false, { help: 'The column names become buttons. Needs a header row.' }),
      text('align', 'Column alignment (optional)', { placeholder: 'left | right | center', help: 'One word per column, separated by |. Columns of numbers line up on the right by themselves.' }),
      select('phone', 'On a phone', [['scroll', 'Scroll sideways'], ['stack', 'Stack each row']]),
      text('note', 'Small print'),
    ],
    sample: { heading: 'Opening *hours*', caption: 'Opening hours', data: 'Day | Opens | Closes\nMonday | 9:00 | 17:00\nTuesday | 9:00 | 17:00\nSaturday | 10:00 | 14:00', rowHeads: true },
  },
  events: {
    label: 'Events', icon: 'calendar', description: 'Dates, times and places, each with an Add to calendar file.',
    fields: [
      heading, intro,
      list('items', 'Events', 'event', [
        text('title', 'Name'),
        text('date', 'Date', { placeholder: '2027-06-14', help: 'Year-month-day. Events with no readable date are left out.' }),
        text('time', 'Starts at (optional)', { placeholder: '17:30' }),
        text('endTime', 'Ends at (optional)', { placeholder: '21:00' }),
        select('repeat', 'Repeats', [['', 'Does not repeat'], ['weekly', 'Every week'], ['biweekly', 'Every two weeks'], ['monthly', 'Every month on this date']]),
        text('until', 'Stop repeating after (optional)', { placeholder: '2027-12-31', help: 'Year-month-day. Leave empty to keep going.' }),
        text('place', 'Place'),
        text('address', 'Address (optional)'),
        area('text', 'About it'),
        link('href', 'More information (optional)'),
      ], { max: 60 }),
      toggle('calendar', 'Offer an Add to calendar file', true),
      toggle('showPast', 'Keep events that are over', false),
    ],
    sample: { heading: 'Coming *up*', items: [{ title: 'Open evening', date: '2030-06-14', time: '17:30', endTime: '20:00', place: 'The Old Mill', address: '1 Mill Lane', text: 'Come and say hello.', href: '' }] },
  },
  booking: {
    label: 'Booking', icon: 'clock', description: 'Visitors pick a free time for an appointment or a room. Needs your own Lightpost server (Grow tab).',
    fields: [
      heading, intro,
      text('zone', 'Your time zone', { placeholder: 'America/New_York', help: 'The place name from the list of time zones, such as Europe/Paris or Asia/Tokyo. Times are shown as they are on your clock.' }),
      select('slot', 'Length of each time', [['15', '15 minutes'], ['20', '20 minutes'], ['30', '30 minutes'], ['45', '45 minutes'], ['60', '1 hour'], ['90', '90 minutes'], ['120', '2 hours'], ['240', '4 hours']], { default: '30' }),
      area('hours', 'Opening hours', { rows: 5, placeholder: 'Mon-Fri 9:00-12:00, 13:00-17:00\nSat 10:00-14:00', help: 'One line for each group of days, with the days written in English: Mon, Tue, Wed, Thu, Fri, Sat, Sun.' }),
      area('closed', 'Days off (optional)', { rows: 2, placeholder: '2027-12-25', help: 'Dates as year-month-day, one per line.' }),
      area('rooms', 'Rooms or people (optional)', { rows: 3, placeholder: 'Room A\nRoom B', help: 'Leave empty for a single calendar. Each line can be booked on its own.' }),
      select('capacity', 'Bookings at the same time', [['1', 'One'], ['2', 'Two'], ['3', 'Three'], ['5', 'Five'], ['10', 'Ten']]),
      select('lead', 'Notice needed', [['2', 'Two hours'], ['0', 'None'], ['1', 'One hour'], ['4', 'Four hours'], ['12', 'Half a day'], ['24', 'One day'], ['48', 'Two days']]),
      select('ahead', 'How far ahead people can book', [['60', 'Two months'], ['14', 'Two weeks'], ['30', 'One month'], ['90', 'Three months'], ['180', 'Six months'], ['365', 'A year']]),
      text('buttonLabel', 'Button text', { placeholder: 'Book this time' }),
    ],
    sample: { heading: 'Book a *time*', intro: 'Pick a day, then a time that suits you.', zone: 'America/New_York', hours: 'Mon-Fri 9:00-12:00, 13:00-17:00' },
  },
  rsvp: {
    label: 'RSVP', icon: 'heart', description: 'Guests say yes, no or maybe, with the number coming and their meals. Needs your own Lightpost server (Grow tab).',
    fields: [
      heading, intro,
      select('maxGuests', 'Most people in one answer', [['1', 'Just the guest'], ['2', 'Two (a plus-one)'], ['3', 'Three'], ['4', 'Four'], ['6', 'Six'], ['10', 'Ten']], { help: 'Counting the guest. More than one lets them add the names of the people coming with them.' }),
      text('capacity', 'Most people in all (optional)', { placeholder: '120', help: 'When this many are coming, new yeses are turned away. Leave empty for no limit.' }),
      text('deadline', 'Answer by (optional)', { placeholder: '2027-05-01', help: 'Year-month-day. After this day the form closes.' }),
      text('eventDate', 'Day of the event (optional)', { placeholder: '2027-06-14', help: 'Year-month-day. Guests who said yes get a reminder the day before, when your server can send email.' }),
      area('meals', 'Meal choices (optional)', { rows: 3, placeholder: 'Chicken\nFish\nVegetarian', help: 'One per line. Each person picks one.' }),
      text('buttonLabel', 'Button text', { placeholder: 'Send my answer' }),
    ],
    sample: { heading: 'Will you *come?*', intro: 'Please let us know by the date below.', maxGuests: '2', meals: 'Chicken\nFish\nVegetarian' },
  },
  eventtickets: {
    label: 'Event tickets', icon: 'gift', description: 'Ticket types with limits, a code for each order and a check-in list. Needs your own Lightpost server (Grow tab).',
    fields: [
      heading, intro,
      list('types', 'Ticket types', 'ticket type', [
        text('name', 'Name', { placeholder: 'General admission' }),
        text('price', 'Price in words', { placeholder: '$20' }),
        toggle('free', 'This ticket is free', false),
        text('limit', 'How many in all (optional)', { placeholder: '100' }),
        text('perOrder', 'Most in one order', { placeholder: '10' }),
        link('payUrl', 'Payment link (optional)', { help: 'Your own Stripe, PayPal or similar link. Lightpost never takes the payment: you mark each order paid in the editor.' }),
      ], { max: 20 }),
      text('eventDate', 'Day of the event (optional)', { placeholder: '2027-06-14', help: 'Year-month-day. People with a ticket get a reminder the day before, when your server can send email.' }),
      text('buttonLabel', 'Button text', { placeholder: 'Get tickets' }),
    ],
    sample: { heading: 'Get your *tickets*', types: [{ name: 'General admission', price: '$20', free: false, limit: '100', perOrder: '6', payUrl: '' }] },
  },
  registry: {
    label: 'Gift registry', icon: 'gift', description: 'A wish list where guests mark a gift as reserved or bought, so nobody buys it twice. Needs your own Lightpost server (Grow tab).',
    fields: [
      heading, intro,
      list('items', 'Gifts', 'gift', [
        text('name', 'Name'),
        link('url', 'Where to buy it (optional)'),
        text('price', 'Price in words (optional)'),
        text('wanted', 'How many you would like', { placeholder: '1' }),
        toggle('group', 'Group gift: several people chip in', false),
      ], { max: 200 }),
    ],
    sample: { heading: 'Our *gift list*', items: [{ name: 'Casserole dish', url: '', price: '$60', wanted: '1' }] },
  },
  resume: {
    label: 'Résumé', icon: 'star', description: 'An online CV that also saves as a clean PDF, with a built-in coach.',
    fields: [
      text('name', 'Your name'),
      text('headline', 'Headline', { placeholder: 'The role you do or want' }),
      image('photo', 'Photo (optional)'),
      text('location', 'City and region'),
      text('email', 'Email'),
      text('phone', 'Phone'),
      toggle('privateContact', 'Keep phone out of the web page (still in the PDF)', true),
      list('links', 'Links', 'link', [text('label', 'Name'), link('url', 'Address')], { max: 8 }),
      area('summary', 'Summary', { help: 'Two or three sentences: who you are, your best evidence, what you want next.' }),
      list('experience', 'Experience (newest first)', 'role', [
        text('role', 'Job title'), text('company', 'Organisation'), text('location', 'Place'),
        text('start', 'From', { placeholder: 'Mar 2023' }), text('end', 'To', { placeholder: 'Present' }),
        area('bullets', 'What you achieved (one point per line)'),
      ]),
      list('education', 'Education and training', 'entry', [text('degree', 'Qualification'), text('school', 'School or provider'), text('dates', 'Dates'), area('details', 'Details (optional)')]),
      list('skills', 'Skills', 'group', [text('group', 'Group name', { placeholder: 'Tools' }), area('items', 'Skills, separated by commas')]),
      list('projects', 'Projects (optional)', 'project', [text('name', 'Name'), link('url', 'Link'), area('description', 'What it is'), area('bullets', 'Highlights (one per line)')]),
      list('extras', 'Certificates, awards and more', 'line', [text('title', 'Title'), text('detail', 'Issuer or year')]),
      toggle('downloadButton', 'Show a “Save as PDF” button', true),
      select('paper', 'PDF paper size', [['letter', 'US Letter'], ['a4', 'A4']]),
    ],
    sample: {
      name: 'Your Name', headline: 'The role you want', location: 'City, Region', email: 'you@yourname.com',
      summary: 'Two or three sentences about who you are, your strongest evidence and what you want next.',
      experience: [{ role: 'Job title', company: 'Organisation', start: 'Jan 2023', end: 'Present', bullets: 'Led a project that changed something measurable\nBuilt something people use every day' }],
      education: [{ degree: 'Qualification', school: 'School', dates: '2019' }],
      skills: [{ group: 'Core', items: 'First skill, Second skill, Third skill, Fourth skill' }],
    },
  },
  video: {
    label: 'Video', icon: 'youtube', description: 'YouTube, Vimeo, or a short clip of your own.',
    fields: [
      heading,
      link('url', 'YouTube or Vimeo link'),
      f('file', 'video', 'Or upload a short video', { help: 'Keep uploads under 25 MB. Use YouTube or Vimeo for anything longer.' }),
      image('poster', 'Cover picture'),
      text('caption', 'Caption'),
      text('title', 'Describe the video (for screen readers)'),
    ],
    sample: { heading: 'Watch' },
  },
  audio: {
    label: 'Music and audio', icon: 'music', description: 'Spotify, SoundCloud, or your own recording.',
    fields: [heading, link('url', 'Spotify or SoundCloud link'), f('file', 'audio', 'Or upload audio'), text('caption', 'Caption')],
    sample: { heading: 'Listen' },
  },
  quotes: {
    label: 'Kind words', icon: 'heart', description: 'Reviews and testimonials.',
    fields: [heading, list('items', 'Quotes', 'quote', [area('quote', 'What they said'), text('name', 'Who said it'), text('detail', 'Their role or town'), image('image', 'Their photo')])],
    sample: { heading: 'Kind words', items: [{ quote: 'Replace this with something a real customer told you.', name: 'Customer name' }] },
  },
  menu: {
    label: 'Menu or price list', icon: 'gift', description: 'Dishes, services and prices.',
    fields: [
      heading, intro,
      list('groups', 'Groups', 'group', [
        text('title', 'Group name'),
        list('items', 'Entries', 'entry', [text('name', 'Name'), text('price', 'Price'), area('description', 'Description')]),
      ]),
      text('note', 'Small print'),
    ],
    sample: { heading: 'Menu', groups: [{ title: 'Favourites', items: [{ name: 'House special', price: '12', description: 'What is in it.' }] }] },
  },
  stats: {
    label: 'Highlights', icon: 'star', description: 'A few big numbers or facts.',
    fields: [heading, select('style', 'Style', [['big', 'Big and centred'], ['quiet', 'Small, in a row on the left']]), list('items', 'Highlights', 'highlight', [text('value', 'Big text'), text('label', 'What it means')], { max: 6 })],
    sample: { items: [{ value: '10+', label: 'years of practice' }, { value: '300', label: 'happy customers' }] },
  },
  logos: {
    label: 'Logo row', icon: 'sparkle', description: 'Partners, press or brands you work with.',
    fields: [heading, list('items', 'Logos', 'logo', [image('image', 'Logo'), text('name', 'Name'), link('href', 'Link (optional)')], { bulkImages: true })],
    sample: { heading: 'As seen in' },
  },
  faq: {
    label: 'Questions and answers', icon: 'message', description: 'Tap a question to reveal the answer.',
    fields: [
      select('style', 'Questions look', [['list', 'Large'], ['compact', 'Compact, in the body lettering']]),text('eyebrow', 'Small line above the heading'), heading, list('items', 'Questions', 'question', [text('question', 'Question'), rich('answer', 'Answer')]), buttons],
    sample: { heading: 'Good to know', items: [{ question: 'What do people ask you most?', answer: 'Answer it here.' }] },
  },
  social: {
    label: 'Social profiles', icon: 'heart', description: 'Icons that link to your profiles, chosen for you from each address.',
    fields: [
      heading, intro,
      select('style', 'Layout', [['row', 'A row of icons'], ['cards', 'Cards with names']]),
      list('items', 'Profiles', 'profile', [link('url', 'Profile link', { help: 'Instagram, YouTube, Bluesky, Mastodon, LinkedIn and many more. The icon is chosen for you.' }), text('name', 'Name shown (optional)')], { max: 16 }),
    ],
    sample: { heading: 'Find me *online*', items: [{ url: 'https://www.instagram.com/', name: '' }, { url: 'https://www.youtube.com/', name: '' }] },
  },
  contact: {
    label: 'Contact', icon: 'email', description: 'How to reach you, opening hours and a form.',
    fields: [
      heading, area('text', 'Short invitation'),
      select('layout', 'Layout', [['split', 'Words beside the form'], ['center', 'Centred'], ['buttons', 'Big buttons, no form']]),
      text('email', 'Email address'),
      text('phone', 'Phone number'),
      area('address', 'Street address'),
      link('mapLink', 'Map link', { help: 'Paste a share link from your favourite map. Left empty, we make one from the address.' }),
      list('hours', 'Opening hours', 'line', [text('days', 'Days'), text('times', 'Times')]),
      text('mapPosition', 'Map position (optional)', { placeholder: '51.5007, -0.1246', help: 'Shows a map on the page. Right-click your place in any map and copy the two numbers.' }),
      toggle('mailForm', 'Add a form that opens the visitor’s email app'),
      link('formAction', 'Form service address (optional)', { help: 'Static sites cannot receive form messages on their own. See the guide “Contact forms”.' }),
      toggle('useEdge', 'Receive messages on my own Lightpost server', false, { help: 'Set up in the Grow tab under “Forms, sign-ups and visit counts”. Messages are kept in your own Cloudflare account.' }),
      text('formButton', 'Send button text', { placeholder: 'Send message' }),
    ],
    sample: { heading: 'Get in touch', text: 'We would love to hear from you.', mailForm: true },
  },
  helpdesk: {
    label: 'Help desk', icon: 'email', description: 'Visitors open a request and come back to see your reply. Needs your own Lightpost server (Grow tab).',
    fields: [
      heading, intro,
      text('buttonLabel', 'Button text', { placeholder: 'Send request' }),
    ],
    sample: { heading: 'How can we *help?*', text: 'Tell us what you need. We will answer here, and you can come back any time with your private link.' },
  },
  account: {
    label: 'Member account', icon: 'heart', description: 'Visitors sign up and sign in, see their details, orders and subscription. Needs your own Lightpost server (Grow tab).',
    fields: [
      heading, intro,
      toggle('password', 'Let people also sign in with a password', true),
      toggle('orders', 'Show their orders and downloads', true),
      toggle('subscriptions', 'Show their subscriptions', true),
      toggle('gifts', 'Let people enter a gift code', true),
      toggle('feed', 'Offer a private feed of the posts they may read', false),
      area('profile', 'Extra details to ask for (one per line)', { placeholder: 'City\nPhone', help: 'People can fill these in on their account page.' }),
    ],
    sample: { heading: 'Your *account*', text: 'Sign in with your email. No password to remember.' },
  },
  memberfiles: {
    label: 'Downloads', icon: 'download', description: 'A list of files to download. Set “Who can see this” to keep them for members.',
    fields: [
      heading, intro,
      list('items', 'Files', 'file', [text('label', 'Name'), f('file', 'file', 'The file')], { max: 50 }),
    ],
    sample: { heading: 'Member *downloads*', items: [] },
  },
  comments: {
    label: 'Member comments', icon: 'heart', description: 'Signed-in members read and write comments on this page. You can hide or remove any of them. Needs your own Lightpost server and an account page.',
    fields: [heading, intro],
    sample: { heading: 'Join the *conversation*', text: '' },
  },
  memberlock: {
    label: 'Members-only section', icon: 'heart', internal: true, description: 'Stands in for words and files kept on your own server.',
    fields: [text('label', 'What is here'), text('scope', 'Section or page'), text('frames', 'Sites it shows'), text('forms', 'Sites it posts to')],
    sample: { label: 'Members only', scope: 'section', frames: '', forms: '' },
  },
  cta: {
    label: 'Call to action', icon: 'gift', description: 'A bold nudge to do one thing.',
    fields: [
      image('icon', 'Icon above the heading'), heading, area('text', 'Supporting sentence'), buttons,
      toggle('social', 'Show your social links here', false),
      text('copyLabel', 'Copy box: title (optional)', { placeholder: 'Your discount code' }),
      text('copyNote', 'Copy box: a line under the title (optional)'),
      text('copyText', 'Copy box: what gets copied', { placeholder: 'WELCOME10' }),
    ],
    sample: { heading: 'Ready when you are', text: 'One sentence of encouragement.', buttons: [{ label: 'Contact us', href: '#contact', style: 'primary' }] },
  },
};

// Polls, quizzes, surveys, calculators and small games (engine/play-schema.js).
Object.assign(SECTIONS, playSections({ text, area, toggle, select, list, image, heading, intro }));
// Recipes, the recipe index and the shopping list (engine/recipe-schema.js).
Object.assign(SECTIONS, recipeSections({ text, area, rich, toggle, select, list, image, heading, intro }));

const ENTRANCES = [['', 'Theme default'], ['none', 'None'], ['fade', 'Fade in'], ['rise', 'Rise up'], ['zoom', 'Zoom in'], ['left', 'Slide from the left'], ['right', 'Slide from the right']];

/** Design controls every section has, whatever its type. */
export const STYLE_FIELDS = [
  color('bgColor', 'Background colour', { help: 'Pick any colour. Text and buttons adjust themselves, and a mid-tone is nudged lighter or darker, so everything stays readable.' }),
  image('bgImage', 'Background photo', { help: 'Words turn white over a soft dark layer, so they stay readable on any photo.' }),
  video('bgVideo', 'Background video', { help: 'A short silent loop (MP4 or WebM). The background photo shows while it loads. Visitors can pause it, and it waits for those who prefer less motion.' }),
  select('bgDesign', 'Background design', BACKGROUND_CHOICES, { help: 'Drawn in your own colours. A photo or video takes its place.' }),
  select('bgIcon', 'Which icon repeats', BACKGROUND_ICONS.map((name) => [name, name[0].toUpperCase() + name.slice(1)]), { help: 'Used when the design is “Repeating icons”.' }),
  select('bgEffect', 'Scrolling movement', [['none', 'Still'], ['parallax', 'Gentle parallax'], ['deep', 'Deep parallax'], ['zoom', 'Slow zoom on scroll'], ['reverse', 'Against the scroll'], ['drift', 'Drift sideways'], ['turn', 'Gentle turn']], { help: 'Moves the photo, video or design behind this section. Also applies to a full-photo welcome banner. Visitors who prefer less motion see it still.' }),
  select('float', 'Pictures and cards', [['', 'Stay put'], ['float', 'Float at their own pace']], { help: 'A layered parallax effect as visitors scroll.' }),
  select('entrance', 'How content appears', ENTRANCES),
  select('space', 'Breathing room', [['', 'Theme default'], ['compact', 'Compact'], ['roomy', 'Roomy']]),
  select('height', 'Height', [['', 'Fits the content'], ['tall', 'Tall'], ['screen', 'Fills the screen']]),
  select('edge', 'Top edge', [['', 'Straight'], ['line', 'Thin dividing line'], ['slant', 'Slanted'], ['curve', 'Curved'], ['wave', 'Wavy'], ['arch', 'Arched']]),
  select('align', 'Heading position', [['', 'Theme default'], ['left', 'Left'], ['center', 'Centred']]),
  ...ACCESS_FIELDS,
];

export function fieldDefault(field) {
  if (field.type === 'toggle') return field.default ?? false;
  if (field.type === 'list') return [];
  if (field.type === 'select') return field.default;
  return '';
}

/** Coerce untrusted data (hand edits, old versions) into the shape of `fields`. */
export function cleanFields(fields, data) {
  const source = data && typeof data === 'object' ? data : {};
  const out = {};
  for (const field of fields) {
    const value = source[field.key];
    if (field.type === 'list') {
      const items = Array.isArray(value) ? value : [];
      out[field.key] = items.slice(0, field.max ?? 500).map((item) => cleanFields(field.fields, item));
    } else if (field.type === 'toggle') {
      out[field.key] = typeof value === 'boolean' ? value : fieldDefault(field);
    } else if (field.type === 'color') {
      const hex = /^#?([0-9a-f]{6})$/i.exec(typeof value === 'string' ? value.trim() : '');
      out[field.key] = hex ? `#${hex[1].toLowerCase()}` : '';
    } else if (field.type === 'select') {
      const hit = field.options.find(([v]) => v === String(value));
      out[field.key] = hit ? hit[0] : fieldDefault(field);
    } else {
      out[field.key] = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
    }
  }
  return out;
}
