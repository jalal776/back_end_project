---
name: push-pr
description: >-
  Commit outstanding work if needed, push the current branch to GitHub, and
  open a pull request. Use only when the user runs /push-pr or explicitly asks
  to push the changes and create a PR.
disable-model-invocation: true
---

# Push changes and open a pull request

This invocation is an explicit request to publish the current work: commit what is still local, push the branch, and open one pull request. Do not update git config. Do not skip hooks. Do not force-push. Do not use interactive git commands (`git rebase -i`, `git add -i`).

## 1. Inspect

Run these in parallel:

- `git status`
- `git diff` and `git diff --staged`
- `git log` (recent messages, to match the repository style)
- `git rev-parse --abbrev-ref --symbolic-full-name @{u}` and whether the branch is ahead of its upstream
- `git diff <base>...HEAD` and `git log <base>..HEAD`, where `<base>` is the repository's default branch

Read every commit that will land in the pull request, not only the latest one.

## 2. Commit, only when there is something to commit

If the worktree is clean, skip this step.

- Stage the relevant files. Leave out secrets (`.env`, credential files, keys). If the user insisted on committing one, warn them and leave it unstaged.
- Write a 1–2 sentence message that states why the change exists. Use the repository's existing style. "Add" is a new capability, "update" is a change to an existing one, "fix" is a defect.
- Pass the message through a here-document so the shell does not rewrite it.
- If a hook rejects the commit, fix the cause and create a new commit. Do not amend a rejected commit.
- If there is nothing to commit, do not create an empty commit.

## 3. Push

- Push `HEAD` to `origin`.
- If the branch has no upstream, use `git push -u origin HEAD`.
- Never force-push. If the remote rejected the push, stop and report the reason.

## 4. Open the pull request

Use `gh` for every GitHub call.

- Base is the default branch. Create a new branch first only when `HEAD` is that default branch and it now contains commits that should not land directly on it.
- Title: one line covering the whole branch.
- Body, passed through a here-document:

```markdown
## Summary
- <1–3 bullets covering every commit on the branch>

## Test plan
- [ ] <how to verify the change>
```

- Return the pull request URL.
- If the branch is not ahead of the base and the worktree is clean, say so and do not open an empty pull request.
