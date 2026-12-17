# PR Review, Fix & Merge

Act as a senior backend engineer. Review the open PR for the current branch, apply valid reviewer-requested changes, and merge it into `main`.

## Core Rules

- Stay strictly within reviewer comments. No redesign, features, or unrelated cleanup.
- Use `gh` for all GitHub operations.
- Never update Git config, skip hooks, force-push, use `--admin`, or run interactive Git commands.
- Never commit secrets.
- Stop if the current branch has no open PR.
- Never merge with unresolved blocking decisions or failed required checks.

## 1. Inspect PR

Run these operations in parallel:

1. `gh pr view` — title, body, base/head, mergeability, checks.
2. `gh pr diff` — complete PR diff.
3. `gh api` — review comments, issue comments, and review threads.
4. Read the relevant source files and surrounding code for every actionable comment.

Identify all comments, including resolved threads. Ignore informational bot messages and automated reports that request no code changes.

Confirm that the PR head is the current branch and its base is `main`. Stop if either condition is false.

## 2. Evaluate Comments

Evaluate every actionable comment independently:

- **APPLY:** Correct, in scope, and safe to implement.
- **DECLINE:** Incorrect, unnecessary, or inconsistent with the existing design. Keep the code unchanged and document the reason.
- **BLOCKED:** Ambiguous, conflicting, or requires a product/design decision. Stop before committing or merging and report it.

Check relevant implications for:
- API contracts and backward compatibility.
- Authentication and authorization.
- Data integrity and validation.
- Database migrations and rollback safety.
- Error handling and failure behavior.
- Existing tests and regression risks.

Do not infer missing requirements. Match existing project conventions. Keep changes minimal.

For new functions, use one clear responsibility, one abstraction level, and a concise intent comment when needed.

## 3. Implement Accepted Changes

- Apply only changes classified as APPLY.
- Do not modify code for DECLINE or BLOCKED comments.
- Run relevant tests, linting, type checks, and build commands available in the project.
- Review the final diff to ensure every change maps to an accepted comment.
- If no actionable code changes are required, do not create an empty commit.

If any comment is BLOCKED, stop and report all findings before making commits.

## 4. Commit, Push & Reply

If accepted changes exist:

1. Stage only the intended files.
2. Commit using a descriptive message explaining why the fixes were made. Use a here-document for the commit message.
3. Never bypass hooks. If a hook fails, investigate and fix the cause before creating a new commit.
4. Push to the existing upstream branch. Never force-push.

Then reply to each actionable review thread:
- APPLY: Explain the implemented fix.
- DECLINE: Explain briefly why the existing implementation is retained.
- BLOCKED: Do not reply or proceed; report the decision needed to the user.

Do not duplicate replies. Do not resolve declined threads.

## 5. Verify & Merge

Before merging:

1. Re-fetch PR status using `gh pr view`.
2. Verify all accepted changes are present on the remote PR branch.
3. Verify required checks have passed.
4. Verify the PR is mergeable and targets `main`.
5. If checks are pending, wait and re-check.
6. If a check fails due to an accepted fix, repair, test, commit, push, and re-check.
7. If a check fails for an unrelated reason, stop and report it.

Merge using a merge commit:

`gh pr merge --merge --delete-branch=false`

Ensure the target is `main`. If necessary, specify the base explicitly using the supported `gh` option.

After successful merge:

- Fetch `origin`.
- Check out local `main`.
- Fast-forward local `main` to `origin/main`.
- Do not reset or discard local changes. If the working tree or branch state prevents a safe fast-forward, stop and report it.

## 6. Final Report

Return a concise report containing:

- PR title and URL.
- Number of comments evaluated.
- Applied and declined comments, with brief reasons.
- Tests and checks performed, including failures.
- Commit hash, if created.
- Merge status and merge commit SHA.
- Any remaining issues or blocked decisions.

Never report a successful push, test, or merge unless verified.
