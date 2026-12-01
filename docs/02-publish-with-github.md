# Publish with GitHub (recommended)

You will end up with a free website and an editor you can open on any computer,
tablet or phone. You only set this up once. Allow about 15 minutes.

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

## 2. Make your own copy of Porchlight

1. Open <https://github.com/blaineam/porchlight>.
2. Press **Use this template**, then **Create a new repository**.
3. **Repository name:** this becomes the end of your address. `my-website` gives
   you `https://yourname.github.io/my-website/`.
   Naming it exactly `yourname.github.io` gives you the shorter
   `https://yourname.github.io/`.
4. Choose **Public**.
5. Press **Create repository from template**.

## 3. Switch on free hosting

1. In your new repository, open **Settings**.
2. In the left column, under "Code, planning, and automation", press **Pages**.
3. Under "Build and deployment", set **Source** to **GitHub Actions**.
4. Open the **Actions** tab, choose **Publish website**, press **Run workflow**.
   (If GitHub asks you to enable workflows first, agree.)

After a minute or two your starter page is live. Add `studio/` to the end of its
address to open **your** editor, for example
`https://yourname.github.io/my-website/studio/`. Bookmark it.

## 4. Make an access token

A token is a limited password that lets the editor save to your website, and
nothing else.

1. In the editor, open **Publish** and press **Create your access token**. It
   opens GitHub with most boxes already filled in.
2. Under **Repository access**, choose **Only select repositories** and pick
   your website repository. This step matters: it limits what the token can
   touch.
3. Check that **Contents** is "Read and write" and **Actions** is "Read-only".
4. Choose how long it lasts. When it expires, you make a new one the same way.
5. Press **Generate token** and copy it. GitHub shows it only once.

## 5. Connect and publish

1. Back in the editor, type your repository as `yourname/my-website`.
2. Paste the token.
3. On a shared computer, **untick** "Remember me on this device".
4. Press **Connect**, then **Publish my website**.

The editor tells you when the new version is live.

## Editing later, from anywhere

Open your `…/studio/` address on any device. Choose **Open my website from
GitHub** and paste a token (you can make one per device). If you changed your
site on two devices, Porchlight asks which version to keep. The other one stays
under **Earlier versions**.

## If your token is lost or stolen

Go to GitHub → your picture → **Settings** → **Developer settings** →
**Personal access tokens** → **Fine-grained tokens**, delete it, and make a new
one.

## Free-plan limits worth knowing

GitHub's published limits at the time of writing: a published site of up to
1 GB, a soft limit of 100 GB of visitor traffic a month, and single files no
larger than 100 MB. Porchlight keeps each upload under 25 MB. GitHub Pages is
not meant for running a large online business; read GitHub's current terms if
you plan to sell a lot.

## Getting new Porchlight features

**Actions** → **Update Porchlight** → **Run workflow**. It replaces the program
and leaves your website content alone. The update comes from the main Porchlight
repository, so only run it if you trust that source.
