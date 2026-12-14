# ---- Stage 1: Go AST Builder (HashiCorp hclwrite) ----
FROM golang:1.22-bookworm AS go-builder

WORKDIR /src/hclrefactor
COPY hclrefactor/go.mod hclrefactor/go.sum ./
RUN go mod download
COPY hclrefactor/*.go ./
RUN CGO_ENABLED=0 GOOS=linux go build -o /out/costpilot-hcl-refactor .

# ---- Stage 2: Python + Terraform + k6 Builder ----
FROM python:3.11-slim AS builder

ARG TERRAFORM_VERSION=1.7.5
ARG K6_VERSION=0.55.0

RUN apt-get update && \
    apt-get install -y --no-install-recommends \
        curl \
        unzip \
        git \
    && rm -rf /var/lib/apt/lists/*

# Install Terraform
RUN curl -fsSL "https://releases.hashicorp.com/terraform/${TERRAFORM_VERSION}/terraform_${TERRAFORM_VERSION}_linux_amd64.zip" \
        -o /tmp/terraform.zip && \
    unzip /tmp/terraform.zip -d /usr/local/bin/ && \
    rm /tmp/terraform.zip && \
    terraform version

# Install Grafana k6 for Pre-PR traffic replay
RUN curl -fsSL "https://github.com/grafana/k6/releases/download/v${K6_VERSION}/k6-v${K6_VERSION}-linux-amd64.tar.gz" \
        -o /tmp/k6.tar.gz && \
    tar -xzf /tmp/k6.tar.gz -C /tmp && \
    mv "/tmp/k6-v${K6_VERSION}-linux-amd64/k6" /usr/local/bin/k6 && \
    rm -rf /tmp/k6* && \
    k6 version

# Install Python dependencies
COPY requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir --prefix=/install -r /tmp/requirements.txt

# ---- Stage 3: Runtime ----
FROM python:3.11-slim

# Install runtime dependencies only
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
        git \
    && rm -rf /var/lib/apt/lists/*

# Copy Go AST binary, Terraform binary, and k6 binary
COPY --from=go-builder /out/costpilot-hcl-refactor /usr/local/bin/costpilot-hcl-refactor
COPY --from=builder /usr/local/bin/terraform /usr/local/bin/terraform
COPY --from=builder /usr/local/bin/k6 /usr/local/bin/k6

# Copy Python packages from builder
COPY --from=builder /install /usr/local

ENV HCL_REFACTOR_BIN=/usr/local/bin/costpilot-hcl-refactor

# Create non-root user
RUN groupadd --gid 1000 costpilot && \
    useradd --uid 1000 --gid costpilot --shell /bin/bash --create-home costpilot

WORKDIR /app

# Copy agent code
COPY agent/ /app/agent/

# Set ownership
RUN chown -R costpilot:costpilot /app

USER costpilot

# Health-check label
LABEL maintainer="costpilot" \
      description="CostPilot AI Agent — AWS cost optimization"

ENTRYPOINT ["python", "-m", "agent.main"]
