variable "bucket_regional_domain_name" {
  type        = string
  description = "Regional REST domain name of the private site bucket."
}

variable "domain_name" {
  type        = string
  description = "Apex hostname. www.<domain> redirects here."

  validation {
    condition     = can(regex("^[A-Za-z0-9.-]+$", var.domain_name))
    error_message = "Use a bare hostname such as yashvickothari.com."
  }
}

variable "enable_custom_domain" {
  type        = bool
  description = "Attach the ACM certificate and the apex plus www aliases."
  default     = false
}

variable "price_class" {
  type        = string
  description = "CloudFront price class."
  default     = "PriceClass_200"
}
