provider "aws" {
  region = var.region

  default_tags {
    tags = {
      Project     = "enterprise-k8s-platform"
      Environment = "prod"
      ManagedBy   = "terraform"
    }
  }
}

module "platform" {
  source = "../../modules/platform"

  environment               = "prod"
  vpc_cidr                  = var.vpc_cidr
  single_nat_gateway        = false
  public_endpoint_cidrs     = var.public_endpoint_cidrs
  rds_instance_class        = "db.m6g.large"
  rds_multi_az              = true
  rds_backup_retention_days = 14
  rds_deletion_protection   = true
  redis_node_type           = "cache.m6g.large"
  redis_num_cache_clusters  = 2
  create_ecr                = true
  zone_name                 = var.zone_name
  domain_name               = var.domain_name

  node_groups = {
    general = {
      instance_types = ["m6i.large"]
      capacity_type  = "ON_DEMAND"
      min_size       = 3
      max_size       = 9
      desired_size   = 3
      labels         = {}
    }
  }
}

# Kubernetes/Helm providers are configured from the cluster that the platform module creates.
# FIRST apply in two steps (see ../../README.md):
#   terraform apply -target=module.platform
#   terraform apply
provider "helm" {
  kubernetes {
    host                   = module.platform.cluster_endpoint
    cluster_ca_certificate = base64decode(module.platform.cluster_certificate_authority_data)

    exec {
      api_version = "client.authentication.k8s.io/v1beta1"
      command     = "aws"
      args        = ["eks", "get-token", "--cluster-name", module.platform.cluster_name, "--region", var.region]
    }
  }
}

provider "kubernetes" {
  host                   = module.platform.cluster_endpoint
  cluster_ca_certificate = base64decode(module.platform.cluster_certificate_authority_data)

  exec {
    api_version = "client.authentication.k8s.io/v1beta1"
    command     = "aws"
    args        = ["eks", "get-token", "--cluster-name", module.platform.cluster_name, "--region", var.region]
  }
}

module "addons" {
  source = "../../modules/addons"

  cluster_name                = module.platform.cluster_name
  region                      = var.region
  vpc_id                      = module.platform.vpc_id
  lb_controller_role_arn      = module.platform.lb_controller_role_arn
  cluster_autoscaler_role_arn = module.platform.cluster_autoscaler_role_arn
}
