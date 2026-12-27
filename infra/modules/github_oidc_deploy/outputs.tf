output "role_arn" {
  description = "IAM role ARN for GitHub Actions."
  value       = aws_iam_role.github_deploy.arn
}

output "oidc_provider_arn" {
  description = "GitHub OIDC provider ARN, created or looked up."
  value       = local.oidc_provider_arn
}
