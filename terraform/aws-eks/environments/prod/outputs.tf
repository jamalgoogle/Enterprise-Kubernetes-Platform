output "cluster_name" {
  value = module.platform.cluster_name
}

output "kubeconfig_command" {
  description = "Run this to create a kubeconfig entry"
  value       = "aws eks update-kubeconfig --name ${module.platform.cluster_name} --region ${var.region}"
}

output "rds_endpoint" {
  value = module.platform.rds_endpoint
}

output "rds_master_secret_arn" {
  value = module.platform.rds_master_secret_arn
}

output "redis_endpoint" {
  value = module.platform.redis_endpoint
}

output "redis_auth_secret_arn" {
  value = module.platform.redis_auth_secret_arn
}

output "acm_certificate_arn" {
  value = module.platform.acm_certificate_arn
}

output "ecr_repository_urls" {
  value = module.platform.ecr_repository_urls
}
