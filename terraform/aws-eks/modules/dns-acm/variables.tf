variable "zone_name" {
  description = "Existing Route 53 public hosted zone, e.g. example.com"
  type        = string
}

variable "domain_name" {
  description = "Certificate domain (a wildcard SAN is added), e.g. example.com"
  type        = string
}

variable "tags" {
  type    = map(string)
  default = {}
}
