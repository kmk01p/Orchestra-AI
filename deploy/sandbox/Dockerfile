# 코드 실행 샌드박스 이미지: 팀원이 만든 코드를 돌리는 1회용 컨테이너의 바탕
# Node 22 + Python 3 (인터넷 없이 표준 라이브러리만 쓸 수 있어요)
ARG BASE=node:22-alpine
FROM ${BASE}
ARG PACKAGES="python3"
RUN if [ -n "$PACKAGES" ]; then apk add --no-cache $PACKAGES; fi
USER 1000:1000
WORKDIR /work
