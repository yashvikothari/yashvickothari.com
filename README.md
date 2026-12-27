# yashvickothari.com

Portfolio and technical writing site for Yashvi Kothari. Static Astro build, private S3 origin, CloudFront with origin access control, and a GitHub Actions deploy role that uses OIDC instead of long-lived keys.

## Stack

- Astro static output, Tailwind CSS, TypeScript
- React only for the incident simulator at `/challenge/`
- Content from local Markdown, manual posts, and a daily sync of Dev.to, Hashnode, and Medium
- AWS: S3, CloudFront, ACM, IAM OIDC. Region `ap-south-1` for the bucket, `us-east-1` for the CloudFront certificate

## Architecture

```text
Browser
  -> CloudFront (HTTPS, OAC, security headers)
    -> private S3 bucket

GitHub Actions (main)
  -> OIDC role
    -> npm ci && npm run build
    -> s3 sync
    -> CloudFront invalidation

Daily sync
  -> scripts/sync-content.mjs
  -> commit src/data/synced-posts.json when it changes
  -> call the deploy workflow
```

Pages: Home, Projects, Blog, Resume, and The Yashvi Challenge. Hashed files under `_astro/` are cached for a year. HTML is served with `max-age=0, must-revalidate`.

## Local development

```bash
npm install
npm run dev
```

`npm run dev` serves the site at `http://localhost:4321`.

```bash
npm run build
npm run preview
npm run sync-content
```

`npm run build` typechecks, then writes `dist/`. `npm run preview` serves that build. `npm run sync-content` refreshes `src/data/synced-posts.json`. If one upstream feed fails, previously synced posts from that source stay in the file.

Content files:

- `src/data/profile.json`
- `src/data/projects.json`
- `src/data/experience.json`
- `src/data/certifications.json`
- `src/data/manual-posts.json`
- `src/data/synced-posts.json`
- `src/content/blog/` for local Markdown or MDX

## Deploy and infrastructure

Workflows live in `.github/workflows/`. Deploy assumes `AWS_ROLE_ARN` in `ap-south-1`, syncs `dist/` to `S3_BUCKET_NAME`, and invalidates `CLOUDFRONT_DISTRIBUTION_ID`.

Terraform layout, the two-step certificate apply, and remote state bootstrap are documented in [infra/README.md](infra/README.md).
