variable "bucket_name" {
  type        = string
  description = "Globally unique name for the private site bucket."
}

variable "cloudfront_distribution_arn" {
  type        = string
  description = "CloudFront distribution ARN allowed to read objects through Origin Access Control."
}
