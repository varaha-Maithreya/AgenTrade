## Summary
What does this PR change and why?

## Related Issue
Closes #

## Verification
- [ ] `apps/api`: `npx prisma generate && npx tsc --noEmit && npx jest && npm run build`
- [ ] `apps/web`: `npx tsc --noEmit && npm run test && NEXT_PUBLIC_API_URL=http://localhost:3001 npm run build`
- [ ] Other (describe):

## Safety & Hygiene Checklist
- [ ] No API keys, `.env` files, personal data, coverage artifacts, or copyrighted material committed
- [ ] If touching trading/execution, defaults to paper/simulation mode and routes through `apps/api/src/trading/risk-guard.ts`
- [ ] If touching backtests or Signal Lab, no lookahead bias introduced and tests cover out-of-sample behavior
- [ ] Updated `README.md` or `.env.example` if config or user-facing behavior changed
