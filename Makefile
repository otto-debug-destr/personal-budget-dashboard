.PHONY: install dev api pwa test build deploy

install:
	cd backend && uv sync --python 3.12
	cd frontend && npm install

# API on :8000 and PWA on :5173; Ctrl+C stops both.
dev:
	@trap 'kill 0' INT TERM EXIT; \
	$(MAKE) api & \
	$(MAKE) pwa & \
	wait

api:
	cd backend && uv run --python 3.12 uvicorn app.main:app --reload --host 127.0.0.1 --port 8000

pwa:
	cd frontend && npm run dev

test:
	cd backend && CF_RULES_PATH=../config/rules.example.yaml uv run --python 3.12 pytest -q

build:
	cd frontend && npm run build

# Production on the server (systemd "conseiller" behind Caddy, https://budget.example.com).
VPS = root@mon-serveur
SSH = ssh -i $(HOME)/.ssh/deploy_key -o BatchMode=yes
deploy: build
	rsync -az --delete -e "$(SSH)" --exclude .venv --exclude __pycache__ --exclude .pytest_cache \
		--exclude tests --exclude uv.lock backend config $(VPS):/srv/conseiller/app/
	rsync -az --delete -e "$(SSH)" frontend/dist/ $(VPS):/srv/conseiller/app/frontend/dist/
	$(SSH) $(VPS) 'chown -R conseiller:conseiller /srv/conseiller/app && systemctl restart conseiller && sleep 2 && systemctl is-active conseiller'
