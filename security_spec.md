# ClearLedger Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Strict Ownership & PII Isolation**: Every user document (`/users/{userId}`) and all subcollections (`/transactions`, `/budgets`, `/insights`) contain private financial data and PII (`email`). Only the authenticated owner (`request.auth.uid == userId`) with a verified email (`request.auth.token.email_verified == true` for writes) may read or write their own records.
2. **Master Gate Parent Integrity**: No `Transaction`, `Budget`, or `SpendingInsight` document can be created unless the parent `/users/{userId}` profile document exists.
3. **Immutable Ownership & Timestamps**: `userId` and `createdAt` are immutable after creation. All `createdAt` and `updatedAt` fields must strictly equal `request.time`.
4. **Strict Schema & No Ghost Fields**: Every write must pass `isValid[Entity](incoming())` enforcing exact `hasAll` and `hasOnly` key sets, positive bounded numbers, string length ceilings, enum allowlists, regex-validated dates/IDs, and bounded arrays.
5. **Action-Based Updates**: Every `allow update` begins with `isValid[Entity](incoming())` and uses `incoming().diff(existing()).affectedKeys().hasOnly(...)` per allowed action.
6. **Immutable Insight Snapshots**: `SpendingInsight` documents are append-only snapshots (create/read/delete by owner; no mutation after creation).
7. **Secure List Enforcement**: All `allow list` rules explicitly enforce `isOwner(userId) && resource.data.userId == request.auth.uid`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return `PERMISSION_DENIED`)

1. **Cross-User PII Read**: Authenticated user `uid_attacker` attempts `get` on `/users/uid_victim`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create `/users/uid_1`.
3. **Identity Spoofing on Create**: User `uid_1` creates `/users/uid_1/transactions/tx_1` with `{ userId: "uid_victim", ... }`.
4. **Shadow / Ghost Field Injection**: User `uid_1` updates `/users/uid_1` adding `{ isAdmin: true }` or `{ role: "admin" }`.
5. **Orphaned Subcollection Write**: User `uid_new` attempts to create `/users/uid_new/transactions/tx_1` before `/users/uid_new` exists.
6. **Timestamp Spoofing**: User `uid_1` creates a transaction with client-forged `createdAt` != `request.time`.
7. **Immutable Field Mutation**: User `uid_1` updates a transaction changing `createdAt` or `userId`.
8. **ID Poisoning**: User `uid_1` attempts to create `/users/uid_1/transactions/../../../etc` or a 200-char document ID.
9. **Value Poisoning (Negative/Overflow Amount)**: User `uid_1` creates or updates a transaction with `amount: -500` or `amount: 999999999999`.
10. **Invalid Category / Date Injection**: User `uid_1` creates a transaction with `category: "Hacked"` or `date: "not-a-date"`.
11. **Unbounded Array / Resource Exhaustion**: User `uid_1` creates an insight snapshot with 25 elements in `recommendations` or a 5KB `summary` string.
12. **Client-Delegated Query Scraping**: User `uid_attacker` attempts `list` on `/users/uid_victim/transactions` without ownership match.
