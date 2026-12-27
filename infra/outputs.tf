output "bucket_name" {
  description = "Set this as GitHub secret S3_BUCKET_NAME."
  value       = module.site_bucket.bucket_name
}

output "cloudfront_distribution_id" {
  description = "Set this as GitHub secret CLOUDFRONT_DISTRIBUTION_ID."
  value       = module.edge.distribution_id
}

output "cloudfront_domain_name" {
  description = "Default CloudFront hostname, useful before the custom domain is attached."
  value       = module.edge.domain_name
}

output "github_actions_role_arn" {
  description = "Set this as GitHub secret AWS_ROLE_ARN."
  value       = module.github_deploy.role_arn
}

output "acm_certificate_arn" {
  description = "ACM certificate in us-east-1. CloudFront uses it only when enable_custom_domain is true."
  value       = module.edge.certificate_arn
}

output "acm_dns_validation" {
  description = "Create these DNS records, then set enable_custom_domain to true after the certificate is issued."
  value       = module.edge.dns_validation
}
