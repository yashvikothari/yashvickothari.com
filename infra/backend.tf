# Remote state is optional. Leave this block commented and `terraform init`
# keeps state on this machine.
#
# Bootstrap, in ap-south-1:
# 1. Create a private S3 bucket used only for Terraform state. Do not reuse the site bucket.
# 2. Block public access, enable default encryption, and enable versioning on that bucket.
# 3. Replace REPLACE_WITH_STATE_BUCKET below, then uncomment the backend block.
# 4. Run: terraform init -migrate-state
#
# use_lockfile needs Terraform 1.10 or newer. It stores the lock in the state bucket
# and does not require a DynamoDB table. encrypt = true turns on SSE for the state object.
#
# terraform {
#   backend "s3" {
#     bucket       = "REPLACE_WITH_STATE_BUCKET"
#     key          = "yashvickothari.com/terraform.tfstate"
#     region       = "ap-south-1"
#     encrypt      = true
#     use_lockfile = true
#   }
# }
terraform {
  backend "s3" {}
}

