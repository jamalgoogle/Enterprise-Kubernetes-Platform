variable "region" {
  description = "AWS region"
  type        = string
  default     = "eu-west-1"
}

variable "vpc_cidr" {
  description = "VPC CIDR (must not overlap with other environments you peer with)"
  type        = string
  default     = "10.20.0.0/16"
}

variable "public_endpoint_cidrs" {
  description = "CIDRs allowed to reach the public Kubernetes API endpoint (restrict to your VPN/office)"
  type        = list(string)
}

variable "zone_name" {
  description = "Existing Route 53 hosted zone, e.g. example.com (leave empty to skip DNS/ACM)"
  type        = string
  default     = ""
}

variable "domain_name" {
  description = "Domain for the ACM certificate, e.g. stage.example.com (leave empty to skip)"
  type        = string
  default     = ""
}
