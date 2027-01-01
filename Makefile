.DEFAULT_GOAL := help
SHELL := /bin/bash
MAKEFLAGS += --no-print-directory
DOMAIN ?= tasks.local
PORT ?= 4310
HOST ?= 127.0.0.1
WORKSPACE ?= $(HOME)/projects
PLIST_LABEL := com.local-project-planner.server
PLIST_PATH := $(HOME)/Library/LaunchAgents/$(PLIST_LABEL).plist
REPO_DIR := $(CURDIR)
NVM_DIR ?= $(HOME)/.nvm
NODE_HOME := $(NVM_DIR)/versions/node/v$(shell cat .nvmrc)
export PATH := $(NODE_HOME)/bin:$(CURDIR)/node_modules/.bin:$(CURDIR)/.venv/bin:$(PATH)
NODE := $(NODE_HOME)/bin/node
PYTHON := .venv/bin/python3
SPECS := $(PYTHON) tools/ai/specs
RULES := $(PYTHON) tools/ai/rules
TESTS := $(NODE) scripts/test/run.mjs
SERVER_ENV = NODE="$(NODE)" DOMAIN="$(DOMAIN)" PORT="$(PORT)" HOST="$(HOST)" WORKSPACE="$(WORKSPACE)" PLIST_LABEL="$(PLIST_LABEL)" PLIST_PATH="$(PLIST_PATH)"
FILES ?= $(shell { git diff --name-only --diff-filter=d HEAD; git ls-files --others --exclude-standard; } | sort -u)
LINES ?= 100
export ONLY

.PHONY: $(shell sed -n 's/^\([a-z][a-z0-9_]*\):.*/\1/p' $(MAKEFILE_LIST))

help: ## list all project commands
	@awk 'BEGIN {FS = ":.*## "} /^[a-zA-Z0-9_-]+:.*## / {printf "  make %-18s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

setup: ## prepare a new machine or worktree to green tests: Node, Python, packages, git hooks, build, tickets
	@bash scripts/setup/setup.sh
	@$(MAKE) build test_unit

build: build_server build_web ## build the server with its command, and the page

build_server: ## build only the shared code, the server and the command
	pnpm --filter @local-project-planner/shared --filter @local-project-planner/server build

build_web: ## build only the page
	pnpm --filter @local-project-planner/web build

clean: ## remove build artifacts
	rm -rf packages/shared/dist packages/server/dist packages/web/dist packages/web/dist-page .spec-index

install: check build ## put the command, the server and http://tasks.local of this commit on this machine
	@$(SERVER_ENV) bash scripts/install/install.sh

uninstall: ## remove the command, the server and http://tasks.local from this machine
	@$(SERVER_ENV) bash scripts/install/uninstall.sh

run: ## run server in foreground at http://tasks.local
	@if [ ! -f "$(REPO_DIR)/packages/server/dist/cli.js" ] || [ ! -f "$(REPO_DIR)/packages/web/dist/index.html" ]; then \
		$(MAKE) build; \
	fi
	@if launchctl list "$(PLIST_LABEL)" >/dev/null 2>&1; then \
		echo "Stopping background LaunchAgent ($(PLIST_LABEL)) so foreground server can bind port $(PORT)..."; \
		launchctl bootout "gui/$$(id -u)" "$(PLIST_PATH)" >/dev/null 2>&1 || true; \
	fi
	@echo "Opening http://$(DOMAIN) (http://$(HOST):$(PORT)) watching $(WORKSPACE)"
	@exec $(NODE) "$(REPO_DIR)/packages/server/dist/cli.js" --default-workspace "$(WORKSPACE)" --host "$(HOST)" --port "$(PORT)"

build_page: ## build the page for GitHub Pages, to packages/web/dist-page
	@pnpm --filter @local-project-planner/shared build
	@pnpm --filter @local-project-planner/web exec vite build --mode pages --base=/local-project-planner/ --outDir dist-page --emptyOutDir --logLevel warn

deploy: check secrets_check build_page ## publish the page, test it live, put the one before back when it is red, tell the search engines
	@$(NODE) scripts/deploy/page.mjs release
	@$(MAKE) seo_ping

deploy_rollback: ## put the version of the page before this one back
	@$(NODE) scripts/deploy/page.mjs rollback

deploy_status: ## say which version of the page is live, and the last ones
	@$(NODE) scripts/deploy/page.mjs status

seo_ping: ## send each address of the live sitemap to IndexNow
	@$(NODE) scripts/seo/ping.mjs

install_status: ## say if the installed server runs and answers
	@echo "LaunchAgent:"
	@launchctl list "$(PLIST_LABEL)" >/dev/null 2>&1 && echo "  running ($(PLIST_LABEL))" || echo "  stopped"
	@echo "Hosts:"
	@grep -E "[[:space:]]$(DOMAIN)($$|[[:space:]])" /etc/hosts || echo "  missing ($(DOMAIN) not in /etc/hosts)"
	@echo "Health:"
	@curl -fsS "http://$(HOST):$(PORT)/api/health" 2>/dev/null && echo "" || echo "  unreachable on http://$(HOST):$(PORT)"

logs_server: ## print the last LINES=100 of the log of the installed server
	@tail -n $(LINES) "$(HOME)/Library/Logs/local-project-planner/stdout.log" "$(HOME)/Library/Logs/local-project-planner/stderr.log"

format: ## format all TypeScript and TSX files with Biome
	pnpm exec biome format --write

lint_rules: ## verify AI rules ledger and limits
	@$(RULES) check

lint_specs: ## verify decision specs, paths, and links
	@$(SPECS) check

lint_ignores: ## verify all file readers see source and hide bulk/secrets
	@$(PYTHON) tools/ai/ignores.py check --all

lint_commit: ## check one commit message: FILE=path
	@$(SPECS) commit "$(FILE)"

lint: lint_rules lint_specs lint_ignores ## run all static, rule, spec, and ignore checks

test: ## run all tests that need no other program; ONLY="<file or name>" for some
	@$(TESTS) unit mocked

test_unit: ## run the unit tests; ONLY="<file or name>" for some
	@$(TESTS) unit

test_e2e: ## run the scenarios without a server; ONLY="<file or name>" for some
	@$(TESTS) mocked

test_e2e_real: ## run the same scenarios with a real server, and bd on a temporary project; ONLY="<file or name>" for some
	@$(TESTS) real

test_mutation: ## break each rule of packages/shared on purpose, and count what no test sees; ONLY="<file>" lists them
	@$(NODE) scripts/test/mutate.mjs

check_change: ## check this change, its commits and its tasks against the specs
	@$(SPECS) gate

check_quick: ## run the quick checks on FILES="a b" (the changed files when empty), and the unit tests
	@$(if $(strip $(FILES)),$(RULES) quick $(FILES))
	@$(MAKE) test_unit

check: lint check_change test ## run full lint, spec gate, and test suite

deps_update: ## move Node, Python, pnpm, the packages and the CI actions to the newest version, then check
	@$(NODE) scripts/deps/update.mjs
	@$(MAKE) setup check

secrets_check: ## verify variable registry, vault scoping, and absence of .env files
	@$(PYTHON) tools/ai/check_variables.py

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

tasks_show: ## show the plan and the commits of one task: T=id
	@$(SPECS) task "$(T)"

tasks_save: ## write the tasks that are ready to .beads/issues.jsonl
	@bd export | $(NODE) scripts/privacy/clean.mjs | $(SPECS) save

secrets_push: ## refuse a push with private names of this computer; git gives the commits on stdin
	@$(NODE) scripts/privacy/check-push.mjs

tasks_load: ## import beads tasks from .beads/issues.jsonl
	@bd export | $(SPECS) load | bd import -

rules_prove: ## prove every rule in tools/ai/rules.json catches its violation
	@$(RULES) prove

rules_due: ## list rules due for periodic review
	@$(RULES) due
