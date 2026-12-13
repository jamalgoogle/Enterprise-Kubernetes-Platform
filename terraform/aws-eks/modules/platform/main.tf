# Composes the AWS building blocks for ONE environment. Environments (../../environments/*) only supply inputs.
locals {
  name         = "${var.project}-${var.environment}"
  cluster_name = local.name
  tags = merge(var.tags, {
    Project     = var.project
    Environment = var.environment
    ManagedBy   = "terraform"
  })
}

module "network" {
  source             = "../network"
  name               = local.name
  cluster_name       = local.cluster_name
  vpc_cidr           = var.vpc_cidr
  single_nat_gateway = var.single_nat_gateway
  tags               = local.tags
}

module "eks" {
  source                = "../eks"
  cluster_name          = local.cluster_name
  cluster_version       = var.cluster_version
  vpc_id                = module.network.vpc_id
  private_subnet_ids    = module.network.private_subnet_ids
  public_endpoint       = var.public_endpoint
  public_endpoint_cidrs = var.public_endpoint_cidrs
  node_groups           = var.node_groups
  tags                  = local.tags
}

module "rds" {
  source                    = "../rds"
  name                      = "${local.name}-postgres"
  vpc_id                    = module.network.vpc_id
  private_subnet_ids        = module.network.private_subnet_ids
  allowed_security_group_id = module.eks.node_security_group_id
  instance_class            = var.rds_instance_class
  multi_az                  = var.rds_multi_az
  backup_retention_days     = var.rds_backup_retention_days
  deletion_protection       = var.rds_deletion_protection
  tags                      = local.tags
}

module "redis" {
  source                    = "../elasticache"
  name                      = "${local.name}-redis"
  vpc_id                    = module.network.vpc_id
  private_subnet_ids        = module.network.private_subnet_ids
  allowed_security_group_id = module.eks.node_security_group_id
  node_type                 = var.redis_node_type
  num_cache_clusters        = var.redis_num_cache_clusters
  tags                      = local.tags
}

module "ecr" {
  count  = var.create_ecr ? 1 : 0
  source = "../ecr"
  prefix = var.project
  tags   = local.tags
}

module "dns" {
  count       = var.domain_name == "" ? 0 : 1
  source      = "../dns-acm"
  zone_name   = var.zone_name
  domain_name = var.domain_name
  tags        = local.tags
}
