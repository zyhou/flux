FROM node:26-alpine AS web
WORKDIR /web
RUN npm install -g pnpm@12.21.0
COPY web/package.json web/pnpm-lock.yaml web/pnpm-workspace.yam[l] ./
RUN pnpm install --frozen-lockfile
COPY web/ .
RUN pnpm run build

FROM golang:1.27-alpine AS api
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o /flux .

FROM alpine:3.23
RUN apk add --no-cache ca-certificates && adduser -D -u 10001 app
COPY --from=api /flux /usr/local/bin/flux
COPY --from=web /web/dist /srv/web
USER app
ENV ADDR=:8080 STATIC_DIR=/srv/web
EXPOSE 8080
CMD ["sh", "-c", "flux migrate up && exec flux serve"]
