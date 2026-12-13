output "cluster_name" {
  value = module.eks.cluster_name
}

output "cluster_endpoint" {
  value = module.eks.cluster_endpoint
}

output "cluster_certificate_authority_data" {
  value = module.eks.cluster_certificate_authority_data
}

output "vpc_id" {
  value = module.network.vpc_id
}

output "lb_controller_role_arn" {
  value = module.eks.lb_controller_role_arn
}

output "cluster_autoscaler_role_arn" {
  value = module.eks.cluster_autoscaler_role_arn
}

output "rds_endpoint" {
  value = module.rds.endpoint
}

output "rds_master_secret_arn" {
  value = module.rds.master_secret_arn
}

output "redis_endpoint" {
  value = module.redis.primary_endpoint
}

output "redis_auth_secret_arn" {
  value = module.redis.auth_secret_arn
}

output "acm_certificate_arn" {
  value = try(module.dns[0].certificate_arn, null)
}

output "ecr_repository_urls" {
  value = try(module.ecr[0].repository_urls, {})
}
