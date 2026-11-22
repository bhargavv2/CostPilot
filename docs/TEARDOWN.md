# 🛑 CostPilot Teardown & $0 AWS Cost Verification

This guide explains how to safely tear down all provisioned AWS resources while ensuring your public Vercel dashboard continues to work and impress recruiters indefinitely.

---

## The Goal

You want to showcase an impressive, end-to-end FinOps project on your resume, LinkedIn, and GitHub. But you **do not** want to keep paying AWS hourly charges for demo resources.

CostPilot solves this with its **dual-mode persistence model**:
1. Scan findings and recommendations are preserved in your free Neon PostgreSQL database.
2. Even if the database connection expires or is wiped, the Next.js dashboard automatically falls back to built-in historical demo data.

---

## Step 1: Capture Final Scan & Verify Database

Before destroying resources, ensure your latest scan run is saved in the database:
```bash
# Run one final scan to record the state
PYTHONPATH=scanner python -m scanner.main
```
Verify that rows exist in your `findings`, `recommendations`, and `audit_log` tables in PostgreSQL.

---

## Step 2: Remove AWS Resources with Terraform Destroy

1. Navigate to the `terraform/` directory:
   ```bash
   cd terraform
   ```

2. **Note on the Protected Instance**:
   The protected instance (`aws_instance.protected_instance`) has `lifecycle { prevent_destroy = true }` configured. Before running destroy, comment out this block or edit `terraform/main.tf`:
   ```hcl
   # In terraform/main.tf, comment out prevent_destroy:
   # lifecycle {
   #   prevent_destroy = true
   # }
   ```

3. Run `terraform destroy`:
   ```bash
   terraform destroy -auto-approve
   ```

4. Confirm all 8 resources are destroyed:
   - 2 idle EC2 instances
   - 3 unattached EBS volumes
   - 2 Elastic IPs (released back to the AWS pool)
   - 1 protected instance

---

## Step 3: Verify $0 Ongoing Spend in AWS Console

1. Open the **AWS Billing and Cost Management** console.
2. Check **Bills** → **Charges by service**:
   - Verify zero running EC2 instances in your region.
   - Verify zero allocated Elastic IPs in VPC → Elastic IPs.
   - Verify zero EBS volumes in EC2 → Volumes.
3. Check **Budgets**: Confirm your billing alarm remains at **$0.00** projected spend.

---

## Step 4: Verify Your Public Dashboard on Vercel

1. Open your live Vercel URL: `https://your-costpilot.vercel.app`
2. Test every tab:
   - **Overview**: Shows cumulative savings cards, area charts, and breakdown bars.
   - **Findings**: Lists all flagged resources with masked IDs.
   - **Pull Requests**: Displays merged and open PR cards.
   - **Audit Log**: Displays the timeline of automated decisions.
   - **How It Works**: Interactive architecture guide for interviewers.
3. Observe the **"Live Demo" / "Simulation Mode"** banner: The dashboard remains responsive, interactive, and completely presentable to recruiters forever.

---

## Step 5: Clean Up Local Resources

If you used the local Kubernetes `kind` cluster:
```bash
# Delete kind cluster
kind delete cluster --name costpilot

# Remove local Docker images
docker rmi costpilot-scanner:latest costpilot-agent:latest
```

Done! Your project is 100% complete, fully documented, recruiter-ready, and costs **$0/month** to maintain.
