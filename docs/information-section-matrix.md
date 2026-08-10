# Information Section Matrix

The configurable questionnaire catalog is based on `信息表汇总 (1).xlsx`. The client portal and customer-facing configuration are Chinese-only in this delivery. Stable internal field keys remain available so later translation and form-mapping work does not require another data model.

## Federal questionnaire categories

| Client category | Configurable section | Fields | Main behavior |
| --- | --- | ---: | --- |
| 第 1 部分 · 个人、联系与身份信息 | 个人基本信息 | 11 | Legal name, other names, birth, citizenship and marital status |
| 第 1 部分 · 个人、联系与身份信息 | 联系方式与地址 | 22 | Residential and conditional mailing address, telephone, fax and email |
| 第 1 部分 · 个人、联系与身份信息 | 居住与婚姻经历 | 22 | Current status, repeatable residence history and prior relationships |
| 第 1 部分 · 个人、联系与身份信息 | 证件与语言 | 18 | Passport, national ID, U.S. status and language |
| 第 2 部分 · 教育与工作经历 | 教育经历 | 8 | Highest post-secondary education |
| 第 2 部分 · 教育与工作经历 | 近十年工作与活动经历 | 7 templates | Repeatable ten-year history with no unexplained gaps |
| 第 3 部分 · 背景问题 | 背景问题 | 15 | Medical, immigration, criminal, military and security questions |
| 第 4 部分 · 赴加与学习信息 | 访问加拿大计划 | 7 templates | Visit purpose and repeatable people or institutions |
| 第 4 部分 · 赴加与学习信息 | 加拿大入境记录 | 7 | Original and most recent entry |
| 第 4 部分 · 赴加与学习信息 | 在加拿大学习计划 | 21 | School, program, dates, fees, funds, permits and PAL/TAL |
| 第 5 部分 · 家庭成员信息 | 家庭成员信息 | 39 | Spouse/partner, parents, children and siblings |
| CAQ 补充信息 | CAQ 学习与财务补充信息 | 59 | Quebec study history, sponsor, funds, minor and parent details |

The catalog contains 12 sections and 236 field templates. Repeatable groups start with one entry only when applicable. The client uses `+` to add entry 2, 3, 4 and so on.

## Configuration behavior

1. Content Management groups sections using the same category shown to the client.
2. Admin and Manager can add, edit, disable, reorder and delete sections or fields without a deployment.
3. Each published Case flow selects fields by stable key; a case only receives the Sections containing those selected fields.
4. Conditional follow-up fields appear only after the controlling answer makes them applicable.
5. Every question shown to the client must be completed. The portal does not repeat `Required` beside each question.
6. Existing customer snapshots can be confirmed and reused instead of asking for the same information again.
7. Internal field keys remain stable for future form filling, translation and AI integration; staff add and edit customer-facing text in Chinese.

## Case Type intent

| Case Type | Questionnaire intent |
| --- | --- |
| CAQ | Consultant intake answers determine initial-application or renewal material recommendations; the case uses the configured federal sections plus CAQ supplementary information |

The current pilot intentionally contains no other case type. Existing CAQ cases keep their saved answers and are not silently overwritten when the global template changes.
