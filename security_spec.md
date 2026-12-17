# FURQUAN AI Security Specification

## 1. Data Invariants
1. All user records live under `/users/{userId}` and require `request.auth != null`, `request.auth.uid == userId`, and `request.auth.token.email_verified == true`.
2. PII (`email`) is strictly isolated in `/users/{userId}/private/{docId}` and never stored on the root `/users/{userId}` profile.
3. Every subcollection document (`threads`, `messages`, `agentTasks`, `projects`, `files`, `memory`, `reminders`, `activityLogs`) enforces Master Gate parent existence and `uid == request.auth.uid`.
4. `createdAt` and `updatedAt` timestamps must match `request.time`; `uid` and `createdAt` are immutable after creation.
5. `agentTasks` with terminal status `completed` cannot be mutated; `activityLogs` are append-only (no client updates).
6. All IDs match `^[a-zA-Z0-9_-]+$` (`<= 128` chars), and every string and list enforces explicit size bounds.

## 2. The Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read on `/users/u1/threads/t1`.
2. Cross-user read/list on `/users/u2/private/settings` while signed in as `u1`.
3. Unverified email user (`email_verified: false`) writing `/users/u1`.
4. Identity spoofing: creating `/users/u1/projects/p1` with `uid: "u2"`.
5. Shadow field injection: creating `/users/u1/memory/m1` with extra `isAdmin: true`.
6. Oversized document ID (`1500` chars) on `/users/u1/threads/<1500chars>`.
7. Client-forged timestamp: creating `/users/u1/threads/t1` with `createdAt: "2020-01-01"`.
8. Immutable field tampering: updating `uid` or `createdAt` on `/users/u1/projects/p1`.
9. Terminal state mutation: updating an `agentTasks` doc whose existing `status == "completed"`.
10. Audit log tampering: attempting `update` on `/users/u1/activityLogs/log1`.
11. Unbounded array attack: creating `agentTasks` with `steps.size() > 15`.
12. Orphaned file write: creating `/users/u1/projects/nonexistent/files/f1` when parent project does not exist.
