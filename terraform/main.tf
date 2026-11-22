# -----------------------------------------------------------------------------
# CostPilot — Deliberately Wasteful Demo Resources
# -----------------------------------------------------------------------------
# Every resource here is intentionally wasteful so that the CostPilot scanner
# can detect and recommend cost-saving actions.  Each resource carries a
# "Purpose" tag explaining WHY it exists and a "tf_address" tag matching its
# Terraform resource address for correlation during scans.
# -----------------------------------------------------------------------------

# ---- Locals ----------------------------------------------------------------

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

# ---- Data Sources ----------------------------------------------------------

# Look up the latest Amazon Linux 2 AMI so we never hardcode AMI IDs.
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
# WASTEFUL: These instances run 24/7 but serve no traffic.  CostPilot should
# flag them as idle and recommend stopping or terminating them.

resource "aws_instance" "idle_1" {
  ami           = data.aws_ami.amazon_linux_2.id
  instance_type = "t3.micro"

  tags = merge(local.common_tags, {
    Name       = "${var.project_name}-idle-1"
    tf_address = "aws_instance.idle_1"
    Purpose    = "Idle instance — runs 24/7 with no workload for cost-waste detection"
  })
}

resource "aws_instance" "idle_2" {
  ami           = data.aws_ami.amazon_linux_2.id
  instance_type = "t3.micro"

  tags = merge(local.common_tags, {
    Name       = "${var.project_name}-idle-2"
    tf_address = "aws_instance.idle_2"
    Purpose    = "Idle instance — runs 24/7 with no workload for cost-waste detection"
  })
}

# ---- Unattached EBS Volumes -----------------------------------------------
# WASTEFUL: These gp3 volumes are provisioned but never attached to any
# instance.  CostPilot should flag them as unattached and recommend deletion.

resource "aws_ebs_volume" "unattached_1" {
  availability_zone = "${var.aws_region}a"
  size              = 10 # GB — small but still costs money sitting unattached
  type              = "gp3"

  tags = merge(local.common_tags, {
    Name       = "${var.project_name}-unattached-vol-1"
    tf_address = "aws_ebs_volume.unattached_1"
    Purpose    = "Unattached 10 GB gp3 volume — wastes storage cost with zero utilisation"
  })
}

resource "aws_ebs_volume" "unattached_2" {
  availability_zone = "${var.aws_region}a"
  size              = 20 # GB
  type              = "gp3"

  tags = merge(local.common_tags, {
    Name       = "${var.project_name}-unattached-vol-2"
    tf_address = "aws_ebs_volume.unattached_2"
    Purpose    = "Unattached 20 GB gp3 volume — wastes storage cost with zero utilisation"
  })
}

resource "aws_ebs_volume" "unattached_3" {
  availability_zone = "${var.aws_region}a"
  size              = 50 # GB — largest unattached volume for scanner to find
  type              = "gp3"

  tags = merge(local.common_tags, {
    Name       = "${var.project_name}-unattached-vol-3"
    tf_address = "aws_ebs_volume.unattached_3"
    Purpose    = "Unattached 50 GB gp3 volume — wastes storage cost with zero utilisation"
  })
}

# ---- Unassociated Elastic IPs ---------------------------------------------
# WASTEFUL: Elastic IPs that are allocated but never associated with a running
# instance incur hourly charges.  CostPilot should flag and recommend release.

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

# ---- Protected EC2 Instance -----------------------------------------------
# NOT wasteful — this instance is intentionally tagged as "protected" so that
# CostPilot's scanner knows to skip it during cleanup recommendations.
# lifecycle.prevent_destroy adds a Terraform-level safety net.

resource "aws_instance" "protected_instance" {
  ami           = data.aws_ami.amazon_linux_2.id
  instance_type = "t3.micro"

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
