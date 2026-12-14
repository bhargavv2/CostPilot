// Package main implements CostPilot's deterministic Terraform HCL AST
// refactoring engine powered by HashiCorp's hclwrite library.
//
// An LLM is never permitted to emit or edit HCL directly. Instead, this binary
// locates exact resource blocks across arbitrary nested Terraform modules,
// inspects lifecycle/protection attributes in the parsed AST, mutates only the
// approved target attribute cleanly in place, and generates Terraform `moved {}`
// blocks when addresses change across or within modules so zero production
// infrastructure is destroyed and recreated.
package main

import (
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"

	"github.com/hashicorp/hcl/v2"
	"github.com/hashicorp/hcl/v2/hclsyntax"
	"github.com/hashicorp/hcl/v2/hclwrite"
	"github.com/zclconf/go-cty/cty"
)

var (
	// AllowedTerraformTypes limits AST mutation to vetted resource classes.
	AllowedTerraformTypes = map[string]bool{
		"aws_instance":             true,
		"aws_db_instance":          true,
		"aws_rds_cluster_instance": true,
		"aws_ebs_volume":           true,
		"aws_eip":                  true,
		"aws_launch_template":      true,
	}

	// AllowedAttributes restricts which scalar attributes may be deterministically mutated.
	AllowedAttributes = map[string]bool{
		"instance_type":     true,
		"instance_class":    true,
		"type":              true,
		"allocated_storage": true,
		"iops":              true,
	}

	ec2InstanceRe  = regexp.MustCompile(`^[a-z][a-z0-9-]{0,12}\.[a-z0-9]{2,14}$`)
	rdsClassRe     = regexp.MustCompile(`^db\.[a-z][a-z0-9-]{0,12}\.[a-z0-9]{2,14}$`)
	ebsTypeRe      = regexp.MustCompile(`^(gp2|gp3|io1|io2|st1|sc1|standard)$`)
	safeIdentRe    = regexp.MustCompile(`^[a-zA-Z_][a-zA-Z0-9_-]*$`)
)

// RefactorRequest describes one deterministic HCL AST operation.
type RefactorRequest struct {
	RootDir    string `json:"root_dir"`
	Action     string `json:"action"` // "resize" | "move" | "inspect"
	Address    string `json:"address"`
	Attribute  string `json:"attribute,omitempty"`
	NewValue   string `json:"new_value,omitempty"`
	NewAddress string `json:"new_address,omitempty"`
	DryRun     bool   `json:"dry_run,omitempty"`
}

// RefactorResult captures structured execution proof from the AST engine.
type RefactorResult struct {
	OK             bool   `json:"ok"`
	Action         string `json:"action"`
	Address        string `json:"address"`
	NewAddress     string `json:"new_address,omitempty"`
	FilePath       string `json:"file_path,omitempty"`
	MovedFilePath  string `json:"moved_file_path,omitempty"`
	MovedGenerated bool   `json:"moved_generated"`
	PreviousValue  string `json:"previous_value,omitempty"`
	NewValue       string `json:"new_value,omitempty"`
	InPlaceSafe    bool   `json:"in_place_safe"`
	Error          string `json:"error,omitempty"`
}

type parsedAddress struct {
	ModulePath   []string
	ResourceType string
	ResourceName string
}

type locatedResource struct {
	DirPath   string
	FilePath  string
	File      *hclwrite.File
	Block     *hclwrite.Block
	Parsed    parsedAddress
	Protected bool
}

func parseTerraformAddress(addr string) (parsedAddress, error) {
	trimmed := strings.TrimSpace(addr)
	if trimmed == "" || strings.ContainsAny(trimmed, ";'\"`${}\n\r\t ") {
		return parsedAddress{}, fmt.Errorf("invalid characters in Terraform address %q", addr)
	}

	parts := strings.Split(trimmed, ".")
	if len(parts) < 2 {
		return parsedAddress{}, fmt.Errorf("invalid Terraform address %q: expected type.name", addr)
	}

	var modules []string
	idx := 0
	for idx+1 < len(parts)-2 {
		if parts[idx] != "module" {
			return parsedAddress{}, fmt.Errorf("unexpected module segment %q in %q", parts[idx], addr)
		}
		modName := parts[idx+1]
		if !safeIdentRe.MatchString(modName) {
			return parsedAddress{}, fmt.Errorf("invalid module name %q", modName)
		}
		modules = append(modules, modName)
		idx += 2
	}

	if len(parts)-idx != 2 {
		return parsedAddress{}, fmt.Errorf("malformed resource suffix in %q", addr)
	}

	resType := parts[idx]
	resName := parts[idx+1]
	if !safeIdentRe.MatchString(resType) || !safeIdentRe.MatchString(resName) {
		return parsedAddress{}, fmt.Errorf("invalid resource identifier %s.%s", resType, resName)
	}
	if !AllowedTerraformTypes[resType] {
		return parsedAddress{}, fmt.Errorf("resource type %q is not in AllowedTerraformTypes", resType)
	}

	return parsedAddress{
		ModulePath:   modules,
		ResourceType: resType,
		ResourceName: resName,
	}, nil
}

func sortedTfFiles(dir string) ([]string, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	var files []string
	for _, entry := range entries {
		if !entry.IsDir() && strings.HasSuffix(entry.Name(), ".tf") {
			files = append(files, filepath.Join(dir, entry.Name()))
		}
	}
	sort.Strings(files)
	return files, nil
}

func parseHCLFile(path string) (*hclwrite.File, error) {
	src, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	file, diags := hclwrite.ParseConfig(src, path, hcl.InitialPos)
	if diags.HasErrors() {
		return nil, fmt.Errorf("HCL parse error in %s: %s", path, diags.Error())
	}
	return file, nil
}

func extractQuotedString(tokens hclwrite.Tokens) (string, bool) {
	raw := strings.TrimSpace(string(tokens.Bytes()))
	if len(raw) >= 2 && strings.HasPrefix(raw, `"`) && strings.HasSuffix(raw, `"`) {
		unq := raw[1 : len(raw)-1]
		if !strings.Contains(unq, "${") && !strings.Contains(unq, "\n") {
			return unq, true
		}
	}
	return "", false
}

func tokensEqualFold(tokens hclwrite.Tokens, target string) bool {
	return strings.EqualFold(strings.TrimSpace(string(tokens.Bytes())), target)
}

func isBlockProtected(block *hclwrite.Block) bool {
	for _, nested := range block.Body().Blocks() {
		if nested.Type() == "lifecycle" {
			if attr := nested.Body().GetAttribute("prevent_destroy"); attr != nil {
				if tokensEqualFold(attr.Expr().BuildTokens(nil), "true") {
					return true
				}
			}
		}
	}
	if tagsAttr := block.Body().GetAttribute("tags"); tagsAttr != nil {
		rawTags := strings.ToLower(string(tagsAttr.Expr().BuildTokens(nil).Bytes()))
		if regexp.MustCompile(`\bprotected"?\s*[:=]\s*"?true"?`).MatchString(rawTags) {
			return true
		}
	}
	return false
}

func resolveModuleDir(repoRoot, currentDir, moduleName string) (string, error) {
	tfFiles, err := sortedTfFiles(currentDir)
	if err != nil {
		return "", err
	}
	cleanRoot, err := filepath.Abs(repoRoot)
	if err != nil {
		return "", err
	}

	for _, filePath := range tfFiles {
		file, err := parseHCLFile(filePath)
		if err != nil {
			return "", err
		}
		for _, blk := range file.Body().Blocks() {
			if blk.Type() == "module" && len(blk.Labels()) == 1 && blk.Labels()[0] == moduleName {
				srcAttr := blk.Body().GetAttribute("source")
				if srcAttr == nil {
					return "", fmt.Errorf("module %q in %s has no source attribute", moduleName, filePath)
				}
				srcVal, ok := extractQuotedString(srcAttr.Expr().BuildTokens(nil))
				if !ok {
					return "", fmt.Errorf("module %q source in %s is not a literal string", moduleName, filePath)
				}
				if !strings.HasPrefix(srcVal, "./") && !strings.HasPrefix(srcVal, "../") {
					return "", fmt.Errorf("cannot AST-refactor remote module source %q for %s", srcVal, moduleName)
				}
				candidate := filepath.Clean(filepath.Join(currentDir, srcVal))
				absCandidate, err := filepath.Abs(candidate)
				if err != nil {
					return "", err
				}
				rel, err := filepath.Rel(cleanRoot, absCandidate)
				if err != nil || strings.HasPrefix(rel, "..") {
					return "", fmt.Errorf("module source %q resolves outside repo root %q", srcVal, cleanRoot)
				}
				return absCandidate, nil
			}
		}
	}
	return "", fmt.Errorf("module block %q not found in %s", moduleName, currentDir)
}

func locateResourceAST(repoRoot, address string) (*locatedResource, error) {
	parsed, err := parseTerraformAddress(address)
	if err != nil {
		return nil, err
	}

	targetDir, err := filepath.Abs(repoRoot)
	if err != nil {
		return nil, err
	}

	for _, modName := range parsed.ModulePath {
		targetDir, err = resolveModuleDir(repoRoot, targetDir, modName)
		if err != nil {
			return nil, err
		}
	}

	tfFiles, err := sortedTfFiles(targetDir)
	if err != nil {
		return nil, err
	}

	for _, filePath := range tfFiles {
		file, err := parseHCLFile(filePath)
		if err != nil {
			return nil, err
		}
		for _, blk := range file.Body().Blocks() {
			labels := blk.Labels()
			if blk.Type() == "resource" && len(labels) == 2 &&
				labels[0] == parsed.ResourceType && labels[1] == parsed.ResourceName {
				return &locatedResource{
					DirPath:   targetDir,
					FilePath:  filePath,
					File:      file,
					Block:     blk,
					Parsed:    parsed,
					Protected: isBlockProtected(blk),
				}, nil
			}
		}
	}

	return nil, fmt.Errorf("resource %q not found in module directory %s", address, targetDir)
}

func validateAttributeValue(attr, val string) (cty.Value, error) {
	if !AllowedAttributes[attr] {
		return cty.NilVal, fmt.Errorf("attribute %q is not in AllowedAttributes", attr)
	}
	if strings.ContainsAny(val, "\"'${}`\n\r;") {
		return cty.NilVal, fmt.Errorf("invalid characters in attribute value %q", val)
	}

	switch attr {
	case "instance_type":
		if !ec2InstanceRe.MatchString(val) {
			return cty.NilVal, fmt.Errorf("invalid EC2 instance_type %q", val)
		}
		return cty.StringVal(val), nil
	case "instance_class":
		if !rdsClassRe.MatchString(val) {
			return cty.NilVal, fmt.Errorf("invalid RDS instance_class %q", val)
		}
		return cty.StringVal(val), nil
	case "type":
		if !ebsTypeRe.MatchString(val) {
			return cty.NilVal, fmt.Errorf("invalid EBS volume type %q", val)
		}
		return cty.StringVal(val), nil
	case "allocated_storage", "iops":
		num, err := strconv.ParseInt(val, 10, 64)
		if err != nil || num <= 0 {
			return cty.NilVal, fmt.Errorf("invalid positive integer %q for %s", val, attr)
		}
		return cty.NumberIntVal(num), nil
	default:
		return cty.NilVal, errors.New("unsupported attribute")
	}
}

func formatTraversalAddress(parsed parsedAddress) hcl.Traversal {
	var trav hcl.Traversal
	first := true
	addStep := func(name string) {
		if first {
			trav = append(trav, hcl.TraverseRoot{Name: name})
			first = false
		} else {
			trav = append(trav, hcl.TraverseAttr{Name: name})
		}
	}
	for _, modName := range parsed.ModulePath {
		addStep("module")
		addStep(modName)
	}
	addStep(parsed.ResourceType)
	addStep(parsed.ResourceName)
	return trav
}

func hasMovedBlock(file *hclwrite.File, fromAddr, toAddr string) bool {
	normalize := func(tokens hclwrite.Tokens) string {
		return strings.ReplaceAll(strings.TrimSpace(string(tokens.Bytes())), " ", "")
	}
	wantFrom := strings.ReplaceAll(strings.TrimSpace(fromAddr), " ", "")
	wantTo := strings.ReplaceAll(strings.TrimSpace(toAddr), " ", "")

	for _, blk := range file.Body().Blocks() {
		if blk.Type() != "moved" {
			continue
		}
		fromAttr := blk.Body().GetAttribute("from")
		toAttr := blk.Body().GetAttribute("to")
		if fromAttr != nil && toAttr != nil {
			if normalize(fromAttr.Expr().BuildTokens(nil)) == wantFrom &&
				normalize(toAttr.Expr().BuildTokens(nil)) == wantTo {
				return true
			}
		}
	}
	return false
}

func appendMovedBlock(scopeDir, fromAddr, toAddr string, dryRun bool) (string, bool, error) {
	fromParsed, err := parseTerraformAddress(fromAddr)
	if err != nil {
		return "", false, fmt.Errorf("invalid moved.from address: %w", err)
	}
	toParsed, err := parseTerraformAddress(toAddr)
	if err != nil {
		return "", false, fmt.Errorf("invalid moved.to address: %w", err)
	}

	movesPath := filepath.Join(scopeDir, "moves.tf")
	var file *hclwrite.File
	if _, statErr := os.Stat(movesPath); statErr == nil {
		file, err = parseHCLFile(movesPath)
		if err != nil {
			return "", false, err
		}
	} else {
		file = hclwrite.NewEmptyFile()
		file.Body().AppendUnstructuredTokens(hclwrite.Tokens{
			{Type: hclsyntax.TokenComment, Bytes: []byte("# Auto-generated by CostPilot Go hclwrite AST engine to preserve production state.\n")},
		})
	}

	if hasMovedBlock(file, fromAddr, toAddr) {
		return movesPath, false, nil
	}

	if len(file.Body().Blocks()) > 0 {
		file.Body().AppendNewline()
	}
	movedBlk := file.Body().AppendNewBlock("moved", nil)
	movedBlk.Body().SetAttributeTraversal("from", formatTraversalAddress(fromParsed))
	movedBlk.Body().SetAttributeTraversal("to", formatTraversalAddress(toParsed))

	if !dryRun {
		formatted := hclwrite.Format(file.Bytes())
		if err := os.WriteFile(movesPath, formatted, 0o644); err != nil {
			return "", false, err
		}
	}
	return movesPath, true, nil
}

// ExecuteRefactor runs deterministic HCL AST inspection, in-place mutation, or
// state-preserving resource refactoring with automatic Terraform `moved {}`
// block generation across single or multi-module repositories.
func ExecuteRefactor(req RefactorRequest) RefactorResult {
	res := RefactorResult{
		Action:  req.Action,
		Address: req.Address,
	}

	loc, err := locateResourceAST(req.RootDir, req.Address)
	if err != nil {
		res.Error = err.Error()
		return res
	}
	res.FilePath = loc.FilePath

	if req.Action == "inspect" {
		res.OK = true
		res.InPlaceSafe = !loc.Protected
		return res
	}

	if req.Attribute != "" || req.NewValue != "" {
		attrName := strings.TrimSpace(req.Attribute)
		if attrName == "" {
			if loc.Parsed.ResourceType == "aws_db_instance" || loc.Parsed.ResourceType == "aws_rds_cluster_instance" {
				attrName = "instance_class"
			} else if loc.Parsed.ResourceType == "aws_ebs_volume" {
				attrName = "type"
			} else {
				attrName = "instance_type"
			}
		}

		ctyVal, valErr := validateAttributeValue(attrName, strings.TrimSpace(req.NewValue))
		if valErr != nil {
			res.Error = valErr.Error()
			return res
		}

		if existingAttr := loc.Block.Body().GetAttribute(attrName); existingAttr != nil {
			if prev, ok := extractQuotedString(existingAttr.Expr().BuildTokens(nil)); ok {
				res.PreviousValue = prev
			} else {
				res.PreviousValue = strings.TrimSpace(string(existingAttr.Expr().BuildTokens(nil).Bytes()))
			}
		}

		loc.Block.Body().SetAttributeValue(attrName, ctyVal)
		res.NewValue = req.NewValue
	} else if req.Action == "resize" {
		res.Error = "resize action requires -value for target attribute"
		return res
	}

	targetAddr := strings.TrimSpace(req.NewAddress)
	if targetAddr != "" && targetAddr != req.Address {
		if loc.Protected {
			res.Error = fmt.Sprintf("refusing address refactor on protected resource %q (prevent_destroy/protected=true)", req.Address)
			return res
		}
		toParsed, parseErr := parseTerraformAddress(targetAddr)
		if parseErr != nil {
			res.Error = parseErr.Error()
			return res
		}
		if toParsed.ResourceType != loc.Parsed.ResourceType {
			res.Error = fmt.Sprintf("cannot move across resource types (%s -> %s)", loc.Parsed.ResourceType, toParsed.ResourceType)
			return res
		}

		if sameSlice(toParsed.ModulePath, loc.Parsed.ModulePath) {
			loc.Block.SetLabels([]string{toParsed.ResourceType, toParsed.ResourceName})
			movesPath, added, moveErr := appendMovedBlock(loc.DirPath, stripModulePrefix(req.Address, loc.Parsed.ModulePath), toParsed.ResourceType+"."+toParsed.ResourceName, req.DryRun)
			if moveErr != nil {
				res.Error = moveErr.Error()
				return res
			}
			res.MovedFilePath = movesPath
			res.MovedGenerated = added
		} else {
			// Cross-module move: extract target directory, remove from source AST, append into target AST, emit moved{} in root
			destDir, dirErr := resolveDirForModulePath(req.RootDir, toParsed.ModulePath)
			if dirErr != nil {
				res.Error = dirErr.Error()
				return res
			}
			loc.Block.SetLabels([]string{toParsed.ResourceType, toParsed.ResourceName})
			if !req.DryRun {
				if err := appendBlockToModule(destDir, loc.Block); err != nil {
					res.Error = err.Error()
					return res
				}
				loc.File.Body().RemoveBlock(loc.Block)
			}
			absRoot, _ := filepath.Abs(req.RootDir)
			movesPath, added, moveErr := appendMovedBlock(absRoot, req.Address, targetAddr, req.DryRun)
			if moveErr != nil {
				res.Error = moveErr.Error()
				return res
			}
			res.MovedFilePath = movesPath
			res.MovedGenerated = added
		}
		res.NewAddress = targetAddr
	} else {
		res.NewAddress = req.Address
	}

	if !req.DryRun {
		formatted := hclwrite.Format(loc.File.Bytes())
		if err := os.WriteFile(loc.FilePath, formatted, 0o644); err != nil {
			res.Error = err.Error()
			return res
		}
	}

	res.OK = true
	res.InPlaceSafe = true
	return res
}

func sameSlice(a, b []string) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

func stripModulePrefix(fullAddr string, modPath []string) string {
	if len(modPath) == 0 {
		return fullAddr
	}
	parts := strings.Split(fullAddr, ".")
	prefixLen := len(modPath) * 2
	if len(parts) > prefixLen {
		return strings.Join(parts[prefixLen:], ".")
	}
	return fullAddr
}

func resolveDirForModulePath(repoRoot string, modPath []string) (string, error) {
	dir, err := filepath.Abs(repoRoot)
	if err != nil {
		return "", err
	}
	for _, modName := range modPath {
		dir, err = resolveModuleDir(repoRoot, dir, modName)
		if err != nil {
			return "", err
		}
	}
	return dir, nil
}

func appendBlockToModule(destDir string, blk *hclwrite.Block) error {
	destFile := filepath.Join(destDir, "main.tf")
	if files, err := sortedTfFiles(destDir); err == nil && len(files) > 0 {
		destFile = files[0]
	}
	var file *hclwrite.File
	if _, err := os.Stat(destFile); err == nil {
		parsed, parseErr := parseHCLFile(destFile)
		if parseErr != nil {
			return parseErr
		}
		file = parsed
	} else {
		file = hclwrite.NewEmptyFile()
	}
	if len(file.Body().Blocks()) > 0 {
		file.Body().AppendNewline()
	}
	file.Body().AppendBlock(blk)
	return os.WriteFile(destFile, hclwrite.Format(file.Bytes()), 0o644)
}

func main() {
	dir := flag.String("dir", ".", "Root Terraform directory")
	action := flag.String("action", "resize", "Action: resize | move | inspect")
	address := flag.String("address", "", "Target Terraform address (supports nested module.X prefixes)")
	attr := flag.String("attr", "", "Attribute name to mutate in place (e.g. instance_type, instance_class)")
	val := flag.String("value", "", "New validated attribute value")
	newAddr := flag.String("new-address", "", "Optional target Terraform address to generate moved{} block")
	dryRun := flag.Bool("dry-run", false, "Inspect/plan AST edit without writing files")
	flag.Parse()

	if strings.TrimSpace(*address) == "" {
		out := RefactorResult{OK: false, Error: "-address flag is required"}
		_ = json.NewEncoder(os.Stdout).Encode(out)
		os.Exit(2)
	}

	result := ExecuteRefactor(RefactorRequest{
		RootDir:    *dir,
		Action:     *action,
		Address:    *address,
		Attribute:  *attr,
		NewValue:   *val,
		NewAddress: *newAddr,
		DryRun:     *dryRun,
	})

	enc := json.NewEncoder(os.Stdout)
	enc.SetIndent("", "  ")
	_ = enc.Encode(result)
	if !result.OK {
		os.Exit(1)
	}
}
