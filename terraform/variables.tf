# -----------------------------------------------------------------------------
# CostPilot — Input Variables
# -----------------------------------------------------------------------------

variable "aws_region" {
  description = "AWS region where all demo resources are provisioned."
  type        = string
  default     = "us-east-1"
}

variable "environment" {
  description = "Deployment environment label (e.g. dev, staging, prod)."
  type        = string
  default     = "dev"
}

variable "project_name" {
  description = "Project name used in resource naming and tags."
  type        = string
  default     = "costpilot"
}

variable "common_tags" {
  description = "Additional tags to merge into every resource. Overrides defaults."
  type        = map(string)
  default     = {}
}
