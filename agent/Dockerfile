# ---- Stage 1: Builder ----
FROM python:3.11-slim AS builder

ARG TERRAFORM_VERSION=1.7.5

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

# Install Python dependencies
COPY requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir --prefix=/install -r /tmp/requirements.txt

# ---- Stage 2: Runtime ----
FROM python:3.11-slim

ARG TERRAFORM_VERSION=1.7.5

# Install runtime dependencies only
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
        git \
    && rm -rf /var/lib/apt/lists/*

# Copy Terraform binary from builder
COPY --from=builder /usr/local/bin/terraform /usr/local/bin/terraform

# Copy Python packages from builder
COPY --from=builder /install /usr/local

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
