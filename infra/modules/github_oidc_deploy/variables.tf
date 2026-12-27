variable "github_repository" {
  type        = string
  description = "Repository allowed to assume the deploy role, as ORG/REPO."
}

variable "bucket_arn" {
  type        = string
  description = "ARN of the private site bucket."
}

variable "distribution_id" {
  type        = string
  description = "CloudFront distribution ID the role may invalidate."
}

variable "create_oidc_provider" {
  type        = bool
  description = "Create the GitHub OIDC provider. Set false to look up the provider that already exists in this account."
  default     = true
}

variable "github_oidc_subject" {
  type        = string
  description = "Optional custom GitHub OIDC sub claim override."
  default     = null
}
