import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  buildDecisionCollections,
  caseTypeCatalog,
  studyPermitAdditionalDocumentCatalog
} from "../src/case-type-catalog.js";

const sourcePath = resolve(process.env.WORKSPACE_FILE || "data/workspace.json");
const outputPath = resolve(process.env.SEED_FILE || "seed/initial-workspace.json");
const stored = JSON.parse(readFileSync(sourcePath, "utf8"));
const source = stored.data || stored;

function mergeByIdentity(existingItems, catalogItems) {
  const result = [...existingItems];
  for (const catalogItem of catalogItems) {
    if (!result.some((item) => item.id === catalogItem.id || item.code === catalogItem.code)) result.push(catalogItem);
  }
  return result;
}

const sections = source.sections || [];
const decisionCollections = buildDecisionCollections(sections, source.caqQuestions || []);
const caseTypes = mergeByIdentity(source.caseTypes || [], caseTypeCatalog(sections)).map((item) => {
  const catalogItem = caseTypeCatalog(sections).find((candidate) => candidate.code === item.code);
  if (!catalogItem) return item;
  return {
    ...catalogItem,
    ...item,
    intake_flow: "decision-rules",
    current_rule_set_id: item.current_rule_set_id || catalogItem.current_rule_set_id
  };
});
const documentTemplates = mergeByIdentity(
  source.documentTemplates || [],
  studyPermitAdditionalDocumentCatalog()
);

const seed = {
  users: [],
  customers: [],
  caseTypes,
  sections,
  documentTemplates,
  guides: source.guides || [],
  samples: source.samples || [],
  contentAssets: [],
  caqQuestions: source.caqQuestions || [],
  decisionRuleSets: source.decisionRuleSets?.length ? source.decisionRuleSets : decisionCollections.ruleSets,
  decisionQuestions: source.decisionQuestions?.length ? source.decisionQuestions : decisionCollections.questions,
  cases: [],
  caseInformationStatuses: [],
  informationSnapshots: [],
  documentRequirements: [],
  fileVersions: [],
  reminderRules: source.reminderRules || [],
  reminders: [],
  timelineEvents: [],
  auditLogs: [],
  migrations: [...new Set([...(source.migrations || []), "three-case-type-rule-engine-v11"])],
  settings: source.settings || {
    company_name: "Information Collection System",
    portal_name: "Information Collection System",
    support_email: "",
    support_phone: ""
  }
};

mkdirSync(dirname(outputPath), { recursive: true });
writeFileSync(outputPath, `${JSON.stringify(seed, null, 2)}\n`);
console.log(`Sanitized initial workspace written to ${outputPath}.`);
