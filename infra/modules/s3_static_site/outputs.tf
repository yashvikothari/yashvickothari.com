output "bucket_name" {
  description = "Site bucket name."
  value       = aws_s3_bucket.site.bucket
}

output "bucket_arn" {
  description = "Site bucket ARN."
  value       = aws_s3_bucket.site.arn
}

output "bucket_regional_domain_name" {
  description = "Regional REST endpoint used as the CloudFront origin."
  value       = aws_s3_bucket.site.bucket_regional_domain_name
}
