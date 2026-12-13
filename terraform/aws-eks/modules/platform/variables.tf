variable "project" {
  type    = string
  default = "enterprise-k8s-platform"
}

variable "environment" {
  type = string
}

variable "vpc_cidr" {
  type    = string
  default = "10.20.0.0/16"
}

variable "single_nat_gateway" {
  type    = bool
  default = false
}

variable "cluster_version" {
  type    = string
  default = "1.31"
}

variable "public_endpoint" {
  type    = bool
  default = true
}

variable "public_endpoint_cidrs" {
  type    = list(string)
  default = ["0.0.0.0/0"]
}

variable "node_groups" {
  type = map(object({
    instance_types = list(string)
    capacity_type  = string
    min_size       = number
    max_size       = number
    desired_size   = number
    labels         = map(string)
  }))
}

variable "rds_instance_class" {
  type    = string
  default = "db.t4g.medium"
}

variable "rds_multi_az" {
  type    = bool
  default = true
}

variable "rds_backup_retention_days" {
  type    = number
  default = 14
}

variable "rds_deletion_protection" {
  type    = bool
  default = true
}

variable "redis_node_type" {
  type    = string
  default = "cache.t4g.small"
}

variable "redis_num_cache_clusters" {
  type    = number
  default = 2
}

variable "create_ecr" {
  description = "Create ECR repositories (optional mirror of the GHCR images)"
  type        = bool
  default     = false
}

variable "zone_name" {
  description = "Existing Route 53 hosted zone (only used when domain_name is set)"
  type        = string
  default     = ""
}

variable "domain_name" {
  description = "Certificate domain; empty skips DNS/ACM"
  type        = string
  default     = ""
}

variable "tags" {
  type    = map(string)
  default = {}
}
