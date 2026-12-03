# Publish with GitHub (recommended)

You will end up with a free website and an editor you can open on any computer,
tablet or phone. You only set this up once. Allow about 15 minutes.

> **Prefer not to do this by hand?** The **Lightpost Helper** does the technical part for you
> (it buys your domain, turns on hosting and sets up the settings, with every step explained).
> Find it on the Publish tab of the editor, and read how it works in
> [your own domain](05-your-own-domain.md). The steps below are the same thing done by hand.

Button names on other companies' websites change now and then. If one is not
where this says, look nearby for similar words.

> **Good to know:** free GitHub Pages hosting needs a **public** repository.
> That means anyone could read the files your website is made from. Never put
> anything secret in your site. (Password-protected pages are encrypted even in
> those files, see [private pages](09-private-offline-advanced.md).)

## 1. Make a GitHub account

Go to <https://github.com/signup>. Your username becomes part of your free web
address, so choose one you are happy to share. Turn on two-factor sign-in when
GitHub offers it.

## 2. Make your own copy of Lightpost

1. Open <https://github.com/blaineam/lightpost>.
2. Press **Use this template**, then **Create a new repository**.
3. **Repository name:** this becomes the end of your address. `my-website` gives
   you `https://yourname.github.io/my-website/`.
   Naming it exactly `yourname.github.io` gives you the shorter
   `https://yourname.github.io/`.
4. Choose **Public**.
5. Press **Create repository from template**.

## 3. Switch on free hosting

You do this from the editor in step 5: after you connect, press **Turn on free
hosting**. It does the Pages settings and starts the first build for you.

## 4. Make an access token

A token is a limited password that lets the editor save to your website, and
nothing else.

1. In the editor, open **Publish** and press **Create your access token**. It
   opens GitHub with most boxes already filled in.
2. Under **Repository access**, choose **Only select repositories** and pick
   your website repository. This step matters: it limits what the token can
   touch.
3. Check that **Contents**, **Pages** and **Actions** are "Read and write".
4. Choose how long it lasts. When it expires, you make a new one the same way.
5. Press **Generate token** and copy it. GitHub shows it only once.

## 5. Connect and publish

1. Back in the editor, type your repository as `yourname/my-website`.
2. Paste the token.
3. On a shared computer, **untick** "Remember me on this device".
4. Press **Connect**, then **Turn on free hosting** under **Put my website online**.
5. Press **Publish my website** whenever you change something.

The editor first lists what will change compared with what is online, with a **Show me**
button for each change, and publishes only when you press **Publish now**. It tells you when
the new version is live. See [History and backup](20-history-and-backup.md).

## Editing later, from anywhere

Open your `…/edit/` address on any device. Choose **Open my website from
GitHub** and paste a token (you can make one per device). If you changed your
site on two devices, Lightpost asks which version to keep. The other one stays
under **See earlier versions and drafts**.

## If your token is lost or stolen

Go to GitHub → your picture → **Settings** → **Developer settings** →
**Personal access tokens** → **Fine-grained tokens**, delete it, and make a new
one.

## Free-plan limits worth knowing

GitHub's published limits at the time of writing: a published site of up to
1 GB, a soft limit of 100 GB of visitor traffic a month, and single files no
larger than 100 MB. Lightpost keeps each upload under 25 MB. GitHub Pages is
not meant for running a large online business; read GitHub's current terms if
you plan to sell a lot.

## Getting new Lightpost features

**Actions** → **Update Lightpost** → **Run workflow**. It replaces the program
and leaves your website content alone. The update comes from the main Lightpost
repository, so only run it if you trust that source.
