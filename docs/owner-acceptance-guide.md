# Owner Acceptance Guide

## Phase 1 outcome

The system helps consultants collect client information and documents, request revisions, review uploads, and follow up on incomplete cases. It does not make immigration decisions and does not replace consultant review.

## Acceptance walkthrough

1. Sign in with each initial staff account, replace the temporary password, and confirm Sign out returns to the staff login page.
2. Open Staff Accounts as Admin; create or edit a test account, reset its password, and confirm a deactivated account cannot sign in.
3. Open Client List and confirm Manager can see all clients while Emily Consultant sees only assigned clients and cases.
4. Confirm a new deployment contains no demo clients or cases and exactly three Case Types: CAQ, Post-secondary study permit, and Canadian K-12 study permit.
5. Create one case of each type and confirm the consultant sees one applicable question at a time. Complete the questions, review the categorized information and document checklist, adjust document source, and generate the portal link.
6. Open the client portal and confirm the four-step Chinese navigation: 客户信息、所需材料、补充材料、检查并完成.
7. Complete one information section and confirm the portal advances to the next unfinished section.
8. Approve a reusable document in an earlier CAQ case, open a later CAQ case, and confirm the client can reuse the approved valid file instead of uploading it again.
9. Add an Additional Document and confirm a type already in Required Documents cannot be added again.
10. Upload a supported document, then upload a replacement and confirm only the current file remains.
11. Open Upload Status Review, approve one document, and request revision on another with a clear note.
12. Complete all client tasks, select `Send to consultant`, and confirm the case becomes Client Submitted.
13. Open Client Follow-up, copy the missing-item message, and mark the client as contacted.
14. Sign in as Manager/Admin; add or edit Chinese Section/question content, drag a question to a new order, filter materials by category, edit a Guide/Sample, and create/publish a new Case flow version.
15. Sign in as Admin, download a JSON backup, and confirm the acceptance checklist.

## Accepted Phase 1 exclusions

- No traditional client username/password registration.
- No WeChat or WeCom robot.
- No legal or visa eligibility decision by AI.
- No automatic Google Drive filing yet.
- No automatic translation service yet. The current client portal and newly maintained customer-facing content are Chinese.

## Sign-off conditions

Owner and consultants should confirm all three intake flows, information sections, document rules, guide content, reminder wording, and role visibility. Use `acceptance-three-case-types.md` as the branch-level sign-off record.

Use `material-task-matrix.md` as the CAQ checklist sign-off record.
