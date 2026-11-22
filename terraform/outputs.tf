# -----------------------------------------------------------------------------
# CostPilot — Outputs
# -----------------------------------------------------------------------------
# Expose resource IDs/ARNs so other modules and the CostPilot scanner can
# reference them without hard-coding values.
# -----------------------------------------------------------------------------

# ---- EC2 Instances ---------------------------------------------------------

output "idle_instance_1_id" {
  description = "Instance ID of the first idle EC2 instance."
  value       = aws_instance.idle_1.id
}

output "idle_instance_2_id" {
  description = "Instance ID of the second idle EC2 instance."
  value       = aws_instance.idle_2.id
}

output "protected_instance_id" {
  description = "Instance ID of the protected EC2 instance."
  value       = aws_instance.protected_instance.id
}

# ---- EBS Volumes -----------------------------------------------------------

output "unattached_volume_1_id" {
  description = "Volume ID of the first unattached EBS volume (10 GB)."
  value       = aws_ebs_volume.unattached_1.id
}

output "unattached_volume_2_id" {
  description = "Volume ID of the second unattached EBS volume (20 GB)."
  value       = aws_ebs_volume.unattached_2.id
}

output "unattached_volume_3_id" {
  description = "Volume ID of the third unattached EBS volume (50 GB)."
  value       = aws_ebs_volume.unattached_3.id
}

# ---- Elastic IPs -----------------------------------------------------------

output "unused_eip_1_id" {
  description = "Allocation ID of the first unused Elastic IP."
  value       = aws_eip.unused_eip_1.id
}

output "unused_eip_1_public_ip" {
  description = "Public IP address of the first unused Elastic IP."
  value       = aws_eip.unused_eip_1.public_ip
}

output "unused_eip_2_id" {
  description = "Allocation ID of the second unused Elastic IP."
  value       = aws_eip.unused_eip_2.id
}

output "unused_eip_2_public_ip" {
  description = "Public IP address of the second unused Elastic IP."
  value       = aws_eip.unused_eip_2.public_ip
}

# ---- Summary ---------------------------------------------------------------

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
