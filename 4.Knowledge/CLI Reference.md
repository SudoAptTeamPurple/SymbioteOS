---
type: reference
created: 2026-12-23
tags: [cli]
---

# CLI Reference

Reference only. Verify versions/paths on the target machine.

## Git / GitHub
```bash
git status
git diff
git add <files>
git commit -m "summary"
git push
gh auth status
gh repo view SudoAptTeamPurple/SymbioteOS
```

## OpenCode
```bash
opencode
```

## Nucleus
Run from the `symbiote-nucleus` app repo:
```bash
npm install
npm run dev
npm run check
```

## Symbiote Colony (Colony app, dev starter)
Run from cloud repo:
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```
Dev only. Configure secrets/HTTPS/DB/storage/backups before any exposure.

## Safety
- Never paste secrets into commands committed to docs.
- No destructive commands without explicit approval.
