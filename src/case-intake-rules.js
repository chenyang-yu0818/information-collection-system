function hasAnswer(value) {
  return value !== undefined && value !== null && value !== "";
}

export function conditionMatches(rule = {}, answers = {}) {
  if (!rule || !Object.keys(rule).length) return true;
  if (Array.isArray(rule.all)) return rule.all.every((item) => conditionMatches(item, answers));
  if (Array.isArray(rule.any)) return rule.any.some((item) => conditionMatches(item, answers));
  const actual = answers[rule.key];
  if (Array.isArray(rule.in)) return rule.in.includes(actual);
  if (Object.hasOwn(rule, "not")) return actual !== rule.not;
  return actual === rule.value;
}

export function visibleQuestions(ruleSet, answers = {}) {
  return [...(ruleSet?.questions || [])]
    .filter((question) => question.is_active !== false && conditionMatches(question.visibility_rule, answers))
    .sort((left, right) => (left.sort_order || 0) - (right.sort_order || 0));
}

export function nextQuestion(ruleSet, answers = {}, currentKey = "") {
  const questions = visibleQuestions(ruleSet, answers);
  if (!currentKey) return questions[0] || null;
  const currentIndex = questions.findIndex((question) => question.key === currentKey);
  if (currentIndex === -1) return questions[0] || null;
  return questions[currentIndex + 1] || null;
}

function addReasons(reasonMap, ids, reason) {
  if (!reason) return;
  ids.forEach((id) => {
    if (!reasonMap.has(id)) reasonMap.set(id, []);
    if (!reasonMap.get(id).includes(reason)) reasonMap.get(id).push(reason);
  });
}

export function evaluateRuleSet(ruleSet, caseType = {}, answers = {}) {
  const documentIds = new Set(caseType.base_document_ids || []);
  const informationFieldKeys = new Set(caseType.base_information_field_keys || []);
  const reasons = new Map();
  const questions = visibleQuestions(ruleSet, answers);

  questions.forEach((question) => {
    const answer = answers[question.key];
    if (!hasAnswer(answer)) return;
    const effect = question.effects?.[answer] || {};
    const effectDocuments = effect.document_ids || [];
    const effectFields = effect.information_field_keys || [];
    effectDocuments.forEach((id) => documentIds.add(id));
    effectFields.forEach((key) => informationFieldKeys.add(key));
    addReasons(reasons, effectDocuments, effect.reason);
    addReasons(reasons, effectFields, effect.reason);
  });

  const missingRequiredKeys = questions
    .filter((question) => question.required !== false && !hasAnswer(answers[question.key]))
    .map((question) => question.key);

  return {
    documentIds: [...documentIds],
    informationFieldKeys: [...informationFieldKeys],
    reasons: Object.fromEntries(reasons),
    completed: missingRequiredKeys.length === 0,
    missingRequiredKeys
  };
}

function conditionDependencies(rule = {}) {
  if (!rule || !Object.keys(rule).length) return [];
  if (Array.isArray(rule.all)) return rule.all.flatMap(conditionDependencies);
  if (Array.isArray(rule.any)) return rule.any.flatMap(conditionDependencies);
  return rule.key ? [rule.key] : [];
}

function visitConditions(rule = {}, callback) {
  if (!rule || !Object.keys(rule).length) return;
  if (Array.isArray(rule.all)) {
    rule.all.forEach((item) => visitConditions(item, callback));
    return;
  }
  if (Array.isArray(rule.any)) {
    rule.any.forEach((item) => visitConditions(item, callback));
    return;
  }
  callback(rule);
}

function legalOptionValues(question) {
  if (question.type === "yes_no") return new Set(["Yes", "No"]);
  if (question.type === "select") {
    return new Set((question.options || []).map((option) => typeof option === "string" ? option : option.value));
  }
  return null;
}

function hasCycle(questionMap) {
  const visiting = new Set();
  const visited = new Set();

  function visit(key) {
    if (visiting.has(key)) return true;
    if (visited.has(key)) return false;
    visiting.add(key);
    const question = questionMap.get(key);
    for (const dependency of conditionDependencies(question?.visibility_rule)) {
      if (questionMap.has(dependency) && visit(dependency)) return true;
    }
    visiting.delete(key);
    visited.add(key);
    return false;
  }

  return [...questionMap.keys()].some(visit);
}

export function validateRuleSet(ruleSet, catalogs = {}) {
  const errors = [];
  const questions = ruleSet?.questions || [];
  const questionMap = new Map();

  questions.forEach((question) => {
    if (!question.key) {
      errors.push("判断问题缺少系统 key。");
      return;
    }
    if (questionMap.has(question.key)) errors.push(`判断问题 key“${question.key}”重复。`);
    else questionMap.set(question.key, question);
  });

  questions.forEach((question) => {
    visitConditions(question.visibility_rule, (condition) => {
      const parent = questionMap.get(condition.key);
      if (!parent) {
        errors.push(`问题“${question.key}”引用了不存在的问题“${condition.key}”。`);
        return;
      }
      const legalValues = legalOptionValues(parent);
      const configuredValues = Array.isArray(condition.in)
        ? condition.in
        : Object.hasOwn(condition, "not")
          ? [condition.not]
          : [condition.value];
      if (legalValues && configuredValues.some((value) => !legalValues.has(value))) {
        errors.push(`问题“${question.key}”的显示条件包含无效选项。`);
      }
    });

    Object.values(question.effects || {}).forEach((effect) => {
      (effect.document_ids || []).forEach((id) => {
        if (catalogs.documentIds && !catalogs.documentIds.has(id)) errors.push(`问题“${question.key}”引用了不存在的材料“${id}”。`);
      });
      (effect.information_field_keys || []).forEach((key) => {
        if (catalogs.informationFieldKeys && !catalogs.informationFieldKeys.has(key)) errors.push(`问题“${question.key}”引用了不存在的信息问题“${key}”。`);
      });
    });
  });

  if (hasCycle(questionMap)) errors.push("判断问题的显示条件存在循环依赖。");

  return { valid: errors.length === 0, errors };
}
