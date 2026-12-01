# Publish with Amazon S3 and CloudFront

This is the most technical option. If you are unsure, use
[GitHub](02-publish-with-github.md) or [Cloudflare](03-publish-with-cloudflare.md).

> Amazon can charge money. Read the current
> [CloudFront pricing page](https://aws.amazon.com/cloudfront/pricing/) first.
> At the time of writing there is a flat-rate **Free** plan with monthly limits,
> which accounts using the AWS Free Tier cannot use. Set a billing alert.

## 1. Create a bucket and upload

1. In the S3 console, create a bucket. **Leave "Block all public access" on.**
   Visitors will reach it only through CloudFront.
2. In the Porchlight editor, **Download my website (.zip)**, unzip it, and upload
   everything inside (not the folder itself) to the bucket.

## 2. Create the CloudFront distribution

1. CloudFront → **Create distribution** → choose a single website → origin type
   **Amazon S3** → **Browse S3** → pick your bucket.
2. Keep **Use recommended origin settings**. This sets up private access (Origin
   Access Control). Use the ordinary bucket, not the "website endpoint".
3. After creating it: **Settings** (General) → **Edit** → **Default root
   object:** `index.html`.

## 3. Make inner pages work (required)

The default root object only covers the home page. Without this step, pages such
as `/about/` show an error.

CloudFront → **Functions** → **Create function**, paste, **Publish**, then
associate it with your distribution's default behaviour as **Viewer request**:

```js
function handler(event) {
  var request = event.request;
  var uri = request.uri;
  if (uri.endsWith('/')) {
    request.uri += 'index.html';
  } else if (!uri.split('/').pop().includes('.')) {
    request.uri += '/index.html';
  }
  return request;
}
```

Under **Error pages**, send 403 and 404 to `/404.html` with response code 404.

CloudFront does not read the `_headers` file. If you want those security headers,
add them with a CloudFront response headers policy. Every page also carries its
own Content-Security-Policy.

## 4. Your own domain

Request a certificate in AWS Certificate Manager in the **us-east-1** region,
add your domain to the distribution, then point your DNS at the distribution.

## 5. Optional: update automatically from GitHub

No long-lived Amazon keys are needed, and none should ever be pasted into the
editor.

1. In IAM, add GitHub's OpenID Connect provider and create a role that only your
   repository's `main` branch may assume. Amazon and GitHub both document this as
   "OIDC with GitHub Actions".
2. Allow that role only: list, put and delete objects in your bucket, and
   `cloudfront:CreateInvalidation` on your distribution.
3. In your repository: **Settings** → **Secrets and variables** → **Actions** →
   **Variables**, add:

| Variable | Example |
|---|---|
| `S3_BUCKET` | `my-website-bucket` |
| `AWS_REGION` | `us-east-1` |
| `AWS_ROLE_ARN` | `arn:aws:iam::123456789012:role/porchlight-publish` |
| `CLOUDFRONT_DISTRIBUTION_ID` | `E1234567890` |

Each publish now uploads to S3 and refreshes CloudFront. **The upload deletes
files in the bucket that are not part of your website**, so give it a bucket of
its own.
