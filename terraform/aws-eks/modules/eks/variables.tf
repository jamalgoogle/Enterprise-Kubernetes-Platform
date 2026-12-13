variable "cluster_name" {
  type = string
}

variable "cluster_version" {
  type    = string
  default = "1.31"
}

variable "vpc_id" {
  type = string
}

variable "private_subnet_ids" {
  type = list(string)
}

variable "public_endpoint" {
  description = "Expose the Kubernetes API publicly (restricted by public_endpoint_cidrs)"
  type        = bool
  default     = true
}

variable "public_endpoint_cidrs" {
  description = "CIDRs allowed to reach the public API endpoint. Restrict this to your office/VPN."
  type        = list(string)
  default     = ["0.0.0.0/0"]
}

variable "node_groups" {
  description = "Managed node groups"
  type = map(object({
    instance_types = list(string)
    capacity_type  = string
    min_size       = number
    max_size       = number
    desired_size   = number
    labels         = map(string)
  }))
}

variable "tags" {
  type    = map(string)
  default = {}
}
