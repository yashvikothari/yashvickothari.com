variable "aws_region" {
  type        = string
  description = "Region for the private S3 bucket and deploy role."
  default     = "ap-south-1"
}

variable "bucket_name" {
  type        = string
  description = "Globally unique name for the private site bucket."
}

variable "domain_name" {
  type        = string
  description = "Apex domain served by CloudFront when the custom domain is enabled."
  default     = "yashvickothari.com"
}

variable "enable_custom_domain" {
  type        = bool
  description = "Attach the us-east-1 ACM certificate and domain aliases. Leave false until DNS validation has issued the certificate."
  default     = false
}

variable "github_repository" {
  type        = string
  description = "GitHub repository allowed to assume the deploy role, as ORG/REPO."

  validation {
    condition     = can(regex("^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$", var.github_repository))
    error_message = "Use ORG/REPO, for example yashvikothari/yashvickothari.com."
  }
}

variable "price_class" {
  type        = string
  description = "CloudFront price class. PriceClass_200 includes Asia, which covers ap-south-1 viewers."
  default     = "PriceClass_200"
}

variable "create_oidc_provider" {
  type        = bool
  description = "Create the GitHub Actions OIDC provider. Set false when this AWS account already trusts token.actions.githubusercontent.com."
  default     = true
}

variable "github_oidc_subject" {
  type        = string
  description = "Optional custom GitHub OIDC sub claim override."
  default     = null
}

