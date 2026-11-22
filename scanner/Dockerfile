# =============================================================================
# CostPilot Scanner — multi-stage build
# =============================================================================

# --- Stage 1: build dependencies --------------------------------------------
FROM python:3.11-slim AS builder

WORKDIR /build

COPY requirements.txt .
RUN pip install --no-cache-dir --prefix=/install -r requirements.txt

# --- Stage 2: runtime image --------------------------------------------------
FROM python:3.11-slim

LABEL maintainer="costpilot-team"
LABEL description="CostPilot AWS cost-waste scanner"

# Copy installed packages from builder
COPY --from=builder /install /usr/local

# Create non-root user
RUN groupadd -r costpilot && useradd -r -g costpilot -d /app -s /sbin/nologin costpilot

WORKDIR /app

# Copy application code
COPY scanner/ ./scanner/

# Switch to non-root user
USER costpilot

# Health check — verify the module is importable
HEALTHCHECK --interval=60s --timeout=5s --retries=3 \
    CMD python -c "import scanner; print(scanner.__version__)" || exit 1

ENTRYPOINT ["python", "-m", "scanner.main"]
