# 🚀 CostPilot: Zero-to-One Setup Guide

Follow this guide to deploy the entire CostPilot pipeline from scratch.

---

## 📋 Prerequisites Checklist

- [ ] **AWS Account** with billing alarm enabled (e.g. alert at $5).
- [ ] **Amazon Bedrock Model Access** confirmed for Anthropic Claude 3 Haiku in your region (AWS Console → Bedrock → Model access).
- [ ] **GitHub Account** and a fine-grained Personal Access Token (PAT) with `contents: write` and `pull-requests: write` permissions.
- [ ] **Free PostgreSQL Database** (via [Neon.tech](https://neon.tech) or [Supabase](https://supabase.com)).
- [ ] **Vercel Account** for hosting the Next.js dashboard.
- [ ] **Local Machine**: Docker, Terraform (>=1.5), Python (3.11+), Node.js (20+), kubectl, kind.

---

## Step 0: AWS Safety & IAM Setup (30 min)

### 1. Set a Billing Alarm
In the AWS Console:
1. Navigate to **Billing and Cost Management** → **Budgets**.
2. Create a monthly zero-spend or low-spend budget (e.g. $5.00 limit) with email notifications.

### 2. Enable Amazon Bedrock Model Access
1. Open the **Amazon Bedrock Console** in `us-east-1` (or your chosen region).
2. Go to **Model access** in the left sidebar.
3. Request and confirm access for **Anthropic Claude 3 Haiku**. Access is typically granted immediately.

### 3. Create the Scanner/Agent Read-Only IAM Role
Create an IAM policy named `CostPilotReadOnlyPolicy`:
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "CostPilotReadOnlyScan",
      "Effect": "Allow",
      "Action": [
        "ec2:DescribeInstances",
        "ec2:DescribeVolumes",
        "ec2:DescribeAddresses",
        "ec2:DescribeTags",
        "cloudwatch:GetMetricStatistics",
        "cloudwatch:ListMetrics",
        "pricing:GetProducts"
      ],
      "Resource": "*"
    },
    {
      "Sid": "BedrockInvoke",
      "Effect": "Allow",
      "Action": [
        "bedrock:InvokeModel"
      ],
      "Resource": "*"
    }
  ]
}
```
Create an IAM user (or role) named `costpilot-agent`, attach this policy, and generate access keys. **Note: This user receives zero write or delete permissions.**

---

## Step 1: Database Setup (Neon PostgreSQL)

1. Create a free project at [Neon.tech](https://neon.tech) named `costpilot`.
2. Open the **SQL Editor** in Neon and execute the contents of `database/schema.sql`.
3. (Optional) Run `database/seed.sql` to populate sample data for preview.
4. Copy the primary connection string:
   ```
   postgresql://costpilot_owner:password@ep-xxxx.us-east-2.aws.neon.tech/costpilot?sslmode=require
   ```

---

## Step 2: Deploy Demo Wasteful Infrastructure

1. Clone your CostPilot repository locally:
   ```bash
   git clone https://github.com/<your-username>/costpilot.git
   cd costpilot/terraform
   ```
2. Copy and configure variables:
   ```bash
   cp terraform.tfvars.example terraform.tfvars
   ```
3. Initialize and apply:
   ```bash
   terraform init
   terraform plan
   terraform apply -auto-approve
   ```
4. Verify the resources created:
   - 2 running `t3.micro` instances (`costpilot-idle-1`, `costpilot-idle-2`)
   - 3 unattached `gp3` volumes (10GB, 20GB, 50GB)
   - 2 unassociated Elastic IPs
   - 1 protected instance (`costpilot-protected`) with `protected=true` tag

---

## Step 3: Local Environment Configuration

Copy `.env.example` to `.env` in the root directory:
```bash
cp .env.example .env
```
Fill in the values:
```env
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=AKIA...
AWS_SECRET_ACCESS_KEY=wJalr...
DATABASE_URL=postgresql://costpilot_owner:password@ep-xxxx.neon.tech/costpilot?sslmode=require
GITHUB_TOKEN=ghp_...
GITHUB_REPO=<your-username>/costpilot
GITHUB_BASE_BRANCH=main
TERRAFORM_DIR=/Users/yourname/costpilot/terraform
MAX_PRS_PER_RUN=5
DRY_RUN=false
LOG_LEVEL=INFO
```

---

## Step 4: Run Scanner & Agent Locally

Test the Python code directly:
```bash
# Install dependencies
pip install -r scanner/requirements.txt
pip install -r agent/requirements.txt

# Run scanner
PYTHONPATH=scanner python -m scanner.main

# Run agent
PYTHONPATH=agent python -m agent.main
```

Check your GitHub repository: you will see automated pull requests opened by CostPilot with exact Terraform plan outputs and Bedrock reasoning!

---

## Step 5: Run on Local Kubernetes (`kind`)

To simulate enterprise orchestration at zero cost, run on `kind`:
```bash
# 1. Run the automated kind setup script
./scripts/setup-kind.sh

# 2. Configure k8s secrets from your .env
kubectl create secret generic aws-credentials \
  --namespace=costpilot \
  --from-literal=AWS_ACCESS_KEY_ID="$AWS_ACCESS_KEY_ID" \
  --from-literal=AWS_SECRET_ACCESS_KEY="$AWS_SECRET_ACCESS_KEY" \
  --from-literal=AWS_REGION="us-east-1"

kubectl create secret generic database-credentials \
  --namespace=costpilot \
  --from-literal=DATABASE_URL="$DATABASE_URL"

kubectl create secret generic github-credentials \
  --namespace=costpilot \
  --from-literal=GITHUB_TOKEN="$GITHUB_TOKEN" \
  --from-literal=GITHUB_REPO="$GITHUB_REPO"

# 3. Manually trigger a test job from the scanner CronJob
kubectl create job --from=cronjob/costpilot-scanner manual-scan-01 -n costpilot

# 4. Watch logs
kubectl logs -f job/manual-scan-01 -n costpilot
```

---

## Step 6: Configure GitHub Actions CI/CD

In your GitHub repository settings (**Settings** → **Secrets and variables** → **Actions**):
1. Add Repository Secrets:
   - `AWS_ACCESS_KEY_ID` (Privileged key or OIDC role for apply)
   - `AWS_SECRET_ACCESS_KEY`
   - `DATABASE_URL` (For status synchronization)
2. Add Repository Variables:
   - `AWS_REGION` (`us-east-1`)
3. Create GitHub Environments:
   - `planning` (Used by PR plan workflow)
   - `production` (Configured with required manual reviewers for apply workflow)

---

## Step 7: Deploy Dashboard to Vercel

1. Push your repository to GitHub.
2. Sign in to [Vercel](https://vercel.com) and click **Add New Project**.
3. Select your repository and set the **Root Directory** to `dashboard`.
4. Under **Environment Variables**, add:
   - `DATABASE_URL`: Your Neon PostgreSQL connection string (use the read-only user `costpilot_dashboard` for best security).
5. Click **Deploy**.
6. Your liquid-glass FinOps dashboard will be live on a public `.vercel.app` URL!
