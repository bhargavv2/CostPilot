# -----------------------------------------------------------------------------
# CostPilot — Terraform Infrastructure Configuration
# -----------------------------------------------------------------------------
# Unified HCL configuration combining Terraform/AWS provider pins, backend
# state configuration, input variables, deliberately wasteful demo resources
# (carrying the `tf_address` tag contract, EBS encryption, and IMDSv2 hardening),
# and resource outputs.
# -----------------------------------------------------------------------------

terraform {
  required_version = ">= 1.5"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.31"
    }
  }

  backend "local" {
    path = "terraform.tfstate"
  }

  # Production Disaster Recovery (DR) & Team Locking Backend:
  # Replace the local backend above with S3 (versioned + KMS encrypted + Cross-Region Replicated)
  # and DynamoDB state locking before multi-operator production applies:
  # backend "s3" {
  #   bucket         = "my-costpilot-tfstate-primary"
  #   key            = "costpilot/terraform.tfstate"
  #   region         = "us-east-1"
  #   encrypt        = true
  #   kms_key_id     = "alias/costpilot-tfstate-kms"
  #   dynamodb_table = "costpilot-terraform-locks"
  # }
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

# ---- Variables -------------------------------------------------------------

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

# ---- Locals & Data Sources -------------------------------------------------

locals {
  common_tags = merge(
    {
      Environment = var.environment
      Project     = var.project_name
      ManagedBy   = "terraform"
    },
    var.common_tags,
  )
}

data "aws_ami" "amazon_linux_2" {
  most_recent = true
  owners      = ["amazon"]

  filter {
    name   = "name"
    values = ["amzn2-ami-hvm-*-x86_64-gp2"]
  }

  filter {
    name   = "virtualization-type"
    values = ["hvm"]
  }

  filter {
    name   = "root-device-type"
    values = ["ebs"]
  }
}

# ---- Idle EC2 Instances ----------------------------------------------------

resource "aws_instance" "idle_1" {
  ami           = data.aws_ami.amazon_linux_2.id
  instance_type = "t3.micro"

  metadata_options {
    http_endpoint = "enabled"
    http_tokens   = "required"
  }

  tags = merge(local.common_tags, {
    Name       = "${var.project_name}-idle-1"
    tf_address = "aws_instance.idle_1"
    Purpose    = "Idle instance — runs 24/7 with no workload for cost-waste detection"
  })
}

resource "aws_instance" "idle_2" {
  ami           = data.aws_ami.amazon_linux_2.id
  instance_type = "t3.micro"

  metadata_options {
    http_endpoint = "enabled"
    http_tokens   = "required"
  }

  tags = merge(local.common_tags, {
    Name       = "${var.project_name}-idle-2"
    tf_address = "aws_instance.idle_2"
    Purpose    = "Idle instance — runs 24/7 with no workload for cost-waste detection"
  })
}

# ---- Unattached EBS Volumes (Encrypted at Rest) ----------------------------

resource "aws_ebs_volume" "unattached_1" {
  availability_zone = "${var.aws_region}a"
  size              = 10
  type              = "gp3"
  encrypted         = true

  tags = merge(local.common_tags, {
    Name       = "${var.project_name}-unattached-vol-1"
    tf_address = "aws_ebs_volume.unattached_1"
    Purpose    = "Unattached 10 GB gp3 volume — wastes storage cost with zero utilisation"
  })
}

resource "aws_ebs_volume" "unattached_2" {
  availability_zone = "${var.aws_region}a"
  size              = 20
  type              = "gp3"
  encrypted         = true

  tags = merge(local.common_tags, {
    Name       = "${var.project_name}-unattached-vol-2"
    tf_address = "aws_ebs_volume.unattached_2"
    Purpose    = "Unattached 20 GB gp3 volume — wastes storage cost with zero utilisation"
  })
}

resource "aws_ebs_volume" "unattached_3" {
  availability_zone = "${var.aws_region}a"
  size              = 50
  type              = "gp3"
  encrypted         = true

  tags = merge(local.common_tags, {
    Name       = "${var.project_name}-unattached-vol-3"
    tf_address = "aws_ebs_volume.unattached_3"
    Purpose    = "Unattached 50 GB gp3 volume — wastes storage cost with zero utilisation"
  })
}

# ---- Unassociated Elastic IPs ----------------------------------------------

resource "aws_eip" "unused_eip_1" {
  domain = "vpc"

  tags = merge(local.common_tags, {
    Name       = "${var.project_name}-unused-eip-1"
    tf_address = "aws_eip.unused_eip_1"
    Purpose    = "Unassociated Elastic IP — incurs hourly charge while idle"
  })
}

resource "aws_eip" "unused_eip_2" {
  domain = "vpc"

  tags = merge(local.common_tags, {
    Name       = "${var.project_name}-unused-eip-2"
    tf_address = "aws_eip.unused_eip_2"
    Purpose    = "Unassociated Elastic IP — incurs hourly charge while idle"
  })
}

# ---- Protected EC2 Instance (Guardrail Target) -----------------------------

resource "aws_instance" "protected_instance" {
  ami           = data.aws_ami.amazon_linux_2.id
  instance_type = "t3.micro"

  metadata_options {
    http_endpoint = "enabled"
    http_tokens   = "required"
  }

  tags = merge(local.common_tags, {
    Name       = "${var.project_name}-protected"
    tf_address = "aws_instance.protected_instance"
    protected  = "true"
    Purpose    = "Protected instance — must NOT be terminated by cost-optimisation tooling"
  })

  lifecycle {
    prevent_destroy = true
  }
}

# ---- Outputs ---------------------------------------------------------------

output "resource_summary" {
  description = "Map of all provisioned resource IDs for quick reference."
  value = {
    idle_instances = {
      idle_1 = aws_instance.idle_1.id
      idle_2 = aws_instance.idle_2.id
    }
    protected_instance = aws_instance.protected_instance.id
    unattached_volumes = {
      unattached_1 = aws_ebs_volume.unattached_1.id
      unattached_2 = aws_ebs_volume.unattached_2.id
      unattached_3 = aws_ebs_volume.unattached_3.id
    }
    unused_eips = {
      unused_eip_1 = aws_eip.unused_eip_1.public_ip
      unused_eip_2 = aws_eip.unused_eip_2.public_ip
    }
  }
}
