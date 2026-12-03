# When something goes wrong

**My changes are not on the website.** Wait two minutes, then reload while
holding Shift. In your repository, open **Actions** and look at the latest
**Publish website** run.

**Publishing failed.** Most often **Settings → Pages → Source** is not set to
**GitHub Actions**.

**"GitHub did not accept the access token."** It expired or was deleted. Make a
new one ([step 4](02-publish-with-github.md)).

**"The token is not allowed to do that."** It needs **Contents: Read and write**,
and your website repository must be selected.

**"Someone published from another device."** Choose which version wins. The other
stays under **See earlier versions and drafts**.

**The editor is empty on my other computer.** Work saved "on this device" stays
there. Open your site from GitHub, or restore a backup.

**My work disappeared.** Browsers can clear saved data, and private windows never
keep it. Use **See earlier versions and drafts** or a backup file.

**A picture is missing.** The device you published from did not have it. Add it
again and publish.

**My domain shows an error.** DNS changes can take a day. Check the records in
[Use your own domain](05-your-own-domain.md) and that the cloud is grey.

**Inner pages fail on Amazon.** Add the CloudFront Function in
[the S3 guide](04-publish-with-s3.md).

**A form does nothing.** Check the form service address and field names, and the
service's own spam folder.

**My custom code broke the site.** Delete it under **Settings → Advanced**, or
restore an earlier version, then publish.

Still stuck? Open an issue at
<https://github.com/blaineam/lightpost/issues>. **Never include a token, a
password or your seller key.**
