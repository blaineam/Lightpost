# Holiday cheer

Holiday cheer decorates your site for the seasons: strings of lights, drifting snow, falling leaves, a short greeting. It can follow a **calendar** or be **switched on by hand**, and it never needs you to publish again.

## Turn it on

In the editor, open **Design**, then **Holiday cheer**.

- **Off.** No decorations. The default.
- **On a calendar.** Tick the occasions you celebrate. Each visitor's browser checks its own date, so decorations arrive and leave on time with nothing for you to do.
- **Switched on now.** One occasion, shown to everyone until you switch it off.

## Occasions

Porchlight knows [18 occasions](reference/holiday-occasions.md), from New Year to winter. Each has a greeting you can rewrite, optional dates, and a choice of what drifts by.

- **Dates** are `MM-DD` to repeat every year (`12-24`), or `YYYY-MM-DD` for one time only (`2027-03-14`). Leave them empty to use the usual dates.
- **Easter** and **US Thanksgiving** are calculated.
- **Lunar New Year, Ramadan, Eid and Hanukkah** use the calendars built into browsers. They can differ by a day from local observance, and Lunar New Year and Hanukkah may begin on the eve.
- **Diwali** needs dates from you, because browsers have no calendar for it. So does **Your own occasion**, for a birthday, an opening or a sale.

## What drifts by

Snow, confetti, hearts, petals, leaves, stars, clovers, rising lanterns, fireflies, bats, crescent moons, or nothing. A string of lights can run along the top of the page.

## Respect for visitors

- People who ask their device for less motion see **no drifting shapes**. The greeting and lights remain.
- Visitors can switch decorations off for the year, and the browser remembers.
- A page can **opt out** in its own settings, which suits checkout or legal pages.

## In the site file

```json
"cheer": {
  "mode": "schedule",
  "lights": true,
  "falling": true,
  "greet": true,
  "items": [
    { "id": "winter", "from": "", "to": "", "greeting": "Warm wishes from all of us", "effect": "snow" },
    { "id": "custom", "from": "06-14", "to": "06-21", "greeting": "Our tenth birthday week!", "effect": "confetti" }
  ]
}
```

| Setting | Meaning |
|---|---|
| `mode` | `off`, `schedule` or `on`. |
| `now` | With `mode: "on"`, the occasion to show. |
| `lights`, `falling`, `greet` | Show the string of lights, the drifting shapes, the greeting. |
| `items[].id` | An occasion id from the [list](reference/holiday-occasions.md). |
| `items[].from`, `to` | Dates, as above. Empty uses the usual dates. |
| `items[].greeting`, `effect` | Your words; what drifts by. Empty uses the occasion's own. |

To keep one page free of decorations, set `"noCheer": true` on that page.
