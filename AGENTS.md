# Repository Agent Instructions

## GitHub Issue creation

- When creating multiple GitHub Issues, prepare the Issue bodies, request payloads, and any batch script in a task-specific temporary directory under `/tmp`. Do not create intermediate files in the repository.
- Review the prepared batch locally before making GitHub mutations.
- Execute the complete batch through one terminal invocation so that any required permission request is presented once, rather than requesting approval separately for each Issue.
- Keep terminal output compact. For successful creation, print only the Issue number, title, and URL; do not print full Issue bodies or verbose API responses.
- If part of a batch fails, report which items succeeded and failed before retrying. Avoid creating duplicate Issues.
- Remove task-specific temporary files after the batch has been verified.
- For a single Issue, a temporary batch file is optional, but terminal output should still remain concise.


## Pre-push verification

- Before pushing changes to Git, run all of the following commands and confirm that each succeeds:
  1. `pnpm lint`
  2. `pnpm build`
  3. `pnpm test`
- Do not push when any required check fails. Fix the failure or report the blocker first.

## Known sandbox initialization failure

- In this workspace, a sandboxed command or direct patch operation may fail before execution with `bwrap: loopback: Failed RTM_NEWADDR: Operation not permitted`.
- Treat only this exact message as an execution-environment initialization failure, not as a repository, application, or test failure.
- When it occurs on an operation required for the task, retry the same operation with escalated sandbox permission and the normal user approval flow. Do not alter project code to work around it.
- Continue to use `apply_patch` for file edits. If the direct patch tool fails with this exact message, run `apply_patch` through one escalated terminal session, then review the resulting diff.
- If escalated `apply_patch` itself immediately fails with the same message, check whether that terminal inherited `CODEX_SANDBOX_NETWORK_DISABLED=1`. In this workspace the nested `apply_patch` sandbox then tries to configure loopback again. Retry only the already-approved patch as `env -u CODEX_SANDBOX_NETWORK_DISABLED apply_patch ...` inside the escalated terminal. Do not unset the variable for ordinary commands or use this for unrelated permission failures.
- Do not escalate commands preemptively solely because this issue has occurred before; first use the normal sandbox unless the current operation is already known to require escalation.
- Within one active session, if this exact initialization failure has recurred for the same operation class (for example direct `apply_patch` or ordinary sandboxed shell commands), treat subsequent operations of that class as currently known to require escalation. Batch related edits or checks into as few invocations as practical and use the already documented escalation path directly instead of repeating a guaranteed initialization failure. Re-evaluate normally in a new session; do not generalize this exception to other error messages or permission failures.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
