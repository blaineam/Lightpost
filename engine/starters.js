// Starting points. Each is a complete, good-looking site that only needs the
// owner's own words and photos.

import { createPage, createSection, normalizeSite } from './model.js';
import { addSamplePhotos } from './samples.js';

const s = (type, data = {}, extra = {}) => ({ ...createSection(type, data), ...extra });

function assemble(theme, pages, extra = {}) {
  const built = pages.map(([title, sections, props = {}], i) => ({ ...createPage(title, sections), ...props, ...(i === 0 && { slug: '' }) }));
  return normalizeSite({ version: 1, design: { theme }, pages: built, ...extra });
}

/** Link starter buttons to real pages. */
function point(site, sectionPageIndex, targetPageIndex, buttonIndex = 0) {
  const hero = site.pages[sectionPageIndex].sections.find((x) => x.buttons?.[buttonIndex]);
  hero.buttons[buttonIndex].href = `page:${site.pages[targetPageIndex].id}`;
  return site;
}

export const STARTERS = {
  links: {
    label: 'Link page', note: 'One page of big buttons. Perfect for a social media bio.',
    create: () => assemble('bloom', [['Home', [
      s('links', {
        heading: '*Hey,* I’m Sam', text: 'Maker of lovely things. Everything I do, all in one place.',
        items: [
          { label: 'My newest project', href: '', note: 'Fresh this week', featured: true },
          { label: 'Shop my favourites', href: '', icon: 'cart' },
          { label: 'Watch the latest video', href: '', icon: 'youtube' },
          { label: 'Email me', href: '', icon: 'email' },
        ],
      }),
    ]]]),
  },
  onepage: {
    label: 'One-page site', note: 'Everything on a single page: who you are, what you offer, prices and a way to get in touch.',
    create: () => assemble('daylight', [['Home', [
      s('hero', { layout: 'center', eyebrow: 'Hello', heading: 'Simple, clear and *yours*', text: 'Say in one sentence what you do and who it is for.', buttons: [{ label: 'See what I offer', href: '#offer', style: 'primary' }, { label: 'Get in touch', href: '#contact', style: 'secondary' }] }),
      s('cards', { heading: 'What I *offer*', intro: 'Three things people come to you for.', anchor: 'offer', items: [
        { icon: 'star', title: 'First thing', text: 'Describe it in a sentence or two.' },
        { icon: 'heart', title: 'Second thing', text: 'Describe it in a sentence or two.' },
        { icon: 'sparkle', title: 'Third thing', text: 'Describe it in a sentence or two.' },
      ] }, { anchor: 'offer' }),
      s('plans', { heading: 'Simple *prices*', style: 'rows', items: [
        { name: 'Starter', price: '50', period: 'one time', description: 'A good place to begin.', features: 'What is included\nAnother thing', buttonLabel: 'Choose', href: '#contact' },
        { name: 'Standard', price: '120', period: 'one time', description: 'Most people choose this.', features: 'Everything in Starter\nAnd a little more', buttonLabel: 'Choose', href: '#contact', highlight: true, badge: 'Most popular' },
      ] }, { tone: 'soft', anchor: 'prices' }),
      s('faq', { heading: 'Good to *know*' }),
      s('contact', { heading: 'Let’s *talk*', text: 'Tell me what you need and I will reply soon.', layout: 'center' }, { tone: 'soft', anchor: 'contact' }),
    ]]], { header: { ctaLabel: 'Get in touch', ctaHref: '#contact' } }),
  },
  portfolio: {
    label: 'Photo portfolio', note: 'Image-first, for photographers, artists and makers.',
    create: () => point(assemble('gallery', [
      ['Home', [
        s('hero', { layout: 'editorial', eyebrow: 'Photography', heading: 'Light worth *keeping*', text: 'Portraits and places, photographed with patience.', buttons: [{ label: 'See the work', style: 'primary' }] }),
        s('gallery', { heading: 'Selected *work*', layout: 'masonry', columns: '3' }),
        s('quotes', { heading: 'Kind *words*' }, { tone: 'soft' }),
        s('cta', { heading: 'Let’s make something *beautiful*', text: 'Tell me about the day you want to remember.', buttons: [{ label: 'Book a session', href: '#contact', style: 'primary' }] }, { tone: 'contrast' }),
      ]],
      ['Work', [s('gallery', { heading: 'The *collection*', layout: 'grid', columns: '3' })]],
      ['About', [
        s('media', { heading: 'Behind the *camera*', body: 'Share who you are, what you love to photograph and where you are based.', side: 'left', shape: 'tall' }),
        s('contact', { heading: 'Book a *session*', text: 'Tell me about the day you want to remember.' }, { tone: 'soft' }),
      ]],
    ]), 0, 1),
  },
  business: {
    label: 'Local business', note: 'Services, reviews, hours and an easy way to get in touch.',
    create: () => assemble('daylight', [
      ['Home', [
        s('hero', { layout: 'split', eyebrow: 'Serving our neighbourhood', heading: 'Honest work, *done right*', text: 'Say what you do, where you do it and why people come back.', buttons: [{ label: 'Get a free quote', href: '#contact', style: 'primary' }, { label: 'How it works', href: '#how', style: 'secondary' }] }),
        s('ribbon', { items: [{ text: 'Free quotes' }, { text: 'Local and trusted' }, { text: 'On time, every time' }] }, { tone: 'contrast' }),
        s('cards', { heading: 'What we *do best*', intro: 'Three ways we can help.', style: 'bento', items: [
          { icon: 'star', title: 'Our signature service', text: 'The thing people recommend you for. Describe it with pride.' },
          { icon: 'heart', title: 'Second service', text: 'Describe it in a sentence or two.' },
          { icon: 'sparkle', title: 'Third service', text: 'Describe it in a sentence or two.' },
          { icon: 'clock', title: 'Fast help', text: 'How quickly you respond.' },
          { icon: 'pin', title: 'Close by', text: 'The places you serve.' },
        ] }),
        s('steps', {}, { tone: 'soft', anchor: 'how', edge: 'curve' }),
        s('stats', { items: [{ value: '10+', label: 'years of practice' }, { value: '300', label: 'happy customers' }, { value: '5★', label: 'average review' }] }),
        s('quotes', { heading: 'Neighbours *say*' }, { tone: 'soft' }),
        s('faq', { heading: 'Good to *know*' }),
        s('cta', { heading: 'Ready when *you* are', text: 'Tell us what you need and we will reply quickly.', buttons: [{ label: 'Contact us', href: '#contact', style: 'primary' }] }, { edge: 'slant' }),
      ]],
      ['Contact', [s('contact', { heading: 'Let’s *talk*', hours: [{ days: 'Monday to Friday', times: '9am to 5pm' }, { days: 'Weekends', times: 'Closed' }] })]],
    ], { meta: { businessType: 'LocalBusiness' }, header: { ctaLabel: 'Contact us', ctaHref: '#contact' } }),
  },
  restaurant: {
    label: 'Café or restaurant', note: 'Menu, hours, photos and directions.',
    create: () => assemble('hearth', [
      ['Home', [
        s('hero', { layout: 'split', eyebrow: 'Open daily', heading: 'Come hungry, *stay a while*', text: 'Fresh food, made here, shared at a friendly table.', buttons: [{ label: 'See the menu', href: '#menu', style: 'primary' }, { label: 'Find us', href: '#contact', style: 'secondary' }] }),
        s('ribbon', { items: [{ text: 'Baked every morning' }, { text: 'Local farms' }, { text: 'Good coffee' }] }, { tone: 'brand' }),
        s('media', { heading: 'From our *kitchen*', body: 'Tell people what makes your food yours: the family recipe, the farm down the road, the oven you never turn off.', side: 'right', shape: 'natural' }),
        s('gallery', { heading: 'From the *table*', layout: 'strip' }, { tone: 'soft' }),
        s('quotes', { heading: 'Regulars *say*' }),
        s('cta', { heading: 'Your table is *waiting*', text: 'Walk in, or tell us you are coming.', buttons: [{ label: 'Visit us', href: '#contact', style: 'primary' }] }, { tone: 'contrast', edge: 'wave' }),
      ]],
      ['Menu', [s('menu', { heading: 'The *menu*' }, { anchor: 'menu' })]],
      ['Visit', [s('contact', { heading: 'Come *visit*', text: 'We would love to feed you.', hours: [{ days: 'Tuesday to Sunday', times: '8am to 3pm' }] })]],
    ], { meta: { businessType: 'Restaurant' } }),
  },
  shop: {
    label: 'Small shop', note: 'A product catalog with Stripe or PayPal checkout. No monthly fee.',
    create: () => point(assemble('coastal', [
      ['Home', [
        s('hero', { layout: 'split', eyebrow: 'Small batch', heading: 'Made by hand, *made to last*', text: 'A small collection, restocked when it is ready.', buttons: [{ label: 'Shop now', style: 'primary' }] }),
        s('cards', { heading: 'Why buy *from us*', style: 'numbered' }, { tone: 'soft', edge: 'wave' }),
        s('signup', { heading: 'Hear about *restocks* first' }),
      ]],
      ['Shop', [s('products', { heading: 'The *shop*', note: 'Orders ship within a week. Questions? Just write to us.', filters: true, detailPages: true, items: [
        { name: 'Sample product', category: 'Favourites', price: '18.00', description: 'What it is and why it is lovely.', details: 'Sizes, materials and care.' },
        { name: 'Second product', category: 'Favourites', price: '32.00', description: 'What it is and why it is lovely.' },
        { name: 'Third product', category: 'New', price: '12.00', description: 'What it is and why it is lovely.', badge: 'New' },
      ] })]],
      ['About', [s('text', { heading: 'Our *story*', body: 'How it started, who makes everything and what you care about.' }), s('contact', {}, { tone: 'soft' })]],
    ]), 0, 1),
  },
  funnel: {
    label: 'Free-download funnel', note: 'A focused landing page that grows your email list, with a thank-you page.',
    create: () => {
      const site = assemble('midnight', [
        ['Home', [
          s('hero', { layout: 'center', eyebrow: 'Free guide', heading: 'Get the checklist that *saves you a weekend*', text: 'One clear page. No fluff. Yours free.', buttons: [{ label: 'Send it to me', href: '#join', style: 'primary' }] }),
          s('cards', { heading: 'What is *inside*' }),
          s('quotes', { heading: 'Readers *say*' }, { tone: 'soft' }),
          s('signup', { eyebrow: 'It’s free', heading: 'Where should we *send it?*', benefits: 'The full checklist\nA short follow-up with extra tips\nUnsubscribe any time' }, { anchor: 'join' }),
          s('faq', { heading: 'Quick *answers*' }),
        ]],
        ['Thank you', [
          s('hero', { layout: 'simple', eyebrow: 'You’re in', heading: 'Check your *inbox*', text: 'Your download is on its way.' }),
          s('steps', { heading: 'What happens *next*' }, { tone: 'soft' }),
        ], { unlisted: true, inNav: false }],
      ]);
      site.pages[0].focus = true;
      site.pages[1].focus = true;
      return site;
    },
  },
  launch: {
    label: 'Sales page', note: 'Launch an offer: countdown, proof, pricing and answers.',
    create: () => assemble('marquee', [['Home', [
      s('hero', { layout: 'center', eyebrow: 'Launching soon', heading: 'The thing you have been *waiting for*', text: 'Say the single biggest promise of your offer in one sentence.', buttons: [{ label: 'See pricing', href: '#pricing', style: 'primary' }] }),
      s('ribbon', { items: [{ text: 'Limited first run' }, { text: 'Made to order' }, { text: 'Ships worldwide' }] }, { tone: 'brand' }),
      s('countdown', { heading: 'Doors open *soon*' }),
      s('steps', {}, { tone: 'soft' }),
      s('quotes', { heading: 'Early *fans*' }),
      s('plans', {}, { anchor: 'pricing', tone: 'soft' }),
      s('faq', { heading: 'Before you *buy*' }),
      s('signup', { heading: 'Not ready? *Stay in the loop*' }, { anchor: 'contact' }),
    ]]], { header: { ctaLabel: 'Get it', ctaHref: '#pricing' }, actionBar: { text: 'Launch pricing is open', label: 'See pricing', href: '#pricing' } }),
  },
  resume: {
    label: 'Résumé / CV', note: 'An online résumé that saves as a clean PDF, with a built-in coach.',
    create: () => assemble('journal', [['Résumé', [s('resume')]]], { header: { style: 'none' } }),
  },
  event: {
    label: 'Event or celebration', note: 'Weddings, reunions, fundraisers and parties.',
    create: () => assemble('atelier', [['Home', [
      s('hero', { layout: 'cover', eyebrow: 'Saturday, June 14', heading: 'Come *celebrate* with us', text: 'Everything you need to know, all in one place.', buttons: [{ label: 'The details', href: '#details', style: 'primary' }] }, { bgEffect: 'parallax' }),
      s('countdown', { heading: 'See you *soon*', date: '2027-06-14 16:00', done: 'Today is the day!' }),
      s('cards', { heading: 'The *details*', items: [{ icon: 'calendar', title: 'When', text: 'Date and start time.' }, { icon: 'pin', title: 'Where', text: 'Venue name and address.' }, { icon: 'gift', title: 'Good to know', text: 'Dress, parking and gifts.' }] }, { anchor: 'details', tone: 'soft', edge: 'arch' }),
      s('steps', { heading: 'The *day*', style: 'timeline', items: [{ label: '4:00 pm', title: 'Arrive and say hello', text: 'Drinks in the garden.' }, { label: '5:00 pm', title: 'The main event', text: 'Find a seat.' }, { label: '7:00 pm', title: 'Dinner and dancing', text: 'Stay as late as you like.' }] }),
      s('faq', { heading: 'Good to *know*' }, { tone: 'soft' }),
      s('contact', { heading: 'Will you *join us?*', text: 'Let us know whether you can make it.' }),
    ]]]),
  },
  creator: {
    label: 'Creator or musician', note: 'Videos, music, tour dates and links.',
    create: () => assemble('midnight', [['Home', [
      s('hero', { layout: 'cover', eyebrow: 'New release', heading: 'Your name *in lights*', text: 'One line about what you make.', buttons: [{ label: 'Listen now', href: '#listen', style: 'primary' }] }, { bgEffect: 'deep' }),
      s('ribbon', { items: [{ text: 'New single out now' }, { text: 'On tour this autumn' }] }, { tone: 'brand' }),
      s('audio', { heading: '*Listen*' }, { anchor: 'listen' }),
      s('video', { heading: '*Watch*' }, { tone: 'soft' }),
      s('steps', { heading: 'On *tour*', style: 'timeline', items: [{ label: 'Sep 12', title: 'City one', text: 'Venue name' }, { label: 'Sep 19', title: 'City two', text: 'Venue name' }] }),
      s('signup', { heading: 'Join the *inner circle*' }, { tone: 'soft' }),
      s('contact', { heading: '*Bookings*', text: 'For shows and collaborations.' }),
    ]]]),
  },
  brand: {
    label: 'Brand story', note: 'Introduce a brand: its story, what it offers and why it matters.',
    create: () => point(assemble('atelier', [
      ['Home', [
        s('hero', { layout: 'split', eyebrow: 'Est. in a small workshop', heading: 'Everyday things, *made beautifully*', text: 'Linden & Loom makes quiet, hard-wearing goods for homes that are actually lived in.', buttons: [{ label: 'Read our story', style: 'primary' }, { label: 'Say hello', href: '#contact', style: 'secondary' }] }),
        s('text', { align2: 'statement', body: 'We would rather make one thing that lasts ten years than ten things that last one.' }),
        s('cards', { heading: 'What we *stand for*', style: 'numbered', items: [{ title: 'Honest materials', text: 'We name every fibre and finish, and where it came from.' }, { title: 'Small batches', text: 'We make what we can stand behind, then make more.' }, { title: 'Repair first', text: 'Send it back and we will mend it before you replace it.' }] }, { tone: 'soft', edge: 'curve' }),
        s('slideshow', { heading: 'From the *studio*', style: 'carousel', items: [{ title: 'Cutting day', text: 'Where every piece begins.' }, { title: 'The dye bench', text: 'Colour mixed by hand.' }, { title: 'Finishing', text: 'The slow part we love.' }, { title: 'On its way', text: 'Wrapped without plastic.' }] }),
        s('quotes', { heading: 'In *their words*', items: [{ quote: 'The first thing I own that looks better a year on.', name: 'A customer', detail: 'Replace with a real review' }] }, { tone: 'soft' }),
        s('signup', { heading: 'Letters from the *workshop*', text: 'A short note when something new is ready. No more than once a month.' }),
        s('contact', { heading: 'Say *hello*', text: 'Stockists, press and friendly questions are all welcome.' }),
      ]],
      ['Our story', [
        s('media', { heading: 'How it *began*', body: 'Tell the moment that started it: the problem you could not ignore, and the first thing you made to fix it.', side: 'right', shape: 'tall' }),
        s('steps', { heading: 'The *years* so far', style: 'timeline', items: [{ label: 'Year one', title: 'A kitchen table', text: 'Where the first batch was made.' }, { label: 'Year two', title: 'Our first stockist', text: 'Someone else believed in it too.' }, { label: 'Today', title: 'A proper workshop', text: 'And the same care as day one.' }] }),
      ]],
    ]), 0, 1),
  },
  professional: {
    label: 'Personal site and résumé', note: 'Who you are, selected work and a printable résumé.',
    create: () => point(assemble('journal', [
      ['Home', [
        s('hero', { layout: 'split', eyebrow: 'Hello, I am Jordan', heading: 'I turn messy problems into *calm systems*', text: 'Operations lead with eight years making busy teams faster and happier. Open to new roles.', buttons: [{ label: 'See my résumé', style: 'primary' }, { label: 'Get in touch', href: '#contact', style: 'secondary' }] }),
        s('stats', { style: 'quiet', items: [{ value: '8', label: 'years leading teams' }, { value: '38%', label: 'fewer order errors' }, { value: '24', label: 'people coached' }] }, { space: 'compact' }),
        s('cards', { heading: 'Selected *work*', intro: 'Three projects I am proud of, and what changed because of them.', style: 'tiles', items: [{ icon: 'sparkle', title: 'Warehouse move', text: 'Moved a whole site over one weekend with no missed shipments.', tags: 'planning, logistics' }, { icon: 'star', title: 'Cross-training', text: 'Built a programme so any shift could cover any station.', tags: 'coaching, process' }, { icon: 'clock', title: 'Faster dispatch', text: 'Cut the time from order to truck by almost a third.', tags: 'data, improvement' }] }),
        s('quotes', { heading: 'Colleagues *say*', items: [{ quote: 'The calmest person in the room, and the one with a plan.', name: 'Former manager', detail: 'Replace with a real recommendation' }] }, { tone: 'soft' }),
        s('contact', { heading: 'Let’s *talk*', text: 'I reply to every serious message within two days.', email: 'you@yourname.com' }),
      ]],
      ['Résumé', [s('resume', { name: 'Jordan Avery', headline: 'Operations Lead', experience: [{ role: 'Operations Lead', company: 'Northwind Supply', start: 'Mar 2021', end: 'Present', bullets: 'Led 24 people across two shifts\nReduced order errors by 38% in one year\nLaunched cross-training that 18 people completed' }, { role: 'Shift Supervisor', company: 'Harbor Goods', start: 'Jun 2017', end: 'Feb 2021', bullets: 'Planned daily work for 12 people\nCut overtime hours by 20%' }] })]],
    ]), 0, 1),
  },
  album: {
    label: 'Album release', note: 'Your release, videos, tour dates, merch and a mailing list.',
    create: () => assemble('midnight', [
      ['Home', [
        s('hero', { layout: 'cover', eyebrow: 'The new album', heading: 'Paper *Lanterns*', text: 'Eleven songs about leaving town and finding your way back. Out now everywhere.', buttons: [{ label: 'Listen now', href: '#listen', style: 'primary' }, { label: 'Tour dates', href: '#tour', style: 'secondary' }] }, { bgEffect: 'deep' }),
        s('ribbon', { items: [{ text: 'Out now' }, { text: 'Vinyl in stores' }, { text: 'On tour this spring' }] }, { tone: 'brand' }),
        s('audio', { heading: '*Listen*', caption: 'Paste your Spotify or SoundCloud link in the panel.' }, { anchor: 'listen' }),
        s('media', { eyebrow: 'The story', heading: 'Written in *one winter*', body: 'Say where and how the record was made, and what you hope people hear in it.', side: 'left', shape: 'square' }, { tone: 'soft' }),
        s('video', { heading: '*Watch*', caption: 'Your newest video.' }),
        s('steps', { heading: 'On *tour*', style: 'timeline', items: [{ label: 'Apr 4', title: 'Riverton', text: 'The Lantern Room. Doors at 7.' }, { label: 'Apr 11', title: 'Eastport', text: 'Harbor Hall with special guests.' }, { label: 'Apr 19', title: 'Millbrook', text: 'The hometown show.' }] }, { anchor: 'tour', tone: 'soft' }),
        s('quotes', { heading: 'What they are *saying*', items: [{ quote: 'Add a line from a review, a radio host or a fan.', name: 'Who said it' }] }),
        s('products', { heading: '*Merch*', columns: '2', items: [{ name: 'Paper Lanterns on vinyl', price: '28', description: 'Pressed on warm amber vinyl.', badge: 'New' }, { name: 'Tour shirt', price: '24', description: 'Soft cotton, printed locally.' }] }, { tone: 'soft' }),
        s('signup', { heading: 'Join the *inner circle*', text: 'First listens, presale codes and letters from the road.' }),
        s('contact', { heading: '*Bookings*', text: 'For shows, press and collaborations.' }),
      ]],
    ]),
  },
  publication: {
    label: 'Newsletter or publication', note: 'Free posts for everyone, full posts for subscribers, a free and a paid level, and a private feed for each subscriber.',
    create: () => point(assemble('journal', [
      ['Home', [
        s('hero', { layout: 'editorial', eyebrow: 'A newsletter', heading: 'Writing worth *paying for*', text: 'Say in a sentence what you write about and who it is for. Read the first part of every post free.', buttons: [{ label: 'Subscribe', href: '', style: 'primary' }] }),
        s('posts', { heading: 'Latest *posts*', layout: 'list', access: 'tier', accessName: 'paid', archiveDays: '', items: [
          { title: 'Welcome: what this is and who it is for', date: '2026-11-03', summary: 'A free first post that says what you will get.', body: 'Introduce yourself and say what you will write about.', access: 'free' },
          { title: 'The first subscriber post', date: '2026-11-10', summary: 'A teaser people can read before they subscribe.', body: 'The free start of the post is written here. Readers see it before they sign in.\n\n[paywall]\n\nThe rest of the post goes here. It is kept on your own server and goes only to subscribers.' },
          { title: 'Another post for subscribers', date: '2026-11-17', summary: 'Another short teaser.', body: 'A few free lines to make people want more.\n\n[paywall]\n\nThe part that subscribers get.' },
        ] }),
      ]],
      ['Subscribe', [
        s('plans', { heading: 'Choose how to *read*', intro: 'Free readers get the start of every post. Paid readers get everything, and a private feed of their own.', items: [
          { name: 'Free', price: '0', period: '', description: 'The start of every post', features: 'Every free post\nThe start of each subscriber post\nThe public feed', buttonLabel: 'Sign up free', href: '' },
          { name: 'Paid', price: '8', period: 'per month', description: 'Everything, as it comes out', features: 'Every full post\nThe archive\nA private feed for your reader app', buttonLabel: 'Subscribe', href: '', highlight: true, badge: 'Most popular' },
        ], note: 'Use your own payment link from Stripe, Gumroad or similar. Cancel any time from your account.' }),
      ]],
      ['Account', [s('account', { heading: 'Your *account*', text: 'Sign in with your email to manage your subscription and get your private feed.', feed: true })], { slug: 'account' }],
      ['About', [s('text', { heading: 'About *this publication*', body: 'Tell people who writes it and why.' })]],
    ], { members: { tiers: [{ id: 'free', label: 'Free', url: '' }, { id: 'paid', label: 'Paid', url: '' }] } }), 0, 1),
  },
  course: {
    label: 'Course or lessons', note: 'Lessons that open week by week for people who join, with a free first lesson and a paid course.',
    create: () => point(assemble('journal', [
      ['Home', [
        s('hero', { layout: 'center', eyebrow: 'An online course', heading: 'Learn *step by step*', text: 'Say what people will be able to do at the end. One lesson opens each week, from the day they join.', buttons: [{ label: 'See the lessons', href: '', style: 'primary' }] }),
        s('plans', { heading: 'Join the *course*', items: [
          { name: 'The whole course', price: '49', period: 'once', description: 'Every lesson, as it opens', features: 'Four lessons\nOne opens each week\nYour own progress page', buttonLabel: 'Join', href: '', highlight: true },
        ] }),
      ]],
      ['Lessons', [
        s('posts', { heading: 'The *lessons*', layout: 'list', dates: false, feed: false, access: 'tier', accessName: 'paid', items: [
          { title: 'Lesson 1: Getting started', summary: 'Free for everyone. Start here.', body: 'The first lesson, free for everyone.', access: 'free' },
          { title: 'Lesson 2: The basics', summary: 'Opens a week after you join.', body: 'A free introduction to the lesson.\n\n[paywall]\n\nThe lesson itself.', drip: '7' },
          { title: 'Lesson 3: Going further', summary: 'Opens two weeks after you join.', body: 'A free introduction to the lesson.\n\n[paywall]\n\nThe lesson itself.', drip: '14' },
          { title: 'Lesson 4: Putting it together', summary: 'Opens three weeks after you join.', body: 'A free introduction to the lesson.\n\n[paywall]\n\nThe lesson itself.', drip: '21' },
        ] }),
      ]],
      ['Account', [s('account', { heading: 'Your *account*', text: 'Sign in with your email to see your lessons and your receipts.', feed: false })], { slug: 'account' }],
    ], { members: { tiers: [{ id: 'free', label: 'Free', url: '' }, { id: 'paid', label: 'Course', url: '' }] } }), 0, 1),
  },
  recipes: {
    label: 'Recipe blog', note: 'Recipes with photos, servings you can change, cook mode, print cards, a recipe index with search and a shopping list.',
    create: () => point(point(assemble('hearth', [
      ['Home', [
        s('hero', { layout: 'split', eyebrow: 'From our kitchen', heading: 'Food worth *making again*', text: 'Simple recipes, written the way we cook them. Change the servings, switch to metric, and keep a shopping list.', buttons: [{ label: 'Browse the recipes', style: 'primary' }, { label: 'Your shopping list', style: 'secondary' }] }),
        s('recipeindex', { heading: 'The *recipes*', sort: 'newest', filters: true }),
        s('cta', { heading: 'Cooking with the *phone propped up?*', text: 'Open any recipe and choose Cook mode: the text gets bigger, you can tick things off and the screen stays on.', buttons: [] }, { tone: 'soft' }),
      ]],
      ['Recipes', [s('recipeindex', { heading: 'All the *recipes*', intro: 'Search, or narrow them down by course, cuisine, diet or tag.', group: 'course', sort: 'az' })], { slug: 'recipes' }],
      ['Seeded loaf', [s('recipe', {
        heading: 'Seeded *loaf*', intro: 'A soft, nutty sandwich loaf with one rise in the tin. No special equipment.', author: 'Your name', date: '2026-11-20',
        prepTime: '20', cookTime: '35', totalTime: '125', servings: '12', makes: 'slices', course: 'Bread', cuisine: 'Home baking', diet: 'Vegan', tags: 'baking, sandwich',
        story: 'Write a few warm sentences about the recipe here: where it came from, who it feeds, what you change when you make it again. “Jump to recipe” skips straight past them.',
        ingredients: '500 g strong bread flour\n1 1/2 tsp fine salt\n2 tsp instant yeast\n350 ml warm water\n2 tbsp olive oil\n# For the seeds\n3 tbsp sunflower seeds\n2 tbsp pumpkin seeds\n1 tbsp sesame seeds',
        steps: [
          { text: 'Mix the flour, salt, yeast and half of the seeds in a large bowl. Add the water and oil and stir to a shaggy dough.', image: '' },
          { text: 'Knead for ten minutes, until smooth and springy. Cover and leave somewhere warm for an hour, until doubled.', image: '' },
          { text: 'Shape into a log, roll the top in the rest of the seeds and set it in a greased loaf tin. Leave for thirty minutes.', image: '' },
          { text: 'Bake at 220°C (425°F) for 35 minutes. It is done when the bottom sounds hollow when tapped. Cool before slicing.', image: '' },
        ],
        notes: '- Keeps three days in a bread bin.\n- Slice and freeze it for toast.',
        nutrition: 'Calories: 190\nFat: 5 g\nCarbohydrates: 30 g\nProtein: 6 g',
      })], { slug: 'seeded-loaf' }],
      ['Olive bread', [s('recipe', {
        heading: 'Olive *bread*', intro: 'A rustic loaf with olives and rosemary, baked in a pot.', author: 'Your name', date: '2026-11-12',
        prepTime: '15', cookTime: '40', totalTime: '195', servings: '8', makes: 'slices', course: 'Bread', cuisine: 'Mediterranean', diet: 'Vegan', tags: 'baking, no-knead',
        story: '',
        ingredients: '3 cups plain flour\n1 tsp salt\n1/2 tsp instant yeast\n1 1/2 cups cool water\n1 cup pitted olives, halved\n2 sprigs rosemary',
        steps: [
          { text: 'Stir the flour, salt and yeast. Add the water and mix until no dry flour is left. Fold in the olives and rosemary.', image: '' },
          { text: 'Cover and leave for twelve hours or overnight, until bubbly.', image: '' },
          { text: 'Heat a lidded pot in the oven at 230°C (450°F). Tip in the dough, put the lid on and bake for 30 minutes. Take the lid off and bake for 10 more.', image: '' },
        ],
        notes: 'Pat the olives dry first, so the dough stays tight.', nutrition: '',
      })], { slug: 'olive-bread' }],
      ['Sandwich plate', [s('recipe', {
        heading: 'Sandwich plate with *quick pickles*', intro: 'Crunchy chickpea sandwiches with pickled cucumber, ready in twenty minutes.', author: 'Your name', date: '2026-11-03',
        prepTime: '20', cookTime: '0', servings: '2', makes: '', course: 'Lunch', cuisine: 'Home cooking', diet: 'Vegetarian', tags: 'quick, no-cook',
        story: '',
        ingredients: '1 can (14 oz) chickpeas, drained\n2 tbsp mayonnaise\n1 tsp mustard\n4 slices bread\n1 handful salad leaves\n# For the pickles\n1 cucumber, sliced\n1/2 cup white vinegar\n1 tsp sugar\n1/2 tsp salt',
        steps: [
          { text: 'Stir the vinegar, sugar and salt until dissolved. Pour over the cucumber and leave while you make the rest.', image: '' },
          { text: 'Mash the chickpeas with the mayonnaise and mustard, leaving some texture.', image: '' },
          { text: 'Pile onto the bread with the leaves. Serve with the pickles on the side.', image: '' },
        ],
        notes: '', nutrition: '',
      })], { slug: 'sandwich-plate' }],
      ['Shopping list', [s('recipelist', { plan: true, heading: 'Your *shopping list*', intro: 'Open a recipe and choose “Add to shopping list”. It is kept on this device. Tick things off in the shop.' })], { slug: 'shopping-list' }],
    ]), 0, 1), 0, 5, 1),
  },
  blank: {
    label: 'Blank page', note: 'Start from nothing and build it your way.',
    create: () => assemble('daylight', [['Home', [s('hero', { heading: 'Make it *yours*' })]]]),
  },
};

/** The sample photos each starting point opens with. Pages about you stay empty. */
const STARTER_PHOTOS = {
  portfolio: 'portfolio', business: 'trade', restaurant: 'cafe', shop: 'shop', funnel: 'guide', launch: 'goods',
  recipes: 'recipes', publication: 'brand', course: 'guide', creator: 'music', brand: 'brand', professional: 'professional', album: 'music', event: 'event',
};

export function createStarter(id, name, { photos } = {}) {
  const key = Object.hasOwn(STARTERS, id) ? id : 'blank';
  const site = addSamplePhotos(STARTERS[key].create(), photos ?? STARTER_PHOTOS[key]);
  if (name?.trim()) site.meta.name = name.trim();
  return site;
}
