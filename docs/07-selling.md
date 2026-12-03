# Selling

Your website never handles card numbers. The checkout page belongs to Stripe,
PayPal or another payment company. **Never paste a secret key** into your site;
Lightpost blocks the common kinds.

## Get a payment link

- **Stripe:** Dashboard → **Payment Links** → **New** → add your product →
  **Create link**. It starts with `https://buy.stripe.com/`. A link containing
  `/test_` is a test link and cannot take real money.
- **PayPal (business account):** **Pay & Get Paid** → **Create Payment Links and
  Buttons** → fill in → copy the link.

Square, Venmo, Cash App and other `https://` checkout links also work.

Paste the link into the product's **Payment link** box. For sizes or colours,
add **Choices**, each with its own link.

## A product catalog

In a **Shop** section:

- Switch on **search and category filters**.
- Switch on **each product has its own page** for extra photos, full details and
  a shareable address.
- **Export spreadsheet** and **Import spreadsheet** let you edit many products
  at once. Photos stay with products whose names match.

There is no shopping cart that combines items, and no stock counting. Set limits
in your payment company, or mark items **Sold out** and publish. Taxes, shipping,
refunds and the legal pages your country requires are your responsibility.

## Locked digital downloads

Sell a file (up to 25 MB) from a public website. The file is encrypted **on your
device** before it is saved, and only the encrypted copy is ever published.

### Your seller key

The first time, Lightpost makes a **seller key**. Put it in a password manager.

- It never goes into your website, your repository or your backups.
- You need it to make links and codes on another device.
- If you lose it, you must lock your files again with a new key.

### Add a download

1. Add a **Locked download** section and **Choose a file to lock**.
2. Add a price and your payment link.
3. Publish.

### Deliver it

Open **Delivery links and codes**.

**Automatic:** copy the **unlock link**. In Stripe: your payment link →
**After payment** → do not show a confirmation page; redirect customers to your
unlock link. The secret is after the `#`, which browsers do not send to servers,
and the page removes it from the address bar immediately.

**By hand:** type the buyer's email and **Make their code**. Send the code to
them. It works only together with that email.

### Sell a photo's full version

Show a watermarked photo on your site and sell the clean, full-size original as
a locked download. It uses exactly the system above: the same encryption, the
same seller key, the same unlock links and personal codes.

1. Put a watermark on the photo (see
   [Photo helper](06-design-photos-video.md#photo-helper-sizes-and-watermarks)).
2. In **Photos**, press **Watermark and sell…** under it, then **Sell the
   unwatermarked photo**. The photo is encrypted on your device, and a **Locked
   download** section with the photo as its cover is added to the current page.
3. In that section, add your price and your own payment link, then follow
   **Deliver it** above.
4. **Stop selling the full version** removes the locked file and its buy
   sections.

**What this protects:** the original file. It is never on your website in the
clear, and only people you give a code or unlock link to can open it.
**What it cannot do:** stop anyone taking a screenshot of the watermarked copy
that visitors see, or cropping a small mark out of it. The photo is kept at up to
4000 pixels wide, with hidden location data removed.

### What this can and cannot do

| It does | It cannot |
|---|---|
| Keep the file unreadable to people who only visit your site or read your repository | Check that someone actually paid |
| Hide the file's name and contents | Stop a buyer sharing the file once unlocked |
| Tie a personal code to one email address | Stop a buyer sharing their link, or their code and email |
| | Take back access after delivery |

The automatic link is the same for every buyer. It suits low-cost items where
convenience matters. For anything valuable, use a service built for licensing.

If a link leaks, **replace the file** (this makes a new key) and publish. Old
links stop working for the new copy. Copies already downloaded, and earlier
encrypted versions in your repository history, still open with the old link.

Unlock pages carry no analytics or custom scripts.
