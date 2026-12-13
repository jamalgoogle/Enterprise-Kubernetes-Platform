# Remote state: S3 with versioning + encryption (created by ../../bootstrap).
# State locking uses S3 native locking (use_lockfile, Terraform >= 1.10): no DynamoDB table needed.
# The bucket and region are supplied at init time so no account-specific value is committed:
#   terraform init -backend-config="bucket=<state bucket>" -backend-config="region=<region>"
terraform {
  backend "s3" {
    key          = "enterprise-k8s-platform/stage/terraform.tfstate"
    encrypt      = true
    use_lockfile = true
  }
}
