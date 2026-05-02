# Auto Build & Validate Workflow

When making codebase or configuration changes, run these two subagents sequentially to ensure changes are genuinely applied and the system is rebuilt correctly. 

## 1. Validation Agent
**Agent Name:** `code-reviewer` (or equivalent validation agent)
**Purpose:** Evaluates the codebase and environment files to ensure the requested changes were actually written to disk before claiming success.
**Instructions for the agent:**
- Check git diff or read the modified files directly.
- Ensure no partial edits or missing keys exist (e.g. check `.env` for expected keys).
- Report back clearly on what genuinely changed on disk. If the change was not made, fail the step.

## 2. Building Agent
**Agent Name:** `backend-engineer` (or equivalent builder agent)
**Purpose:** Rebuilds and deploys the Docker containers after the validation agent confirms the changes are on disk.
**Instructions for the agent:**
- Rebuild any affected layers using docker-compose (e.g. `docker-compose build api web`).
- Deploy/restart the services (e.g. `docker-compose up -d api web` or `docker-compose restart`).
- Wait and verify the containers are actually healthy and running.

## Workflow Execution
Always invoke the validation agent first. Only if the validation agent returns a success report should you invoke the building agent. Do not claim a task is fully complete to the user until the Building Agent successfully restarts the platform.