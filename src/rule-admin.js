import { validateRuleSet } from "./case-intake-rules.js";

function clone(value) {
  return structuredClone(value);
}

export function createRuleDraft(publishedRuleSet) {
  const version = Number(publishedRuleSet.version || 0) + 1;
  const id = `draft-${publishedRuleSet.case_type_code}-v${version}-${Date.now()}`;
  return {
    ...clone(publishedRuleSet),
    id,
    version,
    is_published: false,
    published_at: null,
    questions: (publishedRuleSet.questions || []).map((item) => ({
      ...clone(item),
      id: `${id}-${item.key}`,
      rule_set_id: id
    }))
  };
}

export function moveDecisionQuestion(questions, questionId, direction) {
  const reordered = clone(questions).sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
  const index = reordered.findIndex((item) => item.id === questionId);
  const target = index + direction;
  if (index >= 0 && target >= 0 && target < reordered.length) {
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
  }
  reordered.forEach((item, itemIndex) => { item.sort_order = itemIndex + 1; });
  return reordered;
}

export function saveDecisionQuestion(questions, question) {
  const updated = clone(questions);
  const index = updated.findIndex((item) => item.id === question.id);
  if (index >= 0) updated[index] = clone(question);
  else updated.push(clone(question));
  return updated.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
}

export function publishRuleDraft(draft, catalogs = {}) {
  const validation = validateRuleSet(draft, catalogs);
  if (!validation.valid) throw new Error(validation.errors.join("\n"));
  return {
    ...clone(draft),
    is_published: true,
    published_at: new Date().toISOString()
  };
}
