# Model Cost Routing Skill

## Decision Framework
Always use the cheapest model that can handle the task effectively.

## Tier Definitions

### FREE (0x) — GPT-5 mini, GPT-4.1
**Zero cost. Use for everything possible.**
- File reading, grep, search, glob operations
- Simple text formatting and documentation
- Boilerplate code generation (CRUD, DTOs, interfaces)
- Data fetching (price lookups, article search)
- Simple edits (rename, move, delete lines)
- Code formatting and linting fixes

### CHEAP (0.33x) — GPT-5.4 mini, Claude Haiku 4.5
**Low cost. Use for moderate reasoning.**
- Code review (readability, patterns, conventions)
- Test generation (unit tests, e2e tests)
- Data transformation and parsing logic
- Bug analysis (with stack trace provided)
- Documentation with analysis (API docs, READMEs)
- Simple algorithm implementation

### STANDARD (1x) — GPT-5.4, Claude Sonnet 4.6/4/4.5
**Normal cost. Use for complex reasoning.**
- Complex feature implementation (multi-file changes)
- Refactoring with architectural understanding
- Performance optimization
- Database schema design
- API design and integration
- Business logic implementation

### PREMIUM (3x) — Claude Opus 4.6/4.5
**High cost. Use only when necessary.**
- System architecture decisions
- Security audits and vulnerability analysis
- Complex debugging with no clear reproduction
- Multi-system integration design
- Critical production incident analysis
- "ultrathink" mode for maximum depth

## Routing Examples

| User Request | Model Tier | Reasoning |
|-------------|------------|-----------|
| "What files are in the api module?" | FREE | Simple file listing |
| "What does this function do?" | FREE | Code reading/explaining |
| "Add TypeScript types to this file" | FREE | Mechanical transformation |
| "Review this PR for issues" | CHEAP | Moderate analysis |
| "Write tests for the auth service" | CHEAP | Pattern-based generation |
| "Build the portfolio optimization module" | STANDARD | Complex multi-file feature |
| "Refactor the ingestion pipeline" | STANDARD | Architectural understanding needed |
| "Audit this API for OWASP vulnerabilities" | PREMIUM | Deep security analysis |
| "Design the real-time data pipeline" | PREMIUM | Architecture decision |

## Anti-Patterns
- Using Opus to format a file → Use FREE
- Using Sonnet to search for files → Use FREE
- Using Haiku for architecture design → Escalate to STANDARD
- Using GPT-4.1 for security review → Escalate to PREMIUM
