# History and backup

Lightpost helps you feel safe about publishing: it shows what will change before anything goes online, keeps a list of earlier versions, and makes one-file backups of your whole site.

## See what will change before you publish

Press **Publish my website**. Before anything is sent, a window called **What will change** compares your draft with the site that is online now and lists the differences in plain words:

- pages added, removed, renamed or reordered, with how many sections they had
- sections added, removed, moved or edited, with the page name and which settings changed (for example “Changed the Welcome banner section on “Home”: Headline, Photo”)
- pictures and files added, removed or changed
- the menu, header, footer, design and site settings

Under **Before you go live**, the same checks as the Publish tab list anything worth fixing (an empty page, leftover starter text, a missing description), each with its own **Show me**. They never stop you from publishing; only problems that must be fixed do.

Press **Show me** beside a change to close the window and open that section in the editor. Press **Publish now** to go ahead, or **Not yet** to keep editing. If Lightpost cannot reach the online copy, it says so and you can still publish.

## Earlier versions and drafts

On the **Publish** tab, press **See earlier versions and drafts**. The list has:

- **Published versions**, taken from GitHub's own history of your site. Each has its date, GitHub's note and a one-line summary of what it changed compared with the version before it.
- **Drafts on this device**, the named copies you saved, each with a summary of what opening it would change.
- **From your last backup**, the list of published versions that was saved in your most recent backup file.

**Compare with my site** lists, in the same plain words as the publish review, what restoring that version would change in what you have now (with **Show me** buttons). Tick the box beside any two versions or drafts and press **Compare the two I picked** to see what changed from the first you picked to the second. **Restore one page** lists the pages of that version and brings back just the one you choose, where it stood (or at the end, if you had deleted it), with its pictures (fetched from that published version if this device no longer has them, and you are told if one cannot be found). Everything else on your site stays as it is. **Preview** opens a read-only outline of the version's pages and sections. **Restore** loads that version into the editor after asking you first. It never changes what is online, and **Undo** brings back what you had. Press **Publish my website** if you want the restored version to go live.

## Back up my whole site

**Back up my whole site** downloads one ZIP file with your pages, pictures, saved drafts and the list of published versions. Inside, `content/` is laid out exactly like your website's repository, so the file is also a valid copy of the site. Lightpost will not make a backup if your site contains something that looks like a secret key (a token or password), because everything in a website is public.

## Restore from a backup

**Restore from a backup** checks the whole file before it replaces anything:

- It must be a Lightpost backup of a format this version knows. A backup made by a newer version asks you to update the editor.
- It must hold a readable site and readable drafts.
- It is refused if it contains something that looks like a secret key.
- Code in a backup is left out unless you knowingly keep it.

If it passes, you are told what it holds (pages, pictures, drafts) and asked to confirm. The restored site replaces what is on screen and **Undo** brings your previous work back. Saved drafts are added next to your own; a draft that is different but has the same identity is kept as “… (restored)” and never overwrites yours.

## Check a backup without restoring it

**Check a backup file** opens a backup and shows what is inside: the site's name, when it was made, how many pages, picture files, drafts and listed versions it holds, and whether any picture files are missing. If a site is open, it also lists what is different from your site now. Nothing is changed, so it is a safe way to be sure a backup is good before you need it.

## Be reminded to back up

Under **Back up my whole site**, the Publish tab shows when you last made a backup on this device. **Remind me to back up** can be set to **Every week** or **Every month**. When you open the editor and a backup is overdue, a note offers **Back up now**. It is off by default, and the reminder only lives on this device.
