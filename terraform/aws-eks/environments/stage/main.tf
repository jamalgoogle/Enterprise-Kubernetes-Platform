provider "aws" {
  region = var.region

  default_tags {
    tags = {
      Project     = "enterprise-k8s-platform"
      Environment = "stage"
      ManagedBy   = "terraform"
    }
  }
}

module "platform" {
  source = "../../modules/platform"

  environment               = "stage"
  vpc_cidr                  = var.vpc_cidr
  single_nat_gateway        = true
  public_endpoint_cidrs     = var.public_endpoint_cidrs
  rds_instance_class        = "db.t4g.medium"
  rds_multi_az              = false
  rds_backup_retention_days = 3
  rds_deletion_protection   = false
  redis_node_type           = "cache.t4g.small"
  redis_num_cache_clusters  = 1
  create_ecr                = false
  zone_name                 = var.zone_name
  domain_name               = var.domain_name

  node_groups = {
    general = {
      instance_types = ["t3.large"]
      capacity_type  = "ON_DEMAND"
      min_size       = 2
      max_size       = 4
      desired_size   = 2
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
