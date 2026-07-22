# Fix Failing Unit Test and Linter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `yarn lint` and `yarn test` both exit 0 with zero regressions, with every fix backed by a concrete root cause rather than a suppression.

**Architecture:** Two independent problem classes, six fixes total. (1) Two unit tests fail because two test fixtures hardcode an absolute `expiresAt` date (`2026-05-10`) meant to represent a *non-expired* token; today's date (2026-07-22) has passed it, so the "happy path" now hits the expiry branch. The fix makes those two fixtures relative to `Date.now()`, mirroring the Prisma schema's own `now() + interval '24 hours'` default — the sibling "already expired" fixtures use dates that are permanently in the past and need no change. (2) `yarn lint` reports 14 `@typescript-eslint` errors across 8 files (dead imports/vars, `no-explicit-any`, an unused catch binding, one `ignoreRestSiblings`-shaped destructure, and one CommonJS `require()`); each gets a narrow, behavior-preserving fix. All fixes were dry-run validated together in this session: full `yarn lint` → 0 errors (1 pre-existing, non-blocking `no-console` warning remains, out of scope), full `yarn test` → 54/54 passing, `tsc --noEmit` → clean.

**Tech Stack:** NestJS 11, TypeScript 5.7, ESLint 9 (flat config, `typescript-eslint` recommended), Jest 30, Prisma 7.

## Global Constraints

- `yarn lint` must exit 0. The pre-existing `no-console` warning in `src/main.ts:49` does not fail the command (no `--max-warnings` flag is set) and is out of scope — do not touch it.
- `yarn test` must report 54/54 passing; `yarn test:e2e` must stay green (no task here touches e2e-covered behavior, but re-run it after Task 1 to confirm).
- No new dependencies. No production behavior changes — only test fixtures, dead code removal, type-safety casts, one lint-config option, and one import-syntax conversion (require → ESM, same runtime semantics under `esModuleInterop`).
- Match existing style exactly: tabs, single quotes, no semicolons, no trailing commas (`.prettierrc`).
- Every fix must address the actual reported error — no blanket `eslint-disable` comments.

---

### Task 1: Fix hardcoded token-expiry fixtures breaking two unit tests

**Files:**
- Modify: `src/auth/auth.service.spec.ts:29`
- Modify: `src/users/users.service.spec.ts:34`
- Test: `src/auth/auth.service.spec.ts` ("should confirmed register"), `src/users/users.service.spec.ts` ("should reset password")

**Interfaces:** None — fixture data only, no signature or behavior changes.

- [ ] **Step 1: Reproduce and confirm root cause**

Run: `npx jest auth.service.spec.ts users.service.spec.ts -v`
Expected: 2 failures, both `BadRequestException: Токен просрочен`, thrown from `auth.service.ts:78` and `users.service.ts:137` — the "not expired" fixtures use `expiresAt: new Date('2026-05-10T18:44:57.747Z')`, which is now in the past relative to the real clock (confirm with `date -u`).

- [ ] **Step 2: Fix `auth.service.spec.ts`**

In the `pendingUser` fixture (around line 29), replace:

```ts
	expiresAt: new Date('2026-05-10T18:44:57.747Z')
```

with:

```ts
	expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) // not expired: mirrors prisma's 24h default
```

- [ ] **Step 3: Fix `users.service.spec.ts`**

In the `mockToken` fixture (around line 34), apply the identical change:

```ts
	expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) // not expired: mirrors prisma's 24h default
```

Leave the *expired*-token fixtures alone (`auth.service.spec.ts:171` uses `2026-03-10`, `users.service.spec.ts:322` uses `2026-04-10`) — those dates are permanently in the past and don't drift, so they need no fix.

- [ ] **Step 4: Verify**

Run: `npx jest auth.service.spec.ts users.service.spec.ts -v`
Expected: all tests in both files pass, including the still-correct "expired token" tests.

Run: `yarn test:e2e`
Expected: unchanged pass (5/5), confirming no ripple effect.

- [ ] **Step 5: Commit**

```bash
git add src/auth/auth.service.spec.ts src/users/users.service.spec.ts
git commit -m "test: fix token-expiry fixtures that drifted into the past"
```

---

### Task 2: Remove dead imports and unused variables

**Files:**
- Modify: `src/auth/auth.service.spec.ts` (unused `verify` import, unused `configService`/`mailService`)
- Modify: `src/users/dto/update-user.dto.ts` (unused `IsEmail`, `IsNotEmpty`)
- Modify: `src/utils/dto/error-response.dto.ts` (unused `ApiProperty`)
- Test: `npx eslint src/auth/auth.service.spec.ts src/users/dto/update-user.dto.ts src/utils/dto/error-response.dto.ts`

**Interfaces:** None — all removed identifiers are confirmed unused elsewhere in each file (verified by grep before writing this plan).

- [ ] **Step 1: Confirm current errors**

Run: `npx eslint src/auth/auth.service.spec.ts src/users/dto/update-user.dto.ts src/utils/dto/error-response.dto.ts`
Expected: 6 errors — `'verify' is defined but never used`, `'configService' is assigned a value but never used`, `'mailService' is assigned a value but never used`, `'IsEmail' is defined but never used`, `'IsNotEmpty' is defined but never used`, `'ApiProperty' is defined but never used`.

- [ ] **Step 2: Clean up `auth.service.spec.ts`**

Remove the unused `crypto` import entirely (the file's own tests only ever call `argon2.verify`, never bare `verify`):

```ts
import { verify } from 'crypto'
```

Remove the `configService`/`mailService` declarations and assignments — they're retrieved from the module but never read in any assertion:

```ts
	let configService: ConfigService
	let mailService: MailService
```

```ts
		configService = module.get<ConfigService>(ConfigService)
		mailService = module.get<MailService>(MailService)
```

- [ ] **Step 3: Clean up `update-user.dto.ts`**

`IsEmail`/`IsNotEmpty` are leftover imports — this DTO has no email field. Change:

```ts
import {
	IsEmail,
	IsNotEmpty,
	IsOptional,
	IsString,
	IsUrl,
	MaxLength,
	MinLength
} from 'class-validator'
```

to:

```ts
import {
	IsOptional,
	IsString,
	IsUrl,
	MaxLength,
	MinLength
} from 'class-validator'
```

- [ ] **Step 4: Clean up `error-response.dto.ts`**

`ErrorResponseDto` has no `@ApiProperty()` decorators and isn't referenced anywhere in `src` (confirmed by grep) — remove the now-dead import:

```ts
import { ApiProperty } from '@nestjs/swagger'
```

- [ ] **Step 5: Verify**

Run: `npx eslint src/auth/auth.service.spec.ts src/users/dto/update-user.dto.ts src/utils/dto/error-response.dto.ts`
Expected: 0 errors.

Run: `npx jest auth.service.spec.ts`
Expected: all pass (confirms removing `configService`/`mailService` didn't break setup).

- [ ] **Step 6: Commit**

```bash
git add src/auth/auth.service.spec.ts src/users/dto/update-user.dto.ts src/utils/dto/error-response.dto.ts
git commit -m "chore: remove dead imports and unused test variables"
```

---

### Task 3: Replace `any` with type-safe casts in test mocks

**Files:**
- Modify: `src/auth/guards/auth.guard.spec.ts`
- Modify: `src/users/users.service.spec.ts` (around line 447, "should be updated user")
- Test: `npx eslint src/auth/guards/auth.guard.spec.ts src/users/users.service.spec.ts` + `npx jest auth.guard.spec.ts users.service.spec.ts`

**Interfaces:**
- Produces: `MockRequest` interface (session/user shape) local to `auth.guard.spec.ts`, used by its `createMockContext` helper.

- [ ] **Step 1: Confirm current errors**

Run: `npx eslint src/auth/guards/auth.guard.spec.ts src/users/users.service.spec.ts`
Expected: 5 `Unexpected any. Specify a different type` errors (`no-explicit-any`) — 4 in `auth.guard.spec.ts` (lines 15, 19, 24, 29), 1 in `users.service.spec.ts` (line 447).

- [ ] **Step 2: Fix `auth.guard.spec.ts`**

Add `ExecutionContext` to the existing `@nestjs/common` import:

```ts
import { ExecutionContext, UnauthorizedException } from '@nestjs/common'
```

Add a local request shape above the `describe` block:

```ts
interface MockRequest {
	session: { token?: string }
	user?: unknown
}
```

Replace the two `as any` mock assignments in `beforeEach`:

```ts
		jwtService = {
			verifyAsync: jest.fn()
		} as unknown as JwtService

		usersService = {
			findByIdNoValidation: jest.fn()
		} as unknown as UsersService
```

Replace `createMockContext`:

```ts
	function createMockContext(req: MockRequest): ExecutionContext {
		return {
			switchToHttp: () => ({
				getRequest: () => req
			})
		} as unknown as ExecutionContext
	}
```

- [ ] **Step 3: Fix `users.service.spec.ts`**

Add `User` to the existing `@prisma/client` import:

```ts
import { TokenTypes, User } from '@prisma/client'
```

In the "should be updated user" test, replace the mock's cast:

```ts
		jest.spyOn(prismaService.user, 'update').mockResolvedValue({
			...mockUser,
			...data
		} as unknown as User)
```

- [ ] **Step 4: Verify**

Run: `npx eslint src/auth/guards/auth.guard.spec.ts src/users/users.service.spec.ts`
Expected: 0 errors.

Run: `npx tsc --noEmit -p tsconfig.json`
Expected: clean (no type errors from the new casts).

Run: `npx jest auth.guard.spec.ts users.service.spec.ts -v`
Expected: all pass (4/4 in the guard spec; unchanged in the service spec, aside from the fixture already fixed in Task 1).

- [ ] **Step 5: Commit**

```bash
git add src/auth/guards/auth.guard.spec.ts src/users/users.service.spec.ts
git commit -m "test: replace explicit any with typed casts in mocks"
```

---

### Task 4: Allow rest-sibling destructuring in the unused-vars rule

**Files:**
- Modify: `eslint.config.mjs`
- Test: `npx eslint src/auth/auth.service.ts`

**Context:** `src/auth/auth.service.ts:112` does `const { password, ...user } = userData` to strip the password field before returning the logged-in user — this is the only rest-sibling destructure in `src/` (confirmed by grep) and is the idiomatic way to omit a field in TS. The rule's default options don't exempt this pattern; `ignoreRestSiblings` is the built-in option designed for exactly this case, narrower and safer than a per-line disable comment.

- [ ] **Step 1: Confirm current error**

Run: `npx eslint src/auth/auth.service.ts`
Expected: `'password' is assigned a value but never used` at line 112.

- [ ] **Step 2: Update the rule config**

In `eslint.config.mjs`, change:

```js
		rules: {
			'no-console': 'warn',
			'prettier/prettier': 'off'
		}
```

to:

```js
		rules: {
			'no-console': 'warn',
			'prettier/prettier': 'off',
			'@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }]
		}
```

- [ ] **Step 3: Verify**

Run: `npx eslint src/auth/auth.service.ts`
Expected: 0 errors.

Run: `npx eslint "{src,apps,libs,test}/**/*.ts"`
Expected: no *new* errors introduced elsewhere by this config change (it only widens what's ignored, never narrows).

- [ ] **Step 4: Commit**

```bash
git add eslint.config.mjs
git commit -m "chore: allow rest-sibling destructuring in no-unused-vars"
```

---

### Task 5: Remove the unused catch binding in the auth guard

**Files:**
- Modify: `src/auth/guards/auth.guard.ts:33`
- Test: `npx eslint src/auth/guards/auth.guard.ts` + `npx jest auth.guard.spec.ts`

- [ ] **Step 1: Confirm current error**

Run: `npx eslint src/auth/guards/auth.guard.ts`
Expected: `'error' is defined but never used` at line 33.

- [ ] **Step 2: Fix**

Replace:

```ts
		} catch (error) {
			throw new UnauthorizedException('Вы не авторизованы')
		}
```

with (optional catch binding — the caught error is never inspected):

```ts
		} catch {
			throw new UnauthorizedException('Вы не авторизованы')
		}
```

- [ ] **Step 3: Verify**

Run: `npx eslint src/auth/guards/auth.guard.ts`
Expected: 0 errors.

Run: `npx jest auth.guard.spec.ts -v`
Expected: all 4 tests pass unchanged (behavior is identical — only the unused binding is gone).

- [ ] **Step 4: Commit**

```bash
git add src/auth/guards/auth.guard.ts
git commit -m "fix: drop unused catch binding in AuthGuard"
```

---

### Task 6: Convert the CommonJS require() in main.ts to an ESM import

**Files:**
- Modify: `src/main.ts`
- Test: `npx eslint src/main.ts` + `npx tsc --noEmit -p tsconfig.json`

**Context:** `connect-pg-simple` ships no type declarations, but `tsconfig.json` already has `esModuleInterop: true` and `allowSyntheticDefaultImports: true`, and the package's `module.exports = function connectPgSimple(session) {...}` is a plain default-style export — so a default ESM import compiles cleanly (verified with `tsc --noEmit` in this session) and is typed `any` implicitly, same as today (`noImplicitAny: false`).

- [ ] **Step 1: Confirm current error**

Run: `npx eslint src/main.ts`
Expected: `A require() style import is forbidden` at line 8 (plus the pre-existing, out-of-scope `no-console` warning at line 49 — leave that one).

- [ ] **Step 2: Fix**

Replace:

```ts
import session from 'express-session'
import { AppModule } from './app.module'

const pgSession = require('connect-pg-simple')
```

with:

```ts
import session from 'express-session'
import pgSession from 'connect-pg-simple'
import { AppModule } from './app.module'
```

- [ ] **Step 3: Verify**

Run: `npx eslint src/main.ts`
Expected: only the pre-existing `no-console` warning remains, 0 errors.

Run: `npx tsc --noEmit -p tsconfig.json`
Expected: clean.

Run: `yarn build`
Expected: succeeds (this file has no unit test / isn't jest-covered, so a clean build is the practical verification).

- [ ] **Step 4: Commit**

```bash
git add src/main.ts
git commit -m "fix: use ESM import instead of require() for connect-pg-simple"
```

---

### Task 7: Full-suite verification

**Files:** None — verification only, no commit.

- [ ] **Step 1: Full lint**

Run: `yarn lint`
Expected: exit 0. Only the pre-existing `no-console` warning at `src/main.ts:49` remains (out of scope, doesn't fail the command).

- [ ] **Step 2: Full unit tests**

Run: `yarn test`
Expected: `Test Suites: 5 passed, 5 total` / `Tests: 54 passed, 54 total`.

- [ ] **Step 3: Full e2e tests**

Run: `yarn test:e2e`
Expected: unchanged pass (5/5), same as before this plan.

- [ ] **Step 4: Build**

Run: `yarn build`
Expected: succeeds, no TypeScript errors.

If any of the above regresses, `git log --oneline -7` to find which of Tasks 1–6 introduced it, and fix forward rather than reverting — each task's commit is small enough to bisect by inspection.
