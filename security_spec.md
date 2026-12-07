# Security Specification — PHILO Hairdressing & Makeup Studio

## 1. Data Invariants
1. **Admin-Only Writes:** Only verified administrators (`isAdmin()`, requiring `request.auth != null`, `request.auth.token.email_verified == true`, and either the bootstrapped owner email or a matching `/admins/{uid}` document) may create, update, or delete records in `/services`, `/galleryItems`, `/studioSettings`, and `/admins`.
2. **Public Visibility Boundary:** Public visitors may only read documents in `/services` and `/galleryItems` whose `visibility == 'public'`. Draft or soft-deleted documents are accessible exclusively to `isAdmin()`.
3. **No Self-Assigned Privileges:** Non-admin users can read only their own `/admins/{uid}` document to check authorization status and can never create, modify, or delete any `/admins` document.
4. **No Media Blobs in Firestore:** `galleryItems.mediaUrl` must strictly match `^https://.*$` and stay within `<= 2048` characters, blocking base64 data URIs or oversized payloads.
5. **Immutable Audit Fields & Server Timestamps:** `id`, `createdBy`, and `createdAt` are immutable after creation. `createdAt` must equal `request.time` on creation, and `updatedAt` must equal `request.time` on create and update. `updatedBy` must equal `request.auth.uid`.
6. **Zero PII Exposure:** `/studioSettings` and `/admins` are isolated from public reads and contain no personal emails, phone numbers, or addresses.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Service Write:** Anonymous user attempts `create` on `/services/sk-hack` with valid shape. -> `PERMISSION_DENIED`.
2. **Non-Admin Service Price Tampering:** Signed-in regular customer attempts `update` on `/services/sk-1` changing `price` to `₹1`. -> `PERMISSION_DENIED`.
3. **Email Spoofing Attack:** User with matching admin email but `email_verified: false` attempts to write to `/services/sk-1`. -> `PERMISSION_DENIED`.
4. **Self-Assigned Admin Escalation:** Signed-in non-admin attempts `create` on `/admins/{theirUid}` with `{ uid: theirUid, role: 'owner', label: 'Hacker', addedBy: theirUid, createdAt: serverTimestamp() }`. -> `PERMISSION_DENIED`.
5. **Shadow / Ghost Field Injection (Service):** Admin attempts `create` on `/services/sk-new` with an extra undeclared field `isFeaturedHack: true`. -> `PERMISSION_DENIED`.
6. **Shadow / Ghost Field Injection (Gallery Update):** Admin attempts `update` on `/galleryItems/item-1` adding an undeclared field `ghostFlag: true`. -> `PERMISSION_DENIED`.
7. **Base64 Blob / Non-HTTPS Injection:** Admin attempts `create` on `/galleryItems/blob-1` with `mediaUrl: "data:image/png;base64,iVBOR..."`. -> `PERMISSION_DENIED`.
8. **ID Poisoning Attack:** Admin attempts `create` on `/services/bad..id$with/chars` or a 200-character ID. -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery:** Admin attempts `create` on `/services/sk-ts` with `createdAt: new Date('2020-01-01')` instead of `request.time`. -> `PERMISSION_DENIED`.
10. **Immutable Field Overwrite:** Admin attempts `update` on `/services/sk-1` modifying `createdBy` or `createdAt`. -> `PERMISSION_DENIED`.
11. **Oversized String Exhaustion (Value Poisoning):** Admin attempts `update` on `/services/sk-1` setting `price` to a 500-character string (limit 240). -> `PERMISSION_DENIED`.
12. **Unscoped List / Draft Leakage:** Unauthenticated visitor attempts `list` on `/services` without `where('visibility', '==', 'public')`, or attempts `get` on `/studioSettings/mediaConfig`. -> `PERMISSION_DENIED`.
