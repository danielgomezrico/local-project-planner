SHELL := /bin/zsh
DOMAIN ?= tasks.local
PORT ?= 4310
HOST ?= 127.0.0.1
WORKSPACE ?= $(HOME)/projects
BIN_DIR ?= $(HOME)/.local/bin
PLIST_LABEL := com.beads-visualizer.server
PLIST_PATH := $(HOME)/Library/LaunchAgents/$(PLIST_LABEL).plist
REPO_DIR := $(CURDIR)

.PHONY: install run uninstall build test status help

help:
	@echo "Beads Visualizer targets:"
	@echo "  make install [WORKSPACE=~/projects] [PORT=4310]  Build, link CLI, map http://$(DOMAIN), install LaunchAgent"
	@echo "  make run     [WORKSPACE=~/projects] [PORT=4310]  Run server in foreground (http://$(DOMAIN))"
	@echo "  make status                                      Check LaunchAgent, health endpoint, and DNS"
	@echo "  make uninstall                                   Remove LaunchAgent, CLI link, and $(DOMAIN) routing"
	@echo "  make build                                       Build all workspace packages"
	@echo "  make test                                        Run full test suite"

build:
	pnpm install --frozen-lockfile
	pnpm build

test:
	pnpm test

install: build
	@mkdir -p "$(BIN_DIR)"
	@printf '#!/bin/sh\nexec node "%s/packages/server/dist/cli.js" "$$@"\n' "$(REPO_DIR)" > "$(BIN_DIR)/beads-viz"
	@chmod +x "$(BIN_DIR)/beads-viz"
	@DOMAIN="$(DOMAIN)" PORT="$(PORT)" HOST="$(HOST)" WORKSPACE="$(WORKSPACE)" REPO_DIR="$(REPO_DIR)" PLIST_LABEL="$(PLIST_LABEL)" PLIST_PATH="$(PLIST_PATH)" bash "$(REPO_DIR)/scripts/install-local-domain.sh"

run:
	@if [ ! -f "$(REPO_DIR)/packages/server/dist/cli.js" ] || [ ! -f "$(REPO_DIR)/packages/web/dist/index.html" ]; then \
		$(MAKE) build; \
	fi
	@if launchctl list "$(PLIST_LABEL)" >/dev/null 2>&1; then \
		echo "Stopping background LaunchAgent ($(PLIST_LABEL)) so foreground server can bind port $(PORT)..."; \
		launchctl bootout "gui/$$(id -u)" "$(PLIST_PATH)" >/dev/null 2>&1 || true; \
	fi
	@echo "Opening http://$(DOMAIN) (http://$(HOST):$(PORT)) watching $(WORKSPACE)"
	@exec node "$(REPO_DIR)/packages/server/dist/cli.js" --default-workspace "$(WORKSPACE)" --host "$(HOST)" --port "$(PORT)"

status:
	@echo "LaunchAgent:"
	@launchctl list "$(PLIST_LABEL)" >/dev/null 2>&1 && echo "  running ($(PLIST_LABEL))" || echo "  stopped"
	@echo "Hosts:"
	@grep -E "[[:space:]]$(DOMAIN)($$|[[:space:]])" /etc/hosts || echo "  missing ($(DOMAIN) not in /etc/hosts)"
	@echo "Health:"
	@curl -fsS "http://$(HOST):$(PORT)/api/health" 2>/dev/null && echo "" || echo "  unreachable on http://$(HOST):$(PORT)"

uninstall:
	@rm -f "$(BIN_DIR)/beads-viz"
	@DOMAIN="$(DOMAIN)" PLIST_LABEL="$(PLIST_LABEL)" PLIST_PATH="$(PLIST_PATH)" bash "$(REPO_DIR)/scripts/uninstall-local-domain.sh"
