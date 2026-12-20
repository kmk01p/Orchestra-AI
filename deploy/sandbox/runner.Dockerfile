# 샌드박스 실행기: Docker에 접근할 수 있는 유일한 서비스 (웹 서버는 Docker에 접근하지 않음)
ARG DOCKER_CLI=docker:27-cli
ARG NODE=node:22-alpine
FROM ${DOCKER_CLI} AS cli
FROM ${NODE}
COPY --from=cli /usr/local/bin/docker /usr/local/bin/docker
COPY scripts/sandbox-runner.mjs /app/sandbox-runner.mjs
CMD ["node", "/app/sandbox-runner.mjs"]
