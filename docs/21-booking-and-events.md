# Bookings, events, RSVPs, tickets and a gift list

Five sections for sites that take bookings, hold events or plan a wedding. The **Events** section needs nothing but the site itself. The other four count things (what is free, what is left, who answered), which a static website cannot do alone, so they use your own **Lightpost server** (the edge: see [Forms, sign-ups and a help desk](17-contact-forms-maps-social.md)). It runs in your own Cloudflare account. Nobody else sees your guests, and Lightpost never takes a payment.

Before the four live sections show to visitors you need to:

1. Set up your server in the Lightpost Helper and paste its address in **Grow**, under "Forms, sign-ups and visit counts on your own server".
2. Add the section, fill it in, and open **Grow**, **Bookings, RSVPs, tickets and gift lists**. Type your admin key and press **Send my setup to my server**. Do this again after you change opening hours, ticket limits or gifts.

## Events

Add **Events** and list each event: name, date (year-month-day, like `2027-06-14`), start and end time, place, address and a few words. Events are shown soonest first and ones that are over are dropped when you next publish (tick **Keep events that are over** to keep them). Each event has an **Add to calendar** button that downloads a calendar file (`.ics`) that Apple Calendar, Google Calendar and Outlook open. The time is the time on the clock where the event is. An event with no time is a whole-day event. Set **Repeats** (every week, every two weeks, or every month on the same date) and, if it should end, **Stop repeating after**; the page then lists the next dates, each with its own calendar file (a month with no such date, like the 31st, is skipped, and up to 60 dates are made). For an event page of its own, put the section on a page by itself.

## Booking (appointments and rooms)

Add **Booking**. Choose your time zone (a place name such as `Europe/Paris`), how long each time is, and type your opening hours, one line for each group of days:

```
Mon-Fri 9:00-12:00, 13:00-17:00
Sat 10:00-14:00
```

Add **days off** as dates, and, for rooms or people, one per line under **Rooms or people**. Each can be booked separately. **Notice needed** hides times that are too soon, and **How far ahead** limits the calendar. Visitors pick a day, a time and (for rooms) a room, then give their name and email. A time that is taken disappears for everyone else, even when two people press the button together, and one email address can hold five upcoming bookings. Visitors get a private link to **see, change or cancel** their booking: it shows the booking, offers an **Add to calendar** file, lets them pick another time (their old one is freed for someone else) and cancel. You can cancel one in the editor too.

A time that is full is still shown, marked **Full**. A guest can choose it and **join the waiting list**; when a place frees up they are emailed once, and the place goes to whoever takes it first.

## RSVP

Add **RSVP** for a wedding or any invitation. Guests answer yes, no or maybe. Choose **Most people in one answer** (more than one lets a guest add the names of the people coming with them), an optional overall limit, an **answer by** date, and **meal choices**, one per line, which each person picks from. The first answer from an email shows the guest a **personal link**: opening it fills the form with their answer to change it (and frees their place for the waiting list if they are bringing fewer). Answering again with the same email also replaces the earlier answer, and nothing on the page shows who has already answered. When the event is full a guest can join a **waiting list** instead, and is emailed once if someone drops out.

**Seats and tables.** In the RSVP list each guest has a **Seat or table** box: type "Table 4" (or anything) and press **Save seat**. It shows in the printed list and the spreadsheet, and the guest sees it at the top of their personal link ("Your seat or table: Table 4"), so there is nothing to look up at the door.

## Event tickets

Add **Event tickets**. List each ticket type with its price in words, whether it is free, how many there are in all, and the most in one order. When a type sells out it is greyed and cannot be ordered, even by two people at once. Lightpost does **not** process payment. Paste your own Stripe, PayPal or similar link as the **Payment link**; the buyer is sent there after ordering, and you mark the order paid yourself in the editor. Every order gets an 8 letter code that the buyer sees, with the same code as a **QR code** picture, to show at the door. A guest can **cancel a free or not yet paid ticket** from their own ticket page (it asks twice), which gives the tickets back to the next person waiting; a ticket you have marked **paid** can be cancelled only by you, in the editor, because Lightpost never handles the money. A guest can also **give a ticket to someone else** (free, unpaid or paid) from their ticket page: they type the new person's name and email, the ticket gets a new code and link, the old QR code and link stop working at once, and the new person is emailed the ticket. A ticket already checked in at the door cannot be handed on. Sold-out tickets offer a **waiting list** too; the first person waiting is told when enough tickets come back.

At the event open the panel, pick the section, type the **Code at the door** and press **Check in**, or press **Scan with the camera** and hold the ticket up: it checks the person in as soon as it reads the code. The camera button appears only where the browser can read QR codes (Chrome and Edge can; **Safari on iPhone cannot**), and where it cannot, the panel says so and the typed code is the way: it is the short code printed under the QR code on the ticket, and it works with spaces, dashes or small letters, and with the Enter key. It says who it is and how many have come in. Part of an order can be let in too, and a cancelled order never can.

## Gift registry

Add **Gift registry** and list the gifts: name, a link to where to buy it, a price in words and how many you would like. Guests press **Reserve this gift** or **I bought this gift** and give their name and email. Nobody can take more than are left, so a gift is not bought twice. The page shows only what is left, never who chose it, so a gift can stay a surprise. Their browser remembers the choice so they can mark a reserved gift as bought or give it back. You see every choice, with names, in the editor. **Download thank-you list** and **Print the thank-you list** give one line for each guest with everything they chose (a reservation is marked as one, and a chipped-in amount is shown), with a tick box on the printed page for each note you write. A gift is kept by its name: renaming one counts as a new gift. Tick **Group gift** for something people give towards together (a bike, a trip): there is no limit, each person says what they will give, the page shows only how many are chipping in, and you see each name and amount in the editor.

## Your own calendar

Under a Booking section's list, **Calendar address** is a private web address. Add it to Apple Calendar, Google Calendar or Outlook (as a subscribed calendar) and every booking shows up there, with the guest's name, room and contact details, and cancelled ones disappear. Anyone who has the address can read the bookings, so treat it like a password. **Open in my calendar app** subscribes your phone or computer in one press. If it was shared by mistake, press **Make a new address**: the old one stops working at once. Lightpost's server keeps no log of it.

## Writing to your guests

Under a guest list, **Message your guests** sends one email to everyone on it: the people who said yes (or everyone who answered), the people with a free or paid ticket (or everyone with an order), or the people with an upcoming booking. This is for messages about the event only (a changed time or place, parking, a reminder), **not for marketing or newsletters**: guests gave you their address for this event, and each email says so at the foot. Choose who, say where replies should go, write a subject and a message, and press **Send the message**; your site's name goes in the subject and each email ends with a plain line saying why the guest is getting it. A server sends to at most 500 people at a time, 10 times an hour and 1000 people a day, so a mistake or a stolen key cannot become a flood. The button asks you to press once more before anything goes out. Each person gets their own email from your own server, so guests never see each other, and you are told how many it reached. It needs the email service your server already uses for confirmations; without it the panel tells you so.

## Emails and reminders

If your server can send email (the same service as for members: set it up in the Helper) the guest gets a **confirmation** of a booking with their link, an email with the **personal link to their RSVP answer** after their first answer, an email with their **ticket code** and the link back to the ticket, **one reminder the day before**, and a **place opened up** message from a waiting list, in their own language. For this, set the section's address (the editor does it from your site's address when you **Send my setup**), and for RSVP and tickets type the **Day of the event**. Without email nothing is sent and everything else still works.

## Lists for you, and print-outs

In **Grow**, **Bookings, RSVPs, tickets and gift lists**, pick a section and press **Show guests and orders**. You can cancel bookings, delete answers, mark tickets paid, check people in, mark a reserved gift as bought (**Mark as bought**) and remove gift choices. Under each list the **Waiting list** shows who is waiting, who has been told, and lets you take someone off or download it. **Download spreadsheet** saves a CSV file and **Print the list** opens a page made for the printer. The ticket list has a tick box beside each line, ready for the door.

## Spam and limits

Each section has a hidden trap field for robots, limits how many answers one visitor can send in an hour, and caps the size of what is sent. See the [edge API](edge-api.md) for the exact numbers and for every call.
