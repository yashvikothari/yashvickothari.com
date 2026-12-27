# Infrastructure

Terraform for the static site: a private S3 bucket, CloudFront with origin access control, an ACM certificate in us-east-1, and a least-privilege GitHub Actions role.

Root files wire three modules:

- `modules/s3_static_site`: private bucket, versioning, 30-day noncurrent expiration, CloudFront read, and a deny for non-TLS
- `modules/cloudfront_edge`: OAC, viewer-request function, certificate, distribution
- `modules/github_oidc_deploy`: GitHub OIDC trust limited to `main`, scoped to this bucket and this distribution

Default region is `ap-south-1`. The aliased provider `aws.us_east_1` is only for the CloudFront certificate.

Copy the example variables and edit the bucket name if you need a different one:

```bash
cd infra
cp terraform.tfvars.example terraform.tfvars
```

`terraform.tfvars` is gitignored. The example is not.

## Step 1: apply without the custom domain

Keep `enable_custom_domain = false`. This creates the bucket, the CloudFront distribution on its default hostname, and the ACM certificate. CloudFront does not attach the certificate until it is issued.

```bash
terraform init
terraform apply
```

Read `acm_dns_validation` and create those DNS records at the DNS host. Wait until the certificate status is Issued.

Also set these GitHub Actions secrets from the outputs:

- `AWS_ROLE_ARN` from `github_actions_role_arn`
- `S3_BUCKET_NAME` from `bucket_name`
- `CLOUDFRONT_DISTRIBUTION_ID` from `cloudfront_distribution_id`

If this AWS account already has a GitHub Actions OIDC provider, set `create_oidc_provider = false` before the first apply. The module will look up `token.actions.githubusercontent.com` instead of creating a second provider.

## Step 2: attach the domain

After the certificate is issued, set `enable_custom_domain = true` and apply again:

```bash
terraform apply
```

The distribution then serves `yashvickothari.com` and `www.yashvickothari.com`. The viewer-request function returns a 301 from `www` to `https://yashvickothari.com` and keeps the URI. Extensionless paths map to `index.html`. HTTP redirects to HTTPS. Missing objects use `/404.html`.

## Remote state

Local state is the default, so `terraform init` works with `backend.tf` left commented.

To move state to S3:

1. In `ap-south-1`, create a separate private bucket for state. Do not reuse the site bucket.
2. Block public access, enable encryption, and enable versioning on that bucket.
3. Uncomment the backend block in `backend.tf`.
4. Set `bucket` to the state bucket, keep `region = "ap-south-1"`, `encrypt = true`, and `use_lockfile = true`.
5. Run `terraform init -migrate-state`.

`use_lockfile` needs Terraform 1.10 or newer. It locks in the state bucket and does not use DynamoDB.
