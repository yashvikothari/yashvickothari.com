module "site_bucket" {
  source                      = "./modules/s3_static_site"
  bucket_name                 = var.bucket_name
  cloudfront_distribution_arn = module.edge.distribution_arn
}

module "edge" {
  source = "./modules/cloudfront_edge"

  providers = {
    aws           = aws
    aws.us_east_1 = aws.us_east_1
  }

  bucket_regional_domain_name = module.site_bucket.bucket_regional_domain_name
  domain_name                 = var.domain_name
  enable_custom_domain        = var.enable_custom_domain
  price_class                 = var.price_class
}

module "github_deploy" {
  source               = "./modules/github_oidc_deploy"
  github_repository    = var.github_repository
  bucket_arn           = module.site_bucket.bucket_arn
  distribution_id      = module.edge.distribution_id
  create_oidc_provider = var.create_oidc_provider
  github_oidc_subject = var.github_oidc_subject

}
