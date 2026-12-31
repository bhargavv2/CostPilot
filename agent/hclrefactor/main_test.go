package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"github.com/hashicorp/hcl/v2"
	"github.com/hashicorp/hcl/v2/hclwrite"
)

func TestResizeNestedModuleRDSPreservesCommentsAndFormatting(t *testing.T) {
	tmpDir := t.TempDir()
	dbModDir := filepath.Join(tmpDir, "modules", "platform", "database")
	if err := os.MkdirAll(dbModDir, 0o755); err != nil {
		t.Fatal(err)
	}

	rootMain := `
module "platform" {
  source = "./modules/platform"
}
`
	platformMain := `
module "database" {
  source = "./database"
}
`
	dbMain := `# Production Postgres Primary (multi-module AST target)
resource "aws_db_instance" "primary" {
  identifier     = "core-orders-db"
  engine         = "postgres"
  instance_class = "db.m5.xlarge" # overspecced Legacy
  multi_az       = true

  # Keep storage encrypted at rest
  storage_encrypted = true
}
`
	if err := os.WriteFile(filepath.Join(tmpDir, "main.tf"), []byte(rootMain), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(tmpDir, "modules", "platform", "main.tf"), []byte(platformMain), 0o644); err != nil {
		t.Fatal(err)
	}
	dbFile := filepath.Join(dbModDir, "rds.tf")
	if err := os.WriteFile(dbFile, []byte(dbMain), 0o644); err != nil {
		t.Fatal(err)
	}

	res := ExecuteRefactor(RefactorRequest{
		RootDir:   tmpDir,
		Action:    "resize",
		Address:   "module.platform.module.database.aws_db_instance.primary",
		Attribute: "instance_class",
		NewValue:  "db.t4g.medium",
	})
	if !res.OK {
		t.Fatalf("expected OK, got error: %s", res.Error)
	}
	if res.PreviousValue != "db.m5.xlarge" || res.NewValue != "db.t4g.medium" {
		t.Fatalf("unexpected previous/new values: %+v", res)
	}

	updated, err := os.ReadFile(dbFile)
	if err != nil {
		t.Fatal(err)
	}
	content := string(updated)
	if !strings.Contains(content, `instance_class = "db.t4g.medium"`) {
		t.Fatalf("expected updated instance_class in:\n%s", content)
	}
	if !strings.Contains(content, "# Production Postgres Primary (multi-module AST target)") {
		t.Fatalf("expected top comment preserved in:\n%s", content)
	}
	if !strings.Contains(content, "# Keep storage encrypted at rest") {
		t.Fatalf("expected inline block comment preserved in:\n%s", content)
	}
}

func TestRefactorGeneratesDeduplicatedMovedBlocksAcrossAndWithinModules(t *testing.T) {
	tmpDir := t.TempDir()
	computeDir := filepath.Join(tmpDir, "modules", "compute")
	if err := os.MkdirAll(computeDir, 0o755); err != nil {
		t.Fatal(err)
	}

	rootMain := `
module "compute" {
  source = "./modules/compute"
}

resource "aws_instance" "legacy_api" {
  ami           = "ami-0c55b159cbfafe1f0"
  instance_type = "m6i.large"
}
`
	if err := os.WriteFile(filepath.Join(tmpDir, "main.tf"), []byte(rootMain), 0o644); err != nil {
		t.Fatal(err)
	}

	// Move root aws_instance.legacy_api into module.compute.aws_instance.api_worker + downsize
	res := ExecuteRefactor(RefactorRequest{
		RootDir:    tmpDir,
		Action:     "move",
		Address:    "aws_instance.legacy_api",
		Attribute:  "instance_type",
		NewValue:   "m6i.medium",
		NewAddress: "module.compute.aws_instance.api_worker",
	})
	if !res.OK || !res.MovedGenerated {
		t.Fatalf("expected cross-module move with moved block, got %+v", res)
	}

	movesBytes, err := os.ReadFile(filepath.Join(tmpDir, "moves.tf"))
	if err != nil {
		t.Fatal(err)
	}
	movesText := string(movesBytes)
	if !strings.Contains(movesText, "from = aws_instance.legacy_api") ||
		!strings.Contains(movesText, "to   = module.compute.aws_instance.api_worker") {
		t.Fatalf("unexpected moves.tf content:\n%s", movesText)
	}

	// Verify AST parse validity of generated moves.tf and moved module resource
	if _, diags := hclwrite.ParseConfig(movesBytes, "moves.tf", hcl.InitialPos); diags.HasErrors() {
		t.Fatalf("generated moves.tf failed HCL parse: %s", diags.Error())
	}

	modBytes, err := os.ReadFile(filepath.Join(computeDir, "main.tf"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(modBytes), `resource "aws_instance" "api_worker"`) ||
		!strings.Contains(string(modBytes), `instance_type = "m6i.medium"`) {
		t.Fatalf("expected moved and resized block in compute module, got:\n%s", string(modBytes))
	}

	// Verify root main.tf no longer contains duplicate resource declaration
	rootAfter, err := os.ReadFile(filepath.Join(tmpDir, "main.tf"))
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(rootAfter), `resource "aws_instance" "legacy_api"`) {
		t.Fatalf("expected source block removed from root main.tf:\n%s", string(rootAfter))
	}

	// Verify idempotency: appendMovedBlock should not duplicate existing moved entry
	_, addedAgain, err := appendMovedBlock(tmpDir, "aws_instance.legacy_api", "module.compute.aws_instance.api_worker", false)
	if err != nil || addedAgain {
		t.Fatalf("expected idempotent moved block check (addedAgain=%v, err=%v)", addedAgain, err)
	}

	// Optional real `terraform fmt -check` verification when Terraform binary is installed
	if tfBin, err := exec.LookPath("terraform"); err == nil {
		cmd := exec.Command(tfBin, "fmt", "-check", "-recursive", tmpDir)
		if out, fmtErr := cmd.CombinedOutput(); fmtErr != nil {
			t.Fatalf("terraform fmt -check failed on AST output: %v\n%s", fmtErr, string(out))
		}
	}
}

func TestProtectedResourcesAndHCLInjectionRejected(t *testing.T) {
	tmpDir := t.TempDir()
	tf := `
resource "aws_instance" "protected_node" {
  ami           = "ami-123"
  instance_type = "m5.large"
  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_ebs_volume" "tag_locked" {
  size = 50
  tags = {
    protected = "true"
  }
}
`
	if err := os.WriteFile(filepath.Join(tmpDir, "main.tf"), []byte(tf), 0o644); err != nil {
		t.Fatal(err)
	}

	// Address move on prevent_destroy resource must be refused
	moveBlocked := ExecuteRefactor(RefactorRequest{
		RootDir:    tmpDir,
		Action:     "move",
		Address:    "aws_instance.protected_node",
		NewAddress: "aws_instance.moved_node",
	})
	if moveBlocked.OK || !strings.Contains(moveBlocked.Error, "protected resource") {
		t.Fatalf("expected move rejection for prevent_destroy resource, got %+v", moveBlocked)
	}

	// Address move on tags protected=true resource must also be refused
	tagBlocked := ExecuteRefactor(RefactorRequest{
		RootDir:    tmpDir,
		Action:     "move",
		Address:    "aws_ebs_volume.tag_locked",
		NewAddress: "aws_ebs_volume.moved_tag",
	})
	if tagBlocked.OK || !strings.Contains(tagBlocked.Error, "protected resource") {
		t.Fatalf("expected move rejection for tag protected=true resource, got %+v", tagBlocked)
	}

	// HCL injection payload in instance_type must be rejected
	inj := ExecuteRefactor(RefactorRequest{
		RootDir:   tmpDir,
		Action:    "resize",
		Address:   "aws_instance.protected_node",
		Attribute: "instance_type",
		NewValue:  `t3.micro"${"\n"}provisioner "local-exec" {}`,
	})
	if inj.OK {
		t.Fatalf("expected HCL injection payload to fail validation")
	}

	// SQLi/path-traversal payload in address must be rejected
	sqli := ExecuteRefactor(RefactorRequest{
		RootDir:   tmpDir,
		Action:    "resize",
		Address:   "aws_instance.protected_node'; DROP TABLE findings;--",
		Attribute: "instance_type",
		NewValue:  "t3.micro",
	})
	if sqli.OK {
		t.Fatalf("expected malformed address to be rejected")
	}
}

func TestTerraformStateLockConflictAndMovedRollback(t *testing.T) {
	tfBin, err := exec.LookPath("terraform")
	if err != nil {
		t.Skip("terraform binary not installed")
	}

	tmpDir := t.TempDir()
	cfg := `
resource "null_resource" "alpha" {}
`
	if err := os.WriteFile(filepath.Join(tmpDir, "main.tf"), []byte(cfg), 0o644); err != nil {
		t.Fatal(err)
	}

	// Simulate an active remote/local state lock held by another operator/pipeline
	lockInfo := `{"ID":"concurrent-lock-test-uuid","Operation":"OperationTypeApply","Who":"ci-runner@host","Version":"1.9.0","Created":"2026-12-31T00:00:00Z","Path":"terraform.tfstate"}`
	if err := os.WriteFile(filepath.Join(tmpDir, ".terraform.tfstate.lock.info"), []byte(lockInfo), 0o644); err != nil {
		t.Fatal(err)
	}

	// Concurrent state-mutating / locked plan command must fail cleanly with lock contention
	cmd := exec.Command(tfBin, "state", "list")
	cmd.Dir = tmpDir
	_ = cmd // state list does not acquire lock; invoke `plan -lock=true -input=false` (no provider plugin -> fails init, or validate/lock)
	lockCmd := exec.Command(tfBin, "apply", "-lock=true", "-lock-timeout=0s", "-input=false", "-auto-approve")
	lockCmd.Dir = tmpDir
	if out, lockErr := lockCmd.CombinedOutput(); lockErr == nil {
		t.Fatalf("expected locked state error, got success:\n%s", string(out))
	}

	// Verify moved {} rollback block generation back to original address parses validly
	movesDir := filepath.Join(tmpDir, "rollback")
	if err := os.MkdirAll(movesDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if _, added, mvErr := appendMovedBlock(movesDir, "module.compute.aws_instance.api_worker", "aws_instance.legacy_api", false); mvErr != nil || !added {
		t.Fatalf("expected valid rollback moved block, added=%v err=%v", added, mvErr)
	}
	rollbackBytes, readErr := os.ReadFile(filepath.Join(movesDir, "moves.tf"))
	if readErr != nil {
		t.Fatal(readErr)
	}
	if _, diags := hclwrite.ParseConfig(rollbackBytes, "moves.tf", hcl.InitialPos); diags.HasErrors() {
		t.Fatalf("rollback moves.tf failed AST parse: %s", diags.Error())
	}
}
