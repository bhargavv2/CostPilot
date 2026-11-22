# -----------------------------------------------------------------------------
# CostPilot — Backend Configuration
# -----------------------------------------------------------------------------
# Using the local backend for development.  For shared/production use, switch
# to the S3 backend below by uncommenting the block and removing the local one.
# -----------------------------------------------------------------------------

terraform {
  backend "local" {
    path = "terraform.tfstate"
  }

  # -------------------------------------------------------------------------
  # To use an S3 remote backend instead, replace the block above with:
  #
  # backend "s3" {
  #   bucket         = "my-costpilot-tfstate"
  #   key            = "costpilot/terraform.tfstate"
  #   region         = "us-east-1"
  #   encrypt        = true
  #   dynamodb_table = "terraform-locks"   # optional — enables state locking
  # }
  # -------------------------------------------------------------------------
}
