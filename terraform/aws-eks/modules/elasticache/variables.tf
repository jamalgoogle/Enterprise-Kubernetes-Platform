variable "name" {
  type = string
}

variable "vpc_id" {
  type = string
}

variable "private_subnet_ids" {
  type = list(string)
}

variable "allowed_security_group_id" {
  type = string
}

variable "node_type" {
  type    = string
  default = "cache.t4g.small"
}

variable "num_cache_clusters" {
  description = "Primary + replicas (2 or more gives automatic failover)"
  type        = number
  default     = 2
}

variable "tags" {
  type    = map(string)
  default = {}
}
