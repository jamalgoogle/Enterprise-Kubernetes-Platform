output "state_bucket" {
  description = "Use as -backend-config=bucket=... in the environments"
  value       = aws_s3_bucket.state.bucket
}

output "ci_role_arn" {
  description = "Store as the AWS_ROLE_ARN secret in GitHub"
  value       = aws_iam_role.ci.arn
}
