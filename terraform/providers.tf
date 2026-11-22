# -----------------------------------------------------------------------------
# CostPilot — AWS Provider Configuration
# -----------------------------------------------------------------------------
# Pins the AWS provider and Terraform CLI to known-good versions so that
# `terraform init` is reproducible across developer machines and CI.
# -----------------------------------------------------------------------------

terraform {
  required_version = ">= 1.5"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.31"
    }
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project   = var.project_name
      ManagedBy = "terraform"
    }
  }
}
