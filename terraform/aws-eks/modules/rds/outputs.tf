output "endpoint" {
  value = aws_db_instance.this.address
}

output "master_secret_arn" {
  description = "Secrets Manager secret holding the generated master credentials"
  value       = aws_db_instance.this.master_user_secret[0].secret_arn
}
