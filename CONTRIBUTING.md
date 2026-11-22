# Contributing to CostPilot

Thank you for your interest in contributing to CostPilot! This guide will help you get started.

## Table of Contents

- [Code of Conduct](#code-of-conduct)
- [Getting Started](#getting-started)
- [Development Workflow](#development-workflow)
- [Project Structure](#project-structure)
- [Coding Standards](#coding-standards)
- [Commit Messages](#commit-messages)
- [Pull Request Process](#pull-request-process)
- [Reporting Issues](#reporting-issues)

---

## Code of Conduct

This project follows the [Contributor Covenant Code of Conduct](https://www.contributor-covenant.org/version/2/1/code_of_conduct/). By participating, you are expected to uphold this code. Please report unacceptable behavior by opening an issue.

## Getting Started

1. **Fork** the repository on GitHub.
2. **Clone** your fork locally:

   ```bash
   git clone https://github.com/<your-username>/costpilot.git
   cd costpilot
   ```

3. **Set up your environment** by following the [Setup Guide](docs/SETUP.md).
4. **Create a branch** for your work:

   ```bash
   git checkout -b feat/your-feature-name
   ```

## Development Workflow

### Prerequisites

| Tool | Version | Purpose |
|------|---------|---------|
| Node.js | ≥ 18 | Dashboard development |
| Python | ≥ 3.11 | Scanner and agent |
| Terraform | ≥ 1.5 | Infrastructure |
| Docker | Latest | Container builds |
| kind | Latest | Local Kubernetes |
| kubectl | Latest | Cluster management |

### Running Locally

**Scanner:**

```bash
cd scanner
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python -m scanner.main
```

**Agent:**

```bash
cd agent
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python -m agent.main
```

**Dashboard:**

```bash
cd dashboard
npm install
npm run dev
```

### Running Tests

```bash
# Scanner tests
cd scanner && python -m pytest tests/ -v

# Agent tests
cd agent && python -m pytest tests/ -v

# Dashboard tests
cd dashboard && npm test
```

## Project Structure

```
costpilot/
├── terraform/       # AWS infrastructure (Terraform)
├── scanner/         # Python resource scanner
├── agent/           # Bedrock AI agent + PR automation
├── dashboard/       # Next.js dashboard (Vercel)
├── k8s/             # Kubernetes manifests (kind)
├── .github/         # GitHub Actions workflows
├── scripts/         # Helper scripts
└── docs/            # Documentation
```

Each component is owned by its directory. When contributing, focus on one component at a time.

## Coding Standards

### Python (Scanner & Agent)

- Follow [PEP 8](https://peps.python.org/pep-0008/) style guidelines.
- Use type hints for all function signatures.
- Write docstrings for all public functions and classes.
- Keep functions small and focused.
- Use `logging` instead of `print()`.

### TypeScript (Dashboard)

- Use TypeScript strict mode.
- Follow the existing component patterns.
- Use Tailwind CSS for styling — no inline styles or CSS modules.
- Ensure all components are accessible (semantic HTML, ARIA labels).

### Terraform

- Run `terraform fmt` before committing.
- Add comments explaining the purpose of each resource.
- Every resource **must** include the `tf_address` tag.
- Use variables and locals — no hardcoded values.

### General

- No secrets or credentials in code — use environment variables.
- Keep dependencies minimal and pinned.
- Write meaningful comments for non-obvious logic.

## Commit Messages

We follow [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <description>

[optional body]

[optional footer(s)]
```

**Types:**

| Type | Use |
|------|-----|
| `feat` | New feature |
| `fix` | Bug fix |
| `docs` | Documentation only |
| `refactor` | Code change that neither fixes a bug nor adds a feature |
| `test` | Adding or updating tests |
| `chore` | Build process, CI, or auxiliary tool changes |
| `style` | Formatting, missing semicolons, etc. (no code change) |

**Scopes:** `scanner`, `agent`, `dashboard`, `terraform`, `k8s`, `ci`, `docs`

**Examples:**

```
feat(scanner): add EBS snapshot age detection
fix(agent): handle empty findings gracefully
docs: update SETUP.md with Neon pooler instructions
chore(ci): pin actions/checkout to v4
```

## Pull Request Process

1. **Ensure your branch is up to date** with `main`:

   ```bash
   git fetch origin
   git rebase origin/main
   ```

2. **Run all relevant tests** and confirm they pass.

3. **Open a PR** against `main` with:
   - A clear title following the commit message convention.
   - A description of **what** changed and **why**.
   - Screenshots or logs if applicable.
   - A link to any related issue.

4. **Address review feedback** promptly. Push new commits rather than force-pushing during review.

5. **Squash and merge** — maintainers will handle the merge strategy.

### PR Checklist

- [ ] Code follows the project's coding standards.
- [ ] Tests added or updated for the changes.
- [ ] Documentation updated if behavior changed.
- [ ] No secrets, credentials, or PII in the diff.
- [ ] Terraform changes run `terraform fmt` and `terraform validate`.
- [ ] Dashboard changes build without errors (`npm run build`).

## Reporting Issues

Use [GitHub Issues](../../issues) to report bugs or request features.

**Bug Reports** should include:

- Steps to reproduce the issue.
- Expected behavior vs. actual behavior.
- Environment details (OS, tool versions, cloud region).
- Relevant logs or error messages.

**Feature Requests** should include:

- A clear description of the desired behavior.
- The problem it solves or the use case it enables.
- Any alternatives you have considered.

---

## Security

If you discover a security vulnerability, **do not** open a public issue. Instead, please email the maintainers directly or use GitHub's private vulnerability reporting feature.

## Questions?

Open a [Discussion](../../discussions) on GitHub — we're happy to help.

---

Thank you for contributing to CostPilot! Every improvement helps teams save money on cloud infrastructure. 🛩️
