variable "prefix" {
  type    = string
  default = "enterprise-k8s-platform"
}

variable "repositories" {
  type    = list(string)
  default = ["frontend", "api-gateway", "auth-service", "products-service", "orders-service", "payments-service"]
}

variable "keep_last" {
  type    = number
  default = 30
}

variable "tags" {
  type    = map(string)
  default = {}
}
