SHELL := /bin/zsh
DOMAIN ?= tasks.local
PORT ?= 4310
HOST ?= 127.0.0.1
WORKSPACE ?= $(HOME)/projects
BIN_DIR ?= $(HOME)/.local/bin
PLIST_LABEL := com.beads-visualizer.server
PLIST_PATH := $(HOME)/Library/LaunchAgents/$(PLIST_LABEL).plist
REPO_DIR := $(CURDIR)
SPECS := python3 tools/ai/specs
RULES := python3 tools/ai/rules

.PHONY: help setup install uninstall clean run build test test_unit test_e2e test_e2e_real format lint lint_rules lint_specs lint_ignores check check_quick check_change deps_update secrets_check secrets_run specs_ask specs_why specs_log specs_show specs_tests tasks_list tasks_save tasks_load rules_prove rules_due status deploy deploy_production

help: ## list all project commands
	@awk 'BEGIN {FS = ":.*## "} /^[a-zA-Z0-9_-]+:.*## / {printf "  make %-18s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

setup: ## prepare a new machine to green tests
	pnpm install --frozen-lockfile
	git config core.hooksPath .githooks
	$(MAKE) build
	$(MAKE) test_unit

build: ## build shared, web, and server packages
	pnpm build

clean: ## remove build artifacts
	rm -rf packages/shared/dist packages/server/dist packages/web/dist .spec-index

install: build ## build, link CLI, map http://tasks.local, and install LaunchAgent
	@mkdir -p "$(BIN_DIR)"
	@printf '#!/bin/sh\nexec node "%s/packages/server/dist/cli.js" "$$@"\n' "$(REPO_DIR)" > "$(BIN_DIR)/beads-viz"
	@chmod +x "$(BIN_DIR)/beads-viz"
	@DOMAIN="$(DOMAIN)" PORT="$(PORT)" HOST="$(HOST)" WORKSPACE="$(WORKSPACE)" REPO_DIR="$(REPO_DIR)" PLIST_LABEL="$(PLIST_LABEL)" PLIST_PATH="$(PLIST_PATH)" bash "$(REPO_DIR)/scripts/install-local-domain.sh"

uninstall: ## remove LaunchAgent, CLI link, and tasks.local routing
	@rm -f "$(BIN_DIR)/beads-viz"
	@DOMAIN="$(DOMAIN)" PLIST_LABEL="$(PLIST_LABEL)" PLIST_PATH="$(PLIST_PATH)" bash "$(REPO_DIR)/scripts/uninstall-local-domain.sh"

run: ## run server in foreground at http://tasks.local
	@if [ ! -f "$(REPO_DIR)/packages/server/dist/cli.js" ] || [ ! -f "$(REPO_DIR)/packages/web/dist/index.html" ]; then \
		$(MAKE) build; \
	fi
	@if launchctl list "$(PLIST_LABEL)" >/dev/null 2>&1; then \
		echo "Stopping background LaunchAgent ($(PLIST_LABEL)) so foreground server can bind port $(PORT)..."; \
		launchctl bootout "gui/$$(id -u)" "$(PLIST_PATH)" >/dev/null 2>&1 || true; \
	fi
	@echo "Opening http://$(DOMAIN) (http://$(HOST):$(PORT)) watching $(WORKSPACE)"
	@exec node "$(REPO_DIR)/packages/server/dist/cli.js" --default-workspace "$(WORKSPACE)" --host "$(HOST)" --port "$(PORT)"

deploy: deploy_production ## the short name of deploy_production

deploy_production: check ## publish the page, without tickets, on GitHub Pages
	@bash "$(REPO_DIR)/scripts/deploy-pages.sh"

status: ## check LaunchAgent, /etc/hosts, and localhost health
	@echo "LaunchAgent:"
	@launchctl list "$(PLIST_LABEL)" >/dev/null 2>&1 && echo "  running ($(PLIST_LABEL))" || echo "  stopped"
	@echo "Hosts:"
	@grep -E "[[:space:]]$(DOMAIN)($$|[[:space:]])" /etc/hosts || echo "  missing ($(DOMAIN) not in /etc/hosts)"
	@echo "Health:"
	@curl -fsS "http://$(HOST):$(PORT)/api/health" 2>/dev/null && echo "" || echo "  unreachable on http://$(HOST):$(PORT)"

format: ## format all TypeScript and TSX files with Biome
	pnpm exec biome format --write

lint_rules: ## verify AI rules ledger and limits
	@$(RULES) check

lint_specs: ## verify decision specs, paths, and links
	@$(SPECS) check

lint_ignores: ## verify all file readers see source and hide bulk/secrets
	@python3 tools/ai/ignores.py check --all

lint: lint_rules lint_specs lint_ignores ## run all static, rule, spec, and ignore checks

test_unit: ## run fast unit, property, and boundary tests
	./node_modules/.bin/vitest run packages/shared/test packages/server/test/agent-sessions.test.ts packages/server/test/project-folder-store.test.ts packages/server/test/project-folders.test.ts packages/server/test/project-reads.test.ts packages/server/test/project-files.test.ts packages/server/test/project-commands.test.ts packages/server/test/worktree-discovery.test.ts packages/server/test/linked-projects.test.ts packages/server/test/last-commits.test.ts packages/server/test/request-access.test.ts packages/web/test

test_e2e: ## run headless E2E scenarios in mock mode
	E2E_MODE=mock ./node_modules/.bin/vitest run packages/server/test/e2e/scenarios.e2e.test.ts

test_e2e_real: ## run headless E2E scenarios and live bd monitor in real mode
	E2E_MODE=real ./node_modules/.bin/vitest run --no-file-parallelism packages/server/test/e2e/scenarios.e2e.test.ts packages/server/test/beads-live-monitor.test.ts

test: test_unit test_e2e ## run unit and mocked E2E tests

check_change: ## check this change against decision specs
	@$(SPECS) gate

check_quick: ## run quick rule checks on changed FILES plus unit tests
	@$(RULES) quick $(FILES)
	$(MAKE) test_unit

check: lint check_change test ## run full lint, spec gate, and test suite

deps_update: ## check for outdated workspace dependencies
	pnpm outdated || true

secrets_check: ## verify variable registry, vault scoping, and absence of .env files
	@python3 tools/ai/check_variables.py

secrets_run: ## run CMD with variables injected from 1Password project vault
	@bash "$(REPO_DIR)/scripts/secrets-run.sh" $(CMD)

specs_ask: ## query why code is shaped this way: Q="question"
	@$(SPECS) ask "$(Q)"

specs_why: ## list decisions governing FILE
	@$(SPECS) why "$(FILE)"

specs_log: ## list decisions by date: SINCE=2026-01-01
	@$(SPECS) log --since "$(SINCE)"

specs_show: ## show code and tests of one feature: F=id
	@$(SPECS) show "$(F)"

specs_tests: ## list tests for features owning FILES
	@$(SPECS) tests $(FILES)

tasks_list: ## show done and missing tasks for SPEC
	@$(SPECS) tasks "$(SPEC)"

tasks_save: ## export beads tasks to .beads/issues.jsonl
	@bd export -o .beads/issues.jsonl

tasks_load: ## import beads tasks from .beads/issues.jsonl
	@bd import .beads/issues.jsonl

rules_prove: ## prove every rule in tools/ai/rules.json catches its violation
	@$(RULES) prove

rules_due: ## list rules due for periodic review
	@$(RULES) due
