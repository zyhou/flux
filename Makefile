COMPOSE ?= docker compose
.DEFAULT_GOAL := help

.PHONY: help backup restore db migrate api web up build test lint generate

help: ## list these commands
	@awk -F':.*## ' '/^[a-z-]+:.*## /{printf "  make %-10s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

db: ## start Postgres
	docker compose up -d --wait postgres

migrate: db ## apply database migrations
	go run . migrate up

api: migrate ## API with reload on :8080
	go tool air

web: ## Vite dev server on :5173
	cd web && pnpm install && pnpm dev

up: ## build and run everything in Docker on :8080
	docker compose --profile app up --build

# Subscriptions and reading history; needs Postgres running.
backup: ## save the database to backups/
	mkdir -p backups
	$(COMPOSE) exec -T postgres pg_dump -U flux -Fc flux > backups/flux-$$(date +%F-%H%M%S).dump || { find backups -type f -size 0 -delete; exit 1; }

# Replaces the database with a backup. The data it replaces is saved in backups/ first.
restore: ## replace the database: make restore FILE=path
	@test -f "$(FILE)" || { echo "usage: make restore FILE=path/to/flux.dump"; exit 1; }
	$(COMPOSE) --profile app stop app
	$(COMPOSE) up -d --wait postgres
	$(MAKE) backup
	$(COMPOSE) exec -T postgres dropdb -U flux --force flux
	$(COMPOSE) exec -T postgres createdb -U flux flux
	$(COMPOSE) exec -T postgres pg_restore -U flux -d flux --exit-on-error < "$(FILE)"
	@echo "restored; start the app with: make up"

build: ## build the binary and the front end
	go build -o bin/flux .
	cd web && pnpm install --frozen-lockfile && pnpm run build

test: db ## Go and web tests
	TEST_DATABASE_URL="postgres://flux:flux@127.0.0.1:5433/flux?sslmode=disable" go test -race ./...
	cd web && pnpm test

lint: ## vet, format, lint and type checks
	go vet ./...
	test -z "$$(gofmt -l .)"
	cd web && pnpm run lint && pnpm run typecheck && pnpm run format:check

generate: ## regenerate Go code from the SQL queries
	go tool sqlc generate
