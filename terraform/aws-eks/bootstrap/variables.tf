variable "region" {
  description = "AWS region for the state bucket"
  type        = string
  default     = "eu-west-1"
}

variable "state_bucket_name" {
  description = "Globally unique S3 bucket name for Terraform state"
  type        = string
}

variable "github_repository" {
  description = "GitHub repository allowed to assume the CI role, as owner/name"
  type        = string
  default     = "jamalgoogle/enterprise-k8s-platform"
}

variable "ci_role_policy_arns" {
  description = "Policies attached to the CI role. AdministratorAccess is a BOOTSTRAP default - replace it with a scoped policy."
  type        = list(string)
  default     = ["arn:aws:iam::aws:policy/AdministratorAccess"]
}
