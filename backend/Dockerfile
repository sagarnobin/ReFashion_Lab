# ReFashion Lab API. Cloud: Render free web service (PORT is injected). Booth: docker-compose.yml.
FROM python:3.12-slim AS build
ENV POETRY_VERSION=2.1.3 \
    POETRY_NO_INTERACTION=1 \
    POETRY_VIRTUALENVS_IN_PROJECT=1 \
    PIP_NO_CACHE_DIR=1
# Poetry is only the installer here; the app's packages come from poetry.lock.
RUN pip install "poetry==${POETRY_VERSION}"
WORKDIR /app
COPY pyproject.toml poetry.lock poetry.toml ./
RUN poetry install --only main --no-root

FROM python:3.12-slim
ENV PATH="/app/.venv/bin:$PATH" \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
WORKDIR /app
RUN useradd --create-home --uid 10001 refashion && mkdir -p /app/uploads /data && chown refashion /app/uploads /data
COPY --from=build /app/.venv /app/.venv
COPY app ./app
USER refashion
EXPOSE 8000
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*'"]
