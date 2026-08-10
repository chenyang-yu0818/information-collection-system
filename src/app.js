import { informationSectionCatalog } from "./information-sections.js";
import {
  CAQ_INTAKE_FLOW,
  caqFundsThreshold,
  caqInformationReferenceRules,
  caqIntakeQuestions
} from "./caq-intake.js";
import {
  buildDecisionCollections,
  caseTypeCatalog,
  studyPermitAdditionalDocumentCatalog
} from "./case-type-catalog.js";
import { buildCaseWizardState } from "./case-wizard-state.js";
import { buildCaseTasks, replaceCurrentRequirementFile } from "./case-task-generation.js";
import {
  createRuleDraft,
  moveDecisionQuestion,
  publishRuleDraft,
  saveDecisionQuestion
} from "./rule-admin.js";
import { informationCategories } from "./information-translations.js";

const STORAGE_KEY = "ai_case_mgmt_phase1_mvp";
const DEFAULT_LANGUAGE = "zh";
const CONSULTANT_PREFILL_FIELD_KEYS = new Set([
  "caq_applied_before",
  "caq_changed_program_school",
  "applicant_18_or_older",
  "parent_outside_quebec",
  "has_accompanying_family_canada",
  "caq_tuition_cost",
  "caq_funds_owner"
]);

function savedLanguage() {
  const language = localStorage.getItem("phase1_lang");
  return ["zh", "en"].includes(language) ? language : DEFAULT_LANGUAGE;
}

const ui = {
  en: {
    appName: "Information Collection System",
    phase: "Staff workspace",
    clients: "Client List",
    createCase: "Create Case",
    content: "Content Management",
    reviews: "Upload Status Review",
    followUps: "Client Follow-up",
    settings: "System & Backup",
    language: "Language",
    role: "Role",
    save: "Save",
    add: "Add",
    edit: "Edit",
    open: "Open",
    copy: "Copy",
    approve: "Approve",
    revision: "Need Revision",
    upload: "Upload",
    reuse: "Reuse",
    update: "Update",
    completed: "Completed",
    notCompleted: "Not Completed",
    guide: "Guide",
    sample: "Sample",
    timeline: "Timeline",
    information: "Information",
    documentsTab: "Documents",
    revisions: "Revisions",
    welcome: "Welcome",
    portalIntro: "Please complete the missing information and upload required documents for your case.",
    resetDemo: "Reset Demo Data"
  },
  zh: {
    appName: "信息收集与案件管理系统",
    phase: "顾问工作台",
    clients: "客户列表",
    createCase: "创建案件",
    content: "内容管理",
    reviews: "上传审核",
    followUps: "客户跟进",
    settings: "系统与备份",
    language: "语言",
    role: "角色",
    save: "保存",
    add: "新增",
    edit: "编辑",
    open: "打开",
    copy: "复制",
    approve: "通过",
    revision: "要求修改",
    upload: "上传",
    reuse: "复用",
    update: "更新",
    completed: "已完成",
    notCompleted: "未完成",
    guide: "指南",
    sample: "样本",
    timeline: "时间线",
    information: "客户信息",
    documentsTab: "材料",
    revisions: "修改要求",
    welcome: "欢迎",
    portalIntro: "请完成缺失信息并上传本案所需材料。",
    resetDemo: "重置演示数据"
  }
};

const statusTone = {
  Approved: "ok",
  Uploaded: "blue",
  "Need Revision": "danger",
  "Not Completed": "warn",
  Expired: "danger",
  Disabled: "blue",
  "Company Preparing": "blue",
  Completed: "ok",
  open: "warn",
  Created: "blue",
  "Waiting for Client Information": "warn",
  "Waiting for Documents": "warn",
  "Client Submitted": "blue",
  "Consultant Reviewing": "blue",
  "Ready for Submission": "ok",
  Submitted: "ok"
};

let workspaceSync = {
  loaded: false,
  source: "cache",
  token: "",
  staffUserId: "",
  revision: 0,
  baseData: null,
  loadingKey: "",
  errorKey: "",
  errorMessage: "",
  saveTimer: null,
  saveChain: Promise.resolve(),
  changeVersion: 0,
  status: "idle"
};
let db = migrateDb(loadDb());
cacheDb();
let auth = {
  loaded: false,
  user: null,
  staffUsers: [],
  audit: []
};
let state = {
  lang: savedLanguage(),
  createCaseTypeId: db.caseTypes[0]?.id || "",
  guideDocId: db.documentTemplates[0]?.id || "",
  contentTab: "sections",
  documentSearch: "",
  documentCategoryFilter: "",
  sectionCategoryCode: "",
  selectedSectionId: "",
  selectedRuleCaseTypeId: db.caseTypes[0]?.id || "",
  selectedRuleSetId: "",
  selectedDecisionQuestionId: "",
  ruleValidationErrors: [],
  createCaseCustomerId: db.customers[0]?.id || "",
  clientSearch: "",
  clientCaseStatus: "",
  reviewFilter: "Uploaded",
  portalStatusFilter: "",
  portalCategoryFilter: "",
  additionalFilter: "",
  portalSaveMessage: ""
};

function seedDb() {
  const now = new Date().toISOString();
  const users = [
    { id: "u-admin", name: "系统管理员", email: "admin@example.com", role: "admin" },
    { id: "u-manager", name: "案件经理", email: "manager@example.com", role: "manager" },
    { id: "u-consultant", name: "Emily 顾问", email: "emily@example.com", role: "consultant" }
  ];
  const sections = informationSectionCatalog(field);

  const documentTemplates = businessDocumentCatalog();

  const caseTypes = businessCaseTypeCatalog(sections);

  const guides = [
    guide("g-passport", "doc-passport", "Passport scan guide", "护照扫描指南", "Scan the passport information page. The full page, MRZ line, name, date of birth, and expiry date must be readable.", "请扫描护照信息页。整页、机读码、姓名、生日和有效期必须清晰可读。"),
    guide("g-police", "doc-police", "Police certificate guide", "无犯罪证明指南", "Check the certificate issue date. This document is normally valid for 60 days in this demo configuration.", "请检查签发日期。本演示配置中该材料通常 60 天内有效。"),
    guide("g-photo", "doc-photo", "Digital photo guide", "电子照片指南", "Use a recent color photo with a plain background. Avoid screenshots or heavily compressed images.", "请使用近期彩色照片，背景简单。不要上传截图或严重压缩图片。"),
    guide("g-employment", "doc-employment-letter", "Employment letter guide", "雇主信指南", "If the company prepares this letter, complete the employment information form first.", "如果由公司准备雇主信，请先填写工作信息表。")
  ];
  const samples = [
    sample("s-passport", "doc-passport", "Passport sample", "护照样本", "link", "https://www.canada.ca/en/immigration-refugees-citizenship/services/canadian-passports.html"),
    sample("s-photo", "doc-photo", "Photo specification", "照片规格", "link", "https://www.canada.ca/en/immigration-refugees-citizenship/services/application/application-forms-guides/guide-5445-applying-permanent-resident-card-pr-card/appendix-a-photo-specifications.html"),
    sample("s-police", "doc-police", "How to get a police certificate", "无犯罪证明办理说明", "link", "https://www.canada.ca/en/immigration-refugees-citizenship/services/application/medical-police/police-certificates.html")
  ];
  const contentAssets = [];
  const caqQuestions = defaultCaqQuestionCatalog(sections);
  const decisionCollections = buildDecisionCollections(sections, caqQuestions);

  const customers = [
    { id: "cust-alex", customer_code: "C-001", display_name: "Alex Chen", legal_name: "Alex Chen", email: "alex@example.com", phone: "+1 416 000 1000", preferred_language: "en", created_at: now },
    { id: "cust-maria", customer_code: "C-002", display_name: "Maria Li", legal_name: "Maria Li", email: "maria@example.com", phone: "+1 647 000 2000", preferred_language: "zh", created_at: now }
  ];

  const informationSnapshots = [
    snapshot("snap-alex-personal-v1", "cust-alex", "sec-personal", null, 1, { first_name: "Alex", last_name: "Chen", date_of_birth: "2001-02-14", birth_city: "Shanghai", birth_country: "China", citizenship: "China", marital_status: "Single" }),
    snapshot("snap-alex-contact-v1", "cust-alex", "sec-contact", null, 1, { residential_street_no: "100", residential_street_name: "College Street", residential_city: "Toronto", residential_country: "Canada", residential_province: "Ontario", residential_post_code: "M5G 1L5", mailing_same_as_residential: "Yes", phone_type: "Cellular", phone_number: "+1 416 000 1000", has_fax: "No", email: "alex@example.com" }),
    snapshot("snap-alex-education-v1", "cust-alex", "sec-education", null, 1, { has_post_secondary: "Yes", education_from: "2023-09-01", education_to: "2027-05-30", education_field: "Computer Science", education_city: "Montreal", education_school: "McGill University", education_country: "Canada", education_province: "Quebec" })
  ];

  const firstCase = {
    id: "case-001",
    case_number: "CASE-2026-0001",
    customer_id: "cust-alex",
    case_type_id: "ct-caq",
    assigned_consultant_id: "u-consultant",
    status: "Waiting for Client Information",
    portal_token: "sample-portal",
    due_date: "2026-08-30",
    storage_provider: "local",
    google_drive_folder_id: "",
    intake_flow: CAQ_INTAKE_FLOW,
    intake_answers: {
      first_caq_application: "Yes",
      country_is_simplified: "Yes",
      currently_in_canada: "Yes",
      under_17: "No",
      has_direct_relatives_canada: "No",
      first_year_tuition: "18000",
      canada_family_count: "1",
      funds_proof_type: "GIC",
      tuition_paid: "Yes",
      funds_owner: "Self"
    },
    created_at: now,
    updated_at: now
  };

  const firstCaseType = caseTypes.find((item) => item.id === firstCase.case_type_id);
  const caseInformationStatuses = (firstCaseType?.section_ids || []).map((sectionId) => {
    const existingSnapshot = informationSnapshots.find((item) => item.section_id === sectionId);
    return {
    id: uid(),
    case_id: firstCase.id,
    section_id: sectionId,
    snapshot_id: existingSnapshot?.id || null,
    status: existingSnapshot ? "Completed" : "Not Completed",
    reuse_decision: existingSnapshot ? "accepted" : null,
    updated_at: now
    };
  });

  const requirements = [
    req("req-passport", firstCase.id, "doc-passport", "client", "Uploaded", true, null, 1),
    req("req-photo", firstCase.id, "doc-photo", "client", "Not Completed", true, null, 2),
    req("req-transcript", firstCase.id, "doc-transcript", "client", "Approved", true, null, 3),
    req("req-police", firstCase.id, "doc-police", "client", "Need Revision", true, "The scan is too dark. Please upload a clearer copy.", 4)
  ];

  const fileVersions = [
    fileVersion("file-passport-current", "cust-alex", firstCase.id, "req-passport", "doc-passport", 1, "passport_scan.pdf", "C-001_Alex-Chen_Study-Permit_Passport.pdf", "Uploaded"),
    fileVersion("file-transcript-current", "cust-alex", firstCase.id, "req-transcript", "doc-transcript", 1, "transcript.pdf", "C-001_Alex-Chen_Study-Permit_Transcript.pdf", "Approved"),
    fileVersion("file-police-current", "cust-alex", firstCase.id, "req-police", "doc-police", 1, "police.jpg", "C-001_Alex-Chen_Study-Permit_Police-Certificate.jpg", "Need Revision")
  ];
  requirements[0].final_file_version_id = "file-passport-current";
  requirements[2].final_file_version_id = "file-transcript-current";
  requirements[3].final_file_version_id = "file-police-current";

  const reminderRules = [
    rule("rr-portal-3-days", "Portal not completed after 3 days", "Portal 发出 3 天未完成", "portal_sent", 3, "client", "Please complete your portal tasks.", "请完成 Portal 中的待办事项。"),
    rule("rr-doc-due-3-days", "Document due in 3 days", "材料截止前 3 天提醒", "document_due", -3, "client", "A required document is due soon.", "有材料即将到期，请尽快处理。"),
    rule("rr-upload-consultant", "New upload needs review", "新上传材料待审核", "document_uploaded", 0, "consultant", "A client uploaded a new document.", "客户上传了新材料，请审核。")
  ];

  const reminders = [
    { id: "rem-1", rule_id: "rr-portal-3-days", case_id: firstCase.id, requirement_id: null, audience: "consultant", title_en: "Client portal is still incomplete", title_zh: "客户 Portal 尚未完成", message_en: "Alex still needs to complete missing information and documents.", message_zh: "Alex 仍需完成缺失信息和材料。", status: "open", due_at: futureDate(7), created_at: now }
  ];

  const timelineEvents = [
    event("evt-1", firstCase.id, "client_todo", "Complete your portal", "请完成 Portal", "Please complete all required information and documents as soon as possible.", "请尽快完成所有必填信息和材料。", true),
    event("evt-2", firstCase.id, "consultant_reminder", "Consultant reminder", "顾问提醒", "If the client has not completed the portal within one week, follow up with the missing items.", "如果客户一周内仍未完成 Portal，请跟进缺失项目。", false),
    event("evt-3", firstCase.id, "revision_requested", "Revision needed", "需要修改", "Police Certificate needs a clearer scan.", "无犯罪证明需要上传更清晰版本。", true)
  ];

  const seeded = {
    users,
    customers,
    caseTypes,
    sections,
    documentTemplates,
    guides,
    samples,
    contentAssets,
    caqQuestions,
    decisionRuleSets: decisionCollections.ruleSets,
    decisionQuestions: decisionCollections.questions,
    cases: [firstCase],
    caseInformationStatuses,
    informationSnapshots,
    documentRequirements: requirements,
    fileVersions,
    reminderRules,
    reminders,
    timelineEvents,
    auditLogs: []
  };
  return seeded;
}

function field(key, en, zh, type, required, sort, extras = {}) {
  return { id: uid(), field_key: key, title_en: en, title_zh: zh, help_en: "", help_zh: "", field_type: type, options_json: [], is_required: required, is_repeatable: false, is_active: true, sort_order: sort, ...extras };
}

function sectionOneFields() {
  const yesNo = [
    { value: "Yes", label_en: "Yes", label_zh: "是" },
    { value: "No", label_en: "No", label_zh: "否" }
  ];
  const sexOptions = [
    { value: "Female", label_en: "Female", label_zh: "女" },
    { value: "Male", label_en: "Male", label_zh: "男" },
    { value: "Unknown", label_en: "Unknown", label_zh: "未知" },
    { value: "Another gender", label_en: "Another gender", label_zh: "其他性别" }
  ];
  const maritalOptions = ["Single", "Married", "Common-law", "Separated", "Divorced", "Widowed", "Annulled marriage"].map((value) => ({ value, label_en: value, label_zh: value }));
  const phoneTypes = ["Residential", "Cellular", "Business"].map((value) => ({ value, label_en: value, label_zh: value }));
  const residenceStatus = ["Citizen", "Permanent resident", "Visitor", "Worker", "Student", "Other", "Protected Person", "Refugee Claimant", "Foreign national"].map((value) => ({ value, label_en: value, label_zh: value }));
  const group = (en, zh) => ({ subsection_en: en, subsection_zh: zh });
  const cond = (fieldKey, value) => ({ condition_field: fieldKey, condition_value: value });
  return [
    field("last_name", "Last name", "姓", "text", true, 1, { ...group("1.1 Name", "1.1 姓名"), help_en: "Enter your legal name exactly as shown on your passport.", help_zh: "请填写护照上的法定姓名。" }),
    field("first_name", "First name", "名", "text", true, 2, { ...group("1.1 Name", "1.1 姓名") }),
    field("used_other_name", "Have you ever used any other name?", "是否曾使用过其他姓名？", "yes_no", true, 3, { ...group("Other names", "曾用名"), help_en: "Examples: nickname, maiden name, alias, previous legal name.", help_zh: "例如：昵称、婚前姓、别名、曾用法定姓名。", options_json: yesNo }),
    field("other_last_name", "Other last name", "曾用姓", "text", false, 4, { ...group("Other names", "曾用名"), ...cond("used_other_name", "Yes") }),
    field("other_first_name", "Other first name", "曾用名", "text", false, 5, { ...group("Other names", "曾用名"), ...cond("used_other_name", "Yes") }),
    field("sex", "Sex", "性别", "select", true, 6, { ...group("Birth and identity", "出生和身份信息"), options_json: sexOptions }),
    field("date_of_birth", "Date of birth", "出生日期", "date", true, 7, { ...group("Birth and identity", "出生和身份信息") }),
    field("birth_city", "City / town of birth", "出生城市", "text", true, 8, { ...group("Birth and identity", "出生和身份信息") }),
    field("birth_country", "Country or territory of birth", "出生国家或地区", "text", true, 9, { ...group("Birth and identity", "出生和身份信息") }),
    field("citizenship", "Citizenship", "国籍", "text", true, 10, { ...group("Birth and identity", "出生和身份信息") }),
    field("marital_status", "Marital status", "婚姻状态", "select", true, 11, { ...group("Birth and identity", "出生和身份信息"), options_json: maritalOptions }),
    field("residential_apt", "Apt / unit", "公寓/单元号", "text", false, 12, { ...group("1.2 Current residential address", "1.2 当前居住地址") }),
    field("residential_street_no", "Street number", "街道号码", "text", true, 13, { ...group("1.2 Current residential address", "1.2 当前居住地址") }),
    field("residential_street_name", "Street name", "街道名称", "text", true, 14, { ...group("1.2 Current residential address", "1.2 当前居住地址") }),
    field("residential_city", "City / town", "城市", "text", true, 15, { ...group("1.2 Current residential address", "1.2 当前居住地址") }),
    field("residential_country", "Country or territory", "国家或地区", "text", true, 16, { ...group("1.2 Current residential address", "1.2 当前居住地址") }),
    field("residential_province", "Province / state", "省/州", "text", true, 17, { ...group("1.2 Current residential address", "1.2 当前居住地址") }),
    field("residential_post_code", "Postal code", "邮编", "text", true, 18, { ...group("1.2 Current residential address", "1.2 当前居住地址") }),
    field("residential_district", "District", "区/县", "text", false, 19, { ...group("1.2 Current residential address", "1.2 当前居住地址") }),
    field("mailing_same_as_residential", "Is your mailing address the same as your residential address?", "邮寄地址是否与居住地址相同？", "yes_no", true, 20, { ...group("Mailing address", "邮寄地址"), options_json: yesNo }),
    field("mailing_apt", "Mailing apt / unit", "邮寄地址公寓/单元号", "text", false, 21, { ...group("Mailing address", "邮寄地址"), ...cond("mailing_same_as_residential", "No") }),
    field("mailing_street_no", "Mailing street number", "邮寄地址街道号码", "text", false, 22, { ...group("Mailing address", "邮寄地址"), ...cond("mailing_same_as_residential", "No") }),
    field("mailing_street_name", "Mailing street name", "邮寄地址街道名称", "text", false, 23, { ...group("Mailing address", "邮寄地址"), ...cond("mailing_same_as_residential", "No") }),
    field("mailing_city", "Mailing city / town", "邮寄地址城市", "text", false, 24, { ...group("Mailing address", "邮寄地址"), ...cond("mailing_same_as_residential", "No") }),
    field("mailing_country", "Mailing country or territory", "邮寄地址国家或地区", "text", false, 25, { ...group("Mailing address", "邮寄地址"), ...cond("mailing_same_as_residential", "No") }),
    field("mailing_province", "Mailing province / state", "邮寄地址省/州", "text", false, 26, { ...group("Mailing address", "邮寄地址"), ...cond("mailing_same_as_residential", "No") }),
    field("mailing_post_code", "Mailing postal code", "邮寄地址邮编", "text", false, 27, { ...group("Mailing address", "邮寄地址"), ...cond("mailing_same_as_residential", "No") }),
    field("mailing_district", "Mailing district", "邮寄地址区/县", "text", false, 28, { ...group("Mailing address", "邮寄地址"), ...cond("mailing_same_as_residential", "No") }),
    field("phone_type", "Telephone type", "电话号码类型", "select", true, 29, { ...group("Phone and email", "电话和邮箱"), options_json: phoneTypes }),
    field("phone_number", "Telephone number", "电话号码", "text", true, 30, { ...group("Phone and email", "电话和邮箱") }),
    field("has_fax", "Do you have a fax number?", "是否有传真号码？", "yes_no", false, 31, { ...group("Phone and email", "电话和邮箱"), options_json: yesNo }),
    field("fax_number", "Fax number", "传真号码", "text", false, 32, { ...group("Phone and email", "电话和邮箱"), ...cond("has_fax", "Yes") }),
    field("email", "Email address", "邮箱地址", "text", true, 33, { ...group("Phone and email", "电话和邮箱") }),
    field("current_residence_country", "Current country or territory of residence", "当前居住国家或地区", "text", true, 34, { ...group("1.3 Current country or territory of residence", "1.3 当前居住国家或地区") }),
    field("current_residence_status", "Status in current country or territory", "当前居住身份", "select", true, 35, { ...group("1.3 Current country or territory of residence", "1.3 当前居住国家或地区"), options_json: residenceStatus }),
    field("current_residence_status_other", "If Other, please specify", "如选择 Other，请说明", "text", false, 36, { ...group("1.3 Current country or territory of residence", "1.3 当前居住国家或地区"), ...cond("current_residence_status", "Other") }),
    field("current_status_from", "Current status valid from", "当前身份开始日期", "date", false, 37, { ...group("1.3 Current country or territory of residence", "1.3 当前居住国家或地区"), help_en: "Complete if your status is Visitor, Worker, or Student.", help_zh: "如当前身份为 Visitor、Worker 或 Student，请填写。" }),
    field("current_status_to", "Current status valid to", "当前身份结束日期", "date", false, 38, { ...group("1.3 Current country or territory of residence", "1.3 当前居住国家或地区") }),
    field("lived_other_country_5_years", "During the past five years, have you lived in another country or territory for more than six months?", "过去五年是否在其他国家或地区居住超过六个月？", "yes_no", true, 39, { ...group("Previous residence history", "过去五年居住史"), options_json: yesNo }),
    field("previous_residence_1_country", "Previous residence 1 - country or territory", "过往居住 1 - 国家或地区", "text", false, 40, { ...group("Previous residence history", "过去五年居住史"), ...cond("lived_other_country_5_years", "Yes"), repeat_group: "previous_residence", repeat_label_en: "Previous residence", repeat_label_zh: "过往居住", repeat_base_key: "country", repeat_min: 1, repeat_max: 8 }),
    field("previous_residence_1_status", "Previous residence 1 - status", "过往居住 1 - 身份", "select", false, 41, { ...group("Previous residence history", "过去五年居住史"), options_json: residenceStatus, ...cond("lived_other_country_5_years", "Yes"), repeat_group: "previous_residence", repeat_label_en: "Previous residence", repeat_label_zh: "过往居住", repeat_base_key: "status", repeat_min: 1, repeat_max: 8 }),
    field("previous_residence_1_from", "Previous residence 1 - from", "过往居住 1 - 开始日期", "date", false, 42, { ...group("Previous residence history", "过去五年居住史"), ...cond("lived_other_country_5_years", "Yes"), repeat_group: "previous_residence", repeat_label_en: "Previous residence", repeat_label_zh: "过往居住", repeat_base_key: "from", repeat_min: 1, repeat_max: 8 }),
    field("previous_residence_1_to", "Previous residence 1 - to", "过往居住 1 - 结束日期", "date", false, 43, { ...group("Previous residence history", "过去五年居住史"), ...cond("lived_other_country_5_years", "Yes"), repeat_group: "previous_residence", repeat_label_en: "Previous residence", repeat_label_zh: "过往居住", repeat_base_key: "to", repeat_min: 1, repeat_max: 8 })
  ];
}

function migrateDb(existingDb) {
  const section = existingDb.sections?.find((item) => item.id === "sec-personal");
  if (section && !section.fields?.some((item) => item.field_key === "used_other_name")) {
    section.title_en = "Section 1 - Personal, Contact and Residence Information";
    section.title_zh = "Section 1 - 个人、联系方式和居住信息";
    section.description_en = "A guided questionnaire based on the first information collection sheet.";
    section.description_zh = "根据第一份信息收集表整理后的引导式问答。";
    section.fields = sectionOneFields();
  }
  if (!existingDb.migrations?.includes("repeat-groups-v1")) {
    const personal = existingDb.sections?.find((item) => item.id === "sec-personal");
    if (personal?.fields) {
      personal.fields = personal.fields.filter((item) => !item.field_key?.startsWith("previous_residence_2_"));
      const repeatParts = {
        previous_residence_1_country: "country",
        previous_residence_1_status: "status",
        previous_residence_1_from: "from",
        previous_residence_1_to: "to"
      };
      for (const fieldItem of personal.fields) {
        if (!repeatParts[fieldItem.field_key]) continue;
        Object.assign(fieldItem, {
          repeat_group: "previous_residence",
          repeat_label_en: "Previous residence",
          repeat_label_zh: "过往居住",
          repeat_base_key: repeatParts[fieldItem.field_key],
          repeat_min: 1,
          repeat_max: 8,
          condition_field: "lived_other_country_5_years",
          condition_value: "Yes"
        });
      }
    }
    existingDb.migrations = [...(existingDb.migrations || []), "repeat-groups-v1"];
  }
  if (!existingDb.migrations?.includes("timeline-reminder-v1")) {
    existingDb.timelineEvents = (existingDb.timelineEvents || []).filter((item) => !["document_uploaded", "additional_material_uploaded", "information_saved", "document_approved", "case_created", "case_status", "information_reused"].includes(item.event_type));
    if (!existingDb.timelineEvents.some((item) => item.event_type === "client_todo")) {
      for (const caseItem of existingDb.cases || []) {
        existingDb.timelineEvents.push(event(uid(), caseItem.id, "client_todo", "Complete your portal", "请完成 Portal", "Please complete all required information and documents as soon as possible.", "请尽快完成所有必填信息和材料。", true));
        existingDb.timelineEvents.push(event(uid(), caseItem.id, "consultant_reminder", "Consultant reminder", "顾问提醒", "If the client has not completed the portal within one week, follow up with the missing items.", "如果客户一周内仍未完成 Portal，请跟进缺失项目。", false));
      }
    }
    existingDb.migrations = [...(existingDb.migrations || []), "timeline-reminder-v1"];
  }
  if (!existingDb.migrations?.includes("current-file-replacement-v1")) {
    const keepIds = new Set();
    for (const reqItem of existingDb.documentRequirements || []) {
      const files = (existingDb.fileVersions || [])
        .filter((item) => item.requirement_id === reqItem.id)
        .sort((a, b) => new Date(b.uploaded_at || 0) - new Date(a.uploaded_at || 0));
      if (files[0]) {
        reqItem.final_file_version_id = files[0].id;
        keepIds.add(files[0].id);
      }
    }
    for (const key of Object.keys(existingDb).filter((item) => item.startsWith("additional_"))) {
      for (const row of existingDb[key] || []) {
        if (row.file_version_id) keepIds.add(row.file_version_id);
      }
    }
    existingDb.fileVersions = (existingDb.fileVersions || []).filter((file) => keepIds.has(file.id) || !file.requirement_id);
    for (const file of existingDb.fileVersions) {
      file.version = 1;
      file.normalized_filename = String(file.normalized_filename || file.original_filename || "")
        .replace(/_V\d+(?=\.)/i, "")
        .replace(/-V\d+(?=\.)/i, "");
    }
    existingDb.migrations = [...(existingDb.migrations || []), "current-file-replacement-v1"];
  }
  if (!existingDb.migrations?.includes("timeline-clean-v2")) {
    existingDb.timelineEvents = (existingDb.timelineEvents || []).filter((item) => ["client_todo", "consultant_reminder", "revision_requested"].includes(item.event_type));
    existingDb.migrations = [...(existingDb.migrations || []), "timeline-clean-v2"];
  }
  if (!existingDb.migrations?.includes("case-type-document-catalog-v1")) {
    existingDb.documentTemplates = existingDb.documentTemplates || [];
    existingDb.caseTypes = existingDb.caseTypes || [];
    for (const catalogDoc of businessDocumentCatalog()) {
      const existing = existingDb.documentTemplates.find((item) => item.id === catalogDoc.id);
      if (existing) Object.assign(existing, catalogDoc);
      else existingDb.documentTemplates.push(catalogDoc);
    }
    for (const catalogType of businessCaseTypeCatalog()) {
      const existing = existingDb.caseTypes.find((item) => item.id === catalogType.id);
      if (existing) Object.assign(existing, catalogType);
      else existingDb.caseTypes.push(catalogType);
    }
    existingDb.documentTemplates.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    existingDb.caseTypes.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    existingDb.migrations = [...(existingDb.migrations || []), "case-type-document-catalog-v1"];
  }
  if (!existingDb.migrations?.includes("case-type-document-catalog-v2")) {
    for (const catalogType of businessCaseTypeCatalog()) {
      const existing = existingDb.caseTypes.find((item) => item.id === catalogType.id);
      if (existing) Object.assign(existing, catalogType);
      else existingDb.caseTypes.push(catalogType);
    }
    const onlineIds = onlineFormDocumentIds();
    const removedRequirementIds = new Set((existingDb.documentRequirements || []).filter((item) => onlineIds.has(item.document_template_id)).map((item) => item.id));
    existingDb.documentRequirements = (existingDb.documentRequirements || []).filter((item) => !onlineIds.has(item.document_template_id));
    existingDb.fileVersions = (existingDb.fileVersions || []).filter((item) => !removedRequirementIds.has(item.requirement_id));
    existingDb.caseTypes.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    existingDb.migrations = [...(existingDb.migrations || []), "case-type-document-catalog-v2"];
  }
  if (!existingDb.migrations?.includes("case-type-task-catalog-v3")) {
    existingDb.documentTemplates = existingDb.documentTemplates || [];
    existingDb.caseTypes = existingDb.caseTypes || [];
    for (const catalogDoc of businessDocumentCatalog()) {
      const existing = existingDb.documentTemplates.find((item) => item.id === catalogDoc.id);
      if (existing) Object.assign(existing, catalogDoc);
      else existingDb.documentTemplates.push(catalogDoc);
    }
    for (const catalogType of businessCaseTypeCatalog()) {
      const existing = existingDb.caseTypes.find((item) => item.id === catalogType.id);
      if (existing) Object.assign(existing, catalogType);
      else existingDb.caseTypes.push(catalogType);
    }
    existingDb.documentTemplates.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    existingDb.caseTypes.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    existingDb.migrations = [...(existingDb.migrations || []), "case-type-task-catalog-v3"];
  }
  if (!existingDb.migrations?.includes("information-workbook-sections-v1")) {
    const catalogSections = informationSectionCatalog(field);
    const catalogIds = new Set(catalogSections.map((item) => item.id));
    const customSections = (existingDb.sections || []).filter((item) => !catalogIds.has(item.id) && item.id !== "sec-address");
    existingDb.sections = [...catalogSections, ...customSections].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));

    existingDb.informationSnapshots = existingDb.informationSnapshots || [];
    for (const snap of existingDb.informationSnapshots) {
      const values = snap.values_json || {};
      if (snap.section_id === "sec-passport") {
        if (values.country && !values.passport_country) values.passport_country = values.country;
        if (values.expiry_date && !values.passport_expiry_date) values.passport_expiry_date = values.expiry_date;
      }
      if (snap.section_id === "sec-education" && (values.school || values.program || values.start_date || values.end_date)) {
        snap.values_json = {
          ...values,
          has_post_secondary: values.has_post_secondary || "Yes",
          education_school: values.education_school || values.school || "",
          education_field: values.education_field || values.program || "",
          education_from: values.education_from || values.start_date || "",
          education_to: values.education_to || values.end_date || ""
        };
      }
      if (snap.section_id === "sec-employment" && (values.employer || values.position || values.duties)) {
        snap.values_json = {
          ...values,
          activity_1_employer: values.activity_1_employer || values.employer || "",
          activity_1_occupation: values.activity_1_occupation || values.position || "",
          activity_1_duties: values.activity_1_duties || values.duties || ""
        };
      }
    }

    const contactKeys = [
      "residential_apt", "residential_street_no", "residential_street_name", "residential_city",
      "residential_country", "residential_province", "residential_post_code", "residential_district",
      "mailing_same_as_residential", "mailing_apt", "mailing_street_no", "mailing_street_name",
      "mailing_city", "mailing_country", "mailing_province", "mailing_post_code", "mailing_district",
      "phone_type", "phone_number", "phone", "has_fax", "fax_number", "email"
    ];
    const personalSnapshots = existingDb.informationSnapshots.filter((item) => item.section_id === "sec-personal");
    for (const personalSnapshot of personalSnapshots) {
      const values = personalSnapshot.values_json || {};
      const contactValues = Object.fromEntries(contactKeys.filter((key) => values[key] !== undefined && values[key] !== "").map((key) => [key === "phone" ? "phone_number" : key, values[key]]));
      if (!Object.keys(contactValues).length) continue;
      const duplicate = existingDb.informationSnapshots.some((item) => item.customer_id === personalSnapshot.customer_id && item.section_id === "sec-contact");
      if (!duplicate) existingDb.informationSnapshots.push(snapshot(uid(), personalSnapshot.customer_id, "sec-contact", personalSnapshot.source_case_id, 1, contactValues));
    }

    for (const catalogType of businessCaseTypeCatalog()) {
      const existingType = existingDb.caseTypes?.find((item) => item.id === catalogType.id);
      if (existingType) existingType.section_ids = [...catalogType.section_ids];
    }

    existingDb.caseInformationStatuses = existingDb.caseInformationStatuses || [];
    for (const caseItem of existingDb.cases || []) {
      const type = existingDb.caseTypes?.find((item) => item.id === caseItem.case_type_id);
      const desiredIds = new Set(type?.section_ids || []);
      existingDb.caseInformationStatuses = existingDb.caseInformationStatuses.filter((item) => item.case_id !== caseItem.id || desiredIds.has(item.section_id));
      for (const sectionId of desiredIds) {
        let statusRow = existingDb.caseInformationStatuses.find((item) => item.case_id === caseItem.id && item.section_id === sectionId);
        const latest = existingDb.informationSnapshots
          .filter((item) => item.customer_id === caseItem.customer_id && item.section_id === sectionId)
          .sort((a, b) => (b.version || 0) - (a.version || 0))[0];
        if (!statusRow) {
          statusRow = { id: uid(), case_id: caseItem.id, section_id: sectionId, snapshot_id: latest?.id || null, status: "Not Completed", reuse_decision: latest ? "pending" : null, updated_at: new Date().toISOString() };
          existingDb.caseInformationStatuses.push(statusRow);
        } else {
          statusRow.snapshot_id = latest?.id || statusRow.snapshot_id || null;
          statusRow.status = "Not Completed";
          statusRow.reuse_decision = latest ? "pending" : null;
          statusRow.updated_at = new Date().toISOString();
        }
      }
      if (caseItem.status !== "Completed") caseItem.status = "Waiting for Client Information";
    }
    existingDb.migrations = [...(existingDb.migrations || []), "information-workbook-sections-v1"];
  }
  if (!existingDb.migrations?.includes("information-workbook-2026-v2")) {
    existingDb.sections = existingDb.sections || [];
    existingDb.documentTemplates = existingDb.documentTemplates || [];
    existingDb.caseTypes = existingDb.caseTypes || [];
    const catalogSections = informationSectionCatalog(field);
    for (const catalogSection of catalogSections) {
      const existingSection = existingDb.sections.find((item) => item.id === catalogSection.id);
      if (!existingSection) {
        existingDb.sections.push(catalogSection);
        continue;
      }
      const customFields = (existingSection.fields || []).filter((item) => !(catalogSection.fields || []).some((catalogField) => catalogField.field_key === item.field_key));
      Object.assign(existingSection, catalogSection, { fields: [...catalogSection.fields, ...customFields] });
    }
    for (const catalogDoc of businessDocumentCatalog()) {
      const existingDoc = existingDb.documentTemplates.find((item) => item.id === catalogDoc.id);
      if (existingDoc) Object.assign(existingDoc, catalogDoc);
      else existingDb.documentTemplates.push(catalogDoc);
    }
    for (const catalogType of businessCaseTypeCatalog()) {
      const existingType = existingDb.caseTypes.find((item) => item.id === catalogType.id);
      if (existingType) Object.assign(existingType, catalogType);
      else existingDb.caseTypes.push(catalogType);
    }
    existingDb.sections.sort((a, b) => (a.category_sort_order || 99) - (b.category_sort_order || 99) || (a.sort_order || 0) - (b.sort_order || 0));
    existingDb.documentTemplates.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    existingDb.caseTypes.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));

    existingDb.caseInformationStatuses = existingDb.caseInformationStatuses || [];
    for (const caseItem of existingDb.cases || []) {
      const type = existingDb.caseTypes.find((item) => item.id === caseItem.case_type_id);
      for (const sectionId of type?.section_ids || []) {
        if (existingDb.caseInformationStatuses.some((item) => item.case_id === caseItem.id && item.section_id === sectionId)) continue;
        const latest = (existingDb.informationSnapshots || [])
          .filter((item) => item.customer_id === caseItem.customer_id && item.section_id === sectionId && item.is_active !== false)
          .sort((a, b) => (b.version || 0) - (a.version || 0))[0];
        existingDb.caseInformationStatuses.push({
          id: uid(),
          case_id: caseItem.id,
          section_id: sectionId,
          snapshot_id: latest?.id || null,
          status: "Not Completed",
          reuse_decision: latest ? "pending" : null,
          updated_at: new Date().toISOString()
        });
      }
    }
    existingDb.migrations = [...(existingDb.migrations || []), "information-workbook-2026-v2"];
  }
  if (!existingDb.migrations?.includes("information-workbook-2026-v3")) {
    const catalogSections = informationSectionCatalog(field);
    for (const catalogSection of catalogSections) {
      const existingSection = existingDb.sections?.find((item) => item.id === catalogSection.id);
      if (!existingSection) {
        existingDb.sections.push(catalogSection);
        continue;
      }
      const catalogKeys = new Set((catalogSection.fields || []).map((item) => item.field_key));
      const customFields = (existingSection.fields || []).filter((item) => !catalogKeys.has(item.field_key));
      Object.assign(existingSection, catalogSection, { fields: [...catalogSection.fields, ...customFields] });
    }
    existingDb.migrations = [...(existingDb.migrations || []), "information-workbook-2026-v3"];
  }
  if (!existingDb.migrations?.includes("demo-lmia-case-v1")) {
    existingDb.migrations = [...(existingDb.migrations || []), "demo-lmia-case-v1"];
  }
  if (!existingDb.migrations?.includes("delivery-handoff-v1")) {
    existingDb.settings = {
      company_name: "Information Collection System",
      portal_name: "Information Collection System",
      support_email: "support@example.com",
      support_phone: "",
      ...existingDb.settings
    };
    existingDb.auditLogs = existingDb.auditLogs || [];
    existingDb.migrations = [...(existingDb.migrations || []), "delivery-handoff-v1"];
  }
  if (!existingDb.migrations?.includes("caq-only-chinese-admin-v4")) {
    existingDb.caseTypes = existingDb.caseTypes || [];
    const caqType = businessCaseTypeCatalog()[0];
    for (const caseItem of existingDb.cases || []) {
      if (caseItem.case_type_id === "ct-caq-initial") {
        caseItem.case_type_id = "ct-caq";
        caseItem.intake_flow = CAQ_INTAKE_FLOW;
        caseItem.intake_answers = { first_caq_application: "Yes", ...(caseItem.intake_answers || {}) };
      }
    }
    existingDb.cases = (existingDb.cases || []).filter((item) => item.case_type_id === "ct-caq");
    const caqCaseIds = new Set(existingDb.cases.map((item) => item.id));
    existingDb.caseInformationStatuses = (existingDb.caseInformationStatuses || []).filter((item) => caqCaseIds.has(item.case_id));
    existingDb.documentRequirements = (existingDb.documentRequirements || []).filter((item) => caqCaseIds.has(item.case_id));
    existingDb.fileVersions = (existingDb.fileVersions || []).filter((item) => caqCaseIds.has(item.case_id));
    existingDb.reminders = (existingDb.reminders || []).filter((item) => caqCaseIds.has(item.case_id));
    existingDb.timelineEvents = (existingDb.timelineEvents || []).filter((item) => caqCaseIds.has(item.case_id));
    for (const snapshotItem of existingDb.informationSnapshots || []) {
      if (snapshotItem.source_case_id && !caqCaseIds.has(snapshotItem.source_case_id)) snapshotItem.source_case_id = null;
    }
    for (const key of Object.keys(existingDb).filter((item) => item.startsWith("additional_"))) {
      const caseId = key.slice("additional_".length);
      if (!caqCaseIds.has(caseId)) delete existingDb[key];
    }
    existingDb.caseTypes = [caqType];
    existingDb.migrations = [...(existingDb.migrations || []), "caq-only-chinese-admin-v4"];
  }
  if (!existingDb.migrations?.includes("configurable-caq-questions-v5")) {
    existingDb.caqQuestions = Array.isArray(existingDb.caqQuestions) && existingDb.caqQuestions.length
      ? existingDb.caqQuestions
      : defaultCaqQuestionCatalog(existingDb.sections);
    existingDb.contentAssets = Array.isArray(existingDb.contentAssets) ? existingDb.contentAssets : [];
    const caqType = existingDb.caseTypes?.find((item) => item.id === "ct-caq");
    if (caqType && !Array.isArray(caqType.base_document_ids)) caqType.base_document_ids = ["doc-passport"];
    existingDb.migrations = [...(existingDb.migrations || []), "configurable-caq-questions-v5"];
  }
  if (!existingDb.migrations?.includes("caq-rule-reasons-v6")) {
    const defaults = new Map(defaultCaqQuestionCatalog(existingDb.sections).map((item) => [item.key, item]));
    for (const question of existingDb.caqQuestions || []) {
      const defaultQuestion = defaults.get(question.key);
      if (!defaultQuestion) continue;
      for (const [answer, rule] of Object.entries(question.document_rules || {})) {
        if (!rule.reason_zh || rule.reason_zh === `${question.title_zh}：${answer}`) {
          rule.reason_zh = defaultQuestion.document_rules?.[answer]?.reason_zh || rule.reason_zh;
        }
      }
    }
    existingDb.migrations = [...(existingDb.migrations || []), "caq-rule-reasons-v6"];
  }
  if (!existingDb.migrations?.includes("staff-chinese-ui-v7")) {
    existingDb.settings = existingDb.settings || {};
    if (!existingDb.settings.company_name || existingDb.settings.company_name === "Information Collection System") {
      existingDb.settings.company_name = "信息收集与案件管理系统";
    }
    if (!existingDb.settings.portal_name || existingDb.settings.portal_name === "Information Collection System") {
      existingDb.settings.portal_name = "信息收集与案件管理系统";
    }
    existingDb.migrations = [...(existingDb.migrations || []), "staff-chinese-ui-v7"];
  }
  if (!existingDb.migrations?.includes("staff-default-names-zh-v8")) {
    const defaultNames = new Map([
      ["Admin", "系统管理员"],
      ["Manager", "案件经理"],
      ["System Administrator", "系统管理员"],
      ["Case Manager", "案件经理"],
      ["Emily Consultant", "Emily 顾问"]
    ]);
    for (const user of existingDb.users || []) {
      if (defaultNames.has(user.name)) user.name = defaultNames.get(user.name);
    }
    existingDb.migrations = [...(existingDb.migrations || []), "staff-default-names-zh-v8"];
  }
  if (!existingDb.migrations?.includes("caq-information-routing-v9")) {
    const catalogSections = informationSectionCatalog(field);
    for (const catalogSection of catalogSections) {
      const existingSection = existingDb.sections?.find((item) => item.id === catalogSection.id);
      if (!existingSection) {
        existingDb.sections.push(catalogSection);
        continue;
      }
      const catalogFields = new Map((catalogSection.fields || []).map((item) => [item.field_key, item]));
      for (const existingField of existingSection.fields || []) {
        const catalogField = catalogFields.get(existingField.field_key);
        if (catalogField?.source_refs?.length) existingField.source_refs = [...catalogField.source_refs];
      }
    }

    const caqType = existingDb.caseTypes?.find((item) => item.id === "ct-caq");
    if (caqType) {
      const routedSectionIds = existingDb.sections
        .filter((sectionItem) => (sectionItem.fields || []).some((fieldItem) => fieldItem.source_refs?.length))
        .map((sectionItem) => sectionItem.id);
      caqType.section_ids = [...new Set([...(caqType.section_ids || []), ...routedSectionIds])];
    }

    const defaults = new Map(defaultCaqQuestionCatalog(existingDb.sections).map((item) => [item.key, item]));
    for (const question of existingDb.caqQuestions || []) {
      const defaultQuestion = defaults.get(question.key);
      for (const [answer, defaultRule] of Object.entries(defaultQuestion?.document_rules || {})) {
        question.document_rules = question.document_rules || {};
        question.document_rules[answer] = question.document_rules[answer] || { document_ids: [], reason_zh: "" };
        if (!Array.isArray(question.document_rules[answer].information_field_keys)) {
          question.document_rules[answer].information_field_keys = [...(defaultRule.information_field_keys || [])];
        }
      }
    }

    existingDb.caseInformationStatuses = existingDb.caseInformationStatuses || [];
    for (const caseItem of existingDb.cases || []) {
      if (caseItem.case_type_id !== "ct-caq") continue;
      const result = evaluateCaqRuleSet(existingDb.caqQuestions || [], caqType, caseItem.intake_answers || {});
      caseItem.information_field_keys = [...result.informationFieldKeys];
      caseItem.recommended_information_field_keys = [...result.informationFieldKeys];
      const selectedKeys = new Set(result.informationFieldKeys.filter((key) => !CONSULTANT_PREFILL_FIELD_KEYS.has(key)));
      const sectionIds = existingDb.sections
        .filter((sectionItem) => (sectionItem.fields || []).some((fieldItem) => selectedKeys.has(fieldItem.field_key)))
        .map((sectionItem) => sectionItem.id);
      const sectionIdSet = new Set(sectionIds);
      existingDb.caseInformationStatuses = existingDb.caseInformationStatuses
        .filter((item) => item.case_id !== caseItem.id || sectionIdSet.has(item.section_id));
      for (const sectionId of sectionIds) {
        if (existingDb.caseInformationStatuses.some((item) => item.case_id === caseItem.id && item.section_id === sectionId)) continue;
        const latest = (existingDb.informationSnapshots || [])
          .filter((item) => item.customer_id === caseItem.customer_id && item.section_id === sectionId && item.is_active !== false)
          .sort((a, b) => (b.version || 0) - (a.version || 0))[0];
        existingDb.caseInformationStatuses.push({
          id: uid(),
          case_id: caseItem.id,
          section_id: sectionId,
          snapshot_id: latest?.id || null,
          status: "Not Completed",
          reuse_decision: latest ? "pending" : null,
          updated_at: new Date().toISOString()
        });
      }
    }
    existingDb.migrations = [...(existingDb.migrations || []), "caq-information-routing-v9"];
  }
  if (!existingDb.migrations?.includes("caq-information-routing-fixes-v10")) {
    const catalogSections = informationSectionCatalog(field);
    for (const catalogSection of catalogSections) {
      const existingSection = existingDb.sections?.find((item) => item.id === catalogSection.id);
      if (!existingSection) continue;
      const catalogFields = new Map((catalogSection.fields || []).map((item) => [item.field_key, item]));
      for (const existingField of existingSection.fields || []) {
        const catalogField = catalogFields.get(existingField.field_key);
        if (!catalogField) continue;
        existingField.source_refs = [...(catalogField.source_refs || [])];
        if (existingField.field_key.startsWith("sponsor_")) {
          existingField.condition_field = catalogField.condition_field || "";
          existingField.condition_value = catalogField.condition_value || "";
        }
      }
    }
    for (const question of existingDb.caqQuestions || []) {
      for (const rule of Object.values(question.document_rules || {})) {
        if (!Array.isArray(rule.information_field_keys)) continue;
        rule.information_field_keys = rule.information_field_keys.filter((fieldKey) => fieldKey !== "caq_living_expense");
      }
    }
    for (const caseItem of existingDb.cases || []) {
      if (!Array.isArray(caseItem.information_field_keys)) continue;
      caseItem.information_field_keys = caseItem.information_field_keys.filter((fieldKey) => fieldKey !== "caq_living_expense");
      caseItem.recommended_information_field_keys = (caseItem.recommended_information_field_keys || [])
        .filter((fieldKey) => fieldKey !== "caq_living_expense");
    }
    existingDb.migrations = [...(existingDb.migrations || []), "caq-information-routing-fixes-v10"];
  }
  if (!existingDb.migrations?.includes("three-case-type-rule-engine-v11")) {
    existingDb.documentTemplates = existingDb.documentTemplates || [];
    existingDb.caseTypes = existingDb.caseTypes || [];
    existingDb.decisionRuleSets = existingDb.decisionRuleSets || [];
    existingDb.decisionQuestions = existingDb.decisionQuestions || [];

    for (const catalogDocument of businessDocumentCatalog()) {
      if (!existingDb.documentTemplates.some((item) => item.id === catalogDocument.id || item.code === catalogDocument.code)) {
        existingDb.documentTemplates.push(catalogDocument);
      }
    }

    for (const catalogType of businessCaseTypeCatalog(existingDb.sections || [])) {
      const existingType = existingDb.caseTypes.find((item) => item.id === catalogType.id || item.code === catalogType.code);
      if (!existingType) {
        existingDb.caseTypes.push(catalogType);
        continue;
      }
      for (const [key, value] of Object.entries(catalogType)) {
        if (existingType[key] === undefined || existingType[key] === null) existingType[key] = structuredClone(value);
      }
      if (!existingType.current_rule_set_id) existingType.current_rule_set_id = catalogType.current_rule_set_id;
      if (!existingType.intake_flow || existingType.intake_flow === CAQ_INTAKE_FLOW) existingType.intake_flow = "decision-rules";
    }

    const defaults = buildDecisionCollections(existingDb.sections || [], existingDb.caqQuestions || []);
    for (const ruleSet of defaults.ruleSets) {
      if (!existingDb.decisionRuleSets.some((item) => item.id === ruleSet.id)) existingDb.decisionRuleSets.push(ruleSet);
    }
    for (const questionItem of defaults.questions) {
      if (!existingDb.decisionQuestions.some((item) => item.id === questionItem.id)) existingDb.decisionQuestions.push(questionItem);
    }

    existingDb.documentTemplates.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    existingDb.caseTypes.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    existingDb.migrations = [...(existingDb.migrations || []), "three-case-type-rule-engine-v11"];
  }
  return existingDb;
}

function defaultCaqDocumentRules() {
  return {
    first_caq_application: {
    Yes: ["doc-letter-of-acceptance"],
    No: ["doc-enrollment-letter", "doc-transcript", "doc-current-caq", "doc-insurance-caq-renewal", "doc-insurance-previous"]
  },
  currently_in_canada: { Yes: ["doc-insurance-caq-initial"] },
  changed_program_or_school: { Yes: ["doc-letter-of-acceptance"] },
  under_17: { Yes: ["doc-father-passport", "doc-mother-passport", "doc-birth-certificate-translation"] },
  guardian_type: {
    Father: ["doc-father-canada-status"],
    Mother: ["doc-mother-canada-status"],
    Both: ["doc-father-canada-status", "doc-mother-canada-status"],
    Other: ["doc-custodian-local-id", "doc-custodian-status-proof", "doc-custodian-police", "doc-custodian-other-adult-police", "doc-custodian-criminal-record"]
  },
  one_parent_only: { Yes: ["doc-non-accompanying-parent-proof"] },
  birth_name_matches_passport: { No: ["doc-household-register-translation"] },
  has_direct_relatives_canada: { Yes: ["doc-relative-canada-status", "doc-relative-passport", "doc-relationship-proof"] },
  funds_proof_type: {
    BankLetter: ["doc-bank-letter-current-statement"],
    GIC: ["doc-gic"],
    Statements6M: ["doc-bank-statements-6m"]
  },
  tuition_paid: { Yes: ["doc-tuition-receipt"] },
  funds_owner: {
    Father: ["doc-father-passport", "doc-sponsor-declaration-d09a"],
    Mother: ["doc-mother-passport", "doc-sponsor-declaration-d09a"],
    Other: ["doc-sponsor-passport", "doc-sponsor-declaration-d09a"]
    }
  };
}

function defaultCaqRuleReasons() {
  return {
    first_caq_application: {
      Yes: "首次 CAQ：需要学校录取通知书。",
      No: "CAQ 续签：需要在读、成绩、现有 CAQ 及新旧保险材料。"
    },
    currently_in_canada: { Yes: "首次申请且客户目前在加拿大：需要覆盖新学习期间的保险。" },
    changed_program_or_school: { Yes: "续签时更换专业或学校：需要新的录取通知书。" },
    under_17: { Yes: "未成年申请人基础材料。" },
    guardian_type: {
      Father: "由父亲监护：需要父亲的加拿大身份材料。",
      Mother: "由母亲监护：需要母亲的加拿大身份材料。",
      Both: "由父母双方监护：需要父母双方的加拿大身份材料。",
      Other: "由其他人员监护：需要监护人身份及背景材料。"
    },
    one_parent_only: { Yes: "只有一位家长陪同：需要未陪同家长同意或相关证明。" },
    birth_name_matches_passport: { No: "出生证明姓名与护照不一致：需要户籍或姓名关系证明及翻译。" },
    has_direct_relatives_canada: { Yes: "有直系亲属在加拿大：需要亲属身份、护照及关系证明。" },
    funds_proof_type: {
      BankLetter: "顾问选择银行信及现有流水作为主要资金证明。",
      GIC: "顾问选择 GIC 作为主要资金证明。",
      Statements6M: "顾问选择近 6 个月银行流水作为主要资金证明。"
    },
    tuition_paid: { Yes: "客户已支付学费：需要学校正式缴费收据。" },
    funds_owner: {
      Father: "资金在父亲名下：需要父亲护照及资助声明。",
      Mother: "资金在母亲名下：需要母亲护照及资助声明。",
      Other: "资金在其他资助人名下：需要资助人护照及资助声明。"
    }
  };
}

function informationFieldKeysForReferences(sections, references = []) {
  const selectedReferences = new Set(references);
  return (sections || []).flatMap((sectionItem) => (sectionItem.fields || [])
    .filter((fieldItem) => (fieldItem.source_refs || []).some((reference) => selectedReferences.has(reference)))
    .map((fieldItem) => fieldItem.field_key));
}

function defaultCaqInformationRules(sections) {
  return Object.fromEntries(Object.entries(caqInformationReferenceRules).map(([questionKey, answerRules]) => [
    questionKey,
    Object.fromEntries(Object.entries(answerRules).map(([answer, references]) => [
      answer,
      informationFieldKeysForReferences(sections, references)
    ]))
  ]));
}

function defaultCaqQuestionCatalog(sections = []) {
  const informationRules = defaultCaqInformationRules(sections);
  return caqIntakeQuestions.map((question, index) => ({
    id: `caq-question-${question.key}`,
    key: question.key,
    title_zh: question.label,
    help_zh: question.help || "",
    question_type: question.type,
    options_json: question.type === "yes_no"
      ? [{ value: "Yes", label_zh: "是" }, { value: "No", label_zh: "否" }]
      : (question.options || []).map(([value, label]) => ({ value, label_zh: label })),
    required: question.required !== false,
    min: question.min || "",
    condition_field: question.condition?.key || "",
    condition_value: question.condition?.value || "",
    document_rules: Object.fromEntries([...new Set([
      ...Object.keys(defaultCaqDocumentRules()[question.key] || {}),
      ...Object.keys(informationRules[question.key] || {})
    ])].map((value) => [
      value,
      {
        document_ids: defaultCaqDocumentRules()[question.key]?.[value] || [],
        information_field_keys: informationRules[question.key]?.[value] || [],
        reason_zh: defaultCaqRuleReasons()[question.key]?.[value] || `${question.label}：${value}`
      }
    ])),
    is_active: true,
    sort_order: index + 1,
    created_at: new Date().toISOString()
  }));
}

function configuredCaqQuestions() {
  return (db.caqQuestions || [])
    .filter((item) => item.is_active !== false)
    .slice()
    .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
    .map((item) => ({
      ...item,
      label: item.title_zh || item.key,
      help: item.help_zh || "",
      type: item.question_type || "yes_no",
      options: (item.options_json || []).map((option) => [option.value, option.label_zh || option.value]),
      required: item.required !== false,
      condition: item.condition_field ? { key: item.condition_field, value: item.condition_value } : null
    }));
}

function evaluateCaqRuleSet(questions, caseType, answers = {}) {
  const baseDocumentIds = caseType?.base_document_ids || ["doc-passport"];
  const baseInformationFieldKeys = caseType?.base_information_field_keys || [];
  const selected = new Set(baseDocumentIds);
  const selectedInformation = new Set(baseInformationFieldKeys);
  const reasons = Object.fromEntries(baseDocumentIds.map((id) => [id, "CAQ 配置：所有申请都默认需要这项材料。"]));
  (questions || []).filter((item) => item.is_active !== false).forEach((question) => {
    const answer = answers[question.key];
    if (!answer) return;
    const rule = question.document_rules?.[answer];
    (rule?.document_ids || []).forEach((documentId) => {
      selected.add(documentId);
      if (!reasons[documentId]) reasons[documentId] = rule.reason_zh || `${question.title_zh || question.key}：${answer}`;
    });
    (rule?.information_field_keys || []).forEach((fieldKey) => selectedInformation.add(fieldKey));
  });
  return {
    documentIds: [...selected],
    informationFieldKeys: [...selectedInformation],
    reasons,
    requiredFundsCad: caqFundsThreshold(answers.first_year_tuition, answers.canada_family_count)
  };
}

function evaluateConfiguredCaqIntake(answers = {}) {
  return evaluateCaqRuleSet(
    configuredCaqQuestions(),
    db.caseTypes?.find((item) => item.id === "ct-caq"),
    answers
  );
}

function doc(id, code, en, zh, descEn, descZh, required, reusable, clientCan, companyCan, validityDays, sort, extras = {}) {
  return { id, code, title_en: en, title_zh: zh, description_en: descEn, description_zh: descZh, is_required_default: required, is_reusable: reusable, client_can_provide: clientCan, company_can_prepare: companyCan, validity_days: validityDays, max_file_size_mb: 25, allowed_file_types: ["pdf", "jpg", "jpeg", "png", "doc", "docx"], is_active: true, sort_order: sort, category_en: "Core documents", category_zh: "核心材料", ...extras };
}

function caseType(id, code, en, zh, sectionIds, docIds, sort = 1, extras = {}) {
  return { id, code, title_en: en, title_zh: zh, description_en: "", description_zh: "", section_ids: [...new Set(sectionIds)], document_ids: [...new Set(docIds)], is_active: true, sort_order: sort, ...extras };
}

function guide(id, docId, en, zh, bodyEn, bodyZh) {
  return { id, document_template_id: docId, title_en: en, title_zh: zh, body_en: bodyEn, body_zh: bodyZh, is_active: true, sort_order: 1 };
}

function sample(id, docId, en, zh, type, url) {
  return { id, document_template_id: docId, title_en: en, title_zh: zh, sample_type: type, url, is_active: true, sort_order: 1 };
}

function businessDocumentCatalog() {
  const core = { category_en: "Core documents", category_zh: "核心材料" };
  const finance = { category_en: "Financial proof", category_zh: "财务材料" };
  const relatives = { category_en: "Relatives in Canada", category_zh: "在加亲属材料" };
  const minor = { category_en: "Minor applicant", category_zh: "未成年申请人材料" };
  const optional = { category_en: "Optional / if applicable", category_zh: "可选或如适用材料" };
  const family = { category_en: "Accompanying family member", category_zh: "随行家庭成员材料" };
  const company = { category_en: "Company-prepared documents", category_zh: "公司准备材料" };
  return [
    doc("doc-passport", "passport", "Passport", "护照", "Upload a clear scan of the passport information page and all visa/stamp pages if requested.", "请上传清晰护照首页；如清单要求，请包含所有签证和出入境盖章页。", true, true, true, false, 3650, 1, core),
    doc("doc-photo", "photo", "Digital Photo", "电子照片", "Upload a recent digital photo. Standard size: 35mm x 45mm where required.", "请上传近期电子照片；如清单要求，规格为 35mm x 45mm。", true, false, true, false, 180, 2, core),
    doc("doc-caq-info-form", "caq_info_form", "CAQ Information Collection Form", "CAQ 信息收集表", "Complete the CAQ information form provided by the company.", "完成公司提供的 CAQ 信息收集表。", true, false, true, false, 365, 3, core),
    doc("doc-study-permit-renewal-info-form", "study_permit_renewal_info_form", "Study Permit Renewal Information Form", "学签续签信息表", "Complete the study permit renewal information form.", "完成学签续签信息表。", true, false, true, false, 365, 4, core),
    doc("doc-entry-visa-application-form", "entry_visa_renewal_application_form", "Entry Visa Renewal Application Form", "小签续签申请表", "Complete and upload the electronic Word application form.", "完成并上传电子 Word 版小签续签申请表。", true, false, true, false, 365, 5, core),
    doc("doc-representative-form", "representative_form", "Representative Form", "律师代理表", "Scan the whole form with blue-ink signatures. Follow the signature guide.", "整份扫描，蓝笔签字；请参考签字指南。", true, false, true, false, 365, 6, core),
    doc("doc-letter-of-acceptance", "letter_of_acceptance", "Letter of Acceptance", "学校录取通知书", "Upload a clear scan or original electronic copy. Start date should generally be at least one month after submission.", "上传高清扫描件或电子版原件；开学时间通常需晚于申请时间至少一个月。", true, true, true, false, 365, 7, core),
    doc("doc-enrollment-letter", "enrollment_letter", "Enrollment Letter", "在读证明", "Provide proof of full-time study. It must show the end date when required.", "提供 Full-Time 在读证明；如清单要求，必须体现结束日期。", true, true, true, false, 90, 8, core),
    doc("doc-transcript", "transcript", "Transcript", "成绩单", "Upload official recent transcripts for the relevant study period.", "上传相关学习期间的近期 official 成绩单。", true, true, true, false, 90, 9, core),
    doc("doc-current-caq", "current_caq", "Current CAQ", "现有 CAQ", "Upload the current CAQ original electronic copy.", "上传当前持有 CAQ 的电子版原件。", true, true, true, false, 365, 10, core),
    doc("doc-current-study-permit", "current_study_permit", "Current Study Permit", "现有学签", "Upload a clear scan of the current study permit.", "上传当前学签高清扫描件。", true, true, true, false, 365, 11, core),
    doc("doc-current-status-proof", "current_status_proof", "Current Status Proof", "现有身份证明", "Upload current Canadian status proof such as study permit, visitor record, TRV, or work permit.", "上传现有加拿大身份证明，例如学签、VR、TRV 或工签。", true, true, true, false, 365, 12, core),
    doc("doc-caq-pal-letter", "caq_or_pal_letter", "CAQ or PAL Letter", "CAQ 或 PAL Letter", "Quebec cases usually require CAQ. Outside Quebec may require PAL unless exempt.", "魁省通常需要 CAQ；魁省以外可能需要 PAL，豁免则不需要。", true, true, true, false, 365, 13, core),
    doc("doc-tuition-receipt", "tuition_receipt", "Tuition Payment Receipt", "学费缴纳收据或凭证", "Provide receipt or proof if tuition for the first/future year has been paid.", "若已支付第一年或未来一年学费，请提供缴费收据或凭证。", true, true, true, false, 365, 14, core),
    doc("doc-insurance", "insurance", "Insurance", "保险", "Provide insurance policies covering the required period. Policies should not have gaps.", "提供覆盖所需期间的保险单；保险期间之间不能有断档。", true, true, true, false, 365, 15, core),
    doc("doc-insurance-caq-initial", "caq_c1_1_new_insurance_initial", "New Insurance - CAQ Initial", "新保险（CAQ 首次申请）", "Provide insurance covering the first study period in Quebec when the applicant is already in Canada.", "客户目前已在加拿大时，提供覆盖首次魁北克学习期间的新保险。", true, true, true, false, 365, 15.1, { ...core, reference_code: "C1.1" }),
    doc("doc-insurance-caq-renewal", "caq_c1_2_new_insurance_renewal", "New Insurance - CAQ Renewal", "新保险（CAQ 续签）", "Provide insurance covering the new requested CAQ period without gaps.", "提供覆盖本次 CAQ 续签期间的新保险，期间不得有断档。", true, true, true, false, 365, 15.2, { ...core, reference_code: "C1.2" }),
    doc("doc-insurance-previous", "caq_c1_3_previous_insurance", "Previous Insurance Coverage", "以往保险", "Provide insurance covering the previous study period.", "提供覆盖上一学习期间的保险。", true, true, true, false, 365, 15.3, { ...core, reference_code: "C1.3" }),
    doc("doc-police", "police_certificate", "Police Certificate", "无犯罪证明", "Upload the certificate and translation if applicable.", "请上传无犯罪证明，如适用请附翻译件。", true, true, true, false, 60, 16, core),
    doc("doc-employment-letter", "employment_letter", "Employment Letter", "雇主信", "Confirm whether the client provides it or the company prepares it.", "请选择由客户提供还是公司准备。", true, false, true, true, 90, 17, core),
    doc("doc-bank-statements-6m", "bank_statements_6_months", "Bank Statements - 6 Months", "银行近6个月流水", "Provide six months of statements. Avoid frequent large unexplained transactions.", "提供近 6 个月流水；需避免经常性大额出入账。", true, true, true, false, 90, 18, finance),
    doc("doc-gic", "canadian_gic", "Canadian Bank GIC Certificate", "加拿大银行 GIC 证明", "GIC proof must include bank staff signature and stamp where applicable.", "GIC 证明通常需要银行人员签字和盖章。", true, true, true, false, 365, 19, finance),
    doc("doc-bank-letter-current-statement", "bank_letter_current_statement", "Bank Letter and Current Statement", "加拿大银行信+现有流水", "Use when the account or entry history is under six months and no GIC is available. Bank letter must include holder, opening date, and balance.", "仅限开户或入境未满 6 个月且没有 GIC 的情况；银行信需包含账户持有人、开户日期和余额。", true, true, true, false, 90, 20, finance),
    doc("doc-bank-deposit", "bank_deposit", "Bank Deposit / Proof of Funds", "银行存款或存款证明", "Provide bank proof. If funds are not under the applicant's name, relationship proof may be required.", "提供存款证明；若非申请人本人名下，可能需要关系证明。", true, true, true, false, 90, 21, finance),
    doc("doc-sponsor-passport", "sponsor_passport", "Sponsor Passport", "资助人护照", "Required when funds are not under the applicant's name.", "仅存款不在申请人本人名下时提供。", true, true, true, false, 3650, 22, finance),
    doc("doc-sponsor-declaration-d09a", "sponsor_declaration_d09a", "Sponsor Declaration D09-A", "资助人声明 D09-A", "The company prepares this declaration when the applicant uses a sponsor's funds.", "申请人使用资助人资金时，由公司准备该声明。", true, false, false, true, 365, 23, company),
    doc("doc-relative-canada-status", "relative_canada_status", "Relative Canadian Status Proof", "亲属加拿大身份证明", "Provide valid Canadian status proof for relatives in Canada, or submission letter if renewal is pending.", "提供在加亲属有效身份文件；如已过期，需提供续签递交信并咨询顾问。", true, true, true, false, 365, 21, relatives),
    doc("doc-relative-passport", "relative_passport", "Relative Passport", "亲属护照", "Passport information page for relatives whose Canadian status proof is provided.", "所有提供在加身份证明亲属的护照首页。", true, true, true, false, 3650, 22, relatives),
    doc("doc-relationship-proof", "relationship_proof", "Relationship Proof", "关系证明", "Birth certificate, marriage certificate, notarized relationship proof, and translation if needed.", "出生证明、结婚证、公证书等；如原件非英法文，需翻译。", true, true, true, false, 3650, 23, relatives),
    doc("doc-custodian-info-checklist", "custodian_info_checklist", "Custodian Information Form and Checklist", "监护人信息收集表和材料清单", "Required if there is a custodian other than the parents.", "如有除父母以外的监护人，必须完成。", true, false, true, false, 365, 24, minor),
    doc("doc-imm-5646", "imm_5646_custodian_form", "Custodian Form IMM 5646", "监护人表 IMM 5646", "Two notarized copies may be required.", "通常需要两份公证。", true, false, true, false, 365, 25, minor),
    doc("doc-custodian-status-proof", "custodian_status_proof", "Custodian Status Proof", "监护人身份证明", "Provide PR card or Canadian passport for the custodian.", "提供监护人的 PR 卡或加拿大护照。", true, true, true, false, 365, 26, minor),
    doc("doc-custodian-local-id", "caq_5_1_custodian_local_id", "Custodian Local Identity Document", "监护人本地身份证件", "Provide the custodian's local identity document.", "提供监护人的本地身份证件。", true, true, true, false, 365, 26.1, { ...minor, reference_code: "5.1" }),
    doc("doc-custodian-police", "caq_5_3_custodian_police", "Custodian Police Certificate", "监护人无犯罪证明", "Provide the custodian's police certificate.", "提供监护人的无犯罪证明。", true, true, true, false, 90, 26.2, { ...minor, reference_code: "5.3" }),
    doc("doc-custodian-other-adult-police", "caq_5_4_other_adult_police", "Police Certificate for Other Adults in the Home", "监护人住所其他成年人的无犯罪证明", "Provide police certificates for other adults living in the custodian's home when requested.", "如清单要求，提供与监护人同住的其他成年人的无犯罪证明。", true, true, true, false, 90, 26.3, { ...minor, reference_code: "5.4" }),
    doc("doc-custodian-criminal-record", "caq_5_5_custodian_criminal_record", "Custodian Criminal Record Information", "监护人刑事记录材料", "Provide the criminal record information required by the consultant.", "提供顾问要求的监护人刑事记录材料。", true, true, true, false, 90, 26.4, { ...minor, reference_code: "5.5" }),
    doc("doc-father-passport", "father_passport", "Father Passport", "父亲护照", "Passport information page. If no passport, a notarized signature document may be required.", "护照首页；若无护照，可能需要签字公证。", true, true, true, false, 3650, 27, minor),
    doc("doc-mother-passport", "mother_passport", "Mother Passport", "母亲护照", "Passport information page. If no passport, a notarized signature document may be required.", "护照首页；若无护照，可能需要签字公证。", true, true, true, false, 3650, 28, minor),
    doc("doc-father-canada-status", "caq_7_3_father_canada_status", "Father Canadian Status Proof", "父亲加拿大身份证明", "Provide the father's valid Canadian status document.", "提供父亲有效的加拿大身份证明。", true, true, true, false, 365, 28.1, { ...minor, reference_code: "7.3" }),
    doc("doc-mother-canada-status", "caq_7_4_mother_canada_status", "Mother Canadian Status Proof", "母亲加拿大身份证明", "Provide the mother's valid Canadian status document.", "提供母亲有效的加拿大身份证明。", true, true, true, false, 365, 28.2, { ...minor, reference_code: "7.4" }),
    doc("doc-parents-passport-page", "parents_passport_page", "Parents Passport Page", "父母护照首页", "Upload parents' passport information pages.", "上传父母护照首页。", true, true, true, false, 3650, 29, minor),
    doc("doc-parents-canada-status", "parents_canada_status", "Parents Canadian Status Proof", "父母在加拿大的身份文件", "PR, study permit, work permit, Canadian passport, or other status document.", "PR、学签、工签、加拿大护照或其他身份文件。", true, true, true, false, 365, 30, minor),
    doc("doc-birth-certificate-translation", "birth_certificate_translation", "Birth Certificate and Canadian Translation", "出生纸+加拿大本地翻译", "Canadian certified translation may be required by IRCC.", "按移民局要求可能需要加拿大本地认证翻译。", true, true, true, false, 3650, 31, minor),
    doc("doc-household-register-translation", "household_register_translation", "Household Register / Former Name Translation", "户籍证明或曾用名翻译", "Provide when former name or household record is relevant. Canadian certified translation may be required.", "如有曾用名或户籍证明相关情况需提供；可能需要加拿大本地认证翻译。", true, true, true, false, 3650, 32, minor),
    doc("doc-non-accompanying-parent-proof", "caq_c5_non_accompanying_parent", "Non-accompanying Parent Consent / Proof", "未陪同家长同意书或证明", "The company prepares the required consent or explanation based on the family's situation.", "公司根据家庭情况准备所需同意书或说明。", true, false, false, true, 365, 32.1, { ...company, reference_code: "C5" }),
    doc("doc-medical-receipt", "medical_receipt", "Medical Exam Receipt", "体检回执单", "Provide if an immigration medical exam was completed in the past 12 months.", "如过去 12 个月内做过移民体检，请提供。", false, true, true, false, 365, 33, optional),
    doc("doc-csq", "csq", "CSQ", "CSQ", "Provide if the applicant has a CSQ submitted for PR, even if expired.", "如已有递交 PR 的 CSQ，即使过期也需要提供。", false, true, true, false, 3650, 34, optional),
    doc("doc-aor-letter", "aor_letter", "AOR Letter", "AOR Letter", "Provide if a family sponsorship PR application has been submitted and AOR received.", "如已递交团聚类 PR 且收到 AOR，需要提供。", false, true, true, false, 3650, 35, optional),
    doc("doc-family-member-passport", "family_member_passport", "Family Member Passport", "家庭成员护照", "For each accompanying family member, upload passport information page and stamp pages if requested.", "每位随行家庭成员提供护照首页；如要求，包含签证盖章页。", true, true, true, false, 3650, 36, family),
    doc("doc-family-member-info-form", "family_member_info_form", "Family Member Information Form", "家庭成员信息收集表", "Each accompanying family member completes the required information form.", "每位随行家庭成员完成所需信息表。", true, false, true, false, 365, 37, family),
    doc("doc-family-member-photo", "family_member_photo", "Family Member Photo", "家庭成员照片", "Each accompanying family member provides a digital photo.", "每位随行家庭成员提供电子照片。", true, false, true, false, 180, 38, family),
    doc("doc-family-member-status-proof", "family_member_status_proof", "Family Member Current Status Proof", "家庭成员现有身份证明", "Study permit, visitor record, or work permit for each accompanying family member.", "每位随行家庭成员提供学签、VR 或工签等现有身份证明。", true, true, true, false, 365, 39, family),
    ...studyPermitAdditionalDocumentCatalog()
  ];
}

function onlineFormDocumentIds() {
  return new Set([
    "doc-caq-info-form",
    "doc-study-permit-renewal-info-form",
    "doc-entry-visa-application-form",
    "doc-family-member-info-form"
  ]);
}

function businessCaseTypeCatalog(sections = informationSectionCatalog(field)) {
  return caseTypeCatalog(sections);
}

function snapshot(id, customerId, sectionId, caseId, version, values) {
  return { id, customer_id: customerId, section_id: sectionId, source_case_id: caseId, version, values_json: values, is_active: true, confirmed_valid_at: new Date().toISOString(), created_at: new Date().toISOString(), created_by_client: true };
}

function req(id, caseId, docId, source, status, required, revisionNote, sort) {
  return { id, case_id: caseId, document_template_id: docId, source, status, is_required: required, disabled_reason: "", revision_note: revisionNote || "", consultant_note: "", final_file_version_id: null, due_date: "", sort_order: sort, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
}

function fileVersion(id, customerId, caseId, requirementId, docId, version, original, normalized, reviewStatus) {
  return { id, customer_id: customerId, case_id: caseId, requirement_id: requirementId, document_template_id: docId, version, original_filename: original, normalized_filename: normalized, mime_type: "application/octet-stream", file_size_bytes: 120000, storage_provider: "local", storage_path: `/mock/${normalized}`, google_drive_file_id: "", google_drive_folder_id: "", uploaded_by_type: "client", uploaded_by_user_id: null, uploaded_at: new Date().toISOString(), review_status: reviewStatus, review_note: "", approved_by: reviewStatus === "Approved" ? "u-consultant" : null, approved_at: reviewStatus === "Approved" ? new Date().toISOString() : null, expires_at: "" };
}

function rule(id, en, zh, trigger, offset, audience, msgEn, msgZh) {
  return { id, code: id, title_en: en, title_zh: zh, trigger_type: trigger, offset_days: offset, audience, channel: "in_app", condition_json: {}, message_en: msgEn, message_zh: msgZh, is_active: true };
}

function event(id, caseId, type, en, zh, bodyEn, bodyZh, visible) {
  return { id, case_id: caseId, event_type: type, title_en: en, title_zh: zh, body_en: bodyEn, body_zh: bodyZh, visible_to_client: visible, created_by: "u-consultant", created_at: new Date().toISOString() };
}

function uid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function loadDb() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) {
    try {
      return JSON.parse(raw);
    } catch {
      localStorage.removeItem(STORAGE_KEY);
    }
  }
  const seeded = seedDb();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
  return seeded;
}

function cacheDb() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
}

const workspaceCollections = [
  "customers", "caseTypes", "sections", "documentTemplates", "guides", "samples", "contentAssets", "caqQuestions",
  "decisionRuleSets", "decisionQuestions", "cases",
  "caseInformationStatuses", "informationSnapshots", "documentRequirements", "fileVersions",
  "reminderRules", "reminders", "timelineEvents", "auditLogs"
];

function cloneWorkspaceData(value) {
  return JSON.parse(JSON.stringify(value || {}));
}

function buildWorkspacePatch(baseValue, nextValue) {
  const base = baseValue || {};
  const next = nextValue || {};
  const patch = { collections: {}, additional: {} };
  for (const key of workspaceCollections) {
    const baseRows = Array.isArray(base[key]) ? base[key] : [];
    const nextRows = Array.isArray(next[key]) ? next[key] : [];
    const baseById = new Map(baseRows.map((item) => [String(item.id), item]));
    const nextById = new Map(nextRows.map((item) => [String(item.id), item]));
    const upsert = nextRows.filter((item) => !baseById.has(String(item.id)) || JSON.stringify(baseById.get(String(item.id))) !== JSON.stringify(item));
    const removed = baseRows.filter((item) => !nextById.has(String(item.id))).map((item) => String(item.id));
    if (upsert.length || removed.length) patch.collections[key] = { upsert: cloneWorkspaceData(upsert), delete: removed };
  }
  const additionalKeys = new Set([...Object.keys(base), ...Object.keys(next)].filter((key) => key.startsWith("additional_")));
  for (const key of additionalKeys) {
    if (JSON.stringify(base[key] || []) !== JSON.stringify(next[key] || [])) patch.additional[key] = cloneWorkspaceData(next[key] || []);
  }
  if (JSON.stringify(base.settings || {}) !== JSON.stringify(next.settings || {})) patch.settings = cloneWorkspaceData(next.settings || {});
  if (JSON.stringify(base.migrations || []) !== JSON.stringify(next.migrations || [])) patch.migrations = cloneWorkspaceData(next.migrations || []);
  return patch;
}

function workspacePatchIsEmpty(patch) {
  return !Object.keys(patch.collections || {}).length && !Object.keys(patch.additional || {}).length && !("settings" in patch) && !("migrations" in patch);
}

function applyWorkspacePatch(baseValue, patch) {
  const target = cloneWorkspaceData(baseValue);
  for (const [key, change] of Object.entries(patch.collections || {})) {
    const removed = new Set(change.delete || []);
    const byId = new Map((target[key] || []).filter((item) => !removed.has(String(item.id))).map((item) => [String(item.id), item]));
    for (const item of change.upsert || []) byId.set(String(item.id), cloneWorkspaceData(item));
    target[key] = [...byId.values()];
  }
  for (const [key, rows] of Object.entries(patch.additional || {})) target[key] = cloneWorkspaceData(rows);
  if ("settings" in patch) target.settings = cloneWorkspaceData(patch.settings);
  if ("migrations" in patch) target.migrations = cloneWorkspaceData(patch.migrations);
  return target;
}

function saveDb() {
  cacheDb();
  if (!workspaceSync.loaded || !["staff", "portal"].includes(workspaceSync.source)) return;
  workspaceSync.changeVersion += 1;
  workspaceSync.status = "pending";
  window.clearTimeout(workspaceSync.saveTimer);
  workspaceSync.saveTimer = window.setTimeout(queueWorkspaceSave, 250);
}

function queueWorkspaceSave() {
  const queuedSource = workspaceSync.source;
  const queuedToken = workspaceSync.token;
  const queuedStaffUserId = workspaceSync.staffUserId;
  workspaceSync.saveChain = workspaceSync.saveChain.then(async () => {
    if (!workspaceSync.loaded || workspaceSync.source !== queuedSource || workspaceSync.token !== queuedToken || workspaceSync.staffUserId !== queuedStaffUserId) return;
    const sentVersion = workspaceSync.changeVersion;
    const snapshot = cloneWorkspaceData(db);
    const path = queuedSource === "portal" ? `/api/portal/${encodeURIComponent(queuedToken)}/state` : "/api/workspace";
    const useIncrementalPatch = queuedSource === "staff" && ["admin", "manager"].includes(auth.user?.role);
    const patch = useIncrementalPatch ? buildWorkspacePatch(workspaceSync.baseData, snapshot) : null;
    if (useIncrementalPatch && workspacePatchIsEmpty(patch)) {
      workspaceSync.status = "saved";
      return;
    }
    workspaceSync.status = "saving";
    try {
      const payload = await apiRequest(path, {
        method: useIncrementalPatch ? "PATCH" : "PUT",
        body: JSON.stringify(useIncrementalPatch ? { patch } : { data: snapshot, revision: workspaceSync.revision })
      });
      const serverData = payload.data || snapshot;
      const subsequentPatch = buildWorkspacePatch(snapshot, db);
      workspaceSync.baseData = cloneWorkspaceData(serverData);
      db = migrateDb(workspacePatchIsEmpty(subsequentPatch) ? cloneWorkspaceData(serverData) : applyWorkspacePatch(serverData, subsequentPatch));
      reconcileWorkspaceState();
      cacheDb();
      workspaceSync.revision = Number(payload.revision || workspaceSync.revision);
      workspaceSync.status = workspaceSync.changeVersion === sentVersion ? "saved" : "pending";
    } catch (error) {
      workspaceSync.status = "error";
      workspaceSync.errorMessage = error.code === "WORKSPACE_CONFLICT"
        ? "其他用户已先保存该工作区，请刷新页面后再继续修改。"
        : apiErrorLabel(error.message);
      notify(workspaceSync.errorMessage, "danger");
    }
  });
}

async function flushWorkspaceSave() {
  if (!workspaceSync.loaded || !["staff", "portal"].includes(workspaceSync.source)) return;
  window.clearTimeout(workspaceSync.saveTimer);
  queueWorkspaceSave();
  await workspaceSync.saveChain;
}

function reconcileWorkspaceState() {
  if (!db.caseTypes.some((item) => item.id === state.createCaseTypeId)) state.createCaseTypeId = db.caseTypes[0]?.id || "";
  if (!db.caseTypes.some((item) => item.id === state.selectedRuleCaseTypeId)) state.selectedRuleCaseTypeId = db.caseTypes[0]?.id || "";
  const ruleType = byId("caseTypes", state.selectedRuleCaseTypeId);
  const availableRuleSets = db.decisionRuleSets.filter((item) => item.case_type_code === ruleType?.code);
  if (!availableRuleSets.some((item) => item.id === state.selectedRuleSetId)) {
    state.selectedRuleSetId = ruleType?.current_rule_set_id || availableRuleSets[0]?.id || "";
  }
  const availableQuestions = db.decisionQuestions.filter((item) => item.rule_set_id === state.selectedRuleSetId);
  if (!availableQuestions.some((item) => item.id === state.selectedDecisionQuestionId)) {
    state.selectedDecisionQuestionId = availableQuestions.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))[0]?.id || "";
  }
  if (!db.documentTemplates.some((item) => item.id === state.guideDocId)) state.guideDocId = db.documentTemplates[0]?.id || "";
  if (!db.customers.some((item) => item.id === state.createCaseCustomerId)) state.createCaseCustomerId = db.customers[0]?.id || "";
  const groups = groupedInformationSections();
  if (!groups.some((item) => item.code === state.sectionCategoryCode)) state.sectionCategoryCode = groups[0]?.code || "";
  const categorySections = groups.find((item) => item.code === state.sectionCategoryCode)?.sections || [];
  if (!categorySections.some((item) => item.id === state.selectedSectionId)) state.selectedSectionId = categorySections[0]?.id || "";
}

function applyWorkspace(payload, source, token = "") {
  const incoming = JSON.stringify(payload.data || {});
  workspaceSync.baseData = cloneWorkspaceData(payload.data || {});
  db = migrateDb(payload.data || seedDb());
  workspaceSync.loaded = true;
  workspaceSync.source = source;
  workspaceSync.token = token;
  workspaceSync.staffUserId = source === "staff" ? auth.user?.id || "" : "";
  workspaceSync.revision = Number(payload.revision || 0);
  workspaceSync.changeVersion = 0;
  workspaceSync.status = "saved";
  workspaceSync.errorKey = "";
  workspaceSync.errorMessage = "";
  reconcileWorkspaceState();
  cacheDb();
  if (JSON.stringify(db) !== incoming) saveDb();
}

function resetWorkspaceConnection() {
  window.clearTimeout(workspaceSync.saveTimer);
  workspaceSync = {
    loaded: false,
    source: "cache",
    token: "",
    staffUserId: "",
    revision: 0,
    baseData: null,
    loadingKey: "",
    errorKey: "",
    errorMessage: "",
    saveTimer: null,
    saveChain: Promise.resolve(),
    changeVersion: 0,
    status: "idle"
  };
}

async function loadStaffWorkspace() {
  try {
    const payload = await apiRequest("/api/workspace");
    applyWorkspace(payload, "staff");
  } catch (error) {
    if (error.code !== "WORKSPACE_NOT_INITIALIZED" || currentUser().role !== "admin") throw error;
    const payload = await apiRequest("/api/workspace/bootstrap", {
      method: "POST",
      body: JSON.stringify({ data: db })
    });
    applyWorkspace(payload, "staff");
  }
}

async function loadPortalWorkspace(token) {
  const payload = await apiRequest(`/api/portal/${encodeURIComponent(token)}/state`);
  applyWorkspace(payload, "portal", token);
}

function L(key) {
  return ui[state.lang][key] || ui.en[key] || key;
}

function P(en, zh) {
  return state.lang === "zh" ? zh : en;
}

function statusLabel(status) {
  return {
    Created: "已创建",
    "Waiting for Client Information": "等待客户填写",
    "Waiting for Documents": "等待客户材料",
    "Client Submitted": "客户已提交",
    "Consultant Reviewing": "顾问审核中",
    "Need Revision": "需要修改",
    "Ready for Submission": "资料收集完成",
    Submitted: "已提交",
    Completed: "已完成",
    "Not Completed": "未完成",
    Uploaded: "已上传",
    Approved: "已通过",
    Expired: "已过期",
    Disabled: "不需要",
    "Company Preparing": "公司准备中",
    open: "待处理",
    pending: "待确认",
    accepted: "已沿用",
    replaced: "已更新",
    Active: "启用",
    Inactive: "停用"
  }[status] || status;
}

function storageProviderLabel(provider) {
  return {
    server: "系统服务器",
    local: "本地存储",
    google_drive: "Google Drive"
  }[provider] || provider || "-";
}

function auditActionLabel(action) {
  return {
    create: "新增",
    update: "更新",
    delete: "删除",
    reorder: "调整顺序",
    import: "导入备份",
    contact: "客户跟进",
    review: "材料审核"
  }[action] || action;
}

function auditSummaryLabel(summary) {
  const text = String(summary || "");
  const caseUpdate = text.match(/^Updated (CASE-[^\s]+)(?: from (.+) to (.+))?$/i);
  if (caseUpdate) {
    return `更新案件：${caseUpdate[1]}${caseUpdate[2] && caseUpdate[3] ? `，状态由“${statusLabel(caseUpdate[2])}”改为“${statusLabel(caseUpdate[3])}”` : ""}`;
  }
  const review = text.match(/^(Approved|Need Revision): (.+) for (CASE-.+)$/i);
  if (review) return `${statusLabel(review[1])}：${review[2]}（${review[3]}）`;
  const rules = [
    [/^Created client (.+)$/i, "创建客户：$1"],
    [/^Updated client (.+)$/i, "更新客户：$1"],
    [/^Updated document requirements for (.+)$/i, "更新案件材料要求：$1"],
    [/^Added (.+) to (CASE-.+)$/i, "为 $2 添加材料：$1"],
    [/^Created (CASE-.+) for (.+)$/i, "为 $2 创建案件：$1"],
    [/^Deleted information section (.+)$/i, "删除信息部分：$1"],
    [/^Deleted field (.+)$/i, "删除问题：$1"],
    [/^Deleted document template (.+)$/i, "删除材料：$1"],
    [/^Updated organization profile$/i, "更新机构资料"],
    [/^Imported backup (.+)$/i, "导入备份：$1"],
    [/^Recorded client follow-up for (.+)$/i, "记录客户跟进：$1"],
    [/^Deleted guide (.+)$/i, "删除指南：$1"],
    [/^Deleted sample (.+)$/i, "删除样本：$1"]
  ];
  return rules.reduce((value, [pattern, replacement]) => pattern.test(value) ? value.replace(pattern, replacement) : value, text);
}

function apiErrorLabel(message) {
  return {
    "Please sign in to continue.": "请先登录后继续。",
    "You do not have permission to perform this action.": "您的账户没有执行此操作的权限。",
    "You must change your temporary password before continuing.": "请先修改临时密码。",
    "The shared workspace has not been initialized.": "共享工作区尚未初始化。",
    "The workspace changed while saving. Please refresh and try again.": "保存期间工作区已被其他人修改，请刷新后重试。",
    "Another staff member saved changes first. Refresh before continuing.": "其他员工已先保存修改，请刷新后继续。",
    "The workspace changed repeatedly while saving. Please try again.": "工作区保存时发生冲突，请重试。",
    "Too many unsuccessful attempts. Please try again in 15 minutes.": "登录失败次数过多，请 15 分钟后重试。",
    "Email or password is incorrect.": "邮箱或密码不正确。",
    "Current password is incorrect.": "当前密码不正确。",
    "New passwords do not match.": "两次输入的新密码不一致。",
    "Choose a password different from the current password.": "新密码不能与当前密码相同。",
    "Enter a valid name, email, and role.": "请输入有效的姓名、邮箱和角色。",
    "An account already uses this email address.": "该邮箱已被其他账户使用。",
    "Staff account not found.": "找不到该员工账户。",
    "You cannot deactivate or remove the Admin role from your own account.": "不能停用自己的账户或移除自己的管理员角色。",
    "At least one active Admin account is required.": "系统必须至少保留一个启用的管理员账户。",
    "The request could not be completed.": "操作未能完成，请重试。"
  }[message] || message;
}

function tx(item, key = "title") {
  return item?.[`${key}_${state.lang}`] || item?.[`${key}_en`] || "";
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char]);
}

function safeUrl(value) {
  try {
    const parsed = new URL(String(value || ""), location.origin);
    return ["http:", "https:"].includes(parsed.protocol) ? parsed.href : "";
  } catch {
    return "";
  }
}

function renderFileLink(file, portalToken = "") {
  if (!file) return "";
  const name = esc(file.normalized_filename || file.original_filename || "Download file");
  if (file.storage_provider !== "server") return `<span class="file-name">${name}</span>`;
  const path = portalToken
    ? `/api/portal/${encodeURIComponent(portalToken)}/files/${encodeURIComponent(file.id)}`
    : `/api/files/${encodeURIComponent(file.id)}`;
  return `<a class="file-name" href="${path}">${name}</a>`;
}

function escapeRegex(value) {
  return String(value ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function pill(status) {
  return `<span class="pill ${statusTone[status] || "blue"}">${esc(statusLabel(status))}</span>`;
}

function byId(collection, id) {
  return db[collection].find((item) => item.id === id);
}

function currentUser() {
  return auth.user || { id: "client", name: "Client", role: "client" };
}

function visibleCases() {
  if (currentUser().role === "consultant") return db.cases.filter((item) => item.assigned_consultant_id === currentUser().id);
  return db.cases;
}

function visibleCustomers() {
  const customerIds = new Set(visibleCases().map((item) => item.customer_id));
  return db.customers.filter((item) => currentUser().role !== "consultant" || customerIds.has(item.id) || item.created_by === currentUser().id);
}

function canViewCase(caseItem) {
  return Boolean(caseItem) && (currentUser().role !== "consultant" || caseItem.assigned_consultant_id === currentUser().id);
}

function canViewCustomer(customerId) {
  return currentUser().role !== "consultant" || visibleCases().some((item) => item.customer_id === customerId);
}

function canManageContent() {
  return ["admin", "manager"].includes(currentUser().role);
}

function canManageSystem() {
  return currentUser().role === "admin";
}

function activeConsultants() {
  return db.users.filter((user) => user.role === "consultant" && user.is_active !== false);
}

function assignmentConsultants(selectedId = "") {
  return db.users.filter((user) => user.role === "consultant" && (user.is_active !== false || user.id === selectedId));
}

function caseCompletion(caseItem) {
  const infoRows = db.caseInformationStatuses.filter((item) => item.case_id === caseItem.id);
  const docRows = db.documentRequirements.filter((item) => item.case_id === caseItem.id && item.status !== "Disabled");
  const completedInfo = infoRows.filter((item) => item.status === "Completed").length;
  const completedDocs = docRows.filter((item) => ["Uploaded", "Approved", "Company Preparing"].includes(item.status)).length;
  const total = infoRows.length + docRows.length;
  const completed = completedInfo + completedDocs;
  return {
    infoOpen: infoRows.length - completedInfo,
    docOpen: docRows.length - completedDocs,
    total,
    completed,
    percent: total ? Math.round((completed / total) * 100) : 100
  };
}

function informationRowsForCase(caseItemOrId) {
  const caseItem = typeof caseItemOrId === "string" ? byId("cases", caseItemOrId) : caseItemOrId;
  if (!caseItem) return [];
  const type = byId("caseTypes", caseItem.case_type_id);
  const order = new Map((type?.section_ids || []).map((sectionId, index) => [sectionId, index]));
  return db.caseInformationStatuses
    .filter((item) => item.case_id === caseItem.id)
    .sort((a, b) => {
      const left = order.has(a.section_id) ? order.get(a.section_id) : 1000 + Number(byId("sections", a.section_id)?.sort_order || 0);
      const right = order.has(b.section_id) ? order.get(b.section_id) : 1000 + Number(byId("sections", b.section_id)?.sort_order || 0);
      return left - right;
    });
}

function consultantInformationPrefill(caseItem) {
  const answers = caseItem?.intake_answers || {};
  return {
    caq_applied_before: answers.first_caq_application
      ? (answers.first_caq_application === "Yes" ? "No" : "Yes")
      : "",
    caq_changed_program_school: answers.changed_program_or_school || "",
    applicant_18_or_older: answers.under_17
      ? (answers.under_17 === "Yes" ? "No" : "Yes")
      : "",
    parent_outside_quebec: answers.one_parent_only || "",
    has_accompanying_family_canada: answers.has_direct_relatives_canada || "",
    caq_tuition_cost: answers.first_year_tuition || "",
    caq_funds_owner: {
      Self: "Myself",
      Father: "Father",
      Mother: "Mother",
      Other: "Other"
    }[answers.funds_owner] || ""
  };
}

function informationFieldsForCase(caseItem, sectionItem) {
  const selectedKeys = Array.isArray(caseItem?.information_field_keys)
    ? new Set(caseItem.information_field_keys)
    : null;
  return (sectionItem?.fields || [])
    .filter((fieldItem) => fieldItem.is_active !== false)
    .filter((fieldItem) => !selectedKeys || selectedKeys.has(fieldItem.field_key))
    .filter((fieldItem) => !CONSULTANT_PREFILL_FIELD_KEYS.has(fieldItem.field_key))
    .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
}

function recordAudit(action, entityType, entityId, summary) {
  db.auditLogs = db.auditLogs || [];
  db.auditLogs.unshift({
    id: uid(),
    action,
    entity_type: entityType,
    entity_id: entityId,
    summary,
    user_id: currentUser()?.id || "system",
    created_at: new Date().toISOString()
  });
  db.auditLogs = db.auditLogs.slice(0, 200);
}

function notify(message, tone = "ok") {
  document.querySelector(".toast")?.remove();
  const toast = document.createElement("div");
  toast.className = `toast ${tone}`;
  toast.setAttribute("role", "status");
  toast.textContent = message;
  document.body.appendChild(toast);
  window.setTimeout(() => toast.remove(), 3200);
}

async function apiRequest(path, options = {}) {
  const response = await fetch(path, {
    credentials: "same-origin",
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {})
    }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(apiErrorLabel(payload.error || "The request could not be completed."));
    error.status = response.status;
    error.code = payload.code;
    throw error;
  }
  return payload;
}

function syncStaffUsers(users) {
  const incomingIds = new Set(users.map((user) => user.id));
  db.users = [
    ...db.users.filter((user) => !incomingIds.has(user.id)),
    ...users.map((user) => ({ ...user }))
  ];
  cacheDb();
}

async function loadStaffDirectory() {
  if (!auth.user || auth.user.must_change_password) return;
  const payload = await apiRequest("/api/staff-users");
  auth.staffUsers = payload.users || [];
  auth.audit = payload.audit || [];
  syncStaffUsers(auth.staffUsers);
}

async function refreshAuth() {
  try {
    const payload = await apiRequest("/api/auth/session");
    auth.user = payload.user || null;
    if (auth.user && !auth.user.must_change_password) await loadStaffDirectory();
  } catch {
    auth.user = null;
  } finally {
    auth.loaded = true;
  }
}

function roleLabel(role) {
  return ({ admin: "管理员", manager: "经理", consultant: "顾问" })[role] || role;
}

function route() {
  const hash = window.location.hash || "#/clients";
  const parts = hash.slice(2).split("/").filter(Boolean);
  return { name: parts[0] || "clients", id: parts[1], tab: parts[2] || "" };
}

function render() {
  const r = route();
  state.lang = "zh";
  document.documentElement.lang = "zh-CN";
  if (r.name === "portal") {
    const workspaceKey = `portal:${r.id}`;
    if (!workspaceSync.loaded || workspaceSync.source !== "portal" || workspaceSync.token !== r.id) {
      renderWorkspaceGate(workspaceKey, () => loadPortalWorkspace(r.id), "正在打开安全的客户入口...");
      return;
    }
    state.lang = "zh";
    document.getElementById("app").innerHTML = renderPortal(r.id, r.tab || "welcome");
    bindPortalForms();
    return;
  }
  if (!auth.loaded) {
    document.getElementById("app").innerHTML = renderAuthLoading();
    return;
  }
  if (!auth.user) {
    document.getElementById("app").innerHTML = renderLogin();
    bindAuthForms();
    return;
  }
  if (auth.user.must_change_password) {
    document.getElementById("app").innerHTML = renderPasswordChange(true);
    bindAuthForms();
    return;
  }
  const workspaceKey = `staff:${auth.user.id}`;
  if (!workspaceSync.loaded || workspaceSync.source !== "staff" || workspaceSync.staffUserId !== auth.user.id) {
      renderWorkspaceGate(workspaceKey, loadStaffWorkspace, "正在加载共享顾问工作区...");
    return;
  }
  if (["content", "sections", "documents", "guides"].includes(r.name) && !canManageContent()) {
    document.getElementById("app").innerHTML = renderShell("没有访问权限", renderAccessDenied());
    bindBackofficeForms();
    return;
  }
  if (r.name === "settings" && !canManageSystem()) {
    document.getElementById("app").innerHTML = renderShell("没有访问权限", renderAccessDenied());
    bindBackofficeForms();
    return;
  }
  if (r.name === "staff" && !canManageSystem()) {
    document.getElementById("app").innerHTML = renderShell("没有访问权限", renderAccessDenied());
    bindBackofficeForms();
    return;
  }
  const pages = {
    clients: ["客户列表", renderClients],
    client: ["客户详情", () => renderClientDetail(r.id)],
    "create-case": ["创建案件", () => renderCreateCase(r.id)],
    case: ["案件详情", () => renderCaseDetail(r.id)],
    content: ["内容管理", renderContentManagement],
    sections: ["内容管理", renderContentManagement],
    documents: ["内容管理", renderContentManagement],
    guides: ["内容管理", renderContentManagement],
    reviews: ["上传审核", renderReviews],
    followups: ["客户跟进", renderFollowUps],
    account: ["我的账户", renderMyAccount],
    staff: ["员工账户", renderStaffAccounts],
    settings: ["系统与备份", renderSettings]
  };
  const [title, view] = pages[r.name] || pages.clients;
  document.getElementById("app").innerHTML = renderShell(title, view());
  bindBackofficeForms();
}

function renderWorkspaceGate(key, loader, message) {
  const app = document.getElementById("app");
  if (workspaceSync.errorKey === key) {
    app.innerHTML = `<div class="auth-page"><div class="auth-panel auth-loading"><div class="auth-mark">IC</div><h1>无法加载工作区</h1><p>${esc(apiErrorLabel(workspaceSync.errorMessage) || "请重试。")}</p><button class="primary" data-action="retry-workspace">重试</button></div></div>`;
    app.querySelector("[data-action='retry-workspace']")?.addEventListener("click", () => {
      workspaceSync.errorKey = "";
      workspaceSync.errorMessage = "";
      render();
    });
    return;
  }
  app.innerHTML = `<div class="auth-page"><div class="auth-panel auth-loading"><div class="auth-mark">IC</div><h1>信息收集与案件管理系统</h1><p>${esc(message)}</p></div></div>`;
  if (workspaceSync.loadingKey === key) return;
  workspaceSync.loadingKey = key;
  loader().then(() => {
    workspaceSync.loadingKey = "";
    render();
  }).catch((error) => {
    workspaceSync.loadingKey = "";
    workspaceSync.errorKey = key;
    workspaceSync.errorMessage = apiErrorLabel(error.message || "工作区无法加载。");
    render();
  });
}

function renderAuthLoading() {
  return `<div class="auth-page"><div class="auth-panel auth-loading"><div class="auth-mark">IC</div><h1>信息收集与案件管理系统</h1><p>正在检查员工登录状态...</p></div></div>`;
}

function renderLogin() {
  return `<div class="auth-page">
    <main class="auth-panel">
      <div class="auth-brand"><div class="auth-mark">IC</div><div><strong>信息收集与案件管理系统</strong><span>安全的员工工作台</span></div></div>
      <div class="auth-heading"><h1>员工登录</h1><p>请使用您的公司个人账户。客户入口链接不在此处登录。</p></div>
      <form id="staff-login" class="auth-form">
        <label>邮箱地址<input name="email" type="email" autocomplete="username" required autofocus></label>
        <label>密码<input name="password" type="password" autocomplete="current-password" required></label>
        <div class="auth-error" role="alert" hidden></div>
        <button class="primary auth-submit">登录</button>
      </form>
      <p class="auth-security">账户按角色授权，登录会话将在 8 小时后过期。</p>
    </main>
  </div>`;
}

function passwordFields() {
  return `
    <label>当前密码<input name="current_password" type="password" autocomplete="current-password" required></label>
    <label>新密码<input name="new_password" type="password" autocomplete="new-password" minlength="10" required></label>
    <label>确认新密码<input name="confirm_password" type="password" autocomplete="new-password" minlength="10" required></label>
    <p class="password-hint">密码至少 10 位，并包含大小写字母、数字和特殊字符。</p>
    <div class="auth-error" role="alert" hidden></div>`;
}

function renderPasswordChange(required = false) {
  return `<div class="auth-page">
    <main class="auth-panel">
      <div class="auth-brand"><div class="auth-mark">IC</div><div><strong>信息收集与案件管理系统</strong><span>${esc(auth.user?.email || "员工账户")}</span></div></div>
      <div class="auth-heading"><h1>${required ? "设置个人密码" : "修改密码"}</h1><p>${required ? "首次登录必须更换临时密码，之后才能查看客户案件。" : "修改密码后，其他已登录会话将自动退出。"}</p></div>
      <form id="change-password" class="auth-form" data-required="${required ? "true" : "false"}">
        ${passwordFields()}
        <button class="primary auth-submit">保存新密码</button>
        ${required ? `<button type="button" data-action="logout">使用其他账户登录</button>` : ""}
      </form>
    </main>
  </div>`;
}

function renderMyAccount() {
  return `<div class="grid two account-grid">
    <div class="panel">
      <div class="section-title"><div><h2>账户信息</h2><p class="muted">您的系统权限绑定到当前个人账户。</p></div>${pill(roleLabel(currentUser().role))}</div>
      <dl class="account-details">
        <div><dt>姓名</dt><dd>${esc(currentUser().name)}</dd></div>
        <div><dt>邮箱</dt><dd>${esc(currentUser().email)}</dd></div>
        <div><dt>角色</dt><dd>${esc(roleLabel(currentUser().role))}</dd></div>
        <div><dt>最近登录</dt><dd>${currentUser().last_login_at ? new Date(currentUser().last_login_at).toLocaleString("zh-CN") : "首次登录"}</dd></div>
      </dl>
    </div>
    <div class="panel">
      <div class="section-title"><div><h2>修改密码</h2><p class="muted">请使用仅由您本人掌握的密码。</p></div></div>
      <form id="change-password" class="form-grid single-column">
        ${passwordFields()}
        <div><button class="primary">更新密码</button></div>
      </form>
    </div>
  </div>`;
}

function renderStaffAccounts() {
  const users = [...auth.staffUsers].sort((a, b) => Number(b.is_active) - Number(a.is_active) || a.name.localeCompare(b.name));
  const activeCount = users.filter((user) => user.is_active).length;
  const consultantCount = users.filter((user) => user.is_active && user.role === "consultant").length;
  return `
    <div class="summary-strip staff-summary">
      <div><span>启用员工</span><strong>${activeCount}</strong></div>
      <div><span>顾问</span><strong>${consultantCount}</strong></div>
      <div><span>经理</span><strong>${users.filter((user) => user.is_active && user.role === "manager").length}</strong></div>
      <div><span>管理员</span><strong>${users.filter((user) => user.is_active && user.role === "admin").length}</strong></div>
    </div>
    <div class="grid staff-layout">
      <div class="panel staff-create-panel">
        <div class="section-title"><div><h2>新增员工账户</h2><p class="muted">员工首次登录时必须更换临时密码。</p></div></div>
        <form id="add-staff-account" class="form-grid single-column">
          <label>姓名<input name="name" required></label>
          <label>公司邮箱<input name="email" type="email" autocomplete="off" required></label>
          <label>角色<select name="role"><option value="consultant">顾问</option><option value="manager">经理</option><option value="admin">管理员</option></select></label>
          <label>临时密码<input name="temporary_password" type="password" minlength="10" autocomplete="new-password" required></label>
          <p class="password-hint">至少 10 位，并包含大小写字母、数字和特殊字符。</p>
          <div class="auth-error" role="alert" hidden></div>
          <button class="primary">创建账户</button>
        </form>
      </div>
      <div class="panel">
        <div class="section-title"><div><h2>员工账户列表</h2><p class="muted">请停用离职员工账户，不要删除，以保留案件分配和审计记录。</p></div></div>
        <div class="staff-account-list">
          ${users.map((user) => `<form class="staff-account-card edit-staff-account" data-id="${esc(user.id)}">
            <div class="staff-account-heading"><div><strong>${esc(user.name)}</strong><span>${esc(user.email)}</span></div><span class="pill ${user.is_active ? "ok" : "danger"}">${user.is_active ? "启用" : "停用"}</span></div>
            <div class="form-grid staff-edit-grid">
              <label>姓名<input name="name" value="${esc(user.name)}" required></label>
              <label>邮箱<input name="email" type="email" value="${esc(user.email)}" required></label>
              <label>角色<select name="role">${["consultant", "manager", "admin"].map((role) => `<option value="${role}" ${user.role === role ? "selected" : ""}>${roleLabel(role)}</option>`).join("")}</select></label>
              <label class="active-account-toggle"><input name="is_active" type="checkbox" ${user.is_active ? "checked" : ""} ${user.id === currentUser().id ? "disabled" : ""}> 启用账户</label>
            </div>
            <div class="staff-account-meta"><span>最近登录：${user.last_login_at ? new Date(user.last_login_at).toLocaleString("zh-CN") : "从未登录"}</span>${user.must_change_password ? `<span class="pill warn">需要修改密码</span>` : ""}</div>
            <div class="staff-account-actions">
              <button class="primary" data-staff-action="save">保存修改</button>
              <label>新临时密码<input name="temporary_password" type="password" minlength="10" autocomplete="new-password" placeholder="仅用于重置密码"></label>
              <button data-staff-action="reset-password">重置密码</button>
            </div>
            <div class="auth-error" role="alert" hidden></div>
          </form>`).join("") || `<div class="empty">没有员工账户。</div>`}
        </div>
      </div>
    </div>`;
}

function renderAccessDenied() {
  return `<div class="panel empty-state"><h2>当前账户无法访问此页面。</h2><p class="muted">您的登录角色没有查看该页面的权限。</p><a href="#/clients"><button class="primary">返回客户列表</button></a></div>`;
}

function renderShell(title, body) {
  const nav = [
    ["clients", L("clients")],
    ["create-case", L("createCase")],
    ["reviews", L("reviews")],
    ["followups", L("followUps")],
    ...(canManageContent() ? [["content", L("content")]] : []),
    ...(canManageSystem() ? [["staff", "员工账户"]] : []),
    ...(canManageSystem() ? [["settings", L("settings")]] : [])
  ];
  const currentRoute = route().name;
  const current = ["sections", "documents", "guides"].includes(currentRoute) ? "content" : currentRoute;
  return `
    <div class="shell">
      <aside class="sidebar">
        <div class="brand">
          <strong>${esc(db.settings?.company_name || L("appName"))}</strong>
          <span>${L("phase")}</span>
        </div>
        <nav class="nav">
          ${nav.map(([id, label]) => `<a class="${current === id ? "active" : ""}" href="#/${id}">${label}</a>`).join("")}
        </nav>
      </aside>
      <main class="main">
        <header class="topbar">
          <h1>${esc(title)}</h1>
          <div class="top-actions">
            <div class="staff-identity"><strong>${esc(currentUser().name)}</strong><span>${esc(roleLabel(currentUser().role))}</span></div>
            <a href="#/account"><button class="account-button">我的账户</button></a>
            <button data-action="logout">退出登录</button>
          </div>
        </header>
        <section class="content">${body}</section>
      </main>
    </div>
  `;
}

function caseTable(cases) {
  return `
    <table class="table">
        <thead><tr><th>案件</th><th>客户</th><th>类型</th><th>状态</th><th>客户链接</th><th>操作</th></tr></thead>
      <tbody>
        ${cases.map((item) => {
          const customer = byId("customers", item.customer_id);
          const type = byId("caseTypes", item.case_type_id);
          return `<tr>
            <td>${esc(item.case_number)}</td>
            <td>${esc(customer?.display_name)}</td>
            <td>${tx(type)}</td>
            <td>${pill(item.status)}</td>
            <td><code>#/portal/${esc(item.portal_token)}/welcome</code></td>
            <td class="row-actions"><a href="#/case/${item.id}"><button class="small">${L("open")}</button></a><button class="small" data-action="copy-portal" data-token="${esc(item.portal_token)}">${L("copy")}</button></td>
          </tr>`;
        }).join("")}
      </tbody>
    </table>
  `;
}

function renderClients() {
  const scopedCases = visibleCases();
  const scopedCustomers = visibleCustomers();
  const query = state.clientSearch.trim().toLowerCase();
  const customers = scopedCustomers.filter((customer) => {
    const matchesText = !query || [customer.customer_code, customer.display_name, customer.email, customer.phone].some((value) => String(value || "").toLowerCase().includes(query));
    const customerCases = scopedCases.filter((item) => item.customer_id === customer.id);
    const matchesStatus = !state.clientCaseStatus || customerCases.some((item) => item.status === state.clientCaseStatus);
    return matchesText && matchesStatus;
  });
  const pendingReviews = db.documentRequirements.filter((item) => scopedCases.some((caseItem) => caseItem.id === item.case_id) && item.status === "Uploaded").length;
  const incompleteCases = scopedCases.filter((item) => caseCompletion(item).infoOpen + caseCompletion(item).docOpen > 0).length;
  return `
    <div class="summary-strip">
      <div><span>可见客户</span><strong>${scopedCustomers.length}</strong></div>
      <div><span>进行中案件</span><strong>${scopedCases.filter((item) => item.status !== "Completed").length}</strong></div>
      <div><span>待审核上传</span><strong>${pendingReviews}</strong></div>
      <div><span>需要跟进</span><strong>${incompleteCases}</strong></div>
    </div>
    <form id="client-filters" class="filter-bar">
      <label>搜索<input name="search" value="${esc(state.clientSearch)}" placeholder="客户姓名、编号、邮箱或电话"></label>
      <label>案件状态<select name="status"><option value="">全部状态</option>${["Waiting for Client Information", "Waiting for Documents", "Need Revision", "Consultant Reviewing", "Ready for Submission", "Submitted", "Completed"].map((status) => `<option value="${status}" ${state.clientCaseStatus === status ? "selected" : ""}>${statusLabel(status)}</option>`).join("")}</select></label>
      <button class="primary">筛选</button>
      <button type="button" data-action="clear-client-filters">清除</button>
    </form>
    <div class="grid two">
      <div class="panel">
        <div class="section-title"><h2>客户</h2><span class="muted">显示 ${customers.length} 位</span></div>
        <table class="table">
          <thead><tr><th>客户编号</th><th>姓名</th><th>邮箱</th><th>案件数量</th><th>操作</th></tr></thead>
          <tbody>
            ${customers.map((customer) => `<tr>
              <td>${esc(customer.customer_code)}</td>
              <td>${esc(customer.display_name)}</td>
              <td>${esc(customer.email)}</td>
              <td>${scopedCases.filter((item) => item.customer_id === customer.id).length}</td>
              <td><a href="#/client/${customer.id}"><button class="small">${L("open")}</button></a></td>
            </tr>`).join("") || `<tr><td colspan="5"><div class="empty">没有符合当前条件的客户。</div></td></tr>`}
          </tbody>
        </table>
      </div>
      <div class="panel">
        <div class="section-title"><h2>新增客户</h2></div>
        <form id="add-client" class="form-grid">
          <label>客户编号<input name="customer_code" required placeholder="C-003"></label>
          <label>客户姓名<input name="display_name" required></label>
          <label>邮箱<input name="email" type="email"></label>
          <label>电话<input name="phone"></label>
          <label>客户语言<select name="preferred_language"><option value="zh">中文</option><option value="en">英文</option></select></label>
          <div class="full"><button class="primary">${L("add")}</button></div>
        </form>
      </div>
    </div>
  `;
}

function renderClientDetail(id) {
  const customer = byId("customers", id);
  if (!customer) return `<div class="empty">找不到该客户。</div>`;
  if (!canViewCustomer(id)) return renderAccessDenied();
  const cases = visibleCases().filter((item) => item.customer_id === id);
  const snapshots = db.informationSnapshots.filter((item) => item.customer_id === id);
  const visibleCaseIds = new Set(cases.map((item) => item.id));
  const files = db.fileVersions.filter((item) => item.customer_id === id && visibleCaseIds.has(item.case_id));
  return `
    <div class="grid two">
      <div class="panel">
        <div class="section-title"><div><h2>${esc(customer.display_name)}</h2><p class="muted">${esc(customer.email || "")} · ${esc(customer.phone || "")}</p></div>${pill(customer.customer_code)}</div>
        <div class="row-actions"><a href="#/create-case/${customer.id}"><button class="primary">创建案件</button></a></div>
        <h3>案件</h3>
        ${caseTable(cases)}
      </div>
      <div class="panel">
        <div class="section-title"><h2>客户资料</h2></div>
        <form id="edit-client" data-id="${customer.id}" class="form-grid">
          <label>客户编号<input name="customer_code" value="${esc(customer.customer_code)}" required></label>
          <label>客户姓名<input name="display_name" value="${esc(customer.display_name)}" required></label>
          <label>邮箱<input name="email" type="email" value="${esc(customer.email || "")}"></label>
          <label>电话<input name="phone" value="${esc(customer.phone || "")}"></label>
          <label>客户语言<select name="preferred_language"><option value="zh" ${customer.preferred_language === "zh" ? "selected" : ""}>中文</option><option value="en" ${customer.preferred_language === "en" ? "selected" : ""}>英文</option></select></label>
          <div class="full"><button class="primary">保存客户资料</button></div>
        </form>
      </div>
    </div>
    <div class="panel">
      <div class="section-title"><h2>可复用客户信息</h2><span class="muted">客户最近提交的信息可供后续案件沿用。</span></div>
      <div class="snapshot-grid">
        ${snapshots.map((snap) => {
          const section = byId("sections", snap.section_id);
          const values = Object.entries(snap.values_json || {}).filter(([, value]) => String(value || "").trim()).slice(0, 6);
          return `<details class="snapshot-item"><summary><strong>${tx(section)}</strong><span>记录 ${snap.version}</span></summary><dl>${values.map(([key, value]) => `<div><dt>${esc(key.replaceAll("_", " "))}</dt><dd>${esc(value)}</dd></div>`).join("") || `<div class="empty">没有已保存内容。</div>`}</dl></details>`;
        }).join("") || `<div class="empty">目前没有可复用信息。</div>`}
      </div>
    </div>
    <div class="panel">
      <div class="section-title"><h2>客户材料库</h2></div>
      <table class="table">
        <thead><tr><th>材料</th><th>当前文件名</th><th>状态</th><th>存储位置</th></tr></thead>
        <tbody>${files.map((file) => `<tr><td>${tx(byId("documentTemplates", file.document_template_id))}</td><td>${renderFileLink(file)}</td><td>${pill(file.review_status)}</td><td>${esc(storageProviderLabel(file.storage_provider))}</td></tr>`).join("")}</tbody>
      </table>
    </div>
  `;
}

function renderCreateCase(preselectedCustomerId = "") {
  if (preselectedCustomerId && visibleCustomers().some((item) => item.id === preselectedCustomerId)) state.createCaseCustomerId = preselectedCustomerId;
  const activeCaseTypes = db.caseTypes.filter((item) => item.is_active !== false).sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
  const selectedType = activeCaseTypes.find((item) => item.id === state.createCaseTypeId) || activeCaseTypes[0];
  state.createCaseTypeId = selectedType?.id || "";
  const customers = visibleCustomers();
  if (!customers.some((item) => item.id === state.createCaseCustomerId)) state.createCaseCustomerId = customers[0]?.id || "";
  const ruleSet = configuredDecisionRuleSet(selectedType);
  const intakeResult = buildCaseWizardState(selectedType, ruleSet, {}, "").summary;
  const docs = (selectedType?.document_ids || [])
    .map((id) => byId("documentTemplates", id))
    .filter((item) => item && item.is_active !== false && !onlineFormDocumentIds().has(item.id));
  return `
    <div class="panel">
      <form id="create-case" class="grid">
        <div class="form-grid">
          <label>客户
            <select name="customer_id" data-action="select-create-customer" required>
              ${customers.map((item) => `<option value="${item.id}" ${state.createCaseCustomerId === item.id ? "selected" : ""}>${esc(item.customer_code)} · ${esc(item.display_name)}</option>`).join("")}
            </select>
          </label>
          <label>案件类型
            <select name="case_type_id" data-action="select-create-case-type" required>
              ${activeCaseTypes.map((item) => `<option value="${item.id}" ${item.id === selectedType?.id ? "selected" : ""}>${esc(item.title_zh || item.code)}</option>`).join("")}
            </select>
          </label>
          <label>截止日期<input name="due_date" type="date"></label>
          <label>负责顾问
            ${currentUser().role === "consultant" ? `<input type="hidden" name="assigned_consultant_id" value="${currentUser().id}"><input value="${esc(currentUser().name)}" disabled>` : `<select name="assigned_consultant_id">${activeConsultants().map((user) => `<option value="${user.id}">${esc(user.name)}</option>`).join("")}</select>`}
          </label>
        </div>
        ${renderCaseIntakeWizard(selectedType, ruleSet)}
        <div data-intake-result class="is-hidden">
          <div class="section-title"><div><h2>确认客户信息任务</h2><p class="muted">系统已从《联邦 CASE 信息表》和《SPECIAL 情况》中选出客户需要填写的问题。顾问刚才回答过的判断题不会再次询问客户。</p></div></div>
          ${renderCreateCaseInformationSelection(selectedType, new Set(intakeResult.informationFieldKeys || []))}
          <div class="section-title"><div><h2>确认本案材料</h2><p class="muted">系统根据回答从该案件类型的完整材料库中生成默认清单。顾问可以继续手动勾选、取消或修改来源。</p></div></div>
          <table class="table create-case-docs">
            <thead><tr><th class="select-column">选择</th><th>材料</th><th>来源</th><th>初始状态</th><th>推荐依据</th></tr></thead>
            <tbody>
              ${renderCreateCaseDocumentRows(docs, new Set(intakeResult.documentIds), intakeResult.reasons, true)}
            </tbody>
          </table>
          <button class="primary">创建案件并生成客户链接</button>
        </div>
      </form>
    </div>
  `;
}

function configuredDecisionRuleSet(caseTypeItem) {
  const ruleSet = db.decisionRuleSets.find((item) => item.id === caseTypeItem?.current_rule_set_id)
    || db.decisionRuleSets.find((item) => item.case_type_code === caseTypeItem?.code && item.is_published);
  return {
    ...(ruleSet || {}),
    questions: db.decisionQuestions
      .filter((item) => item.rule_set_id === ruleSet?.id && item.is_active !== false)
      .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
  };
}

function renderDecisionQuestionControl(question, value = "") {
  if (question.type === "yes_no") {
    return `<select name="intake_${question.key}" ${question.required ? "required" : ""}><option value="">请选择</option><option value="Yes" ${value === "Yes" ? "selected" : ""}>是</option><option value="No" ${value === "No" ? "selected" : ""}>否</option></select>`;
  }
  if (question.type === "select") {
    return `<select name="intake_${question.key}" ${question.required ? "required" : ""}><option value="">请选择</option>${(question.options || []).map((option) => `<option value="${esc(option.value)}" ${value === option.value ? "selected" : ""}>${esc(option.label_zh || option.value)}</option>`).join("")}</select>`;
  }
  return `<input name="intake_${question.key}" type="${question.type === "number" ? "number" : "text"}" value="${esc(value)}" ${question.min ? `min="${question.min}"` : ""} ${question.required ? "required" : ""}>`;
}

function renderCaseIntakeWizard(caseTypeItem, ruleSet) {
  const wizard = buildCaseWizardState(caseTypeItem, ruleSet, {}, "");
  return `<section class="case-intake caq-wizard" data-case-intake data-rule-set-id="${esc(ruleSet.id || "")}">
    <div class="caq-wizard-heading">
      <div><h2>${esc(caseTypeItem?.title_zh || "")} 顾问判断问题</h2><p class="muted">一次回答一个问题，完成后系统生成客户信息任务和材料清单。</p></div>
      <strong data-intake-progress>第 1 题</strong>
    </div>
    <input type="hidden" name="intake_wizard_complete" value="">
    <div class="caq-wizard-track"><span data-intake-progress-bar></span></div>
    <div class="caq-wizard-questions">
      ${(ruleSet.questions || []).map((question) => {
        const isCurrent = question.key === wizard.currentQuestion?.key;
        return `<label class="caq-wizard-question ${isCurrent ? "is-current" : "is-hidden"}" data-intake-question="${question.key}">
          <span class="caq-question-label">${esc(question.title_zh || question.key)}</span>
          ${question.help_zh ? `<small>${esc(question.help_zh)}</small>` : ""}
          ${renderDecisionQuestionControl(question)}
        </label>`;
      }).join("")}
    </div>
    <div class="caq-wizard-actions">
      <button type="button" class="secondary is-hidden" data-action="intake-back">上一题</button>
      <button type="button" class="primary" data-action="intake-next">下一题</button>
    </div>
    <div class="caq-wizard-summary is-hidden" data-intake-summary>
      <div class="section-title"><div><h3>判断问题已完成</h3><p class="muted">请核对回答，再确认系统生成的任务清单。</p></div><button type="button" class="secondary" data-action="intake-edit-answers">修改回答</button></div>
      <dl data-intake-summary-list></dl>
    </div>
  </section>`;
}

function docCategory(docItem) {
  return docItem?.category_zh || docItem?.category_en || "其他材料";
}

function documentSourceLabel(source) {
  return source === "company" ? "公司准备" : "客户提供";
}

function documentStatusLabel(status) {
  return {
    "Not Completed": "未完成",
    Uploaded: "已上传",
    "Need Revision": "需要修改",
    Approved: "已通过",
    Expired: "已过期",
    Disabled: "不需要",
    "Company Preparing": "公司准备中"
  }[status] || status;
}

function requirementGroups(rows) {
  const groups = [];
  rows.forEach((row) => {
    const docItem = byId("documentTemplates", row.document_template_id);
    const category = docCategory(docItem);
    let group = groups.find((item) => item.category === category);
    if (!group) {
      group = { category, rows: [] };
      groups.push(group);
    }
    group.rows.push({ row, docItem });
  });
  return groups;
}

function renderCreateCaseDocumentRows(docs, recommendedIds = new Set(), reasons = {}, ruleMode = false) {
  const groups = [];
  docs.forEach((docItem, index) => {
    const category = docCategory(docItem);
    let group = groups.find((item) => item.category === category);
    if (!group) {
      group = { category, docs: [] };
      groups.push(group);
    }
    group.docs.push({ docItem, index });
  });
  return groups.map((group) => `<tr class="category-row"><td colspan="5">${esc(group.category)}</td></tr>
    ${group.docs.map(({ docItem, index }) => {
    const included = ruleMode ? recommendedIds.has(docItem.id) : true;
    const defaultSource = docItem.client_can_provide !== false ? "client" : "company";
    const defaultStatus = defaultSource === "company" ? "Company Preparing" : "Not Completed";
    const configuredReason = Array.isArray(reasons[docItem.id]) ? reasons[docItem.id].join("；") : reasons[docItem.id];
    return `<tr data-create-doc-row="${docItem.id}" class="${included ? "recommended-row" : ""}">
      <td class="select-column"><input type="checkbox" name="include_${docItem.id}" data-create-doc-check="${docItem.id}" ${included ? "checked" : ""}></td>
      <td><strong>${esc(docItem.title_zh || docItem.title_en || docItem.code)}</strong>${docItem.reference_code ? ` <span class="reference-code">${esc(docItem.reference_code)}</span>` : ""}<br><span class="muted tiny">${esc(docItem.description_zh || docItem.description_en || "")}</span></td>
      <td><select name="source_${docItem.id}" data-action="doc-source" data-doc="${docItem.id}">
        <option value="client" ${defaultSource === "client" ? "selected" : ""} ${docItem.client_can_provide === false ? "disabled" : ""}>客户提供</option>
        <option value="company" ${defaultSource === "company" ? "selected" : ""} ${docItem.company_can_prepare === false ? "disabled" : ""}>公司准备</option>
      </select></td>
      <td><select name="status_${docItem.id}">
        ${["Not Completed", "Company Preparing"].map((status) => `<option value="${status}" ${defaultStatus === status ? "selected" : ""}>${documentStatusLabel(status)}</option>`).join("")}
      </select></td>
      <td><span class="recommendation-reason" data-recommendation-reason="${docItem.id}">${esc(configuredReason || (included && ruleMode ? "该案件类型默认需要。" : ruleMode ? "当前答案未自动要求，顾问可手动选择。" : docItem.description_zh || docItem.description_en || ""))}</span></td>
      <input type="hidden" name="required_${docItem.id}" value="on">
      <input type="hidden" name="doc_${index}" value="${docItem.id}">
    </tr>`;
    }).join("")}`).join("");
}

function renderCreateCaseInformationSelection(caseTypeItem, recommendedKeys = new Set()) {
  const availableKeys = caseTypeItem?.information_field_keys?.length
    ? new Set(caseTypeItem.information_field_keys)
    : null;
  const sections = (caseTypeItem?.section_ids || [])
    .map((sectionId) => byId("sections", sectionId))
    .filter((sectionItem) => sectionItem?.is_active !== false);
  const groups = groupedInformationSections(sections);
  const visibleFieldCount = groups.flatMap((group) => group.sections)
    .flatMap((sectionItem) => sectionItem.fields || [])
    .filter((fieldItem) => fieldItem.is_active !== false && !CONSULTANT_PREFILL_FIELD_KEYS.has(fieldItem.field_key))
    .filter((fieldItem) => !availableKeys || availableKeys.has(fieldItem.field_key)).length;
  return `<div class="create-case-information">
    <div class="generated-task-count"><strong data-create-info-count>${[...recommendedKeys].filter((key) => !CONSULTANT_PREFILL_FIELD_KEYS.has(key)).length}</strong><span>个客户信息问题已选中</span></div>
    <details class="manual-task-adjustment">
      <summary>查看并调整客户信息问题</summary>
      <p class="muted">未命中的问题保持不选；如本案有特殊情况，顾问可以在这里补充。共 ${visibleFieldCount} 个可选问题。</p>
      ${groups.map((group) => {
        const groupFields = group.sections.flatMap((sectionItem) => (sectionItem.fields || [])
          .filter((fieldItem) => fieldItem.is_active !== false && !CONSULTANT_PREFILL_FIELD_KEYS.has(fieldItem.field_key))
          .filter((fieldItem) => !availableKeys || availableKeys.has(fieldItem.field_key)));
        const selectedCount = groupFields.filter((fieldItem) => recommendedKeys.has(fieldItem.field_key)).length;
        return `<details class="config-selection-group"><summary>${esc(group.title_zh)} <span data-create-info-group-count>${selectedCount}/${groupFields.length}</span></summary>
          ${group.sections.map((sectionItem) => {
            const fields = (sectionItem.fields || [])
              .filter((fieldItem) => fieldItem.is_active !== false && !CONSULTANT_PREFILL_FIELD_KEYS.has(fieldItem.field_key))
              .filter((fieldItem) => !availableKeys || availableKeys.has(fieldItem.field_key))
              .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
            if (!fields.length) return "";
            return `<div class="create-info-section"><h4>${esc(sectionItem.title_zh || sectionItem.title_en)}</h4><div class="check-grid">${fields.map((fieldItem) => `<label data-create-info-row="${esc(fieldItem.field_key)}" class="${recommendedKeys.has(fieldItem.field_key) ? "is-recommended" : ""}"><span><input type="checkbox" name="include_info_field" value="${esc(fieldItem.field_key)}" data-create-info-check="${esc(fieldItem.field_key)}" ${recommendedKeys.has(fieldItem.field_key) ? "checked" : ""}> ${esc(fieldItem.title_zh || fieldItem.title_en)}${fieldItem.source_refs?.length ? ` <small>${esc(fieldItem.source_refs.join(" / "))}</small>` : ""}</span></label>`).join("")}</div></div>`;
          }).join("")}
        </details>`;
      }).join("")}
    </details>
  </div>`;
}

function expandInformationFieldDependencies(fieldKeys, sections = db.sections) {
  const selected = new Set(fieldKeys || []);
  const fieldsByKey = new Map((sections || []).flatMap((sectionItem) => sectionItem.fields || []).map((fieldItem) => [fieldItem.field_key, fieldItem]));
  let changed = true;
  while (changed) {
    changed = false;
    for (const fieldKey of [...selected]) {
      const fieldItem = fieldsByKey.get(fieldKey);
      const dependencies = String(fieldItem?.condition_field || "").split(",").map((item) => item.trim()).filter(Boolean);
      for (const dependency of dependencies) {
        if (!fieldsByKey.has(dependency) || selected.has(dependency)) continue;
        selected.add(dependency);
        changed = true;
      }
    }
  }
  return [...selected];
}

function renderCaseDetail(id) {
  const item = byId("cases", id);
  if (!item) return `<div class="empty">找不到该案件。</div>`;
  if (!canViewCase(item)) return renderAccessDenied();
  const customer = byId("customers", item.customer_id);
  const type = byId("caseTypes", item.case_type_id);
  const reqs = db.documentRequirements.filter((reqItem) => reqItem.case_id === id).sort((a, b) => a.sort_order - b.sort_order);
  const infoRows = informationRowsForCase(item);
  const completion = caseCompletion(item);
  return `
    <div class="grid two">
      <div class="panel">
        <div class="section-title"><h2>${esc(item.case_number)}</h2>${pill(item.status)}</div>
        <p><strong>${esc(customer.display_name)}</strong> · ${tx(type)}</p>
        <div class="progress-row"><div class="progress-track"><span style="width:${completion.percent}%"></span></div><strong>${completion.percent}%</strong></div>
        <p class="muted">还有 ${completion.infoOpen} 个信息部分和 ${completion.docOpen} 项材料需要处理。</p>
        <p class="muted">客户链接：<code>${location.origin}${location.pathname}#/portal/${esc(item.portal_token)}/welcome</code></p>
        <div class="row-actions">
          <button data-action="copy-portal" data-token="${esc(item.portal_token)}">${L("copy")}</button>
          <a href="#/portal/${esc(item.portal_token)}/welcome"><button>${L("open")}</button></a>
          <button data-action="copy-followup" data-case="${item.id}">复制客户提醒</button>
        </div>
        ${Object.keys(item.intake_answers || {}).length ? renderCaseIntakeSummary(item) : ""}
      </div>
      <div class="panel">
        <div class="section-title"><h2>案件设置</h2></div>
        <form id="edit-case" data-id="${item.id}" class="form-grid">
          <label>状态<select name="status">${["Created", "Waiting for Client Information", "Waiting for Documents", "Client Submitted", "Consultant Reviewing", "Need Revision", "Ready for Submission", "Submitted", "Completed"].map((status) => `<option value="${status}" ${item.status === status ? "selected" : ""}>${statusLabel(status)}</option>`).join("")}</select></label>
          <label>截止日期<input name="due_date" type="date" value="${esc(item.due_date || "")}"></label>
          <label class="full">负责顾问${currentUser().role === "consultant" ? `<input value="${esc(currentUser().name)}" disabled>` : `<select name="assigned_consultant_id">${assignmentConsultants(item.assigned_consultant_id).map((user) => `<option value="${user.id}" ${item.assigned_consultant_id === user.id ? "selected" : ""}>${esc(user.name)}${user.is_active === false ? "（已停用）" : ""}</option>`).join("")}</select>`}</label>
          <div class="full"><button class="primary">保存案件设置</button></div>
        </form>
      </div>
    </div>
    <div class="grid two">
      <div class="panel">
        <div class="section-title"><h2>客户信息部分</h2></div>
        <table class="table">
          <thead><tr><th>信息部分</th><th>状态</th><th>复用情况</th></tr></thead>
          <tbody>${groupedInformationSections(infoRows.map((row) => byId("sections", row.section_id)).filter(Boolean)).map((group) => `<tr class="category-row"><td colspan="3">${esc(group.title_zh)}</td></tr>${group.sections.map((section) => {
            const row = infoRows.find((item) => item.section_id === section.id);
            return `<tr><td>${tx(section)}</td><td>${pill(row?.status || "Not Completed")}</td><td>${esc(statusLabel(row?.reuse_decision || "pending"))}</td></tr>`;
          }).join("")}`).join("")}</tbody>
        </table>
      </div>
      <div class="panel">
        <div class="section-title"><h2>材料</h2></div>
        ${renderRequirementEditor(item, reqs)}
      </div>
    </div>
    <div class="panel">
      <div class="section-title"><h2>完成提醒</h2></div>
      ${renderCompletionReminder(item, "staff")}
    </div>
  `;
}

function renderCaseIntakeSummary(caseItem) {
  const answers = caseItem.intake_answers || {};
  const questions = caseItem.intake_question_snapshot || configuredCaqQuestions();
  return `<details class="case-intake-summary">
    <summary>查看创建案件时的顾问判断答案</summary>
    <dl>${questions.filter((question) => {
      if (answers[question.key] === undefined || answers[question.key] === "") return false;
      if (question.visibility_rule) return true;
      if (!question.condition) return true;
      return answers[question.condition.key] === question.condition.value;
    }).map((question) => {
      const raw = answers[question.key];
      const option = question.options?.find((candidate) => (Array.isArray(candidate) ? candidate[0] : candidate.value) === raw);
      const display = (Array.isArray(option) ? option[1] : option?.label_zh) || (raw === "Yes" ? "是" : raw === "No" ? "否" : raw || "未填写");
      return `<div><dt>${esc(question.title_zh || question.label || question.key)}</dt><dd>${esc(display)}</dd></div>`;
    }).join("")}</dl>
    ${caseItem.case_type_id === "ct-caq" ? `<p><strong>资金覆盖提示：</strong>${Number(caqFundsThreshold(answers.first_year_tuition, answers.canada_family_count) || 25000).toLocaleString("en-CA")} CAD</p>` : ""}
  </details>`;
}

function renderRequirementEditor(caseItem, reqs) {
  const groups = requirementGroups(reqs);
  const existingIds = new Set(reqs.map((item) => item.document_template_id));
  const missingGroups = [];
  db.documentTemplates
    .filter((item) => item.is_active !== false && !onlineFormDocumentIds().has(item.id) && !existingIds.has(item.id))
    .sort((a, b) => String(a.category_zh || a.category_en || "").localeCompare(String(b.category_zh || b.category_en || "")) || (a.sort_order || 0) - (b.sort_order || 0))
    .forEach((docItem) => {
      const category = docItem.category_zh || docItem.category_en || "其他材料";
      let group = missingGroups.find((item) => item.category === category);
      if (!group) {
        group = { category, docs: [] };
        missingGroups.push(group);
      }
      group.docs.push(docItem);
    });
  return `<form id="edit-requirements" data-case-id="${caseItem.id}">
    <div class="table-scroll"><table class="table requirement-editor">
      <thead><tr><th>材料</th><th>来源</th><th>状态</th><th>原因或备注</th><th>当前文件</th></tr></thead>
      <tbody>${groups.map((group) => `<tr class="category-row"><td colspan="5">${esc(group.category)}</td></tr>${group.rows.map(({ row, docItem }) => {
        const file = row.final_file_version_id ? byId("fileVersions", row.final_file_version_id) : null;
        return `<tr>
          <td><strong>${esc(docItem.title_zh || docItem.title_en || docItem.code)}</strong><br><span class="muted tiny">${esc(docItem.description_zh || docItem.description_en || "")}</span></td>
          <td><select name="source_${row.id}"><option value="client" ${row.source === "client" ? "selected" : ""} ${docItem.client_can_provide === false ? "disabled" : ""}>${documentSourceLabel("client")}</option><option value="company" ${row.source === "company" ? "selected" : ""} ${docItem.company_can_prepare === false ? "disabled" : ""}>${documentSourceLabel("company")}</option></select></td>
          <td><select name="status_${row.id}">${["Not Completed", "Uploaded", "Need Revision", "Approved", "Expired", "Disabled", "Company Preparing"].map((status) => `<option value="${status}" ${row.status === status ? "selected" : ""}>${documentStatusLabel(status)}</option>`).join("")}</select></td>
          <td><textarea name="note_${row.id}" placeholder="标记为不需要或要求修改时必须填写">${esc(row.status === "Disabled" ? row.disabled_reason : row.revision_note || row.consultant_note || "")}</textarea></td>
          <td>${file ? renderFileLink(file) : "-"}</td>
        </tr>`;
      }).join("")}`).join("")}</tbody>
    </table></div>
    <div class="form-footer"><button class="primary">保存材料要求</button></div>
  </form>
  <details class="add-case-document-panel">
    <summary>后期补加材料</summary>
    <p class="muted">从完整材料库选择。新增后会立即出现在客户入口的“所需材料”中。</p>
    <form id="add-case-document" data-case-id="${caseItem.id}" class="form-grid compact-form">
      <label class="full">材料
        <select name="document_template_id" required>
          <option value="">请选择材料</option>
          ${missingGroups.map((group) => `<optgroup label="${esc(group.category)}">${group.docs.map((docItem) => `<option value="${docItem.id}">${esc(docItem.title_zh || docItem.title_en)}</option>`).join("")}</optgroup>`).join("")}
        </select>
      </label>
      <label>来源<select name="source"><option value="client">客户提供</option><option value="company">公司准备</option></select></label>
      <div class="form-footer"><button class="primary" ${missingGroups.length ? "" : "disabled"}>加入本案</button></div>
    </form>
  </details>`;
}

function documentRequirementTable(reqs) {
  const groups = requirementGroups(reqs);
  return `
    <table class="table">
      <thead><tr><th>材料</th><th>来源</th><th>状态</th><th>修改备注</th><th>当前文件</th></tr></thead>
      <tbody>
      ${groups.map((group) => `<tr class="category-row"><td colspan="5">${esc(group.category)}</td></tr>
        ${group.rows.map(({ row: reqItem, docItem }) => {
          const file = reqItem.final_file_version_id ? byId("fileVersions", reqItem.final_file_version_id) : null;
          return `<tr><td>${tx(docItem)}</td><td>${esc(documentSourceLabel(reqItem.source))}</td><td>${pill(reqItem.status)}</td><td>${esc(reqItem.revision_note || reqItem.disabled_reason || "")}</td><td>${file ? renderFileLink(file) : "-"}</td></tr>`;
        }).join("")}`).join("") || `<tr><td colspan="5"><div class="empty">没有材料要求。</div></td></tr>`}
      </tbody>
    </table>
  `;
}

function renderContentManagement() {
  const tabs = [
    ["sections", "信息问题"],
    ["documents", "材料、指南与样本"],
    ["case-types", "Case 流程配置"]
  ];
  const body = state.contentTab === "documents" ? renderDocumentManagement() : state.contentTab === "case-types" ? renderCaseTypeManagement() : renderSectionManagement();
  return `<div class="content-tabs">${tabs.map(([id, label]) => `<button class="${state.contentTab === id ? "active" : ""}" data-action="content-tab" data-tab="${id}">${label}</button>`).join("")}</div>${body}`;
}

function informationCategoryOptions(selected = "") {
  return Object.values(informationCategories)
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((category) => `<option value="${category.code}" ${selected === category.code ? "selected" : ""}>${esc(category.title_zh)}</option>`)
    .join("");
}

function groupedInformationSections(sections = db.sections) {
  const groups = [];
  sections
    .slice()
    .sort((a, b) => (a.category_sort_order || 99) - (b.category_sort_order || 99) || (a.sort_order || 0) - (b.sort_order || 0))
    .forEach((section) => {
      const code = section.category_code || "federal-1";
      const category = informationCategories[code] || {
        code,
        title_en: section.category_en || "Other Information",
        title_zh: section.category_zh || "其他信息",
        sort_order: section.category_sort_order || 99
      };
      let group = groups.find((item) => item.code === code);
      if (!group) {
        group = { ...category, sections: [] };
        groups.push(group);
      }
      group.sections.push(section);
    });
  return groups;
}

function renderSectionManagement() {
  const groups = groupedInformationSections();
  const selectedGroup = groups.find((item) => item.code === state.sectionCategoryCode) || groups[0];
  if (selectedGroup) state.sectionCategoryCode = selectedGroup.code;
  const selectedSection = selectedGroup?.sections.find((item) => item.id === state.selectedSectionId) || selectedGroup?.sections[0] || null;
  if (selectedSection) state.selectedSectionId = selectedSection.id;
  return `<div class="panel">
    <div class="section-title"><div><h2>信息问题</h2><p class="muted">按照新版信息表分类管理。后台和客户入口当前统一使用中文。</p></div></div>
    <div class="section-picker">
      <label>先选择信息大类
        <select data-action="select-section-category">
          ${groups.map((group) => `<option value="${esc(group.code)}" ${group.code === selectedGroup?.code ? "selected" : ""}>${esc(group.title_zh)}</option>`).join("")}
        </select>
      </label>
      <label>再选择要编辑的信息部分
        <select data-action="select-section-editor">
          ${(selectedGroup?.sections || []).map((section) => `<option value="${section.id}" ${section.id === selectedSection?.id ? "selected" : ""}>${esc(section.title_zh || section.title_en)}（${(section.fields || []).length} 题）</option>`).join("")}
        </select>
      </label>
    </div>
    <details class="config-create-panel"><summary>新增信息部分</summary>
      <form id="add-section" class="form-grid compact-form">
        <label>信息部分名称<input name="title_zh" required></label>
        <label>所属分类<select name="category_code">${informationCategoryOptions(selectedGroup?.code || "federal-1")}</select></label>
        <label class="full">说明（可选）<textarea name="description_zh"></textarea></label>
        <label><span><input type="checkbox" name="is_repeatable"> 整个信息部分可重复</span></label>
        <div class="full"><button class="primary">新增信息部分</button></div>
      </form>
    </details>
    <div class="content-list">${selectedSection ? renderSectionEditor(selectedSection) : `<div class="empty">该分类下还没有信息部分。</div>`}</div>
  </div>`;
}

function documentCategoryNames() {
  return [...new Set(db.documentTemplates.map((item) => item.category_zh || "其他材料"))].sort((a, b) => a.localeCompare(b, "zh-CN"));
}

function filteredDocumentTemplates(search = state.documentSearch, category = state.documentCategoryFilter) {
  const needle = String(search || "").trim().toLowerCase();
  return db.documentTemplates
    .filter((item) => item.is_active !== false)
    .filter((item) => !category || (item.category_zh || "其他材料") === category)
    .filter((item) => !needle || `${item.title_zh || ""} ${item.code || ""} ${item.description_zh || ""}`.toLowerCase().includes(needle))
    .sort((a, b) => String(a.category_zh || "").localeCompare(String(b.category_zh || ""), "zh-CN") || (a.sort_order || 0) - (b.sort_order || 0));
}

function groupedDocumentOptions(items, selectedId = "") {
  const groups = [];
  items.forEach((item) => {
    const category = item.category_zh || "其他材料";
    let group = groups.find((candidate) => candidate.category === category);
    if (!group) {
      group = { category, items: [] };
      groups.push(group);
    }
    group.items.push(item);
  });
  return groups.map((group) => `<optgroup label="${esc(group.category)}">${group.items.map((item) => `<option value="${item.id}" ${selectedId === item.id ? "selected" : ""}>${esc(item.title_zh || item.title_en)}</option>`).join("")}</optgroup>`).join("");
}

function renderDocumentManagement() {
  const visibleDocuments = filteredDocumentTemplates();
  const selected = visibleDocuments.find((item) => item.id === state.guideDocId) || visibleDocuments[0] || null;
  if (selected) state.guideDocId = selected.id;
  const guides = selected ? db.guides.filter((item) => item.document_template_id === selected.id) : [];
  const samples = selected ? db.samples.filter((item) => item.document_template_id === selected.id) : [];
  return `<div class="grid two content-management-grid">
      <div class="panel">
        <div class="section-title"><div><h2>材料库配置</h2><p class="muted">先按新版 Excel 的材料分类筛选，再搜索或选择材料。</p></div></div>
        <form id="document-library-filter" class="form-grid compact-form config-filter">
          <label>材料分类<select name="category"><option value="">全部分类</option>${documentCategoryNames().map((category) => `<option value="${esc(category)}" ${state.documentCategoryFilter === category ? "selected" : ""}>${esc(category)}</option>`).join("")}</select></label>
          <label>搜索材料<input name="search" value="${esc(state.documentSearch)}" placeholder="输入材料名称"></label>
          <div class="row-actions"><button class="secondary">搜索</button><button type="button" class="secondary" data-action="clear-document-filter">清除</button></div>
        </form>
        <label>选择材料
          <select data-action="select-guide-doc">
            ${groupedDocumentOptions(visibleDocuments, selected?.id)}
          </select>
        </label>
        ${selected ? renderDocumentEditForm(selected) : ""}
        ${selected ? "" : `<div class="empty">没有符合筛选条件的材料。</div>`}
        <details class="config-create-panel"><summary>新增材料</summary>
        <form id="add-document" class="form-grid compact-form">
          <label>材料名称<input name="title_zh" required></label>
          <label>材料分类<select name="category_zh">${documentCategoryNames().map((category) => `<option>${esc(category)}</option>`).join("")}</select></label>
          <label>有效天数<input name="validity_days" type="number" value="365"></label>
          <label class="full">材料说明（可选）<textarea name="description_zh"></textarea></label>
          <label><span><input type="checkbox" name="is_required_default" checked> 默认勾选</span></label>
          <label><span><input type="checkbox" name="is_reusable" checked> 可复用</span></label>
          <label><span><input type="checkbox" name="client_can_provide" checked> 客户可提供</span></label>
          <label><span><input type="checkbox" name="company_can_prepare"> 公司可准备</span></label>
          <div class="full"><button class="primary">新增材料</button></div>
        </form>
        </details>
      </div>
      <div class="panel">
        ${selected ? `
          <div class="content-editor">
            <div class="section-title"><div><h2>指南与样本</h2><p class="muted">支持文字、图片、PDF、视频和外部链接。</p></div></div>
            <h3>${esc(selected.title_zh || selected.title_en)}的指南</h3>
            <div class="list">
              ${guides.map((item) => renderGuideEditForm(item)).join("") || `<div class="empty">暂时没有指南。</div>`}
            </div>
            <details class="config-create-panel"><summary>新增指南</summary><form id="add-guide" class="grid compact-form">
              <input type="hidden" name="document_template_id" value="${selected.id}">
              <label>指南标题<input name="title_zh" required></label>
              <label>指南内容<textarea name="body_zh" required></textarea></label>
              <button class="primary">新增指南</button>
            </form></details>
            <h3>${esc(selected.title_zh || selected.title_en)}的样本</h3>
            <div class="list">
              ${samples.map((item) => renderSampleEditForm(item)).join("") || `<div class="empty">暂时没有样本。</div>`}
            </div>
            <details class="config-create-panel"><summary>新增样本</summary><form id="add-sample" class="grid compact-form">
              <input type="hidden" name="document_template_id" value="${selected.id}">
              <label>样本名称<input name="title_zh" required></label>
              <label>类型<select name="sample_type" data-action="sample-type"><option value="link">链接</option><option value="image">图片</option><option value="pdf">PDF</option><option value="video">视频</option></select></label>
              ${renderSampleSourceFields({ sample_type: "link" })}
              <button class="primary">新增样本</button>
            </form></details>
          </div>
        ` : ""}
      </div>
    </div>
  `;
}

function renderDocumentEditForm(item) {
  return `<form id="edit-document" data-id="${item.id}" class="form-grid compact-form selected-config-form">
    <label>材料名称<input name="title_zh" value="${esc(item.title_zh || item.title_en || "")}" required></label>
    <label>材料分类<select name="category_zh">${documentCategoryNames().map((category) => `<option ${category === (item.category_zh || "其他材料") ? "selected" : ""}>${esc(category)}</option>`).join("")}</select></label>
    <label>有效天数<input name="validity_days" type="number" value="${Number(item.validity_days || 0)}"></label>
    <label class="full">材料说明（可选）<textarea name="description_zh">${esc(item.description_zh || "")}</textarea></label>
    <label><span><input type="checkbox" name="is_required_default" ${item.is_required_default !== false ? "checked" : ""}> 默认勾选</span></label>
    <label><span><input type="checkbox" name="is_reusable" ${item.is_reusable ? "checked" : ""}> 可复用</span></label>
    <label><span><input type="checkbox" name="client_can_provide" ${item.client_can_provide !== false ? "checked" : ""}> 客户可提供</span></label>
    <label><span><input type="checkbox" name="company_can_prepare" ${item.company_can_prepare ? "checked" : ""}> 公司可准备</span></label>
    <label><span><input type="checkbox" name="is_active" ${item.is_active !== false ? "checked" : ""}> 启用</span></label>
    <details class="full advanced-config"><summary>高级设置</summary><label>系统 Key<input value="${esc(item.code || "")}" disabled></label></details>
    <div class="full row-actions"><button class="primary">保存材料</button><button type="button" class="danger" data-action="delete-document" data-id="${item.id}">删除材料</button></div>
  </form>`;
}

function renderCaseTypeManagement() {
  const sectionOptions = db.sections.slice().sort((a, b) => a.sort_order - b.sort_order);
  const sectionGroups = groupedInformationSections(sectionOptions);
  const documentGroups = [];
  db.documentTemplates.filter((item) => item.is_active !== false).sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0)).forEach((docItem) => {
    const category = docItem.category_zh || "其他材料";
    let group = documentGroups.find((item) => item.category === category);
    if (!group) {
      group = { category, docs: [] };
      documentGroups.push(group);
    }
    group.docs.push(docItem);
  });
  const activeTypes = db.caseTypes.filter((item) => item.is_active !== false).sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
  const type = activeTypes.find((item) => item.id === state.selectedRuleCaseTypeId) || activeTypes[0];
  if (!type) return `<div class="panel"><div class="empty">尚未配置案件类型。</div></div>`;
  state.selectedRuleCaseTypeId = type.id;
  const ruleSets = db.decisionRuleSets
    .filter((item) => item.case_type_code === type.code)
    .sort((a, b) => (b.version || 0) - (a.version || 0));
  const selectedRuleSet = ruleSets.find((item) => item.id === state.selectedRuleSetId)
    || ruleSets.find((item) => item.id === type.current_rule_set_id)
    || ruleSets[0];
  if (selectedRuleSet) state.selectedRuleSetId = selectedRuleSet.id;
  const questions = db.decisionQuestions
    .filter((item) => item.rule_set_id === selectedRuleSet?.id)
    .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
  const selectedQuestion = questions.find((item) => item.id === state.selectedDecisionQuestionId) || questions[0] || null;
  if (selectedQuestion) state.selectedDecisionQuestionId = selectedQuestion.id;
  const isDraft = selectedRuleSet && !selectedRuleSet.is_published;
  const validationErrors = state.ruleValidationErrors || [];
  const configuredSectionIds = new Set(type.section_ids || []);
  const defaultInformationKeys = sectionOptions
    .filter((sectionItem) => configuredSectionIds.has(sectionItem.id))
    .flatMap((sectionItem) => (sectionItem.fields || []).filter((fieldItem) => fieldItem.is_active !== false).map((fieldItem) => fieldItem.field_key));
  const availableInformationKeys = new Set(type.information_field_keys?.length ? type.information_field_keys : defaultInformationKeys);
  return `<div class="panel">
    <div class="section-title"><div><h2>Case 流程配置</h2><p class="muted">一次只编辑一个案件类型、一个版本和一个问题。已发布版本保持只读，修改请创建下一版草稿。</p></div></div>
    <div class="form-grid compact-form rule-scope-picker">
      <label>案件类型<select data-action="select-rule-case-type">${activeTypes.map((item) => `<option value="${item.id}" ${item.id === type.id ? "selected" : ""}>${esc(item.title_zh || item.code)}</option>`).join("")}</select></label>
      <label>规则版本<select data-action="select-rule-set">${ruleSets.map((item) => `<option value="${item.id}" ${item.id === selectedRuleSet?.id ? "selected" : ""}>第 ${item.version} 版 · ${item.is_published ? "已发布" : "草稿"}</option>`).join("")}</select></label>
      <div class="row-actions rule-version-actions">
        ${selectedRuleSet?.is_published ? `<button type="button" class="secondary" data-action="create-rule-draft" data-id="${selectedRuleSet.id}">创建下一版草稿</button>` : ""}
        ${isDraft ? `<button type="button" class="primary" data-action="publish-rule-draft" data-id="${selectedRuleSet.id}">验证并发布</button>` : ""}
      </div>
    </div>
    ${validationErrors.length ? `<div class="validation-errors"><strong>暂时不能发布：</strong><ul>${validationErrors.map((message) => `<li>${esc(message)}</li>`).join("")}</ul></div>` : ""}
    <section class="caq-rule-admin">
      <div class="section-title"><div><h3>${esc(type.title_zh || type.code)} 判断问题</h3><p class="muted">问题按顺序逐题显示；每个答案可以选择客户信息问题和材料。</p></div></div>
      <div class="section-picker">
        <label>选择要编辑的问题
          <select data-action="select-decision-question">
            ${questions.map((question, index) => `<option value="${question.id}" ${question.id === selectedQuestion?.id ? "selected" : ""}>${index + 1}. ${esc(question.title_zh || question.key)}</option>`).join("")}
          </select>
        </label>
        ${isDraft ? `<div class="question-order-actions"><button type="button" class="secondary" data-action="move-decision-question" data-id="${selectedQuestion?.id || ""}" data-direction="-1" ${questions[0]?.id === selectedQuestion?.id ? "disabled" : ""}>上移</button><button type="button" class="secondary" data-action="move-decision-question" data-id="${selectedQuestion?.id || ""}" data-direction="1" ${questions.at(-1)?.id === selectedQuestion?.id ? "disabled" : ""}>下移</button></div>` : ""}
      </div>
      ${selectedQuestion ? renderDecisionQuestionEditor(selectedQuestion, questions, documentGroups, sectionGroups, !isDraft) : `<div class="empty">该版本还没有判断问题。</div>`}
      ${isDraft ? `<details class="config-create-panel"><summary>新增判断问题</summary>
        <form id="add-decision-question" data-rule-set-id="${selectedRuleSet.id}" class="form-grid compact-form">
          <label>问题内容<input name="title_zh" required></label>
          <label>问题类型<select name="question_type">${decisionQuestionTypeOptions("yes_no")}</select></label>
          <label class="full">补充说明（可选）<textarea name="help_zh"></textarea></label>
          <label class="full">下拉选项（每行：系统值 | 中文显示）<textarea name="options_text" placeholder="Father | 父亲&#10;Mother | 母亲"></textarea></label>
          <label>插入位置<select name="insert_before_id"><option value="">放在最后</option>${questions.map((question, index) => `<option value="${question.id}">放在第 ${index + 1} 题之前</option>`).join("")}</select></label>
          <div class="full"><button class="primary">新增问题</button></div>
        </form>
      </details>` : ""}
    </section>
    <form class="edit-case-type" data-id="${type.id}">
      <fieldset><legend>始终需要的客户信息</legend>${renderDecisionInformationGroups(sectionGroups, new Set(type.base_information_field_keys || []), "base_information_field_keys")}</fieldset>
      <fieldset><legend>${esc(type.title_zh || type.code)} 完整客户信息库</legend><p class="muted">顾问创建案件时，可以从这里启用的问题中补充选择。</p>${renderDecisionInformationGroups(sectionGroups, availableInformationKeys, "information_field_keys")}</fieldset>
      <fieldset><legend>始终推荐的基础材料</legend><p class="muted">无论顾问如何回答判断问题，这些材料都会默认勾选。</p>${documentGroups.map((group) => `<details class="config-selection-group"><summary>${esc(group.category)} <span>${group.docs.filter((docItem) => (type.base_document_ids || []).includes(docItem.id)).length}/${group.docs.length}</span></summary><div class="check-grid">${group.docs.map((docItem) => `<label><span><input type="checkbox" name="base_document_ids" value="${docItem.id}" ${(type.base_document_ids || []).includes(docItem.id) ? "checked" : ""}> ${esc(docItem.title_zh || docItem.title_en)}</span></label>`).join("")}</div></details>`).join("")}</fieldset>
      <fieldset><legend>${esc(type.title_zh || type.code)} 完整材料库</legend>${documentGroups.map((group) => `<details class="config-selection-group"><summary>${esc(group.category)} <span>${group.docs.filter((docItem) => (type.document_ids || []).includes(docItem.id)).length}/${group.docs.length}</span></summary><div class="check-grid">${group.docs.map((docItem) => `<label><span><input type="checkbox" name="document_ids" value="${docItem.id}" ${(type.document_ids || []).includes(docItem.id) ? "checked" : ""}> ${esc(docItem.title_zh || docItem.title_en)}</span></label>`).join("")}</div></details>`).join("") || `<div class="empty">还没有材料。</div>`}</fieldset>
      <div class="row-actions"><button class="primary">保存案件类型配置</button></div>
    </form>
  </div>`;
}

function decisionQuestionTypeOptions(selected) {
  return [["yes_no", "是 / 否"], ["select", "下拉选择"], ["number", "数字"], ["text", "单行文字"]]
    .map(([value, label]) => `<option value="${value}" ${selected === value ? "selected" : ""}>${label}</option>`)
    .join("");
}

function decisionQuestionOptionsText(question) {
  return (question.options || []).map((item) => `${item.value} | ${item.label_zh || item.value}`).join("\n");
}

function decisionQuestionAnswerOptions(question) {
  if (question.type === "yes_no") return [{ value: "Yes", label_zh: "是" }, { value: "No", label_zh: "否" }];
  if (question.type === "select") return question.options || [];
  return [];
}

function renderDecisionInformationGroups(sectionGroups, selectedKeys, inputName) {
  return sectionGroups.map((group) => {
    const groupFields = group.sections.flatMap((sectionItem) => (sectionItem.fields || []).filter((fieldItem) => fieldItem.is_active !== false));
    const groupSelected = groupFields.filter((fieldItem) => selectedKeys.has(fieldItem.field_key)).length;
    return `<details class="config-selection-group"><summary>${esc(group.title_zh)} <span>${groupSelected}/${groupFields.length}</span></summary>
      ${group.sections.map((sectionItem) => {
        const fields = (sectionItem.fields || []).filter((fieldItem) => fieldItem.is_active !== false).sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
        const selectedCount = fields.filter((fieldItem) => selectedKeys.has(fieldItem.field_key)).length;
        return `<details class="config-selection-subgroup"><summary>${esc(sectionItem.title_zh || sectionItem.title_en)} <span>${selectedCount}/${fields.length}</span></summary>
          <div class="check-grid">${fields.map((fieldItem) => `<label><span><input type="checkbox" name="${inputName}" value="${esc(fieldItem.field_key)}" ${selectedKeys.has(fieldItem.field_key) ? "checked" : ""}> ${esc(fieldItem.title_zh || fieldItem.title_en)}${fieldItem.source_refs?.length ? ` <small>${esc(fieldItem.source_refs.join(" / "))}</small>` : ""}</span></label>`).join("")}</div>
        </details>`;
      }).join("")}
    </details>`;
  }).join("");
}

function renderDecisionQuestionEditor(question, questions, documentGroups, sectionGroups, readOnly = false) {
  const answers = decisionQuestionAnswerOptions(question);
  const visibility = question.visibility_rule || {};
  const complexVisibility = Array.isArray(visibility.all) || Array.isArray(visibility.any);
  const disabled = readOnly ? "disabled" : "";
  return `<form id="edit-decision-question" data-id="${question.id}" class="selected-config-form">
    <fieldset class="plain-fieldset" ${disabled}>
    <div class="form-grid compact-form">
      <label>问题内容<input name="title_zh" value="${esc(question.title_zh || "")}" required></label>
      <label>问题类型<select name="question_type">${decisionQuestionTypeOptions(question.type)}</select></label>
      <label class="full">补充说明（可选）<textarea name="help_zh">${esc(question.help_zh || "")}</textarea></label>
      <label class="full">下拉选项（每行：系统值 | 中文显示）<textarea name="options_text">${esc(decisionQuestionOptionsText(question))}</textarea></label>
      <label>仅在回答了这个问题后显示
        <select name="condition_field"><option value="">始终显示</option>${questions.filter((item) => item.id !== question.id).map((item) => `<option value="${esc(item.key)}" ${item.key === visibility.key ? "selected" : ""}>${esc(item.title_zh || item.key)}</option>`).join("")}</select>
      </label>
      <label>触发答案<input name="condition_value" value="${esc(visibility.value || "")}" placeholder="例如 Yes、No 或选项系统值"></label>
      ${complexVisibility ? `<input type="hidden" name="preserve_complex_visibility" value="on"><p class="full muted">当前问题使用组合显示条件；保存其他内容时会保留原条件。</p>` : ""}
      <label><span><input type="checkbox" name="required" ${question.required !== false ? "checked" : ""}> 必须回答</span></label>
      <label><span><input type="checkbox" name="is_active" ${question.is_active !== false ? "checked" : ""}> 启用</span></label>
    </div>
    ${answers.length ? `<div class="caq-answer-rules"><h4>答案自动生成的任务</h4><p class="muted">每个答案可以同时决定客户要上传哪些材料，以及要填写联邦或特殊情况信息表中的哪些问题。</p>${answers.map((answer, index) => {
      const rule = question.effects?.[answer.value] || {};
      const selectedIds = new Set(rule.document_ids || []);
      const selectedInformationKeys = new Set(rule.information_field_keys || []);
      return `<details class="caq-answer-rule">
        <summary>回答“${esc(answer.label_zh || answer.value)}” <span>${selectedIds.size} 项材料 · ${selectedInformationKeys.size} 个信息问题</span></summary>
        <input type="hidden" name="rule_value_${index}" value="${esc(answer.value)}">
        <label>推荐依据（可选）<input name="rule_reason_${index}" value="${esc(rule.reason || "")}" placeholder="顾问查看清单时会显示"></label>
        <h5>材料清单</h5>
        ${documentGroups.map((group) => `<details class="config-selection-group"><summary>${esc(group.category)} <span>${group.docs.filter((item) => selectedIds.has(item.id)).length}/${group.docs.length}</span></summary><div class="check-grid">${group.docs.map((item) => `<label><span><input type="checkbox" name="rule_docs_${index}" value="${item.id}" ${selectedIds.has(item.id) ? "checked" : ""}> ${esc(item.title_zh || item.title_en)}</span></label>`).join("")}</div></details>`).join("")}
        <h5>客户信息问题</h5>
        ${renderDecisionInformationGroups(sectionGroups, selectedInformationKeys, `rule_info_${index}`)}
      </details>`;
    }).join("")}</div>` : `<p class="muted">文字或数字问题暂不按具体答案自动勾选材料；它仍可用于收集判断信息。</p>`}
    </fieldset>
    ${readOnly ? `<p class="muted">这是已发布版本。如需修改，请先创建下一版草稿。</p>` : `<div class="row-actions"><button class="primary">保存判断问题</button><button type="button" class="danger" data-action="delete-decision-question" data-id="${question.id}">删除问题</button></div>`}
  </form>`;
}

function fieldTypeOptions(selected) {
  const types = [
    ["text", "单行文字"],
    ["textarea", "多行文字"],
    ["date", "日期"],
    ["number", "数字"],
    ["select", "下拉选择"],
    ["checkbox", "勾选框"],
    ["yes_no", "是 / 否"],
    ["file_reference", "文件引用"]
  ];
  return types
    .map(([type, label]) => `<option value="${type}" ${selected === type ? "selected" : ""}>${label}</option>`)
    .join("");
}

function fieldTypeOptionsLabel(type) {
  return {
    text: "单行文字",
    textarea: "多行文字",
    date: "日期",
    number: "数字",
    select: "下拉选择",
    checkbox: "勾选框",
    yes_no: "是 / 否",
    file_reference: "文件引用"
  }[type] || type;
}

function optionsToText(options) {
  return (options || []).map((option) => typeof option === "string" ? option : option.label_zh || option.value || "").filter(Boolean).join("\n");
}

function renderSectionEditor(section) {
  const fields = (section.fields || []).sort((a, b) => a.sort_order - b.sort_order);
  return `<div class="list-item section-config-item" data-sort-section="${section.id}">
    <form class="form-grid edit-section" data-id="${section.id}">
      <div class="full section-config-heading">
        <strong>${esc(section.title_zh || section.title_en || "")}</strong>
        <span class="muted">${fields.length} 个问题${section.description_zh ? ` · ${esc(section.description_zh)}` : ""}</span>
      </div>
      <label>信息部分名称<input name="title_zh" value="${esc(section.title_zh || section.title_en || "")}" required></label>
      <label>所属分类<select name="category_code">${informationCategoryOptions(section.category_code || "federal-1")}</select></label>
      <label class="full">说明（可选）<textarea name="description_zh">${esc(section.description_zh || "")}</textarea></label>
      <label><span><input type="checkbox" name="is_repeatable" ${section.is_repeatable ? "checked" : ""}> 整个信息部分可重复</span></label>
      <label><span><input type="checkbox" name="is_active" ${section.is_active !== false ? "checked" : ""}> 启用</span></label>
      <details class="full advanced-config"><summary>高级设置</summary><label>系统 Key<input value="${esc(section.code || "")}" disabled></label></details>
      <div class="row-actions"><button class="small primary">保存信息部分</button><button type="button" class="small danger" data-action="delete-section" data-id="${section.id}">删除信息部分</button></div>
    </form>
    <div class="field-config-list" data-field-list="${section.id}">
      ${fields.map((fieldItem) => renderFieldEditForm(section, fieldItem)).join("")}
    </div>
    <details class="add-field-panel">
      <summary>新增问题到 ${esc(section.title_zh || section.title_en || section.code)}</summary>
      <form class="form-grid add-field" data-section-id="${section.id}">
        <label>问题标题<input name="title_zh" required></label>
        <label>问题类型<select name="field_type">${fieldTypeOptions("text")}</select></label>
        <label>说明文字（可选）<input name="help_zh"></label>
        <label>小标题（可选）<input name="subsection_zh"></label>
        <label class="full">选项（每行一个）<textarea name="options_text" placeholder="选项一&#10;选项二"></textarea></label>
        <label><span><input type="checkbox" name="is_required" checked> 客户必须完成</span></label>
        <details class="full advanced-config"><summary>高级条件与重复设置</summary>
          <div class="form-grid compact-form">
            <label>依赖的问题 Key<input name="condition_field"></label>
            <label>触发值<input name="condition_value" placeholder="是、否或选项值"></label>
            <label>重复组 Key<input name="repeat_group"></label>
            <label>重复字段 Key<input name="repeat_base_key"></label>
            <label>重复项名称<input name="repeat_label_zh"></label>
            <label>最多可添加数量<input name="repeat_max" type="number" value="8"></label>
          </div>
        </details>
        <div><button class="small">新增问题</button></div>
      </form>
    </details>
  </div>`;
}

function renderFieldEditForm(section, fieldItem) {
  return `<details class="field-config" data-sort-field="${fieldItem.id}" data-sort-section-id="${section.id}">
    <summary><span class="drag-handle" draggable="true" data-drag-field="${fieldItem.id}" data-drag-section="${section.id}" title="拖拽调整顺序">⠿</span>${esc(fieldItem.title_zh || fieldItem.title_en || fieldItem.field_key)} <span>${esc(fieldTypeOptionsLabel(fieldItem.field_type))}</span></summary>
    <form class="form-grid edit-field" data-section-id="${section.id}" data-field-id="${fieldItem.id}">
      <label>问题标题<input name="title_zh" value="${esc(fieldItem.title_zh || fieldItem.title_en || "")}" required></label>
      <label>问题类型<select name="field_type">${fieldTypeOptions(fieldItem.field_type)}</select></label>
      <label>说明文字（可选）<input name="help_zh" value="${esc(fieldItem.help_zh || "")}"></label>
      <label>小标题（可选）<input name="subsection_zh" value="${esc(fieldItem.subsection_zh || "")}"></label>
      <label class="full">选项（每行一个）<textarea name="options_text">${esc(optionsToText(fieldItem.options_json))}</textarea></label>
      <label><span><input type="checkbox" name="is_required" ${fieldItem.is_required ? "checked" : ""}> 客户必须完成</span></label>
      <label><span><input type="checkbox" name="is_active" ${fieldItem.is_active !== false ? "checked" : ""}> 在客户入口显示</span></label>
      <details class="full advanced-config"><summary>高级条件与重复设置</summary>
        <div class="form-grid compact-form">
          <label>系统 Key<input value="${esc(fieldItem.field_key || "")}" disabled></label>
          <label>依赖的问题 Key<input name="condition_field" value="${esc(fieldItem.condition_field || "")}"></label>
          <label>触发值<input name="condition_value" value="${esc(fieldItem.condition_value || "")}"></label>
          <label>重复组 Key<input name="repeat_group" value="${esc(fieldItem.repeat_group || "")}"></label>
          <label>重复字段 Key<input name="repeat_base_key" value="${esc(fieldItem.repeat_base_key || "")}"></label>
          <label>重复项名称<input name="repeat_label_zh" value="${esc(fieldItem.repeat_label_zh || "")}"></label>
          <label>最多可添加数量<input name="repeat_max" type="number" value="${Number(fieldItem.repeat_max || 8)}"></label>
        </div>
      </details>
      <div class="row-actions"><button class="small primary">保存问题</button><button type="button" class="small danger" data-action="delete-field" data-section-id="${section.id}" data-field-id="${fieldItem.id}">删除问题</button></div>
    </form>
  </details>`;
}

function renderGuideEditForm(item) {
  return `<form class="list-item edit-guide" data-id="${item.id}">
    <label>指南标题<input name="title_zh" value="${esc(item.title_zh || item.title_en || "")}" required></label>
    <label>指南内容<textarea name="body_zh" required>${esc(item.body_zh || item.body_en || "")}</textarea></label>
    <div class="row-actions"><button class="small primary">保存</button><button type="button" class="small danger" data-action="delete-guide" data-id="${item.id}">删除</button></div>
  </form>`;
}

function renderSampleEditForm(item) {
  return `<form class="list-item edit-sample" data-id="${item.id}">
    <label>样本名称<input name="title_zh" value="${esc(item.title_zh || item.title_en || "")}" required></label>
    <label>类型<select name="sample_type" data-action="sample-type">${[["link", "链接"], ["image", "图片"], ["pdf", "PDF"], ["video", "视频"]].map(([type, label]) => `<option value="${type}" ${item.sample_type === type ? "selected" : ""}>${label}</option>`).join("")}</select></label>
    ${renderSampleSourceFields(item)}
    <div class="row-actions"><button class="small primary">保存</button><button type="button" class="small danger" data-action="delete-sample" data-id="${item.id}">删除</button></div>
  </form>`;
}

function sampleFileAccept(type) {
  return {
    image: ".png,.jpg,.jpeg,.gif,.webp,image/*",
    pdf: ".pdf,application/pdf",
    video: ".mp4,.webm,.mov,video/*"
  }[type] || "";
}

function sampleAssetUrl(item) {
  if (!item.asset_id) return safeUrl(item.url);
  const portalToken = route().name === "portal" ? route().id : "";
  return `/api/content-assets/${encodeURIComponent(item.asset_id)}${portalToken ? `?portal_token=${encodeURIComponent(portalToken)}` : ""}`;
}

function renderSampleSourceFields(item) {
  const isLink = item.sample_type === "link";
  const asset = item.asset_id ? byId("contentAssets", item.asset_id) : null;
  return `<label data-sample-url class="${isLink ? "" : "is-hidden"}">链接地址<input name="url" value="${esc(item.url || "")}" ${isLink ? "required" : ""}></label>
    <label data-sample-file class="${isLink ? "is-hidden" : ""}">上传文件
      <input name="sample_file" type="file" accept="${esc(sampleFileAccept(item.sample_type))}" ${!isLink && !asset ? "required" : ""}>
      ${asset ? `<small>当前文件：<a href="${esc(sampleAssetUrl(item))}" target="_blank">${esc(asset.original_filename || "查看文件")}</a>。不选择新文件将保留当前文件。</small>` : `<small>图片、PDF 或视频会上传并保存在系统文件目录中。</small>`}
    </label>`;
}

function renderReviews() {
  const caseIds = new Set(visibleCases().map((item) => item.id));
  const reqs = db.documentRequirements.filter((item) => caseIds.has(item.case_id) && ["Uploaded", "Need Revision"].includes(item.status) && (!state.reviewFilter || item.status === state.reviewFilter));
  return `
    <div class="panel">
      <div class="section-title"><h2>上传审核队列</h2><label class="inline-filter">显示<select data-action="review-filter"><option value="">全部待处理</option><option value="Uploaded" ${state.reviewFilter === "Uploaded" ? "selected" : ""}>新上传</option><option value="Need Revision" ${state.reviewFilter === "Need Revision" ? "selected" : ""}>已要求修改</option></select></label></div>
      <table class="table">
        <thead><tr><th>案件</th><th>客户</th><th>材料</th><th>状态</th><th>文件</th><th>备注</th><th>操作</th></tr></thead>
        <tbody>
          ${reqs.map((reqItem) => {
            const c = byId("cases", reqItem.case_id);
            const customer = byId("customers", c.customer_id);
            const docItem = byId("documentTemplates", reqItem.document_template_id);
            const file = reqItem.final_file_version_id ? byId("fileVersions", reqItem.final_file_version_id) : null;
            return `<tr>
              <td><a href="#/case/${c.id}">${esc(c.case_number)}</a></td>
              <td>${esc(customer.display_name)}</td>
              <td>${tx(docItem)}</td>
              <td>${pill(reqItem.status)}</td>
              <td>${file ? renderFileLink(file) : "-"}</td>
              <td>${esc(reqItem.revision_note || "")}</td>
              <td class="row-actions">
                <button class="small primary" data-action="approve-doc" data-id="${reqItem.id}">${L("approve")}</button>
                <button class="small warning" data-action="revise-doc" data-id="${reqItem.id}">${L("revision")}</button>
              </td>
            </tr>`;
          }).join("") || `<tr><td colspan="7"><div class="empty">目前没有等待审核的上传文件。</div></td></tr>`}
        </tbody>
      </table>
    </div>
  `;
}

function missingItemsForCase(caseItem) {
  const information = db.caseInformationStatuses
    .filter((item) => item.case_id === caseItem.id && item.status !== "Completed")
    .map((item) => tx(byId("sections", item.section_id)))
    .filter(Boolean);
  const documents = db.documentRequirements
    .filter((item) => item.case_id === caseItem.id && ["Not Completed", "Need Revision", "Expired"].includes(item.status))
    .map((item) => {
      const name = tx(byId("documentTemplates", item.document_template_id));
      return item.revision_note ? `${name}: ${item.revision_note}` : name;
    })
    .filter(Boolean);
  return { information, documents };
}

function followUpMessage(caseItem) {
  const customer = byId("customers", caseItem.customer_id);
  const missing = missingItemsForCase(caseItem);
  const lines = [
    `${customer?.display_name || ""}，您好：`,
    "",
    "请继续完成资料收集系统中的任务，以下内容尚未完成：",
    ...missing.information.map((item) => `- 客户信息：${item}`),
    ...missing.documents.map((item) => `- 材料：${item}`),
    "",
    `客户链接：${location.origin}${location.pathname}#/portal/${caseItem.portal_token}/welcome`,
    "",
    "如有疑问，请联系您的顾问。"
  ];
  return lines.join("\n");
}

function renderFollowUps() {
  const rows = visibleCases()
    .map((caseItem) => ({ caseItem, completion: caseCompletion(caseItem), missing: missingItemsForCase(caseItem) }))
    .filter(({ caseItem, completion }) => caseItem.status !== "Completed" && completion.infoOpen + completion.docOpen > 0)
    .sort((a, b) => new Date(a.caseItem.last_reminded_at || a.caseItem.created_at) - new Date(b.caseItem.last_reminded_at || b.caseItem.created_at));
  return `<div class="panel">
    <div class="section-title"><div><h2>客户完成情况跟进</h2><p class="muted">第一阶段记录提醒并生成可复制的通知内容，由顾问手动发送，不接入微信自动发送。</p></div><span class="pill warn">${rows.length} 项待跟进</span></div>
    <div class="table-scroll"><table class="table followup-table">
      <thead><tr><th>案件</th><th>客户</th><th>跟进日期</th><th>仍未完成</th><th>最近联系</th><th>操作</th></tr></thead>
      <tbody>${rows.map(({ caseItem, completion, missing }) => {
        const customer = byId("customers", caseItem.customer_id);
        const baseDate = caseItem.last_reminded_at || caseItem.created_at;
        const due = new Date(baseDate || Date.now());
        due.setDate(due.getDate() + 7);
        const overdue = due.getTime() <= Date.now();
        return `<tr>
          <td><a href="#/case/${caseItem.id}">${esc(caseItem.case_number)}</a><br><span class="muted tiny">${tx(byId("caseTypes", caseItem.case_type_id))}</span></td>
          <td>${esc(customer?.display_name || "")}</td>
          <td><span class="pill ${overdue ? "danger" : "warn"}">${due.toLocaleDateString("zh-CN")}</span></td>
          <td><strong>${completion.infoOpen + completion.docOpen}</strong><br><span class="muted tiny">${missing.information.length} 项信息 · ${missing.documents.length} 项材料</span></td>
          <td>${caseItem.last_reminded_at ? new Date(caseItem.last_reminded_at).toLocaleString("zh-CN") : "尚未联系"}</td>
          <td class="row-actions"><button class="small" data-action="copy-followup" data-case="${caseItem.id}">复制通知</button><button class="small primary" data-action="mark-contacted" data-case="${caseItem.id}">标记已联系</button></td>
        </tr>`;
      }).join("") || `<tr><td colspan="6"><div class="empty">目前没有需要跟进的客户。</div></td></tr>`}</tbody>
    </table></div>
  </div>`;
}

function renderSettings() {
  const logs = (db.auditLogs || []).slice(0, 30);
  return `<div class="grid two">
    <div class="panel">
      <div class="section-title"><div><h2>公司信息</h2><p class="muted">这些内容会显示在顾问工作台和客户入口。</p></div></div>
      <form id="system-settings" class="form-grid">
        <label>顾问工作台名称<input name="company_name" value="${esc(db.settings?.company_name || "信息收集与案件管理系统")}" required></label>
        <label>客户入口名称<input name="portal_name" value="${esc(db.settings?.portal_name || "信息收集与案件管理系统")}" required></label>
        <label>支持邮箱<input name="support_email" type="email" value="${esc(db.settings?.support_email || "")}"></label>
        <label>联系电话<input name="support_phone" value="${esc(db.settings?.support_phone || "")}"></label>
        <div class="full"><button class="primary">保存公司信息</button></div>
      </form>
    </div>
    <div class="panel">
      <div class="section-title"><div><h2>备份与交付</h2><p class="muted">每次甲方验收前，请下载完整配置和数据备份。</p></div></div>
      <div class="handoff-actions">
        <button class="primary" data-action="export-data">下载 JSON 备份</button>
        <label class="file-action">导入 JSON 备份<input type="file" accept="application/json,.json" data-action="import-data"></label>
      </div>
      <div class="notice"><strong>共享工作区已启用</strong><p>员工账户、案件、客户入口答案、材料状态和后台配置均保存在服务器。浏览器仅保留恢复缓存。正式部署可通过 <code>DATABASE_URL</code> 使用 PostgreSQL。</p></div>
      <details class="danger-zone"><summary>恢复验收样本数据</summary><p>此操作会替换所有员工和客户入口当前使用的共享工作区。</p><button class="danger" data-action="reset-demo">恢复样本数据</button></details>
    </div>
    <div class="panel full-span">
      <div class="section-title"><div><h2>验收清单</h2><p class="muted">交付时请与老板和顾问团队共同核对。</p></div></div>
      <div class="acceptance-grid">
        <div><strong>顾问流程</strong><span>创建客户、创建案件、修改材料来源、审核、要求修改和发送跟进通知。</span></div>
        <div><strong>客户流程</strong><span>多案件客户入口、信息复用、引导式表单、文件替换、指南/样本、重新上传和进度提醒。</span></div>
        <div><strong>业务配置</strong><span>信息部分、问题、材料、指南、样本、CAQ 分类和有效期规则。</span></div>
        <div><strong>正式上线条件</strong><span>HTTPS、持久数据库和上传目录、恶意文件扫描、备份恢复测试与运行监控。</span></div>
      </div>
    </div>
    <div class="panel full-span">
      <div class="section-title"><h2>最近配置记录</h2></div>
      <table class="table"><thead><tr><th>时间</th><th>员工</th><th>操作</th><th>摘要</th></tr></thead><tbody>${logs.map((log) => `<tr><td>${new Date(log.created_at).toLocaleString("zh-CN")}</td><td>${esc(byId("users", log.user_id)?.name || "系统")}</td><td>${esc(auditActionLabel(log.action))}</td><td>${esc(auditSummaryLabel(log.summary || ""))}</td></tr>`).join("") || `<tr><td colspan="4"><div class="empty">尚未记录配置修改。</div></td></tr>`}</tbody></table>
    </div>
  </div>`;
}

function renderPortal(token, tab) {
  const c = db.cases.find((item) => item.portal_token === token);
  if (!c) return `<div class="ircc-page"><div class="ircc-main"><div class="empty">链接无效或已失效，请联系您的顾问。</div></div></div>`;
  const customer = byId("customers", c.customer_id);
  const type = byId("caseTypes", c.case_type_id);
  if (tab === "signed-out") return renderPortalSignedOut(c, customer);
  if (tab === "welcome") return renderIrccApplicationHome(c, customer, type);
  return renderIrccCaseWorkspace(c, customer, type, tab);
}

function renderIrccHeader(customer, token) {
  return `
    <header class="gc-header">
      <div class="gc-inner">
        <div class="gc-brand">
          <span class="gc-flag" aria-hidden="true"><span></span><span></span></span>
          <strong>${esc(db.settings?.portal_name || "信息收集与案件管理系统")}</strong>
        </div>
        <span class="gc-portal-label">客户资料收集入口</span>
      </div>
    </header>
    <div class="gc-rule"></div>
    <div class="ircc-session">
      <span>当前客户：${esc(customer.email || customer.display_name)}</span>
      <a href="#/portal/${esc(token)}/signed-out">退出</a>
    </div>
  `;
}

function portalApplicationStatus(caseItem) {
  if (caseItem.status === "Completed") return "Completed";
  if (["Submitted", "Ready for Submission"].includes(caseItem.status)) return "Submitted";
  return "Initiated";
}

function renderIrccApplicationHome(c, customer, type) {
  const customerCases = db.cases
    .filter((item) => item.customer_id === customer.id)
    .sort((a, b) => new Date(b.updated_at || b.created_at || 0) - new Date(a.updated_at || a.created_at || 0));
  const categoryOptions = [...new Set(customerCases.map((caseItem) => tx(byId("caseTypes", caseItem.case_type_id))).filter(Boolean))];
  const visibleCases = customerCases.filter((caseItem) => {
    const appStatus = portalApplicationStatus(caseItem);
    const category = tx(byId("caseTypes", caseItem.case_type_id));
    return (!state.portalStatusFilter || state.portalStatusFilter === appStatus) && (!state.portalCategoryFilter || state.portalCategoryFilter === category);
  });
  return `
    <div class="ircc-page">
      ${renderIrccHeader(customer, c.portal_token)}
      <nav class="gc-tabs"><span class="active">我的案件</span></nav>
      <main class="ircc-main my-apps">
        <h1>我的案件</h1>
        <div class="ircc-filters">
          <label>状态<select data-action="portal-status-filter"><option value="">全部</option><option value="Initiated" ${state.portalStatusFilter === "Initiated" ? "selected" : ""}>资料收集中</option><option value="Submitted" ${state.portalStatusFilter === "Submitted" ? "selected" : ""}>已交顾问</option><option value="Completed" ${state.portalStatusFilter === "Completed" ? "selected" : ""}>已完成</option></select></label>
          <label>案件类型<select data-action="portal-category-filter"><option value="">全部</option>${categoryOptions.map((category) => `<option value="${esc(category)}" ${state.portalCategoryFilter === category ? "selected" : ""}>${esc(category)}</option>`).join("")}</select></label>
        </div>
        <table class="ircc-table applications-table">
          <thead>
            <tr>
              <th>案件编号</th>
              <th>案件类型</th>
              <th>最近更新</th>
              <th>提交日期</th>
              <th>状态</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            ${visibleCases.map((caseItem) => {
              const caseType = byId("caseTypes", caseItem.case_type_id);
              const isSubmitted = ["Submitted", "Completed"].includes(caseItem.status);
              const submittedDate = isSubmitted ? new Date(caseItem.updated_at).toLocaleDateString("zh-CN") : "";
              const appStatus = portalApplicationStatus(caseItem);
              return `<tr>
                <td><strong>${esc(caseItem.case_number)}</strong><br><span class="muted">${esc(customer.display_name)}</span></td>
                <td>${tx(caseType)}</td>
                <td>${new Date(caseItem.updated_at).toLocaleDateString("zh-CN")}</td>
                <td>${submittedDate}</td>
                <td><span class="ircc-status initiated">${appStatus === "Completed" ? "已完成" : appStatus === "Submitted" ? "已交顾问" : "资料收集中"}</span></td>
                <td class="ircc-actions"><a href="#/portal/${esc(caseItem.portal_token)}/information"><button class="ircc-primary">进入</button></a></td>
              </tr>`;
            }).join("") || `<tr><td colspan="6">没有符合筛选条件的案件。</td></tr>`}
          </tbody>
        </table>
        <p class="ircc-disclaimer">本系统由顾问公司用于收集客户信息和材料，并非加拿大政府网站。最终审核和案件判断由顾问完成。</p>
      </main>
    </div>
  `;
}

function renderPortalSignedOut(c, customer) {
  return `
    <div class="ircc-page">
      ${renderIrccHeader(customer, c.portal_token)}
      <main class="ircc-main my-apps">
        <h1>您已退出</h1>
        <p class="ircc-lead">您可以关闭本页面。需要继续填写时，请再次打开顾问发送给您的专属链接。</p>
        <a href="#/portal/${esc(c.portal_token)}/welcome"><button class="ircc-primary">返回资料收集页面</button></a>
      </main>
    </div>
  `;
}

function renderIrccCaseWorkspace(c, customer, type, tab) {
  const reqs = db.documentRequirements.filter((item) => item.case_id === c.id && item.status !== "Disabled");
  const progress = caseCompletion(c).percent;
  const sectionRows = informationRowsForCase(c);
  const normalizedTab = ({ forms: "information", pdf: "documents", reuse: "information", revisions: "documents", timeline: "review" })[tab] || tab || "information";
  const pageRenderers = {
    information: () => renderIrccDigitalForms(c),
    documents: () => renderIrccSupportingDocuments(c),
    additional: () => renderIrccAdditionalForms(c),
    review: () => renderPortalTimeline(c)
  };
  const isSectionPage = normalizedTab?.startsWith("section-");
  const body = isSectionPage
    ? renderInformationSectionPage(c, normalizedTab.replace("section-", ""))
    : pageRenderers[normalizedTab]?.() || renderIrccDigitalForms(c);
  const informationDone = sectionRows.filter((item) => item.status === "Completed").length;
  const documentDone = reqs.filter((item) => ["Uploaded", "Approved", "Company Preparing"].includes(item.status)).length;
  const additionalDone = additionalFormsForCase(c).filter((item) => item.file_version_id).length;
  const primaryStep = (id, number, label, detail, count) => `<a class="portal-nav-primary ${normalizedTab === id || (id === "information" && isSectionPage) ? "active" : ""}" href="#/portal/${esc(c.portal_token)}/${id}">
    <span><strong>${number}. ${esc(label)}</strong><small>${esc(detail)}</small></span><span class="step-dot">${esc(count)}</span>
  </a>`;
  const sectionGroups = groupedInformationSections(sectionRows.map((row) => byId("sections", row.section_id)).filter(Boolean));
  return `
    <div class="ircc-page">
      ${renderIrccHeader(customer, c.portal_token)}
      <main class="ircc-workspace">
        <aside class="ircc-side">
          <a class="back-link" href="#/portal/${esc(c.portal_token)}/welcome">‹ 返回我的案件</a>
          <h2>完成资料收集</h2>
          ${primaryStep("information", 1, "填写信息", "按步骤完成在线问题", `${informationDone}/${sectionRows.length}`)}
          <div class="portal-section-links">
            ${sectionGroups.map((group) => `<div class="portal-section-category"><span>${esc(group.title_zh)}</span>${group.sections.map((section) => {
              const row = sectionRows.find((item) => item.section_id === section.id);
              const id = `section-${section.id}`;
              return `<a class="portal-section-link ${normalizedTab === id ? "active" : ""}" href="#/portal/${esc(c.portal_token)}/${id}">
                <span>${esc(portalSectionTitle(section))}</span><span class="step-dot">${row?.status === "Completed" ? "✓" : ""}</span>
              </a>`;
            }).join("")}</div>`).join("")}
          </div>
          ${primaryStep("documents", 2, "必需材料", "上传或复用顾问要求的文件", `${documentDone}/${reqs.length}`)}
          ${primaryStep("additional", 3, "补充材料", "仅用于顾问要求或需要额外提交的文件", String(additionalDone || ""))}
          ${primaryStep("review", 4, "检查并完成", "检查遗漏并提交给顾问", `${progress}%`)}
          <div class="progress-card">
            <strong>已完成 ${progress}%</strong>
            <div class="progress-bar"><span style="width:${progress}%"></span></div>
            <small>${esc(c.case_number)} · ${tx(type)}</small>
          </div>
        </aside>
        <section class="ircc-content">${body}</section>
      </main>
    </div>
  `;
}

function portalSectionTitle(section) {
  return String(section?.title_zh || section?.title_en || "信息").replace(/^Section\s+\d+\s*[-–:]\s*/i, "");
}

function digitalFormsForCase(c) {
  const rows = informationRowsForCase(c);
  return rows.map((row) => {
    const section = byId("sections", row.section_id);
    const previous = row.reuse_decision === "pending" ? latestSnapshot(c.customer_id, row.section_id) : null;
    return {
      id: row.id,
      section_id: row.section_id,
      title: portalSectionTitle(section),
      description: section?.description_zh || section?.description_en || "请完成本案所需信息。",
      previous,
      status: row.status === "Completed" ? "Complete" : previous ? "Confirm previous answers" : row.snapshot_id ? "In progress" : "Not started"
    };
  });
}

function additionalFormsForCase(c) {
  const key = `additional_${c.id}`;
  if (!db[key]) {
    db[key] = [];
    saveDb();
  }
  let changed = false;
  db[key].forEach((row) => {
    if (row.document_template_id) return;
    if (row.form_number === "IMM 5476") row.document_template_id = "doc-representative-form";
    else row.document_template_id = "additional-other";
    changed = true;
  });
  if (changed) saveDb();
  return db[key];
}

function supplementaryDocumentOptions(c) {
  const onlineIds = onlineFormDocumentIds();
  const requiredIds = new Set(db.documentRequirements.filter((item) => item.case_id === c.id && item.status !== "Disabled").map((item) => item.document_template_id));
  return db.documentTemplates
    .filter((item) => item.is_active !== false && !onlineIds.has(item.id))
    .sort((a, b) => String(a.category_en || "").localeCompare(String(b.category_en || "")) || (a.sort_order || 0) - (b.sort_order || 0))
    .map((item) => ({ item, alreadyRequired: requiredIds.has(item.id) }));
}

function irccFormStatus(status) {
  if (status === "Complete" || status === "Approved") return `<span class="ircc-status complete">已完成</span>`;
  if (status === "Uploaded") return `<span class="ircc-status progress">已上传，待顾问审核</span>`;
  if (status === "Need Revision") return `<span class="ircc-status revision">需要重新提交</span>`;
  if (status === "Not started" || status === "Not Completed") return `<span class="ircc-status not-started">未开始</span>`;
  if (status === "Confirm previous answers") return `<span class="ircc-status initiated">请确认旧信息</span>`;
  return `<span class="ircc-status initiated">进行中</span>`;
}

function renderIrccDigitalForms(c) {
  const forms = digitalFormsForCase(c);
  const groups = [];
  forms.forEach((form) => {
    const section = byId("sections", form.section_id);
    const category = section?.category_zh || "其他信息";
    let group = groups.find((item) => item.category === category);
    if (!group) {
      group = { category, forms: [] };
      groups.push(group);
    }
    group.forms.push(form);
  });
  return `
    <h1>填写客户信息</h1>
    <p class="ircc-lead">请按分类逐项完成。系统找到旧资料时，您可以直接确认继续使用，不需要重复填写。</p>
    <table class="ircc-table forms-table">
      <thead><tr><th>信息分类</th><th>需要填写的内容</th><th>状态</th><th>操作</th></tr></thead>
      <tbody>
        ${groups.map((group) => `<tr class="ircc-category-row"><td colspan="4">${esc(group.category)}</td></tr>${group.forms.map((form) => `<tr>
          <td><strong>${esc(form.title)}</strong></td>
          <td>${esc(form.description)}</td>
          <td>${irccFormStatus(form.status)}</td>
          <td><div class="portal-task-actions">
            ${form.previous ? `<button class="ircc-secondary" data-action="reuse-info" data-case="${c.id}" data-section="${form.section_id}" data-snapshot="${form.previous.id}">沿用旧信息</button>` : ""}
            <a href="#/portal/${esc(c.portal_token)}/section-${esc(form.section_id)}"><button class="ircc-primary">${form.status === "Not started" ? "开始填写" : "查看或修改"}</button></a>
          </div></td>
        </tr>`).join("")}`).join("")}
      </tbody>
    </table>
  `;
}

function renderInformationSectionPage(c, sectionId) {
  const section = byId("sections", sectionId);
  if (!section) return `<div class="empty">未找到该信息分类。</div>`;
  const row = db.caseInformationStatuses.find((item) => item.case_id === c.id && item.section_id === section.id);
  const snap = row?.snapshot_id ? byId("informationSnapshots", row.snapshot_id) : latestSnapshot(c.customer_id, section.id);
  const values = snap?.values_json || {};
  return `
    <section class="ircc-inline-form section-page">
      <a class="section-return-link" href="#/portal/${esc(c.portal_token)}/information">‹ 返回全部信息分类</a>
      <h1>${esc(portalSectionTitle(section))}</h1>
      <p>${esc(section.description_zh || section.description_en || "请回答以下问题；仅在适用时显示补充问题。")}</p>
      ${state.portalSaveMessage && state.portalSaveMessage === section.id ? `<div class="save-message">已保存，本案信息已更新。</div>` : ""}
      <form class="portal-info-form questionnaire" data-questionnaire="true" data-case="${c.id}" data-section="${section.id}">
        ${renderQuestionnaireFields(section, values, c)}
        <div class="full"><button class="ircc-primary">保存并继续</button></div>
      </form>
    </section>
  `;
}

function renderIrccPdfForms(c) {
  return renderIrccSupportingDocuments(c);
}

function renderIrccSupportingDocuments(c) {
  const rows = db.documentRequirements.filter((item) => item.case_id === c.id && item.status !== "Disabled").sort((a, b) => a.sort_order - b.sort_order);
  const open = rows.filter((item) => ["Not Completed", "Need Revision", "Expired"].includes(item.status));
  const done = rows.filter((item) => !["Not Completed", "Need Revision", "Expired"].includes(item.status));
  return `
    <h1>必需材料</h1>
    <p class="ircc-lead">如果系统找到仍然有效且已通过顾问审核的旧文件，您可以直接复用；否则请上传本案要求的最新文件。</p>
    <h2 class="ircc-section-heading">待完成</h2>
    ${renderIrccDocumentUploadTable(c, open)}
    <h2 class="ircc-section-heading">已完成</h2>
    ${renderIrccDocumentUploadTable(c, done)}
  `;
}

function renderIrccDocumentUploadTable(c, rows) {
  const groups = requirementGroups(rows);
  return `
    <table class="ircc-table upload-table">
      <thead><tr><th>材料</th><th>要求</th><th>当前文件</th><th>操作</th></tr></thead>
      <tbody>
        ${groups.map((group) => `<tr class="ircc-category-row"><td colspan="4">${esc(group.category)}</td></tr>
          ${group.rows.map(({ row, docItem }) => {
            const file = row.final_file_version_id ? byId("fileVersions", row.final_file_version_id) : null;
            const reusable = !file ? findReusableDocument(c, row) : null;
            return `<tr>
              <td><strong>${tx(docItem)}</strong><br><button class="link-button" data-action="show-guide" data-doc="${docItem.id}">查看指南 / 样本</button></td>
              <td>${tx(docItem, "description")}${row.revision_note ? `<p class="revision-note">${esc(row.revision_note)}</p>` : ""}</td>
              <td>${file ? `${renderFileLink(file, c.portal_token)}<br>${irccFormStatus(row.status)}` : reusable ? `<div class="reuse-file"><strong>找到已审核的旧文件</strong>${renderFileLink(reusable, c.portal_token)}<small>上传于 ${new Date(reusable.uploaded_at).toLocaleDateString("zh-CN")}</small></div>` : `<span class="muted">尚未选择文件</span>`}</td>
              <td>${row.source === "company" ? `<span class="ircc-status progress">公司正在准备</span>` : `<div class="portal-task-actions">
                ${reusable ? `<button class="ircc-secondary" data-action="reuse-document" data-case="${c.id}" data-req="${row.id}" data-file="${reusable.id}">使用旧文件</button>` : ""}
                ${renderPortalDropZone("document", c.id, row.id, file)}
              </div>`}</td>
            </tr>`;
          }).join("")}`).join("") || `<tr><td colspan="4">当前没有材料</td></tr>`}
      </tbody>
    </table>
  `;
}

function renderPortalDropZone(kind, caseId, rowId, file = null) {
  const isAdditional = kind === "additional";
  const rowAttribute = isAdditional ? `data-row="${esc(rowId)}"` : `data-req="${esc(rowId)}"`;
  const action = isAdditional ? "upload-additional" : "upload-doc";
  return `<label class="portal-drop-zone" data-upload-drop="${kind}" data-case="${esc(caseId)}" ${rowAttribute}>
    <span>${file ? "替换文件" : "上传文件"}</span>
    <small>拖拽到这里，或点击选择</small>
    <input type="file" data-action="${action}" data-case="${esc(caseId)}" ${rowAttribute}>
  </label>`;
}

function findReusableDocument(c, requirement) {
  const docItem = byId("documentTemplates", requirement.document_template_id);
  if (!docItem?.is_reusable) return null;
  const customerId = c.customer_id;
  return db.fileVersions
    .filter((file) => file.customer_id === customerId && file.case_id !== c.id && file.document_template_id === requirement.document_template_id && file.review_status === "Approved")
    .filter((file) => !file.expires_at || new Date(`${file.expires_at}T23:59:59`) >= new Date())
    .filter((file) => db.documentRequirements.some((row) => row.final_file_version_id === file.id && row.status === "Approved"))
    .sort((a, b) => new Date(b.uploaded_at || 0) - new Date(a.uploaded_at || 0))[0] || null;
}

function renderIrccAdditionalForms(c) {
  const rows = additionalFormsForCase(c);
  const options = supplementaryDocumentOptions(c);
  const optionGroups = [];
  options.forEach((option) => {
    const category = option.item.category_zh || option.item.category_en || "其他材料";
    let group = optionGroups.find((item) => item.category === category);
    if (!group) {
      group = { category, options: [] };
      optionGroups.push(group);
    }
    group.options.push(option);
  });
  return `
    <h1>补充材料</h1>
    <p class="ircc-lead">这里包含完整材料类型和“其他材料”。已经出现在“必需材料”中的文件不能重复添加。</p>
    <div class="ircc-search-row">
      <span class="search-icon">⌕</span>
      <select data-action="additional-select" data-case="${c.id}">
        <option value="">请选择材料类型</option>
        ${optionGroups.map((group) => `<optgroup label="${esc(group.category)}">${group.options.map(({ item, alreadyRequired }) => `<option value="${item.id}" ${alreadyRequired ? "disabled" : ""}>${esc(item.title_zh || item.title_en)}${alreadyRequired ? "（已在必需材料中）" : ""}</option>`).join("")}</optgroup>`).join("")}
        <option value="additional-other">其他材料</option>
      </select>
    </div>
    <table class="ircc-table upload-table">
      <thead><tr><th>材料类型</th><th>说明</th><th>当前文件</th><th>操作</th></tr></thead>
      <tbody>
        ${rows.map((row) => {
          const file = row.file_version_id ? byId("fileVersions", row.file_version_id) : null;
          const docItem = row.document_template_id !== "additional-other" ? byId("documentTemplates", row.document_template_id) : null;
          return `<tr>
            <td>${docItem ? `<strong>${esc(docItem.title_zh || docItem.title_en)}</strong>` : `<label class="additional-name">材料名称<input value="${esc(row.form_name || "其他材料")}" data-action="additional-name" data-row="${row.id}" maxlength="80"></label>`}</td>
            <td>${docItem ? esc(docItem.description_zh || docItem.description_en || "补充材料") : "请先填写清楚的材料名称，再上传文件。"}</td>
            <td>${file ? `${renderFileLink(file, c.portal_token)}<br>${irccFormStatus(file.review_status)}` : `<span class="muted">尚未选择文件</span>`}</td>
            <td><div class="portal-task-actions">${renderPortalDropZone("additional", c.id, row.id, file)}<button class="ircc-icon-button" title="移除这项补充材料" aria-label="移除这项补充材料" data-action="remove-additional" data-case="${c.id}" data-row="${row.id}">×</button></div></td>
          </tr>`;
        }).join("") || `<tr><td colspan="4"><div class="empty">尚未添加补充材料。只有在顾问要求或确实需要补交时，才从上方选择材料类型。</div></td></tr>`}
      </tbody>
    </table>
  `;
}

function renderPortalReuse(c) {
  const rows = informationRowsForCase(c);
  return `
    <div class="panel">
      <div class="section-title"><h2>旧信息复用确认</h2></div>
      <div class="list">
        ${rows.map((row) => {
          const section = byId("sections", row.section_id);
          const latest = latestSnapshot(c.customer_id, row.section_id);
          return `<div class="list-item ${row.reuse_decision === "pending" && latest ? "highlight" : ""}">
            <div class="section-title"><h3>${tx(section)}</h3>${pill(row.status)}</div>
            ${latest ? `<pre>${esc(JSON.stringify(latest.values_json, null, 2))}</pre>` : `<p class="muted">未找到旧信息，请完成本分类。</p>`}
            ${latest && row.reuse_decision === "pending" ? `<div class="row-actions"><button class="primary" data-action="reuse-info" data-case="${c.id}" data-section="${section.id}" data-snapshot="${latest.id}">信息仍然有效</button><a href="#/portal/${c.portal_token}/information"><button>修改</button></a></div>` : ""}
          </div>`;
        }).join("")}
      </div>
    </div>
  `;
}

function renderPortalInformation(c) {
  const rows = informationRowsForCase(c);
  return `
    <div class="grid">
      ${rows.map((row) => {
        const section = byId("sections", row.section_id);
        const snap = row.snapshot_id ? byId("informationSnapshots", row.snapshot_id) : latestSnapshot(c.customer_id, row.section_id);
        const values = snap?.values_json || {};
        return `<div class="panel">
          <div class="section-title"><h2>${tx(section)}</h2>${pill(row.status)}</div>
          <p class="muted">${tx(section, "description")}</p>
          ${state.portalSaveMessage && state.portalSaveMessage === section.id ? `<div class="save-message">已保存，本案信息已更新。</div>` : ""}
          <form class="portal-info-form questionnaire" data-questionnaire="true" data-case="${c.id}" data-section="${section.id}">
            ${renderQuestionnaireFields(section, values, c)}
            <div class="full"><button class="primary">${L("save")} ${tx(section)}</button></div>
          </form>
        </div>`;
      }).join("")}
    </div>
  `;
}

function renderQuestionnaireFields(section, values, caseItem = null) {
  const prefill = consultantInformationPrefill(caseItem);
  const mergedValues = { ...(values || {}), ...prefill };
  const fields = informationFieldsForCase(caseItem, section);
  const sectionFieldKeys = new Set((section.fields || []).map((fieldItem) => fieldItem.field_key));
  const hiddenPrefill = Object.entries(prefill)
    .filter(([fieldKey, value]) => sectionFieldKeys.has(fieldKey) && value !== "")
    .map(([fieldKey, value]) => `<input type="hidden" name="${esc(fieldKey)}" value="${esc(value)}">`)
    .join("");
  const groups = [];
  fields.forEach((fieldItem) => {
    const groupName = tx(fieldItem, "subsection") || "问题";
    let group = groups.find((item) => item.name === groupName);
    if (!group) {
      group = { name: groupName, fields: [] };
      groups.push(group);
    }
    group.fields.push(fieldItem);
  });
  return hiddenPrefill + groups.map((group) => {
    const repeatGroups = [];
    const normalFields = [];
    group.fields.forEach((fieldItem) => {
      if (!fieldItem.repeat_group) {
        normalFields.push(fieldItem);
        return;
      }
      let repeatGroup = repeatGroups.find((item) => item.code === fieldItem.repeat_group);
      if (!repeatGroup) {
        repeatGroup = { code: fieldItem.repeat_group, fields: [] };
        repeatGroups.push(repeatGroup);
      }
      repeatGroup.fields.push(fieldItem);
    });
    return `<section class="question-group">
      <h3>${esc(group.name)}</h3>
      ${normalFields.length ? `<div class="question-grid">
        ${normalFields.map((fieldItem) => renderField(fieldItem, mergedValues[fieldItem.field_key])).join("")}
      </div>` : ""}
      ${repeatGroups.map((repeatGroup) => renderRepeatGroup(repeatGroup.code, repeatGroup.fields, mergedValues)).join("")}
    </section>`;
  }).join("");
}

function repeatInputName(fieldItem, index) {
  const baseKey = fieldItem.repeat_base_key || fieldItem.field_key.replace(new RegExp(`^${escapeRegex(fieldItem.repeat_group)}_1_`), "");
  return `${fieldItem.repeat_group}_${index}_${baseKey}`;
}

function repeatGroupLabel(fieldItem) {
  return tx(fieldItem, "repeat_label") || fieldItem.repeat_label_en || fieldItem.repeat_group || "Item";
}

function repeatFieldTitle(fieldItem, index) {
  const label = repeatGroupLabel(fieldItem);
  const title = tx(fieldItem);
  if (!label) return title;
  const labelPattern = new RegExp(`${escapeRegex(label)}\\s*1`, "i");
  if (labelPattern.test(title)) return title.replace(labelPattern, `${label} ${index}`);
  return title.replace(/(\s)1(\s*-)/, `$1${index}$2`);
}

function repeatGroupCount(fields, values) {
  const first = fields[0] || {};
  const min = Number(first.repeat_min || 1);
  const max = Number(first.repeat_max || 8);
  let count = min;
  for (let index = 1; index <= max; index += 1) {
    const hasValues = fields.some((fieldItem) => {
      const value = values[repeatInputName(fieldItem, index)];
      return value !== undefined && value !== null && String(value).trim() !== "";
    });
    if (hasValues) count = index;
  }
  return Math.max(min, Math.min(count, max));
}

function renderRepeatGroup(groupCode, fields, values) {
  const sortedFields = fields.sort((a, b) => a.sort_order - b.sort_order);
  const first = sortedFields[0] || {};
  const label = repeatGroupLabel(first);
  const max = Number(first.repeat_max || 8);
  const count = repeatGroupCount(sortedFields, values);
  const conditionAttrs = first.condition_field ? `data-condition-field="${esc(first.condition_field)}" data-condition-value="${esc(first.condition_value)}"` : "";
  return `<div class="repeat-group-block" data-repeat-group="${esc(groupCode)}" ${conditionAttrs}>
    ${Array.from({ length: max }, (_, offset) => {
      const index = offset + 1;
      const hidden = index > count;
      return `<div class="repeat-instance ${hidden ? "is-hidden" : ""}" data-repeat-instance="${index}">
        <h4>${esc(label)} ${index}</h4>
        <div class="question-grid">
          ${sortedFields.map((fieldItem) => renderField(fieldItem, values[repeatInputName(fieldItem, index)], {
            name: repeatInputName(fieldItem, index),
            title: repeatFieldTitle(fieldItem, index),
            conditionField: fieldItem.repeat_condition_base_key ? `${groupCode}_${index}_${fieldItem.repeat_condition_base_key}` : "",
            conditionValue: fieldItem.repeat_condition_value || "",
            omitCondition: !fieldItem.repeat_condition_base_key,
            disabled: hidden
          })).join("")}
        </div>
      </div>`;
    }).join("")}
    <button type="button" class="add-repeat ${count >= max ? "is-hidden" : ""}" data-action="add-repeat-instance">+ 再添加一项</button>
  </div>`;
}

function renderField(fieldItem, value, options = {}) {
  const required = fieldItem.is_required ? "required" : "";
  const disabled = options.disabled ? "disabled" : "";
  const fieldName = options.name || fieldItem.field_key;
  const title = options.title || tx(fieldItem);
  const conditionField = options.conditionField || fieldItem.condition_field;
  const conditionValue = options.conditionValue || fieldItem.condition_value;
  const conditionAttrs = !options.omitCondition && conditionField ? `data-condition-field="${esc(conditionField)}" data-condition-value="${esc(conditionValue)}"` : "";
  const full = ["textarea", "yes_no"].includes(fieldItem.field_type) || String(title).length > 46;
  const label = `<span>${esc(title)}</span>`;
  const help = tx(fieldItem, "help") ? `<small>${tx(fieldItem, "help")}</small>` : "";
  const selectOptions = (fieldItem.options_json || []).map((option) => typeof option === "string" ? { value: option, label_en: option, label_zh: option } : option);
  const optionLabel = (option) => option[`label_${state.lang}`] || option.label_en || option.value;
  const wrap = (control) => `<label class="question-field ${full ? "full" : ""}" ${conditionAttrs}>${label}${help}${control}</label>`;
  if (fieldItem.field_type === "textarea") {
    return wrap(`<textarea name="${esc(fieldName)}" ${required} ${disabled}>${esc(value || "")}</textarea>`);
  }
  if (fieldItem.field_type === "checkbox") {
    return wrap(`<span class="checkbox-line"><input type="checkbox" name="${esc(fieldName)}" ${value ? "checked" : ""} ${disabled}> 是</span>`);
  }
  if (fieldItem.field_type === "select" || fieldItem.field_type === "yes_no") {
    return wrap(`<select name="${esc(fieldName)}" ${required} ${disabled}>
      <option value="">请选择</option>
      ${selectOptions.map((option) => `<option value="${esc(option.value)}" ${String(value || "") === String(option.value) ? "selected" : ""}>${esc(optionLabel(option))}</option>`).join("")}
    </select>`);
  }
  return wrap(`<input name="${esc(fieldName)}" type="${fieldItem.field_type === "date" ? "date" : fieldItem.field_type === "number" ? "number" : "text"}" value="${esc(value || "")}" ${required} ${disabled}>`);
}

function renderPortalDocuments(c) {
  const reqs = db.documentRequirements.filter((item) => item.case_id === c.id && item.status !== "Disabled").sort((a, b) => a.sort_order - b.sort_order);
  const open = reqs.filter((item) => ["Not Completed", "Need Revision", "Expired"].includes(item.status));
  const done = reqs.filter((item) => !["Not Completed", "Need Revision", "Expired"].includes(item.status));
  return `
    <div class="grid two">
      <div class="panel">
        <div class="section-title"><h2>${L("notCompleted")}</h2>${pill(open.length)}</div>
        <div class="list">${open.map((reqItem) => renderPortalDocCard(c, reqItem, true)).join("") || `<div class="empty">所有材料均已完成。</div>`}</div>
      </div>
      <div class="panel">
        <div class="section-title"><h2>${L("completed")}</h2>${pill(done.length)}</div>
        <div class="list">${done.map((reqItem) => renderPortalDocCard(c, reqItem, false)).join("") || `<div class="empty">尚无已完成材料。</div>`}</div>
      </div>
    </div>
  `;
}

function renderPortalDocCard(c, reqItem, highlight) {
  const docItem = byId("documentTemplates", reqItem.document_template_id);
  const file = reqItem.final_file_version_id ? byId("fileVersions", reqItem.final_file_version_id) : null;
  return `<div class="list-item ${highlight ? "highlight" : ""}">
    <div class="section-title"><h3>${tx(docItem)}</h3>${pill(reqItem.status)}</div>
    <p class="muted">${tx(docItem, "description")}</p>
    ${reqItem.revision_note ? `<p class="pill danger">${esc(reqItem.revision_note)}</p>` : ""}
    ${reqItem.source === "company" ? `<p class="pill blue">公司正在准备</p>` : ""}
    ${file ? `<span class="muted tiny">Current file: ${renderFileLink(file)}</span>` : ""}
    <div class="row-actions">
      <button data-action="show-guide" data-doc="${docItem.id}">${L("guide")} / ${L("sample")}</button>
      ${reqItem.source === "client" ? renderPortalDropZone("document", c.id, reqItem.id, file) : ""}
    </div>
  </div>`;
}

function renderPortalRevisions(c) {
  const reqs = db.documentRequirements.filter((item) => item.case_id === c.id && item.status === "Need Revision");
  return `
    <div class="panel">
      <div class="section-title"><h2>${L("revisions")}</h2></div>
      <div class="list">${reqs.map((reqItem) => renderPortalDocCard(c, reqItem, true)).join("") || `<div class="empty">目前没有修改要求。</div>`}</div>
    </div>
  `;
}

function renderPortalTimeline(c) {
  const completion = caseCompletion(c);
  const submitted = ["Client Submitted", "Consultant Reviewing", "Ready for Submission", "Submitted", "Completed"].includes(c.status);
  return `<div class="review-finish">
    <h1>检查并完成</h1>
    <p class="ircc-lead">请检查下方未完成项目。所有必填信息和材料完成后，将本次资料收集提交给顾问审核。</p>
    <div class="review-progress"><strong>已完成 ${completion.percent}%</strong><div class="progress-bar"><span style="width:${completion.percent}%"></span></div></div>
    ${renderCompletionReminder(c)}
    <div class="finish-actions">
      ${submitted ? `<div class="collection-submitted"><strong>已提交给顾问</strong><span>顾问会审核信息和材料，如需修改会联系您。</span></div>` : completion.infoOpen || completion.docOpen ? `<a href="#/portal/${esc(c.portal_token)}/${completion.infoOpen ? "information" : "documents"}"><button class="ircc-primary">继续完成待办</button></a>` : `<button class="ircc-primary large" data-action="finish-collection" data-case="${c.id}">提交给顾问</button>`}
    </div>
  </div>`;
}

function renderCompletionReminder(c, audience = "client") {
  const infoOpen = db.caseInformationStatuses
    .filter((item) => item.case_id === c.id && item.status !== "Completed")
    .map((item) => byId("sections", item.section_id))
    .filter(Boolean);
  const docOpen = db.documentRequirements
    .filter((item) => item.case_id === c.id && ["Not Completed", "Need Revision", "Expired"].includes(item.status))
    .map((item) => ({ requirement: item, doc: byId("documentTemplates", item.document_template_id) }))
    .filter((item) => item.doc);
  const consultantReminderDate = addDays(c.created_at, 7);
  return `
    <div class="reminder-timeline">
      <div class="section-title"><h2>${audience === "staff" ? "完成情况提醒" : "待办提醒"}</h2></div>
      <p class="muted">${audience === "staff" ? "下列项目仍未完成；案件创建一周后如仍未完成，请联系客户。" : "请尽快完成所有必填信息和材料。如一周后仍未完成，顾问会根据缺失项目与您联系。"}</p>
      <div class="reminder-block">
        <h3>仍需填写的信息</h3>
        ${infoOpen.length ? `<ul>${infoOpen.map((section) => `<li>${tx(section)}</li>`).join("")}</ul>` : `<div class="pill ok">所有信息均已完成</div>`}
      </div>
      <div class="reminder-block">
        <h3>仍需提交的材料</h3>
        ${docOpen.length ? `<ul>${docOpen.map(({ requirement, doc }) => `<li>${tx(doc)}${requirement.revision_note ? ` - ${esc(requirement.revision_note)}` : ""}</li>`).join("")}</ul>` : `<div class="pill ok">所有必需材料均已提交</div>`}
      </div>
      <div class="reminder-block consultant-note">
        <h3>${audience === "staff" ? "顾问跟进日期" : "后续跟进"}</h3>
        <p>${audience === "staff" ? `如客户在 ${consultantReminderDate} 前仍未完成，请按照上方缺失项目跟进。` : "如本次资料收集一周后仍未完成，系统会提醒顾问跟进。"}</p>
      </div>
    </div>
  `;
}

function renderTimeline(events) {
  return `<div class="timeline">${events.map((item) => `<div class="timeline-event"><strong>${tx(item)}</strong><br><span class="muted">${tx(item, "body")} · ${new Date(item.created_at).toLocaleString("zh-CN")}</span></div>`).join("") || `<div class="empty">暂无提醒。</div>`}</div>`;
}

function addDays(dateInput, days) {
  const date = new Date(dateInput || Date.now());
  date.setDate(date.getDate() + days);
  return date.toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric" });
}

function latestSnapshot(customerId, sectionId) {
  return db.informationSnapshots
    .filter((item) => item.customer_id === customerId && item.section_id === sectionId && item.is_active)
    .sort((a, b) => b.version - a.version)[0];
}

function normalizeFilename(customer, caseItem, docItem, original) {
  const ext = original.includes(".") ? original.split(".").pop() : "dat";
  const clean = (value) => String(value).replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");
  return `${clean(customer.customer_code)}_${clean(customer.display_name)}_${clean(tx(byId("caseTypes", caseItem.case_type_id)))}_${clean(tx(docItem))}.${ext}`;
}

function addTimeline(caseId, type, titleEn, titleZh, bodyEn, bodyZh, visible = true) {
  db.timelineEvents.push(event(uid(), caseId, type, titleEn, titleZh, bodyEn, bodyZh, visible));
}

function setFormError(form, message = "") {
  const error = form?.querySelector(".auth-error");
  if (!error) return;
  error.textContent = message;
  error.hidden = !message;
}

function setFormBusy(form, busy) {
  form?.querySelectorAll("button").forEach((button) => { button.disabled = busy; });
}

async function onStaffLogin(eventObj) {
  eventObj.preventDefault();
  const form = eventObj.target;
  setFormError(form);
  setFormBusy(form, true);
  try {
    const data = formData(form);
    const payload = await apiRequest("/api/auth/login", { method: "POST", body: JSON.stringify(data) });
    auth.user = payload.user;
    resetWorkspaceConnection();
    if (!auth.user.must_change_password) await loadStaffDirectory();
    window.location.hash = "#/clients";
    render();
  } catch (error) {
    setFormError(form, error.message);
    setFormBusy(form, false);
  }
}

async function onChangePassword(eventObj) {
  eventObj.preventDefault();
  const form = eventObj.target;
  const data = formData(form);
  setFormError(form);
  if (data.new_password !== data.confirm_password) {
    setFormError(form, "两次输入的新密码不一致。");
    return;
  }
  setFormBusy(form, true);
  try {
    const payload = await apiRequest("/api/auth/change-password", { method: "POST", body: JSON.stringify(data) });
    auth.user = payload.user;
    resetWorkspaceConnection();
    await loadStaffDirectory();
    const wasRequired = form.dataset.required === "true";
    window.location.hash = wasRequired ? "#/clients" : "#/account";
    render();
    notify("密码已更新，其他登录会话已退出。");
  } catch (error) {
    setFormError(form, error.message);
    setFormBusy(form, false);
  }
}

async function onLogout() {
  try {
    await apiRequest("/api/auth/logout", { method: "POST" });
  } catch {
    // Clear the local session view even if the server is already unavailable.
  }
  auth = { loaded: true, user: null, staffUsers: [], audit: [] };
  resetWorkspaceConnection();
  window.location.hash = "#/clients";
  render();
}

async function onAddStaffAccount(eventObj) {
  eventObj.preventDefault();
  const form = eventObj.target;
  setFormError(form);
  setFormBusy(form, true);
  try {
    await apiRequest("/api/staff-users", { method: "POST", body: JSON.stringify(formData(form)) });
    await loadStaffDirectory();
    render();
    notify("员工账户已创建，首次登录时必须修改密码。");
  } catch (error) {
    setFormError(form, error.message);
    setFormBusy(form, false);
  }
}

async function onEditStaffAccount(eventObj) {
  eventObj.preventDefault();
  const form = eventObj.target;
  const action = eventObj.submitter?.dataset.staffAction || "save";
  const id = form.dataset.id;
  const existing = auth.staffUsers.find((user) => user.id === id);
  setFormError(form);
  setFormBusy(form, true);
  try {
    if (action === "reset-password") {
      const temporaryPassword = form.elements.temporary_password.value;
      if (!temporaryPassword) throw new Error("请先输入新的临时密码。");
      await apiRequest(`/api/staff-users/${encodeURIComponent(id)}/reset-password`, { method: "POST", body: JSON.stringify({ temporary_password: temporaryPassword }) });
      await loadStaffDirectory();
      render();
      notify("临时密码已重置，该员工下次登录时必须修改密码。");
      return;
    }
    const payload = await apiRequest(`/api/staff-users/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({
        name: form.elements.name.value,
        email: form.elements.email.value,
        role: form.elements.role.value,
        is_active: form.elements.is_active?.checked ?? existing?.is_active ?? true
      })
    });
    if (auth.user.id === id) auth.user = payload.user;
    await loadStaffDirectory();
    render();
    notify("员工账户已保存。");
  } catch (error) {
    setFormError(form, error.message);
    setFormBusy(form, false);
  }
}

function bindAuthForms() {
  document.getElementById("staff-login")?.addEventListener("submit", onStaffLogin);
  document.getElementById("change-password")?.addEventListener("submit", onChangePassword);
  document.querySelectorAll("[data-action='logout']").forEach((button) => button.addEventListener("click", onLogout));
}

function reorderSectionFields(sectionId, sourceFieldId, targetFieldId) {
  if (!sectionId || !sourceFieldId || !targetFieldId || sourceFieldId === targetFieldId) return;
  const section = byId("sections", sectionId);
  if (!section) return;
  const fields = [...(section.fields || [])].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
  const sourceIndex = fields.findIndex((fieldItem) => fieldItem.id === sourceFieldId);
  const targetIndex = fields.findIndex((fieldItem) => fieldItem.id === targetFieldId);
  if (sourceIndex < 0 || targetIndex < 0) return;
  const [movedField] = fields.splice(sourceIndex, 1);
  fields.splice(targetIndex, 0, movedField);
  fields.forEach((fieldItem, index) => {
    fieldItem.sort_order = index + 1;
  });
  section.fields = fields;
  section.updated_at = new Date().toISOString();
  recordAudit("reorder", "information_field", movedField.id, `调整问题顺序：${movedField.title_zh || movedField.title_en || movedField.field_key}`);
  saveDb();
  render();
  notify("问题顺序已更新。");
}

function bindFieldSorting() {
  document.querySelectorAll("[data-drag-field]").forEach((handle) => {
    handle.addEventListener("dragstart", (eventObj) => {
      eventObj.dataTransfer.effectAllowed = "move";
      eventObj.dataTransfer.setData("text/plain", JSON.stringify({
        sectionId: handle.dataset.dragSection,
        fieldId: handle.dataset.dragField
      }));
      handle.closest("[data-sort-field]")?.classList.add("is-dragging");
    });
    handle.addEventListener("dragend", () => {
      document.querySelectorAll("[data-sort-field]").forEach((row) => row.classList.remove("is-dragging", "is-drag-over"));
    });
  });
  document.querySelectorAll("[data-sort-field]").forEach((target) => {
    target.addEventListener("dragover", (eventObj) => {
      eventObj.preventDefault();
      eventObj.dataTransfer.dropEffect = "move";
      target.classList.add("is-drag-over");
    });
    target.addEventListener("dragleave", () => target.classList.remove("is-drag-over"));
    target.addEventListener("drop", (eventObj) => {
      eventObj.preventDefault();
      target.classList.remove("is-drag-over");
      try {
        const source = JSON.parse(eventObj.dataTransfer.getData("text/plain"));
        if (source.sectionId !== target.dataset.sortSectionId) return;
        reorderSectionFields(source.sectionId, source.fieldId, target.dataset.sortField);
      } catch {
        notify("无法调整问题顺序，请重新拖动。", "danger");
      }
    });
  });
}

function bindBackofficeForms() {
  bindAuthForms();
  document.querySelectorAll("[data-action='reset-demo']").forEach((el) => el.addEventListener("click", () => {
    if (!confirm("确定恢复验收样本数据吗？这会替换所有员工和客户入口当前使用的共享工作区。")) return;
    db = migrateDb(seedDb());
    saveDb();
    render();
    notify("正在恢复共享工作区的验收样本数据。");
  }));
  document.querySelectorAll("[data-action='copy-portal']").forEach((el) => el.addEventListener("click", async () => {
    const link = `${location.origin}${location.pathname}#/portal/${el.dataset.token}/welcome`;
    await navigator.clipboard?.writeText(link);
    notify("客户入口链接已复制。");
  }));
  document.querySelectorAll("[data-action='content-tab']").forEach((el) => el.addEventListener("click", () => {
    state.contentTab = el.dataset.tab;
    render();
  }));
  document.querySelectorAll("[data-action='select-create-customer']").forEach((el) => el.addEventListener("change", (e) => {
    state.createCaseCustomerId = e.target.value;
  }));
  document.querySelectorAll("[data-action='select-create-case-type']").forEach((el) => el.addEventListener("change", (eventObj) => {
    state.createCaseTypeId = eventObj.target.value;
    render();
  }));
  document.querySelectorAll("[data-action='select-guide-doc']").forEach((el) => el.addEventListener("change", (e) => {
    state.guideDocId = e.target.value;
    render();
  }));
  document.querySelectorAll("[data-action='select-section-category']").forEach((el) => el.addEventListener("change", (e) => {
    state.sectionCategoryCode = e.target.value;
    state.selectedSectionId = "";
    render();
  }));
  document.querySelectorAll("[data-action='select-section-editor']").forEach((el) => el.addEventListener("change", (e) => {
    state.selectedSectionId = e.target.value;
    render();
  }));
  document.getElementById("document-library-filter")?.addEventListener("submit", (eventObj) => {
    eventObj.preventDefault();
    const data = formData(eventObj.target);
    state.documentCategoryFilter = data.category || "";
    state.documentSearch = data.search?.trim() || "";
    render();
  });
  document.querySelectorAll("[data-action='clear-document-filter']").forEach((button) => button.addEventListener("click", () => {
    state.documentCategoryFilter = "";
    state.documentSearch = "";
    render();
  }));
  document.querySelectorAll("[data-action='select-rule-case-type']").forEach((el) => el.addEventListener("change", (eventObj) => {
    state.selectedRuleCaseTypeId = eventObj.target.value;
    state.selectedRuleSetId = "";
    state.selectedDecisionQuestionId = "";
    state.ruleValidationErrors = [];
    render();
  }));
  document.querySelectorAll("[data-action='select-rule-set']").forEach((el) => el.addEventListener("change", (eventObj) => {
    state.selectedRuleSetId = eventObj.target.value;
    state.selectedDecisionQuestionId = "";
    state.ruleValidationErrors = [];
    render();
  }));
  document.querySelectorAll("[data-action='select-decision-question']").forEach((el) => el.addEventListener("change", (eventObj) => {
    state.selectedDecisionQuestionId = eventObj.target.value;
    render();
  }));
  document.querySelectorAll("[data-action='create-rule-draft']").forEach((button) => button.addEventListener("click", () => createDecisionRuleDraft(button.dataset.id)));
  document.querySelectorAll("[data-action='publish-rule-draft']").forEach((button) => button.addEventListener("click", () => publishDecisionRuleDraft(button.dataset.id)));
  document.querySelectorAll("[data-action='move-decision-question']").forEach((button) => button.addEventListener("click", () => moveDecisionQuestionInDb(button.dataset.id, Number(button.dataset.direction))));
  document.querySelectorAll("[data-action='delete-decision-question']").forEach((button) => button.addEventListener("click", () => deleteDecisionQuestion(button.dataset.id)));
  document.querySelectorAll("[data-action='doc-source']").forEach((el) => el.addEventListener("change", (e) => {
    const status = document.querySelector(`[name="status_${el.dataset.doc}"]`);
    if (!status) return;
    status.value = e.target.value === "company" ? "Company Preparing" : "Not Completed";
  }));
  document.querySelectorAll("[data-case-intake] input, [data-case-intake] select").forEach((el) => el.addEventListener("change", (eventObj) => {
    const form = eventObj.target.closest("form");
    updateCaseIntakeRecommendations(form);
    if (eventObj.target.tagName === "SELECT" && eventObj.target.value) advanceCaseWizard(form);
  }));
  document.querySelectorAll("[data-action='intake-next']").forEach((button) => button.addEventListener("click", () => advanceCaseWizard(button.closest("form"))));
  document.querySelectorAll("[data-action='intake-back']").forEach((button) => button.addEventListener("click", () => goBackCaseWizard(button.closest("form"))));
  document.querySelectorAll("[data-action='intake-edit-answers']").forEach((button) => button.addEventListener("click", () => {
    const form = button.closest("form");
    showCaseWizardQuestion(form, caseIntakeContext(form).ruleSet.questions[0]?.key);
  }));
  document.querySelectorAll("[data-create-doc-check]").forEach((el) => el.addEventListener("change", () => {
    el.dataset.manual = "true";
    el.closest("[data-create-doc-row]")?.classList.toggle("recommended-row", el.checked);
  }));
  document.querySelectorAll("[data-create-info-check]").forEach((el) => el.addEventListener("change", () => {
    el.dataset.manual = "true";
    el.closest("[data-create-info-row]")?.classList.toggle("is-recommended", el.checked);
    updateCreateInformationCounts(el.closest("form"));
  }));
  document.querySelectorAll("[data-action='review-filter']").forEach((el) => el.addEventListener("change", (e) => {
    state.reviewFilter = e.target.value;
    render();
  }));
  document.querySelectorAll("[data-action='clear-client-filters']").forEach((el) => el.addEventListener("click", () => {
    state.clientSearch = "";
    state.clientCaseStatus = "";
    render();
  }));
  document.querySelectorAll("[data-action='copy-followup']").forEach((el) => el.addEventListener("click", async () => {
    const caseItem = byId("cases", el.dataset.case);
    if (!caseItem || !canViewCase(caseItem)) return;
    await navigator.clipboard?.writeText(followUpMessage(caseItem));
    notify("客户提醒内容已复制。");
  }));
  document.querySelectorAll("[data-action='mark-contacted']").forEach((el) => el.addEventListener("click", () => markCaseContacted(el.dataset.case)));
  document.querySelectorAll("[data-action='export-data']").forEach((el) => el.addEventListener("click", exportData));
  document.querySelectorAll("[data-action='import-data']").forEach((el) => el.addEventListener("change", importData));
  document.querySelectorAll("[data-action='case-status']").forEach((el) => el.addEventListener("change", (e) => {
    const item = byId("cases", el.dataset.id);
    item.status = e.target.value;
    item.updated_at = new Date().toISOString();
    saveDb();
    render();
  }));
  document.querySelectorAll("[data-action='approve-doc']").forEach((el) => el.addEventListener("click", () => reviewDoc(el.dataset.id, "Approved")));
  document.querySelectorAll("[data-action='revise-doc']").forEach((el) => el.addEventListener("click", () => reviewDoc(el.dataset.id, "Need Revision")));
  document.querySelectorAll("[data-action='evaluate-reminders']").forEach((el) => el.addEventListener("click", evaluateReminders));

  document.getElementById("add-client")?.addEventListener("submit", onAddClient);
  document.getElementById("add-staff-account")?.addEventListener("submit", onAddStaffAccount);
  document.querySelectorAll(".edit-staff-account").forEach((form) => form.addEventListener("submit", onEditStaffAccount));
  document.getElementById("client-filters")?.addEventListener("submit", onClientFilters);
  document.getElementById("edit-client")?.addEventListener("submit", onEditClient);
  document.getElementById("create-case")?.addEventListener("submit", onCreateCase);
  document.getElementById("edit-case")?.addEventListener("submit", onEditCase);
  document.getElementById("edit-requirements")?.addEventListener("submit", onEditRequirements);
  document.getElementById("add-case-document")?.addEventListener("submit", onAddCaseDocument);
  document.getElementById("add-section")?.addEventListener("submit", onAddSection);
  document.querySelectorAll(".add-field").forEach((form) => form.addEventListener("submit", onAddField));
  document.querySelectorAll(".edit-section").forEach((form) => form.addEventListener("submit", onEditSection));
  document.querySelectorAll(".edit-field").forEach((form) => form.addEventListener("submit", onEditField));
  document.querySelectorAll("[data-action='delete-section']").forEach((button) => button.addEventListener("click", () => deleteSection(button.dataset.id)));
  document.querySelectorAll("[data-action='delete-field']").forEach((button) => button.addEventListener("click", () => deleteField(button.dataset.sectionId, button.dataset.fieldId)));
  document.getElementById("add-document")?.addEventListener("submit", onAddDocument);
  document.getElementById("edit-document")?.addEventListener("submit", onEditDocument);
  document.querySelectorAll("[data-action='delete-document']").forEach((button) => button.addEventListener("click", () => deleteDocument(button.dataset.id)));
  document.querySelectorAll(".edit-case-type").forEach((form) => form.addEventListener("submit", onEditCaseType));
  document.getElementById("add-decision-question")?.addEventListener("submit", onAddDecisionQuestion);
  document.getElementById("edit-decision-question")?.addEventListener("submit", onEditDecisionQuestion);
  document.getElementById("system-settings")?.addEventListener("submit", onSaveSettings);
  document.getElementById("add-reminder-rule")?.addEventListener("submit", onAddReminderRule);
  document.getElementById("add-guide")?.addEventListener("submit", onAddGuide);
  document.getElementById("add-sample")?.addEventListener("submit", onAddSample);
  document.querySelectorAll(".edit-guide").forEach((form) => form.addEventListener("submit", onEditGuide));
  document.querySelectorAll(".edit-sample").forEach((form) => form.addEventListener("submit", onEditSample));
  document.querySelectorAll("[data-action='sample-type']").forEach((select) => select.addEventListener("change", () => updateSampleSourceFields(select.closest("form"))));
  document.querySelectorAll("[data-action='delete-guide']").forEach((button) => button.addEventListener("click", () => deleteGuide(button.dataset.id)));
  document.querySelectorAll("[data-action='delete-sample']").forEach((button) => button.addEventListener("click", () => deleteSample(button.dataset.id)));
  bindFieldSorting();
  initializeCaseWizard(document.getElementById("create-case"));
}

function bindPortalForms() {
  document.querySelectorAll("[data-action='portal-lang']").forEach((el) => el.addEventListener("click", () => {
    state.lang = state.lang === "en" ? "zh" : "en";
    localStorage.setItem("phase1_lang", state.lang);
    render();
  }));
  document.querySelectorAll("[data-action='portal-status-filter']").forEach((el) => el.addEventListener("change", (eventObj) => {
    state.portalStatusFilter = eventObj.target.value;
    render();
  }));
  document.querySelectorAll("[data-action='portal-category-filter']").forEach((el) => el.addEventListener("change", (eventObj) => {
    state.portalCategoryFilter = eventObj.target.value;
    render();
  }));
  document.querySelectorAll("[data-action='additional-select']").forEach((el) => el.addEventListener("change", (eventObj) => {
    onAdditionalSelection(eventObj);
  }));
  document.querySelectorAll("[data-action='reuse-info']").forEach((el) => el.addEventListener("click", () => {
    const row = db.caseInformationStatuses.find((item) => item.case_id === el.dataset.case && item.section_id === el.dataset.section);
    row.snapshot_id = el.dataset.snapshot;
    row.status = "Completed";
    row.reuse_decision = "accepted";
    row.updated_at = new Date().toISOString();
    saveDb();
    render();
  }));
  document.querySelectorAll(".portal-info-form").forEach((form) => form.addEventListener("submit", onPortalInfoSave));
  document.querySelectorAll("[data-action='upload-doc']").forEach((input) => input.addEventListener("change", onPortalUpload));
  document.querySelectorAll("[data-action='upload-additional']").forEach((input) => input.addEventListener("change", onAdditionalUpload));
  bindPortalDropZones();
  document.querySelectorAll("[data-action='reuse-document']").forEach((button) => button.addEventListener("click", () => reuseDocument(button.dataset.case, button.dataset.req, button.dataset.file)));
  document.querySelectorAll("[data-action='additional-name']").forEach((input) => input.addEventListener("change", () => updateAdditionalName(input.dataset.row, input.value)));
  document.querySelectorAll("[data-action='remove-additional']").forEach((button) => button.addEventListener("click", () => removeAdditionalDocument(button.dataset.case, button.dataset.row)));
  document.querySelectorAll("[data-action='finish-collection']").forEach((button) => button.addEventListener("click", () => finishClientCollection(button.dataset.case)));
  document.querySelectorAll("[data-action='show-guide']").forEach((button) => button.addEventListener("click", () => showGuideModal(button.dataset.doc)));
  document.querySelectorAll("[data-action='add-repeat-instance']").forEach((button) => button.addEventListener("click", () => addRepeatInstance(button)));
  document.querySelectorAll("[data-questionnaire='true']").forEach((form) => {
    updateConditionalFields(form);
    form.addEventListener("input", () => updateConditionalFields(form));
    form.addEventListener("change", () => updateConditionalFields(form));
  });
}

function bindPortalDropZones() {
  document.querySelectorAll("[data-upload-drop]").forEach((zone) => {
    ["dragenter", "dragover"].forEach((eventName) => zone.addEventListener(eventName, (eventObj) => {
      eventObj.preventDefault();
      eventObj.stopPropagation();
      if (eventObj.dataTransfer) eventObj.dataTransfer.dropEffect = "copy";
      zone.classList.add("is-drag-over");
    }));
    zone.addEventListener("dragleave", (eventObj) => {
      if (eventObj.relatedTarget && zone.contains(eventObj.relatedTarget)) return;
      zone.classList.remove("is-drag-over");
    });
    zone.addEventListener("drop", async (eventObj) => {
      eventObj.preventDefault();
      eventObj.stopPropagation();
      zone.classList.remove("is-drag-over");
      const file = eventObj.dataTransfer?.files?.[0];
      const input = zone.querySelector("input[type='file']");
      if (!file || !input) return;
      if (zone.dataset.uploadDrop === "additional") await handleAdditionalUpload(input, file);
      else await handlePortalUpload(input, file);
    });
  });
}

function formData(form) {
  return Object.fromEntries(new FormData(form).entries());
}

function updateConditionalFields(form) {
  form.querySelectorAll("[data-condition-field]").forEach((field) => {
    const controllerNames = String(field.dataset.conditionField || "").split(",").map((item) => item.trim()).filter(Boolean);
    const accepted = String(field.dataset.conditionValue || "").split("|").map((item) => item.trim());
    const visible = controllerNames.some((controllerName) => {
      const controller = form.elements[controllerName];
      if (!controller || controller.disabled) return false;
      if (controller instanceof RadioNodeList) return accepted.includes(Array.from(controller).find((item) => item.checked)?.value || "");
      if (controller.type === "checkbox") return accepted.includes(controller.checked ? "Yes" : "No");
      return accepted.includes(controller.value || "");
    });
    field.classList.toggle("is-hidden", !visible);
    field.querySelectorAll("input, select, textarea").forEach((control) => {
      control.disabled = !visible || Boolean(control.closest(".repeat-instance.is-hidden"));
    });
    if (field.matches(".repeat-group-block")) updateRepeatButtonState(field);
  });
}

function updateRepeatButtonState(block) {
  const button = block.querySelector("[data-action='add-repeat-instance']");
  if (!button) return;
  const hasHidden = Boolean(block.querySelector(".repeat-instance.is-hidden"));
  button.classList.toggle("is-hidden", !hasHidden || block.classList.contains("is-hidden"));
}

function addRepeatInstance(button) {
  const block = button.closest(".repeat-group-block");
  if (!block) return;
  const next = block.querySelector(".repeat-instance.is-hidden");
  if (!next) return;
  next.classList.remove("is-hidden");
  next.querySelectorAll("input, select, textarea").forEach((control) => {
    control.disabled = false;
  });
  const form = block.closest("form");
  if (form) updateConditionalFields(form);
  else updateRepeatButtonState(block);
}

function caseIntakeContext(form) {
  const caseTypeItem = byId("caseTypes", form.elements.case_type_id?.value);
  return { caseTypeItem, ruleSet: configuredDecisionRuleSet(caseTypeItem) };
}

function caseIntakeAnswersFromForm(form, ruleSet = caseIntakeContext(form).ruleSet) {
  return Object.fromEntries((ruleSet.questions || []).map((question) => [
    question.key,
    form.elements[`intake_${question.key}`]?.value || ""
  ]));
}

function caseIntakeAnswerLabel(question, value) {
  if (question.type === "yes_no") return value === "Yes" ? "是" : value === "No" ? "否" : "";
  if (question.type === "select") return question.options?.find((option) => option.value === value)?.label_zh || value;
  if (question.type === "number") return value ? Number(value).toLocaleString("en-CA") : "";
  return value;
}

function caseWizardStateFromForm(form, currentKey = form.dataset.intakeCurrentKey || "") {
  const { caseTypeItem, ruleSet } = caseIntakeContext(form);
  const wizard = buildCaseWizardState(caseTypeItem, ruleSet, caseIntakeAnswersFromForm(form, ruleSet), currentKey);
  for (const question of ruleSet.questions || []) {
    if (Object.hasOwn(wizard.answers, question.key)) continue;
    const control = form.elements[`intake_${question.key}`];
    if (control) control.value = "";
  }
  return { caseTypeItem, ruleSet, wizard };
}

function showCaseWizardQuestion(form, questionKey) {
  const { ruleSet, wizard } = caseWizardStateFromForm(form, questionKey);
  const question = wizard.currentQuestion;
  if (!question) return;
  form.dataset.intakeCurrentKey = question.key;
  form.elements.intake_wizard_complete.value = "";
  form.querySelector("[data-intake-summary]")?.classList.add("is-hidden");
  form.querySelector("[data-intake-result]")?.classList.add("is-hidden");
  form.querySelector(".caq-wizard-actions")?.classList.remove("is-hidden");
  form.querySelectorAll("[data-intake-question]").forEach((label) => {
    const item = ruleSet.questions.find((candidate) => candidate.key === label.dataset.intakeQuestion);
    const isApplicable = wizard.questions.some((candidate) => candidate.key === item?.key);
    const isCurrent = item?.key === wizard.currentQuestion.key;
    label.classList.toggle("is-hidden", !isCurrent);
    label.classList.toggle("is-current", isCurrent);
    label.querySelectorAll("input, select").forEach((control) => {
      control.disabled = !isApplicable;
    });
  });
  const index = wizard.questions.findIndex((item) => item.key === wizard.currentQuestion.key);
  const progress = form.querySelector("[data-intake-progress]");
  if (progress) progress.textContent = `第 ${index + 1} 题，共 ${wizard.questions.length} 题`;
  const bar = form.querySelector("[data-intake-progress-bar]");
  if (bar) bar.style.width = `${Math.max(5, ((index + 1) / wizard.questions.length) * 100)}%`;
  form.querySelector("[data-action='intake-back']")?.classList.toggle("is-hidden", !wizard.previousQuestion);
  const nextButton = form.querySelector("[data-action='intake-next']");
  if (nextButton) nextButton.textContent = wizard.nextQuestion ? "下一题" : "生成任务清单";
  labelFocus(form, question.key);
}

function labelFocus(form, questionKey) {
  window.setTimeout(() => form.querySelector(`[data-intake-question="${questionKey}"] input, [data-intake-question="${questionKey}"] select`)?.focus(), 0);
}

function completeCaseWizard(form) {
  const { wizard } = caseWizardStateFromForm(form);
  const firstMissing = wizard.questions.find((question) => wizard.summary.missingRequiredKeys.includes(question.key));
  if (firstMissing) {
    notify(`请先回答：${firstMissing.title_zh || firstMissing.key}`, "danger");
    showCaseWizardQuestion(form, firstMissing.key);
    return;
  }
  form.elements.intake_wizard_complete.value = "yes";
  form.querySelectorAll("[data-intake-question]").forEach((label) => label.classList.add("is-hidden"));
  form.querySelector(".caq-wizard-actions")?.classList.add("is-hidden");
  const summary = form.querySelector("[data-intake-summary]");
  summary?.classList.remove("is-hidden");
  const summaryList = form.querySelector("[data-intake-summary-list]");
  if (summaryList) {
    summaryList.innerHTML = wizard.questions.map((question) => `<div><dt>${esc(question.title_zh || question.key)}</dt><dd>${esc(caseIntakeAnswerLabel(question, wizard.answers[question.key]))}</dd></div>`).join("");
  }
  form.querySelector("[data-intake-result]")?.classList.remove("is-hidden");
  updateCaseIntakeRecommendations(form);
  summary?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function advanceCaseWizard(form) {
  const { wizard } = caseWizardStateFromForm(form);
  const currentQuestion = wizard.currentQuestion;
  if (!currentQuestion || !String(wizard.answers[currentQuestion.key] ?? "").trim()) {
    notify("请先回答当前问题。", "danger");
    return;
  }
  if (wizard.nextQuestion) showCaseWizardQuestion(form, wizard.nextQuestion.key);
  else completeCaseWizard(form);
}

function goBackCaseWizard(form) {
  const { wizard } = caseWizardStateFromForm(form);
  showCaseWizardQuestion(form, wizard.previousQuestion?.key || wizard.questions[0]?.key);
}

function initializeCaseWizard(form) {
  if (!form?.querySelector("[data-case-intake]")) return;
  const { ruleSet } = caseIntakeContext(form);
  showCaseWizardQuestion(form, ruleSet.questions[0]?.key);
  updateCaseIntakeRecommendations(form);
}

function updateCaseIntakeRecommendations(form) {
  if (!form) return;
  const { wizard } = caseWizardStateFromForm(form);
  const result = wizard.summary;
  const recommended = new Set(result.documentIds);
  const recommendedInformation = new Set(result.informationFieldKeys || []);
  form.querySelectorAll("[data-create-doc-check]").forEach((checkbox) => {
    const docId = checkbox.dataset.createDocCheck;
    if (checkbox.dataset.manual !== "true") checkbox.checked = recommended.has(docId);
    const row = checkbox.closest("[data-create-doc-row]");
    row?.classList.toggle("recommended-row", checkbox.checked);
    const reason = row?.querySelector(`[data-recommendation-reason="${docId}"]`);
    if (reason) reason.textContent = (result.reasons[docId] || []).join("；") || (recommended.has(docId) ? "该案件类型默认需要。" : "当前答案未自动要求，顾问可手动选择。");
  });
  form.querySelectorAll("[data-create-info-check]").forEach((checkbox) => {
    const fieldKey = checkbox.dataset.createInfoCheck;
    if (checkbox.dataset.manual !== "true") checkbox.checked = recommendedInformation.has(fieldKey);
    checkbox.closest("[data-create-info-row]")?.classList.toggle("is-recommended", checkbox.checked);
  });
  updateCreateInformationCounts(form);
}

function updateCreateInformationCounts(form) {
  const selectedCount = form.querySelectorAll("[data-create-info-check]:checked").length;
  const total = form.querySelector("[data-create-info-count]");
  if (total) total.textContent = String(selectedCount);
  form.querySelectorAll(".create-case-information .config-selection-group").forEach((group) => {
    const count = group.querySelectorAll("[data-create-info-check]:checked").length;
    const available = group.querySelectorAll("[data-create-info-check]").length;
    const label = group.querySelector(":scope > summary [data-create-info-group-count]");
    if (label) label.textContent = `${count}/${available}`;
  });
}

function onAddClient(eventObj) {
  eventObj.preventDefault();
  const data = formData(eventObj.target);
  if (db.customers.some((item) => item.customer_code.toLowerCase() === data.customer_code.trim().toLowerCase())) {
    notify("该客户编号已存在。", "danger");
    return;
  }
  const customer = { id: uid(), ...data, customer_code: data.customer_code.trim(), display_name: data.display_name.trim(), legal_name: data.display_name.trim(), created_by: currentUser().id, created_at: new Date().toISOString() };
  db.customers.push(customer);
  recordAudit("create", "customer", customer.id, `创建客户：${customer.customer_code} · ${customer.display_name}`);
  saveDb();
  state.createCaseCustomerId = customer.id;
  render();
  notify("客户已创建。");
}

function onClientFilters(eventObj) {
  eventObj.preventDefault();
  const data = formData(eventObj.target);
  state.clientSearch = data.search || "";
  state.clientCaseStatus = data.status || "";
  render();
}

function onEditClient(eventObj) {
  eventObj.preventDefault();
  const customer = byId("customers", eventObj.target.dataset.id);
  if (!customer || !canViewCustomer(customer.id)) return;
  const data = formData(eventObj.target);
  const duplicate = db.customers.some((item) => item.id !== customer.id && item.customer_code.toLowerCase() === data.customer_code.trim().toLowerCase());
  if (duplicate) {
    notify("该客户编号已存在。", "danger");
    return;
  }
  Object.assign(customer, data, { legal_name: data.display_name, updated_at: new Date().toISOString() });
  recordAudit("update", "customer", customer.id, `更新客户：${customer.customer_code}`);
  saveDb();
  render();
  notify("客户资料已保存。");
}

function onEditCase(eventObj) {
  eventObj.preventDefault();
  const caseItem = byId("cases", eventObj.target.dataset.id);
  if (!caseItem || !canViewCase(caseItem)) return;
  const data = formData(eventObj.target);
  const previousStatus = caseItem.status;
  caseItem.status = data.status;
  caseItem.due_date = data.due_date || "";
  if (currentUser().role !== "consultant") caseItem.assigned_consultant_id = data.assigned_consultant_id;
  caseItem.updated_at = new Date().toISOString();
  recordAudit("update", "case", caseItem.id, `更新案件：${caseItem.case_number}${previousStatus !== caseItem.status ? `，状态由“${statusLabel(previousStatus)}”改为“${statusLabel(caseItem.status)}”` : ""}`);
  saveDb();
  render();
  notify("案件设置已保存。");
}

function onEditRequirements(eventObj) {
  eventObj.preventDefault();
  const caseItem = byId("cases", eventObj.target.dataset.caseId);
  if (!caseItem || !canViewCase(caseItem)) return;
  const data = formData(eventObj.target);
  const rows = db.documentRequirements.filter((item) => item.case_id === caseItem.id);
  const previousStatuses = new Map(rows.map((row) => [row.id, row.status]));
  for (const row of rows) {
    const status = data[`status_${row.id}`];
    const note = String(data[`note_${row.id}`] || "").trim();
    if (["Disabled", "Need Revision"].includes(status) && !note) {
      notify(`将材料设为“${statusLabel(status)}”时必须填写原因或备注。`, "danger");
      return;
    }
  }
  rows.forEach((row) => {
    const status = data[`status_${row.id}`];
    const source = data[`source_${row.id}`];
    const note = String(data[`note_${row.id}`] || "").trim();
    row.source = source;
    row.status = source === "company" && status === "Not Completed" ? "Company Preparing" : status;
    row.disabled_reason = row.status === "Disabled" ? note : "";
    row.revision_note = row.status === "Need Revision" ? note : "";
    row.consultant_note = !["Disabled", "Need Revision"].includes(row.status) ? note : "";
    row.updated_at = new Date().toISOString();
    if (row.status === "Need Revision" && previousStatuses.get(row.id) !== "Need Revision") {
      const docItem = byId("documentTemplates", row.document_template_id);
      db.reminders.push({ id: uid(), rule_id: "revision-request", case_id: caseItem.id, requirement_id: row.id, audience: "client", title_en: `${docItem.title_en} needs revision`, title_zh: `${docItem.title_zh || docItem.title_en} 需要修改`, message_en: note, message_zh: note, status: "open", due_at: new Date().toISOString(), created_at: new Date().toISOString() });
      addTimeline(caseItem.id, "revision_requested", "Revision requested", "需要修改", `${docItem.title_en}: ${note}`, `${docItem.title_zh || docItem.title_en}: ${note}`, true);
    }
    if (["Approved", "Disabled"].includes(row.status)) {
      db.reminders.filter((item) => item.requirement_id === row.id && item.status === "open").forEach((item) => { item.status = "completed"; item.completed_at = new Date().toISOString(); });
    }
  });
  if (rows.some((row) => row.status === "Need Revision")) caseItem.status = "Need Revision";
  caseItem.updated_at = new Date().toISOString();
  recordAudit("update", "document_requirements", caseItem.id, `更新案件材料要求：${caseItem.case_number}`);
  saveDb();
  render();
  notify("材料要求已保存。");
}

function onAddCaseDocument(eventObj) {
  eventObj.preventDefault();
  const caseItem = byId("cases", eventObj.target.dataset.caseId);
  if (!caseItem || !canViewCase(caseItem)) return;
  const data = formData(eventObj.target);
  const docItem = byId("documentTemplates", data.document_template_id);
  if (!docItem || docItem.is_active === false) {
    notify("请选择有效的材料类型。", "danger");
    return;
  }
  const duplicate = db.documentRequirements.some((item) => item.case_id === caseItem.id && item.document_template_id === docItem.id);
  if (duplicate) {
    notify("本案已经有这项材料。", "danger");
    return;
  }
  if (data.source === "company" && !docItem.company_can_prepare) {
    notify("该材料的后台配置尚未允许“公司准备”。请先在内容管理中开启此选项。", "danger");
    return;
  }
  const source = data.source === "company" ? "company" : "client";
  const rows = db.documentRequirements.filter((item) => item.case_id === caseItem.id);
  db.documentRequirements.push(req(uid(), caseItem.id, docItem.id, source, source === "company" ? "Company Preparing" : "Not Completed", true, "", rows.length + 1));
  if (!(byId("caseTypes", caseItem.case_type_id)?.document_ids || []).includes(docItem.id)) {
    caseItem.additional_document_ids = [...new Set([...(caseItem.additional_document_ids || []), docItem.id])];
  }
  caseItem.status = source === "company" ? caseItem.status : "Waiting for Documents";
  caseItem.updated_at = new Date().toISOString();
  recordAudit("create", "document_requirement", caseItem.id, `为 ${caseItem.case_number} 添加材料：${docItem.title_zh || docItem.title_en}`);
  saveDb();
  render();
  notify("材料已加入本案，客户入口已同步。");
}

function onCreateCase(eventObj) {
  eventObj.preventDefault();
  const form = eventObj.target;
  const data = formData(form);
  const selectedType = byId("caseTypes", data.case_type_id);
  if (!selectedType) return;
  const ruleSet = configuredDecisionRuleSet(selectedType);
  const intakeAnswers = caseIntakeAnswersFromForm(form, ruleSet);
  const recommendation = buildCaseWizardState(selectedType, ruleSet, intakeAnswers).summary;
  if (selectedType.intake_flow === "decision-rules" && (data.intake_wizard_complete !== "yes" || !recommendation.completed)) {
    notify("请先完成全部顾问判断问题并生成任务清单。", "danger");
    return;
  }
  const submittedFormData = new FormData(form);
  const availableDocIds = (selectedType.document_ids || []).filter((id) => !onlineFormDocumentIds().has(id));
  const tasks = buildCaseTasks(selectedType, recommendation, {
    enabledInformationFieldKeys: submittedFormData.getAll("include_info_field"),
    enabledDocumentIds: availableDocIds.filter((docId) => data[`include_${docId}`] === "on")
  }, { excludedInformationKeys: CONSULTANT_PREFILL_FIELD_KEYS });
  const docIds = tasks.documentIds;
  const informationFieldKeys = expandInformationFieldDependencies(tasks.informationFieldKeys)
    .filter((fieldKey) => !CONSULTANT_PREFILL_FIELD_KEYS.has(fieldKey));
  if (!docIds.length) {
    notify("请至少勾选一项本案材料。", "danger");
    return;
  }
  const year = new Date().getFullYear();
  const next = db.cases.reduce((max, item) => {
    const match = String(item.case_number || "").match(new RegExp(`^CASE-${year}-(\\d+)$`));
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0) + 1;
  const caseId = uid();
  const caseItem = {
    id: caseId,
    case_number: `CASE-${year}-${String(next).padStart(4, "0")}`,
    customer_id: data.customer_id,
    case_type_id: data.case_type_id,
    assigned_consultant_id: data.assigned_consultant_id,
    status: "Waiting for Client Information",
    portal_token: uid().slice(0, 12),
    due_date: data.due_date,
    storage_provider: "local",
    google_drive_folder_id: "",
    intake_flow: selectedType.intake_flow || "",
    intake_answers: structuredClone(intakeAnswers),
    decision_rule_set_id: ruleSet.id,
    decision_rule_snapshot: structuredClone(ruleSet),
    intake_question_snapshot: structuredClone(ruleSet.questions || []),
    generated_document_ids: tasks.generatedDocumentIds,
    recommended_document_ids: tasks.generatedDocumentIds,
    generated_information_field_keys: tasks.generatedInformationFieldKeys,
    information_field_keys: informationFieldKeys,
    recommended_information_field_keys: tasks.generatedInformationFieldKeys,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
  db.cases.push(caseItem);
  const selectedInformationKeys = new Set(informationFieldKeys.filter((key) => !CONSULTANT_PREFILL_FIELD_KEYS.has(key)));
  const selectedSectionIds = (selectedType.section_ids || []).filter((sectionId) => {
    const sectionItem = byId("sections", sectionId);
    return (sectionItem?.fields || []).some((fieldItem) => selectedInformationKeys.has(fieldItem.field_key));
  });
  caseItem.status = selectedSectionIds.length ? "Waiting for Client Information" : "Waiting for Documents";
  selectedSectionIds.forEach((sectionId) => {
    const latest = latestSnapshot(data.customer_id, sectionId);
    db.caseInformationStatuses.push({ id: uid(), case_id: caseId, section_id: sectionId, snapshot_id: null, status: latest ? "Not Completed" : "Not Completed", reuse_decision: latest ? "pending" : null, updated_at: new Date().toISOString() });
  });
  docIds.forEach((docId, index) => {
    const source = data[`source_${docId}`] || "client";
    const status = source === "company" ? "Company Preparing" : (data[`status_${docId}`] || "Not Completed");
    db.documentRequirements.push(req(uid(), caseId, docId, source, status, true, "", index + 1));
  });
  db.reminders.push({
    id: uid(),
    rule_id: "rr-portal-3-days",
    case_id: caseId,
    requirement_id: null,
    audience: "consultant",
    title_en: "One-week portal completion follow-up",
    title_zh: "一周客户入口完成情况跟进",
    message_en: "If the client has not completed all information and documents within one week, follow up with the missing items.",
    message_zh: "如果客户一周内未完成所有信息和材料，请根据缺失项目跟进。",
    status: "open",
    due_at: futureDate(7),
    created_at: new Date().toISOString()
  });
  addTimeline(caseId, "client_todo", "Complete your portal", "请完成资料收集", "Please complete all required information and documents as soon as possible.", "请尽快完成所有必填信息和材料。", true);
  addTimeline(caseId, "consultant_reminder", "Consultant follow-up", "顾问跟进", "Follow up after one week if the portal remains incomplete.", "如一周后 Portal 仍未完成，请顾问跟进。", false);
  recordAudit("create", "case", caseId, `为 ${byId("customers", data.customer_id)?.display_name || "客户"} 创建案件：${caseItem.case_number}`);
  saveDb();
  window.location.hash = `#/case/${caseId}`;
}

function generatedConfigKey(prefix) {
  return `${prefix}_${uid().replaceAll("-", "").slice(0, 12)}`;
}

function onAddSection(eventObj) {
  eventObj.preventDefault();
  const data = formData(eventObj.target);
  const category = informationCategories[data.category_code] || informationCategories["federal-1"];
  const title = String(data.title_zh || "").trim();
  const item = {
    id: uid(),
    code: generatedConfigKey("section"),
    category_code: category.code,
    category_en: category.title_en,
    category_zh: category.title_zh,
    category_sort_order: category.sort_order,
    title_en: title,
    title_zh: title,
    description_en: "",
    description_zh: data.description_zh || "",
    is_repeatable: data.is_repeatable === "on",
    is_active: true,
    sort_order: db.sections.length + 1,
    fields: []
  };
  db.sections.push(item);
  state.sectionCategoryCode = item.category_code;
  state.selectedSectionId = item.id;
  recordAudit("create", "section", item.id, `新增信息部分：${item.title_zh}`);
  saveDb();
  render();
  notify("信息部分已新增。");
}

function parseOptions(text, fieldType) {
  const rows = String(text || "").split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
  if (!rows.length && fieldType === "yes_no") {
    return [
      { value: "Yes", label_en: "Yes", label_zh: "是" },
      { value: "No", label_en: "No", label_zh: "否" }
    ];
  }
  return rows.map((value) => ({ value, label_en: value, label_zh: value }));
}

function normalizedConditionValue(value) {
  const normalized = String(value || "").trim();
  if (normalized === "是") return "Yes";
  if (normalized === "否") return "No";
  return normalized;
}

function fieldConfigFromForm(data, existing = {}) {
  const fieldType = data.field_type || existing.field_type || "text";
  const title = String(data.title_zh || existing.title_zh || existing.title_en || "").trim();
  return {
    field_key: existing.field_key || data.field_key || generatedConfigKey("question"),
    field_type: fieldType,
    title_en: existing.title_en || title,
    title_zh: title,
    help_en: existing.help_en || "",
    help_zh: data.help_zh || "",
    subsection_en: existing.subsection_en || "",
    subsection_zh: data.subsection_zh || "",
    options_json: parseOptions(data.options_text, fieldType),
    condition_field: data.condition_field || "",
    condition_value: normalizedConditionValue(data.condition_value),
    repeat_group: data.repeat_group || "",
    repeat_base_key: data.repeat_base_key || "",
    repeat_label_en: existing.repeat_label_en || data.repeat_label_zh || "",
    repeat_label_zh: data.repeat_label_zh || "",
    repeat_min: data.repeat_group ? Number(existing.repeat_min || 1) : "",
    repeat_max: data.repeat_group ? Number(data.repeat_max || existing.repeat_max || 8) : "",
    is_required: data.is_required === "on",
    is_active: data.is_active === undefined ? existing.is_active !== false : data.is_active === "on",
    sort_order: Number(data.sort_order || existing.sort_order || 0)
  };
}

function onAddField(eventObj) {
  eventObj.preventDefault();
  const data = formData(eventObj.target);
  const section = byId("sections", eventObj.target.dataset.sectionId);
  const item = {
    id: uid(),
    ...fieldConfigFromForm({ ...data, is_active: "on", sort_order: section.fields.length + 1 }),
    is_repeatable: false
  };
  section.fields.push(item);
  recordAudit("create", "field", item.id, `新增问题：${item.title_zh}`);
  saveDb();
  render();
  notify("问题已新增，可拖拽到需要的位置。");
}

function onEditSection(eventObj) {
  eventObj.preventDefault();
  const data = formData(eventObj.target);
  const section = byId("sections", eventObj.target.dataset.id);
  if (!section) return;
  const category = informationCategories[data.category_code] || informationCategories["federal-1"];
  Object.assign(section, {
    category_code: category.code,
    category_en: category.title_en,
    category_zh: category.title_zh,
    category_sort_order: category.sort_order,
    title_en: section.title_en || data.title_zh,
    title_zh: data.title_zh,
    description_zh: data.description_zh || "",
    is_repeatable: data.is_repeatable === "on",
    is_active: data.is_active === "on",
    updated_at: new Date().toISOString()
  });
  recordAudit("update", "section", section.id, `更新信息部分：${section.title_zh}`);
  saveDb();
  render();
  notify("信息部分已保存。");
}

function onEditField(eventObj) {
  eventObj.preventDefault();
  const data = formData(eventObj.target);
  const section = byId("sections", eventObj.target.dataset.sectionId);
  const fieldItem = section?.fields?.find((item) => item.id === eventObj.target.dataset.fieldId);
  if (!fieldItem) return;
  Object.assign(fieldItem, fieldConfigFromForm(data, fieldItem), { updated_at: new Date().toISOString() });
  recordAudit("update", "field", fieldItem.id, `更新问题：${fieldItem.title_zh}`);
  saveDb();
  render();
  notify("问题已保存。");
}

function deleteSection(id) {
  const section = byId("sections", id);
  if (!section || !confirm(`删除信息部分“${section.title_zh || section.title_en}”？`)) return;
  db.sections = db.sections.filter((item) => item.id !== id);
  db.caseTypes.forEach((type) => {
    type.section_ids = (type.section_ids || []).filter((sectionId) => sectionId !== id);
  });
  db.caseInformationStatuses = db.caseInformationStatuses.filter((item) => item.section_id !== id);
  recordAudit("delete", "section", id, `删除信息部分：${section.title_zh || section.title_en}`);
  saveDb();
  render();
  notify("信息部分已删除。");
}

function deleteField(sectionId, fieldId) {
  const section = byId("sections", sectionId);
  const fieldItem = section?.fields?.find((item) => item.id === fieldId);
  if (!section || !fieldItem || !confirm(`删除问题“${fieldItem.title_zh || fieldItem.title_en}”？`)) return;
  section.fields = section.fields.filter((item) => item.id !== fieldId);
  recordAudit("delete", "field", fieldId, `删除问题：${fieldItem.title_zh || fieldItem.title_en}`);
  saveDb();
  render();
  notify("问题已删除。");
}

function onAddDocument(eventObj) {
  eventObj.preventDefault();
  const data = formData(eventObj.target);
  const title = String(data.title_zh || "").trim();
  const item = {
    id: uid(),
    code: generatedConfigKey("document"),
    title_en: title,
    title_zh: title,
    description_en: "",
    description_zh: data.description_zh || "",
    category_en: data.category_zh || "其他材料",
    category_zh: data.category_zh || "其他材料",
    validity_days: Number(data.validity_days || 0),
    is_required_default: data.is_required_default === "on",
    is_reusable: data.is_reusable === "on",
    client_can_provide: data.client_can_provide === "on",
    company_can_prepare: data.company_can_prepare === "on",
    max_file_size_mb: 25,
    allowed_file_types: ["pdf", "jpg", "jpeg", "png"],
    is_active: true,
    sort_order: db.documentTemplates.length + 1
  };
  db.documentTemplates.push(item);
  state.guideDocId = item.id;
  recordAudit("create", "document_template", item.id, `新增材料：${item.title_zh}`);
  saveDb();
  render();
  notify("材料已新增。");
}

function onEditDocument(eventObj) {
  eventObj.preventDefault();
  const item = byId("documentTemplates", eventObj.target.dataset.id);
  if (!item) return;
  const data = formData(eventObj.target);
  if (data.client_can_provide !== "on" && data.company_can_prepare !== "on") {
    notify("客户提供和公司准备至少需要启用一种。", "danger");
    return;
  }
  Object.assign(item, {
    title_en: item.title_en || data.title_zh,
    title_zh: data.title_zh,
    category_en: data.category_zh || "其他材料",
    category_zh: data.category_zh || "其他材料",
    description_zh: data.description_zh || "",
    validity_days: Number(data.validity_days || 0),
    is_required_default: data.is_required_default === "on",
    is_reusable: data.is_reusable === "on",
    client_can_provide: data.client_can_provide === "on",
    company_can_prepare: data.company_can_prepare === "on",
    is_active: data.is_active === "on",
    updated_at: new Date().toISOString()
  });
  recordAudit("update", "document_template", item.id, `更新材料：${item.title_zh}`);
  saveDb();
  render();
  notify("材料已保存。");
}

function deleteDocument(id) {
  const item = byId("documentTemplates", id);
  if (!item) return;
  const inUse = db.documentRequirements.some((row) => row.document_template_id === id);
  if (inUse) {
    notify("该材料已经用于案件，请停用而不是删除。", "danger");
    return;
  }
  if (!confirm(`删除材料“${item.title_zh || item.title_en}”？`)) return;
  db.documentTemplates = db.documentTemplates.filter((row) => row.id !== id);
  db.caseTypes.forEach((type) => { type.document_ids = (type.document_ids || []).filter((docId) => docId !== id); });
  db.guides = db.guides.filter((row) => row.document_template_id !== id);
  const removedAssetIds = new Set(db.samples.filter((row) => row.document_template_id === id).map((row) => row.asset_id).filter(Boolean));
  db.samples = db.samples.filter((row) => row.document_template_id !== id);
  db.contentAssets = db.contentAssets.filter((row) => !removedAssetIds.has(row.id));
  recordAudit("delete", "document_template", id, `删除材料：${item.title_zh || item.title_en}`);
  state.guideDocId = db.documentTemplates[0]?.id || "";
  saveDb();
  render();
  notify("材料已删除。");
}

function parseDecisionQuestionOptions(text, questionType) {
  if (questionType === "yes_no") return [{ value: "Yes", label_zh: "是" }, { value: "No", label_zh: "否" }];
  if (questionType !== "select") return [];
  const seen = new Set();
  return String(text || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line, index) => {
    const [rawValue, ...labelParts] = line.split("|");
    const label = String(labelParts.join("|") || rawValue).trim();
    const value = String(rawValue || `option_${index + 1}`).trim().replace(/\s+/g, "_");
    return { value, label_zh: label || value };
  }).filter((item) => {
    if (seen.has(item.value)) return false;
    seen.add(item.value);
    return true;
  });
}

function decisionQuestionsForRuleSet(ruleSetId) {
  return (db.decisionQuestions || [])
    .filter((item) => item.rule_set_id === ruleSetId)
    .slice()
    .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
}

function uniqueDecisionQuestionKey(title, ruleSetId) {
  const base = String(title || "question").normalize("NFKD").replace(/[^\w]+/g, "_").replace(/^_+|_+$/g, "").toLowerCase() || `question_${Date.now()}`;
  let key = base;
  let suffix = 2;
  while (decisionQuestionsForRuleSet(ruleSetId).some((item) => item.key === key)) key = `${base}_${suffix++}`;
  return key;
}

function mergeRuleSetQuestions(ruleSetId, questions) {
  db.decisionQuestions = [
    ...(db.decisionQuestions || []).filter((item) => item.rule_set_id !== ruleSetId),
    ...questions
  ];
}

function onAddDecisionQuestion(eventObj) {
  eventObj.preventDefault();
  const ruleSetId = eventObj.target.dataset.ruleSetId;
  const ruleSet = byId("decisionRuleSets", ruleSetId);
  if (!ruleSet || ruleSet.is_published) return;
  const data = formData(eventObj.target);
  const questions = decisionQuestionsForRuleSet(ruleSetId);
  const insertIndex = data.insert_before_id ? Math.max(0, questions.findIndex((item) => item.id === data.insert_before_id)) : questions.length;
  const key = uniqueDecisionQuestionKey(data.title_zh, ruleSetId);
  const item = {
    id: uid(),
    rule_set_id: ruleSetId,
    key,
    title_zh: String(data.title_zh || "").trim(),
    help_zh: data.help_zh || "",
    type: data.question_type || "yes_no",
    options: parseDecisionQuestionOptions(data.options_text, data.question_type),
    required: true,
    visibility_rule: {},
    effects: {},
    is_active: true,
    sort_order: insertIndex + 1,
    created_at: new Date().toISOString()
  };
  questions.splice(insertIndex, 0, item);
  questions.forEach((question, index) => { question.sort_order = index + 1; });
  mergeRuleSetQuestions(ruleSetId, questions);
  state.selectedDecisionQuestionId = item.id;
  state.ruleValidationErrors = [];
  recordAudit("create", "decision_question", item.id, `新增判断问题：${item.title_zh}`);
  saveDb();
  render();
  notify("判断问题已新增，请继续设置显示条件和生成任务。");
}

function onEditDecisionQuestion(eventObj) {
  eventObj.preventDefault();
  const question = byId("decisionQuestions", eventObj.target.dataset.id);
  const ruleSet = byId("decisionRuleSets", question?.rule_set_id);
  if (!question || !ruleSet || ruleSet.is_published) return;
  const data = formData(eventObj.target);
  const options = parseDecisionQuestionOptions(data.options_text, data.question_type);
  const typeChanged = data.question_type !== question.type;
  const effects = {};
  const fd = new FormData(eventObj.target);
  if (!typeChanged) decisionQuestionAnswerOptions(question).forEach((answer, index) => {
    const value = String(fd.get(`rule_value_${index}`) || answer.value);
    effects[value] = {
      document_ids: [...new Set(fd.getAll(`rule_docs_${index}`))],
      information_field_keys: [...new Set(fd.getAll(`rule_info_${index}`))],
      reason: String(fd.get(`rule_reason_${index}`) || "").trim()
    };
  });
  const conditionField = String(data.condition_field || "").trim();
  const visibilityRule = conditionField
    ? { key: conditionField, value: normalizedConditionValue(data.condition_value) }
    : data.preserve_complex_visibility === "on"
      ? structuredClone(question.visibility_rule || {})
      : {};
  const updatedQuestion = {
    ...question,
    title_zh: String(data.title_zh || "").trim(),
    help_zh: data.help_zh || "",
    type: data.question_type || "yes_no",
    options,
    required: data.required === "on",
    is_active: data.is_active === "on",
    visibility_rule: visibilityRule,
    effects,
    updated_at: new Date().toISOString()
  };
  mergeRuleSetQuestions(ruleSet.id, saveDecisionQuestion(decisionQuestionsForRuleSet(ruleSet.id), updatedQuestion));
  state.ruleValidationErrors = [];
  recordAudit("update", "decision_question", question.id, `更新判断问题：${updatedQuestion.title_zh}`);
  saveDb();
  render();
  notify("判断问题和生成任务已保存。");
}

function moveDecisionQuestionInDb(id, direction) {
  const question = byId("decisionQuestions", id);
  const ruleSet = byId("decisionRuleSets", question?.rule_set_id);
  if (!question || !ruleSet || ruleSet.is_published) return;
  mergeRuleSetQuestions(ruleSet.id, moveDecisionQuestion(decisionQuestionsForRuleSet(ruleSet.id), id, direction));
  recordAudit("reorder", "decision_question", id, "调整判断问题顺序");
  saveDb();
  render();
}

function visibilityUsesQuestion(rule, questionKey) {
  if (!rule || !Object.keys(rule).length) return false;
  if (Array.isArray(rule.all)) return rule.all.some((item) => visibilityUsesQuestion(item, questionKey));
  if (Array.isArray(rule.any)) return rule.any.some((item) => visibilityUsesQuestion(item, questionKey));
  return rule.key === questionKey;
}

function deleteDecisionQuestion(id) {
  const question = byId("decisionQuestions", id);
  const ruleSet = byId("decisionRuleSets", question?.rule_set_id);
  if (!question || !ruleSet || ruleSet.is_published) return;
  const questions = decisionQuestionsForRuleSet(ruleSet.id);
  if (questions.some((item) => item.id !== id && visibilityUsesQuestion(item.visibility_rule, question.key))) {
    notify("请先修改依赖这个问题的显示条件，再删除该问题。", "danger");
    return;
  }
  if (!question || !confirm(`删除判断问题“${question.title_zh}”？`)) return;
  const remaining = questions.filter((item) => item.id !== id);
  remaining.forEach((item, index) => { item.sort_order = index + 1; });
  mergeRuleSetQuestions(ruleSet.id, remaining);
  state.selectedDecisionQuestionId = remaining[0]?.id || "";
  state.ruleValidationErrors = [];
  recordAudit("delete", "decision_question", id, `删除判断问题：${question.title_zh}`);
  saveDb();
  render();
  notify("判断问题已删除。");
}

function createDecisionRuleDraft(ruleSetId) {
  const sourceRuleSet = byId("decisionRuleSets", ruleSetId);
  if (!sourceRuleSet || !sourceRuleSet.is_published) return;
  const existingDraft = (db.decisionRuleSets || []).find((item) => item.case_type_code === sourceRuleSet.case_type_code && !item.is_published);
  if (existingDraft) {
    state.selectedRuleSetId = existingDraft.id;
    state.selectedDecisionQuestionId = decisionQuestionsForRuleSet(existingDraft.id)[0]?.id || "";
    state.ruleValidationErrors = [];
    render();
    notify("已打开现有草稿。");
    return;
  }
  const draft = createRuleDraft({ ...sourceRuleSet, questions: decisionQuestionsForRuleSet(sourceRuleSet.id) });
  const { questions, ...draftRow } = draft;
  db.decisionRuleSets.push(draftRow);
  db.decisionQuestions.push(...questions);
  state.selectedRuleSetId = draft.id;
  state.selectedDecisionQuestionId = questions[0]?.id || "";
  state.ruleValidationErrors = [];
  recordAudit("create", "decision_rule_set", draft.id, `创建 ${sourceRuleSet.case_type_code} 第 ${draft.version} 版草稿`);
  saveDb();
  render();
  notify("下一版草稿已创建，可以开始修改。");
}

function publishDecisionRuleDraft(ruleSetId) {
  const draftRow = byId("decisionRuleSets", ruleSetId);
  if (!draftRow || draftRow.is_published) return;
  const draft = { ...draftRow, questions: decisionQuestionsForRuleSet(draftRow.id) };
  try {
    const published = publishRuleDraft(draft, {
      documentIds: new Set((db.documentTemplates || []).map((item) => item.id)),
      informationFieldKeys: new Set((db.sections || []).flatMap((sectionItem) => (sectionItem.fields || []).map((fieldItem) => fieldItem.field_key)))
    });
    const { questions, ...publishedRow } = published;
    Object.assign(draftRow, publishedRow);
    const caseTypeItem = (db.caseTypes || []).find((item) => item.code === draftRow.case_type_code);
    if (caseTypeItem) caseTypeItem.current_rule_set_id = draftRow.id;
    state.ruleValidationErrors = [];
    recordAudit("publish", "decision_rule_set", draftRow.id, `发布 ${draftRow.case_type_code} 第 ${draftRow.version} 版规则`);
    saveDb();
    render();
    notify("规则已发布，新案件将使用这个版本。");
  } catch (error) {
    state.ruleValidationErrors = String(error.message || error).split("\n").filter(Boolean);
    render();
  }
}

function onEditCaseType(eventObj) {
  eventObj.preventDefault();
  const item = byId("caseTypes", eventObj.target.dataset.id);
  if (!item) return;
  const fd = new FormData(eventObj.target);
  item.intake_flow = "decision-rules";
  const baseInformationKeys = fd.getAll("base_information_field_keys");
  const effectInformationKeys = (db.decisionRuleSets || [])
    .filter((ruleSet) => ruleSet.case_type_code === item.code)
    .flatMap((ruleSet) => decisionQuestionsForRuleSet(ruleSet.id))
    .flatMap((question) => Object.values(question.effects || {}))
    .flatMap((effect) => effect.information_field_keys || []);
  item.base_information_field_keys = [...new Set(baseInformationKeys)];
  item.information_field_keys = [...new Set([...fd.getAll("information_field_keys"), ...baseInformationKeys, ...effectInformationKeys])];
  const informationKeys = new Set(item.information_field_keys);
  item.section_ids = (db.sections || [])
    .filter((sectionItem) => (sectionItem.fields || []).some((fieldItem) => informationKeys.has(fieldItem.field_key)))
    .map((sectionItem) => sectionItem.id);
  item.base_document_ids = [...new Set(fd.getAll("base_document_ids"))];
  item.document_ids = [...new Set([...fd.getAll("document_ids"), ...item.base_document_ids])];
  item.updated_at = new Date().toISOString();
  recordAudit("update", "case_type", item.id, `更新案件类型配置：${item.title_zh || item.code}`);
  saveDb();
  render();
  notify("案件类型配置已保存。");
}

function onSaveSettings(eventObj) {
  eventObj.preventDefault();
  db.settings = { ...db.settings, ...formData(eventObj.target) };
  recordAudit("update", "settings", "organization", "更新机构资料");
  saveDb();
  render();
  notify("机构资料已保存。");
}

function exportData() {
  const payload = JSON.stringify({ exported_at: new Date().toISOString(), schema: "phase1-acceptance-v1", data: db }, null, 2);
  const blob = new Blob([payload], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `information-collection-backup-${new Date().toISOString().slice(0, 10)}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
  notify("备份文件已下载。");
}

async function importData(eventObj) {
  const file = eventObj.target.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const imported = parsed.data || parsed;
    const required = ["customers", "cases", "caseTypes", "sections", "documentTemplates", "documentRequirements"];
    if (!required.every((key) => Array.isArray(imported[key]))) throw new Error("备份文件缺少必要的数据集合。");
    if (!confirm(`确认导入 ${imported.customers.length} 位客户和 ${imported.cases.length} 个案件吗？这将替换所有用户当前使用的共享工作区数据。`)) return;
    db = migrateDb(imported);
    recordAudit("import", "backup", file.name, `导入备份：${file.name}`);
    saveDb();
    render();
    notify("备份已导入。");
  } catch (error) {
    notify(`导入失败：${error.message}`, "danger");
  } finally {
    eventObj.target.value = "";
  }
}

function markCaseContacted(caseId) {
  const caseItem = byId("cases", caseId);
  if (!caseItem || !canViewCase(caseItem)) return;
  caseItem.last_reminded_at = new Date().toISOString();
  db.reminders.filter((item) => item.case_id === caseId && item.status === "open").forEach((item) => { item.status = "completed"; item.completed_at = new Date().toISOString(); });
  recordAudit("contact", "case", caseId, `记录客户跟进：${caseItem.case_number}`);
  saveDb();
  render();
  notify("已记录本次客户联系；下次跟进将在七天后到期。");
}

function onAddReminderRule(eventObj) {
  eventObj.preventDefault();
  const data = formData(eventObj.target);
  db.reminderRules.push({ id: uid(), ...data, offset_days: Number(data.offset_days || 0), channel: "in_app", condition_json: {}, is_active: true });
  saveDb();
  render();
}

function onAddGuide(eventObj) {
  eventObj.preventDefault();
  const data = formData(eventObj.target);
  const item = { id: uid(), ...data, title_en: data.title_zh, body_en: "", is_active: true, sort_order: db.guides.length + 1 };
  db.guides.push(item);
  recordAudit("create", "guide", item.id, `新增指南：${item.title_zh}`);
  saveDb();
  render();
  notify("指南已新增。");
}

function updateSampleSourceFields(form) {
  if (!form) return;
  const type = form.elements.sample_type?.value || "link";
  const isLink = type === "link";
  const sampleItem = form.dataset.id ? byId("samples", form.dataset.id) : null;
  const urlLabel = form.querySelector("[data-sample-url]");
  const fileLabel = form.querySelector("[data-sample-file]");
  const urlInput = form.elements.url;
  const fileInput = form.elements.sample_file;
  urlLabel?.classList.toggle("is-hidden", !isLink);
  fileLabel?.classList.toggle("is-hidden", isLink);
  if (urlInput) urlInput.required = isLink;
  if (fileInput) {
    fileInput.accept = sampleFileAccept(type);
    fileInput.required = !isLink && (!sampleItem?.asset_id || sampleItem.sample_type !== type);
  }
}

async function uploadContentAsset(file, sampleType) {
  const payload = await apiRequest("/api/content-assets", {
    method: "POST",
    body: file,
    headers: {
      "Content-Type": file.type || "application/octet-stream",
      "x-original-filename": encodeURIComponent(file.name),
      "x-sample-type": encodeURIComponent(sampleType)
    }
  });
  return payload.asset;
}

async function onAddSample(eventObj) {
  eventObj.preventDefault();
  const form = eventObj.target;
  const data = formData(form);
  const type = form.elements.sample_type.value;
  setFormBusy(form, true);
  try {
    let asset = null;
    if (type === "link") {
      if (!safeUrl(data.url)) throw new Error("请输入有效的 http 或 https 链接。");
    } else {
      const file = form.elements.sample_file.files?.[0];
      if (!file) throw new Error("请选择要上传的文件。");
      asset = await uploadContentAsset(file, type);
      db.contentAssets.push(asset);
    }
    const item = {
      id: uid(),
      document_template_id: data.document_template_id,
      title_zh: String(data.title_zh || "").trim(),
      title_en: String(data.title_zh || "").trim(),
      sample_type: type,
      url: type === "link" ? data.url : "",
      asset_id: asset?.id || "",
      is_active: true,
      sort_order: db.samples.length + 1
    };
    db.samples.push(item);
    recordAudit("create", "sample", item.id, `新增样本：${item.title_zh}`);
    saveDb();
    await flushWorkspaceSave();
    render();
    notify("样本已新增。");
  } catch (error) {
    setFormError(form, error.message);
    setFormBusy(form, false);
  }
}

function onEditGuide(eventObj) {
  eventObj.preventDefault();
  const guideItem = byId("guides", eventObj.target.dataset.id);
  if (!guideItem) return;
  const data = formData(eventObj.target);
  Object.assign(guideItem, data, { title_en: guideItem.title_en || data.title_zh, updated_at: new Date().toISOString() });
  recordAudit("update", "guide", guideItem.id, `更新指南：${guideItem.title_zh}`);
  saveDb();
  render();
  notify("指南已保存。");
}

async function onEditSample(eventObj) {
  eventObj.preventDefault();
  const form = eventObj.target;
  const sampleItem = byId("samples", form.dataset.id);
  if (!sampleItem) return;
  const data = formData(form);
  const nextType = form.elements.sample_type.value;
  const previousAssetId = sampleItem.asset_id || "";
  setFormBusy(form, true);
  try {
    let nextAssetId = previousAssetId;
    if (nextType === "link") {
      if (!safeUrl(data.url)) throw new Error("请输入有效的 http 或 https 链接。");
      nextAssetId = "";
    } else {
      const file = form.elements.sample_file.files?.[0];
      if (file) {
        const asset = await uploadContentAsset(file, nextType);
        db.contentAssets.push(asset);
        nextAssetId = asset.id;
      } else if (!previousAssetId || sampleItem.sample_type !== nextType) {
        throw new Error("更改样本类型后，请选择新的文件。");
      }
    }
    if (previousAssetId && previousAssetId !== nextAssetId) {
      db.contentAssets = db.contentAssets.filter((item) => item.id !== previousAssetId);
    }
    Object.assign(sampleItem, {
      title_zh: String(data.title_zh || "").trim(),
      title_en: sampleItem.title_en || String(data.title_zh || "").trim(),
      sample_type: nextType,
      url: nextType === "link" ? data.url : "",
      asset_id: nextAssetId,
      updated_at: new Date().toISOString()
    });
    recordAudit("update", "sample", sampleItem.id, `更新样本：${sampleItem.title_zh}`);
    saveDb();
    await flushWorkspaceSave();
    render();
    notify("样本已保存。");
  } catch (error) {
    setFormError(form, error.message);
    setFormBusy(form, false);
  }
}

function deleteGuide(id) {
  if (!confirm("删除这条指南？")) return;
  const item = byId("guides", id);
  db.guides = db.guides.filter((item) => item.id !== id);
  recordAudit("delete", "guide", id, `删除指南：${item?.title_zh || item?.title_en || id}`);
  saveDb();
  render();
  notify("指南已删除。");
}

function deleteSample(id) {
  if (!confirm("删除这个样本？")) return;
  const item = byId("samples", id);
  db.samples = db.samples.filter((item) => item.id !== id);
  if (item?.asset_id) db.contentAssets = db.contentAssets.filter((asset) => asset.id !== item.asset_id);
  recordAudit("delete", "sample", id, `删除样本：${item?.title_zh || item?.title_en || id}`);
  saveDb();
  render();
  notify("样本已删除。");
}

function onPortalInfoSave(eventObj) {
  eventObj.preventDefault();
  const form = eventObj.target;
  const c = byId("cases", form.dataset.case);
  const latest = latestSnapshot(c.customer_id, form.dataset.section);
  const values = {
    ...(latest?.values_json || {}),
    ...formData(form),
    ...consultantInformationPrefill(c)
  };
  const snap = snapshot(uid(), c.customer_id, form.dataset.section, c.id, latest ? latest.version + 1 : 1, values);
  db.informationSnapshots.push(snap);
  const row = db.caseInformationStatuses.find((item) => item.case_id === c.id && item.section_id === form.dataset.section);
  row.snapshot_id = snap.id;
  row.status = "Completed";
  row.reuse_decision = latest ? "replaced" : null;
  row.updated_at = new Date().toISOString();
  c.updated_at = new Date().toISOString();
  const infoRemaining = db.caseInformationStatuses.some((item) => item.case_id === c.id && item.status !== "Completed");
  if (!infoRemaining && c.status === "Waiting for Client Information") c.status = "Waiting for Documents";
  state.portalSaveMessage = form.dataset.section;
  saveDb();
  const sectionRows = informationRowsForCase(c);
  const currentIndex = sectionRows.findIndex((item) => item.section_id === form.dataset.section);
  const nextSection = sectionRows.slice(currentIndex + 1).find((item) => item.status !== "Completed") || sectionRows.find((item) => item.status !== "Completed");
  const destination = nextSection ? `#/portal/${c.portal_token}/section-${nextSection.section_id}` : `#/portal/${c.portal_token}/documents`;
  if (window.location.hash === destination) render();
  else window.location.hash = destination;
  notify(P("Information saved.", "信息已保存。"));
}

function validateUpload(file, docItem = null) {
  const allowed = (docItem?.allowed_file_types || ["pdf", "jpg", "jpeg", "png", "doc", "docx"]).map((item) => item.toLowerCase());
  const extension = file.name.includes(".") ? file.name.split(".").pop().toLowerCase() : "";
  const maxMb = Number(docItem?.max_file_size_mb || 25);
  if (!allowed.includes(extension)) return `不支持 .${extension || "未知"} 文件。可上传：${allowed.join("、")}。`;
  if (file.size > maxMb * 1024 * 1024) return `文件不能大于 ${maxMb} MB。`;
  return "";
}

async function uploadPortalBinary({ caseItem, requirementId = "", additionalRowId = "", documentTemplateId = "", normalizedFilename, file }) {
  const response = await fetch(`/api/portal/${encodeURIComponent(caseItem.portal_token)}/files`, {
    method: "POST",
    credentials: "same-origin",
    headers: {
      "Content-Type": file.type || "application/octet-stream",
      "X-Case-Id": encodeURIComponent(caseItem.id),
      "X-Requirement-Id": encodeURIComponent(requirementId),
      "X-Additional-Row-Id": encodeURIComponent(additionalRowId),
      "X-Document-Template-Id": encodeURIComponent(documentTemplateId),
      "X-Original-Filename": encodeURIComponent(file.name),
      "X-Normalized-Filename": encodeURIComponent(normalizedFilename)
    },
    body: file
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "文件上传失败，请稍后重试或联系顾问。");
  return payload.file;
}

function onAdditionalSelection(eventObj) {
  const select = eventObj.target;
  const caseItem = byId("cases", select.dataset.case);
  const documentTemplateId = select.value;
  if (!caseItem || !documentTemplateId) return;
  const rows = additionalFormsForCase(caseItem);
  if (documentTemplateId !== "additional-other") {
    const required = db.documentRequirements.some((item) => item.case_id === caseItem.id && item.status !== "Disabled" && item.document_template_id === documentTemplateId);
    if (required) {
      select.value = "";
      notify("这项材料已经在“必需材料”中，不能重复添加。", "danger");
      return;
    }
    if (rows.some((item) => item.document_template_id === documentTemplateId)) {
      select.value = "";
      notify("这项补充材料已经添加过了。");
      return;
    }
  }
  const docItem = documentTemplateId === "additional-other" ? null : byId("documentTemplates", documentTemplateId);
  const otherCount = rows.filter((item) => item.document_template_id === "additional-other").length + 1;
  rows.push({
    id: uid(),
    case_id: caseItem.id,
    document_template_id: documentTemplateId,
    form_number: docItem?.code || "OTHER",
    form_name: docItem?.title_zh || docItem?.title_en || `其他材料 ${otherCount}`,
    file_version_id: null,
    created_at: new Date().toISOString()
  });
  caseItem.updated_at = new Date().toISOString();
  saveDb();
  render();
  notify(docItem ? `已添加：${docItem.title_zh || docItem.title_en}` : "已添加其他材料，请先填写材料名称。");
}

function updateAdditionalName(rowId, value) {
  const name = String(value || "").trim();
  const row = Object.keys(db).filter((key) => key.startsWith("additional_")).flatMap((key) => db[key] || []).find((item) => item.id === rowId);
  if (!row) return;
  if (!name) {
    render();
    notify("请填写材料名称。", "danger");
    return;
  }
  row.form_name = name;
  saveDb();
  notify("补充材料名称已保存。");
}

function removeAdditionalDocument(caseId, rowId) {
  const caseItem = byId("cases", caseId);
  if (!caseItem) return;
  const rows = additionalFormsForCase(caseItem);
  const row = rows.find((item) => item.id === rowId);
  if (!row || !confirm("确定从本案移除这项补充材料吗？")) return;
  if (row.file_version_id) db.fileVersions = db.fileVersions.filter((item) => item.id !== row.file_version_id);
  db[`additional_${caseItem.id}`] = rows.filter((item) => item.id !== rowId);
  caseItem.updated_at = new Date().toISOString();
  saveDb();
  render();
  notify("补充材料已移除。");
}

function reuseDocument(caseId, requirementId, fileId) {
  const caseItem = byId("cases", caseId);
  const requirement = byId("documentRequirements", requirementId);
  const file = byId("fileVersions", fileId);
  if (!caseItem || !requirement || !file || file.customer_id !== caseItem.customer_id || file.document_template_id !== requirement.document_template_id || file.review_status !== "Approved") {
    notify("这个旧文件已不能复用，请上传当前文件。", "danger");
    return;
  }
  if (file.expires_at && new Date(`${file.expires_at}T23:59:59`) < new Date()) {
    notify("这个旧文件已经过期，请上传当前文件。", "danger");
    return;
  }
  requirement.final_file_version_id = file.id;
  requirement.reused_from_file_id = file.id;
  requirement.status = "Approved";
  requirement.revision_note = "";
  requirement.updated_at = new Date().toISOString();
  caseItem.updated_at = new Date().toISOString();
  db.reminders.filter((item) => item.requirement_id === requirement.id && item.status === "open").forEach((item) => { item.status = "completed"; item.completed_at = new Date().toISOString(); });
  saveDb();
  render();
  notify("已复用顾问审核通过的旧文件，无需重复上传。");
}

function finishClientCollection(caseId) {
  const caseItem = byId("cases", caseId);
  if (!caseItem) return;
  const completion = caseCompletion(caseItem);
  if (completion.infoOpen || completion.docOpen) {
    notify("请先完成所有必填信息和必需材料，再提交给顾问。", "danger");
    return;
  }
  caseItem.status = "Client Submitted";
  caseItem.updated_at = new Date().toISOString();
  db.reminders.push({
    id: uid(),
    rule_id: "client-submitted",
    case_id: caseItem.id,
    requirement_id: null,
    audience: "consultant",
    title_en: "Client collection is ready for review",
    title_zh: "客户资料已提交审核",
    message_en: `${byId("customers", caseItem.customer_id)?.display_name || "Client"} completed the portal collection.`,
    message_zh: `${byId("customers", caseItem.customer_id)?.display_name || "客户"} 已完成 Portal 资料收集。`,
    status: "open",
    due_at: new Date().toISOString(),
    created_at: new Date().toISOString()
  });
  saveDb();
  render();
  notify("资料已提交给顾问。");
}

async function onPortalUpload(eventObj) {
  const input = eventObj.target;
  const file = input.files[0];
  await handlePortalUpload(input, file);
}

async function handlePortalUpload(input, file) {
  if (!file) return;
  const reqItem = byId("documentRequirements", input.dataset.req);
  const caseItem = byId("cases", input.dataset.case);
  const customer = byId("customers", caseItem.customer_id);
  const docItem = byId("documentTemplates", reqItem.document_template_id);
  const currentFile = reqItem.final_file_version_id ? byId("fileVersions", reqItem.final_file_version_id) : null;
  if (currentFile && currentFile.original_filename === file.name && Number(currentFile.file_size_bytes) === Number(file.size)) {
    input.value = "";
    notify("该文件与当前文件相同，无需重复上传。", "danger");
    return;
  }
  const validationError = validateUpload(file, docItem);
  if (validationError) {
    input.value = "";
    notify(validationError, "danger");
    return;
  }
  const normalized = normalizeFilename(customer, caseItem, docItem, file.name);
  input.disabled = true;
  try {
    const newFile = await uploadPortalBinary({ caseItem, requirementId: reqItem.id, documentTemplateId: docItem.id, normalizedFilename: normalized, file });
    const sharedFileIds = new Set(db.documentRequirements.filter((item) => item.id !== reqItem.id).map((item) => item.final_file_version_id).filter(Boolean));
    db.fileVersions = replaceCurrentRequirementFile(db.fileVersions, reqItem.id, newFile, sharedFileIds);
    reqItem.final_file_version_id = newFile.id;
    reqItem.reused_from_file_id = null;
    reqItem.status = "Uploaded";
    reqItem.revision_note = "";
    reqItem.updated_at = new Date().toISOString();
    caseItem.updated_at = new Date().toISOString();
    if (caseItem.status === "Need Revision") caseItem.status = "Waiting for Documents";
    db.reminders.push({ id: uid(), rule_id: "rr-upload-consultant", case_id: caseItem.id, requirement_id: reqItem.id, audience: "consultant", title_en: `${tx(docItem)} needs review`, title_zh: `${tx(docItem)} 待审核`, message_en: `${customer.display_name} uploaded the current ${tx(docItem)} file.`, message_zh: `${customer.display_name} 上传了当前 ${tx(docItem)} 文件。`, status: "open", due_at: new Date().toISOString(), created_at: new Date().toISOString() });
    saveDb();
    await flushWorkspaceSave();
    render();
    notify(P("Current file uploaded. Your consultant will review it.", "文件已上传，顾问将进行审核。"));
  } catch (error) {
    input.disabled = false;
    input.value = "";
    notify(error.message, "danger");
  }
}

async function onAdditionalUpload(eventObj) {
  const input = eventObj.target;
  const file = input.files[0];
  await handleAdditionalUpload(input, file);
}

async function handleAdditionalUpload(input, file) {
  if (!file) return;
  const caseItem = byId("cases", input.dataset.case);
  const customer = byId("customers", caseItem.customer_id);
  const rows = additionalFormsForCase(caseItem);
  const row = rows.find((item) => item.id === input.dataset.row);
  if (!row) return;
  const docItem = row.document_template_id !== "additional-other" ? byId("documentTemplates", row.document_template_id) : null;
  const currentFile = row.file_version_id ? byId("fileVersions", row.file_version_id) : null;
  if (currentFile && currentFile.original_filename === file.name && Number(currentFile.file_size_bytes) === Number(file.size)) {
    input.value = "";
    notify("该文件与当前文件相同，无需重复上传。", "danger");
    return;
  }
  const validationError = validateUpload(file, docItem);
  if (validationError) {
    input.value = "";
    notify(validationError, "danger");
    return;
  }
  const ext = file.name.includes(".") ? file.name.split(".").pop() : "dat";
  const clean = (value) => String(value).replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");
  const normalized = `${clean(customer.customer_code)}_${clean(customer.display_name)}_${clean(row.form_number)}_${clean(row.form_name)}.${ext}`;
  input.disabled = true;
  try {
    const newFile = await uploadPortalBinary({ caseItem, additionalRowId: row.id, documentTemplateId: docItem?.id || "additional_material", normalizedFilename: normalized, file });
    if (row.file_version_id) db.fileVersions = db.fileVersions.filter((item) => item.id !== row.file_version_id);
    db.fileVersions.push(newFile);
    row.file_version_id = newFile.id;
    caseItem.updated_at = new Date().toISOString();
    saveDb();
    await flushWorkspaceSave();
    render();
    notify(P("Supplementary material uploaded.", "补充材料已上传。"));
  } catch (error) {
    input.disabled = false;
    input.value = "";
    notify(error.message, "danger");
  }
}

function reviewDoc(id, status) {
  const reqItem = byId("documentRequirements", id);
  if (!reqItem) return;
  const caseItem = byId("cases", reqItem.case_id);
  if (!canViewCase(caseItem)) return;
  const docItem = byId("documentTemplates", reqItem.document_template_id);
  const note = status === "Need Revision" ? prompt("请输入给客户的修改说明：", reqItem.revision_note || "") : "";
  if (status === "Need Revision" && !note) return;
  reqItem.status = status;
  reqItem.revision_note = note || "";
  reqItem.updated_at = new Date().toISOString();
  const file = reqItem.final_file_version_id ? byId("fileVersions", reqItem.final_file_version_id) : null;
  if (file) {
    file.review_status = status;
    file.review_note = note || "";
    if (status === "Approved") {
      file.approved_by = currentUser().id;
      file.approved_at = new Date().toISOString();
    }
  }
  caseItem.updated_at = new Date().toISOString();
  if (status === "Need Revision") {
    caseItem.status = "Need Revision";
    db.reminders.push({ id: uid(), rule_id: "revision-request", case_id: caseItem.id, requirement_id: reqItem.id, audience: "client", title_en: `${docItem.title_en} needs revision`, title_zh: `${docItem.title_zh || docItem.title_en} 需要修改`, message_en: note, message_zh: note, status: "open", due_at: new Date().toISOString(), created_at: new Date().toISOString() });
    addTimeline(caseItem.id, "revision_requested", "Revision requested", "需要修改", `${docItem.title_en}: ${note}`, `${docItem.title_zh || docItem.title_en}: ${note}`, true);
  } else {
    db.reminders.filter((item) => item.requirement_id === reqItem.id && item.status === "open").forEach((item) => { item.status = "completed"; item.completed_at = new Date().toISOString(); });
    const allInfoComplete = !db.caseInformationStatuses.some((item) => item.case_id === caseItem.id && item.status !== "Completed");
    const allDocsApproved = !db.documentRequirements.some((item) => item.case_id === caseItem.id && !["Approved", "Disabled", "Company Preparing"].includes(item.status));
    if (allInfoComplete && allDocsApproved) caseItem.status = "Ready for Submission";
  }
  recordAudit("review", "document_requirement", reqItem.id, `${statusLabel(status)}：${docItem.title_zh || docItem.title_en}（${caseItem.case_number}）`);
  saveDb();
  render();
  notify(status === "Approved" ? "材料已审核通过。" : "修改要求已发送给客户。");
}

function evaluateReminders() {
  let count = 0;
  db.documentRequirements.filter((item) => item.status === "Not Completed").forEach((reqItem) => {
    const c = byId("cases", reqItem.case_id);
    const docItem = byId("documentTemplates", reqItem.document_template_id);
    db.reminders.push({ id: uid(), rule_id: "manual-eval", case_id: c.id, requirement_id: reqItem.id, audience: "client", title_en: `${tx(docItem)} is not completed`, title_zh: `${tx(docItem)} 未完成`, message_en: "Please upload or confirm this document.", message_zh: "请上传或确认该材料。", status: "open", due_at: new Date().toISOString(), created_at: new Date().toISOString() });
    count += 1;
  });
  saveDb();
  notify(`已生成 ${count} 条提醒记录。`);
  render();
}

function showGuideModal(docId) {
  const docItem = byId("documentTemplates", docId);
  const guides = db.guides.filter((item) => item.document_template_id === docId);
  const samples = db.samples.filter((item) => item.document_template_id === docId);
  const modal = document.createElement("div");
  modal.className = "modal-backdrop";
  modal.innerHTML = `<div class="modal">
    <div class="section-title"><h2>${tx(docItem)}</h2><button data-close-modal>关闭</button></div>
    <div class="list">
      ${guides.map((item) => `<div class="list-item"><strong>${tx(item)}</strong><p>${tx(item, "body")}</p></div>`).join("") || `<div class="empty">尚未配置指南。</div>`}
    </div>
    <div class="section-title"><h3>${L("sample")}</h3></div>
    <div class="list">
      ${samples.map((item) => `<div class="list-item sample-preview"><strong>${tx(item)}</strong>${renderSampleContent(item)}</div>`).join("") || `<div class="empty">尚未配置样本。</div>`}
    </div>
  </div>`;
  modal.querySelector("[data-close-modal]").addEventListener("click", () => modal.remove());
  modal.addEventListener("click", (eventObj) => {
    if (eventObj.target === modal) modal.remove();
  });
  document.body.appendChild(modal);
}

function renderSampleContent(item) {
  const rawUrl = sampleAssetUrl(item);
  const url = item.asset_id ? rawUrl : safeUrl(rawUrl);
  if (!url) return `<span class="muted">样本链接无效。</span>`;
  if (item.sample_type === "image") return `<img src="${esc(url)}" alt="${esc(tx(item))}" loading="lazy"><a href="${esc(url)}" target="_blank" rel="noreferrer">查看完整图片</a>`;
  if (item.sample_type === "pdf") return `<iframe src="${esc(url)}" title="${esc(tx(item))}"></iframe><a href="${esc(url)}" target="_blank" rel="noreferrer">在新窗口打开 PDF</a>`;
  if (item.sample_type === "video" && /\.(mp4|webm|ogg)(\?|$)/i.test(url)) return `<video controls preload="metadata" src="${esc(url)}"></video><a href="${esc(url)}" target="_blank" rel="noreferrer">打开视频</a>`;
  return `<a href="${esc(url)}" target="_blank" rel="noreferrer">打开${item.sample_type === "link" ? "链接" : "样本"}</a><span class="muted tiny">${esc(url)}</span>`;
}

function futureDate(days) {
  const date = new Date();
  date.setDate(date.getDate() + Number(days));
  return date.toISOString().slice(0, 10);
}

window.addEventListener("hashchange", render);

async function initializeApp() {
  render();
  await refreshAuth();
  if (route().name !== "portal") render();
}

initializeApp();
