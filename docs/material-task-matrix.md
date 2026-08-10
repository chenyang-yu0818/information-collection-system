# Material and Task Matrix

This release contains three pilot Case Types. All three use one shared information catalog, one shared document catalog, and the same rule evaluator so the client does not receive the same task twice.

| Case Type | Main conditional areas |
| --- | --- |
| CAQ | Initial/renewal, minor and guardian, relatives in Canada, tuition and funds |
| Post-secondary study permit | Quebec/PAL, current work or study permit, study situation, outside Canada, tuition and funds |
| Canadian K-12 study permit | Quebec, minor guardian arrangement, one non-accompanying parent, study situation, outside Canada, tuition and funds |

The exact branch acceptance cases are in `acceptance-three-case-types.md`.

## Task types

| Task type | Client experience | Staff responsibility |
| --- | --- | --- |
| Online information | Complete each Chinese guided section once; reuse prior answers when valid | Configure sections and questions, then review answers |
| Client document | Upload one current file or reuse an approved valid file | Approve or request revision |
| Company-prepared document | No client upload request while the company is preparing it | Prepare the document and update its status |
| Conditional document | Appears when the CAQ answers recommend it or the consultant selects it | Confirm applicability before sending the portal |
| Additional document | Optional upload outside the main checklist | Use only for genuine supplementary material |

## CAQ intake branches

| Intake answer | Recommended material effect |
| --- | --- |
| First CAQ application | Passport and letter of acceptance; insurance when the applicable in-Canada branch is selected |
| CAQ renewal | Passport, enrolment letter, transcript, current CAQ, renewal insurance, and previous insurance |
| Changed school or program | Adds a new letter of acceptance |
| Applicant under 17 | Adds parent/minor evidence; guardian answers add the applicable custodian or parent-status documents |
| One parent accompanies | Adds the company-prepared non-accompanying parent consent/proof task |
| Birth name differs from passport | Adds household/name evidence and translation |
| Direct relative in Canada | Adds relative status, passport, and relationship evidence |
| Bank letter/current statement | Selects that financial-proof route |
| GIC | Selects the GIC route |
| Six-month statements | Selects the six-month bank statement route |
| Tuition already paid | Adds the official tuition receipt |
| Funds owned by a parent or other sponsor | Adds sponsor passport and company-prepared D09-A declaration |

The funds threshold shown by the system is a collection reference only. The consultant makes the final business and immigration assessment.

## Complete categorized library

The consultant can search and filter the full Excel-derived document library under these categories:

1. 核心材料
2. 财务材料
3. 公司准备材料
4. 在加亲属材料
5. 未成年申请人材料
6. 随行家庭成员材料
7. 可选或如适用材料

The CAQ answers preselect a focused checklist. Unselected documents remain available for consultant selection during creation or later from Case Detail.

## Duplicate prevention rules

1. Case document IDs are de-duplicated before a CAQ case is generated.
2. Online information questions do not also appear as upload requirements.
3. Additional Documents disables any type already present under Required Documents.
4. A supplementary type can be added only once; distinct uncategorized uploads use separately labelled `其他材料` rows.
5. An approved, reusable, unexpired file from another CAQ case can be linked instead of uploaded again.
6. Selecting the same filename with the same file size as the current file is rejected as a duplicate.
7. A replacement upload becomes the only current file presented to client and consultant.
