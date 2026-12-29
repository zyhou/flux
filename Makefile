.PHONY: backup db migrate api web up build test lint generate

db:
	docker compose up -d --wait postgres

migrate: db
	go run . migrate up

api: migrate
	go tool air

web:
	cd web && pnpm install && pnpm dev

up:
	docker compose --profile app up --build

# Subscriptions and reading history; needs the stack running.
backup:
	mkdir -p backups
	docker compose exec -T postgres pg_dump -U flux -Fc flux > backups/flux-$$(date +%F-%H%M%S).dump

build:
	go build -o bin/flux .
	cd web && pnpm install --frozen-lockfile && pnpm run build

test: db
	TEST_DATABASE_URL="postgres://flux:flux@127.0.0.1:5433/flux?sslmode=disable" go test -race ./...
	cd web && pnpm test

lint:
	go vet ./...
	test -z "$$(gofmt -l .)"
	cd web && pnpm run lint && pnpm run typecheck && pnpm run format:check

generate:
	go tool sqlc generate
