import { evaluateRuleSet, visibleQuestions } from "./case-intake-rules.js";

function removeHiddenAnswers(ruleSet, answers) {
  const cleaned = { ...answers };
  let changed = true;
  while (changed) {
    changed = false;
    const visibleKeys = new Set(visibleQuestions(ruleSet, cleaned).map((item) => item.key));
    for (const key of Object.keys(cleaned)) {
      if (visibleKeys.has(key)) continue;
      delete cleaned[key];
      changed = true;
    }
  }
  return cleaned;
}

export function buildCaseWizardState(caseType, ruleSet, answers = {}, currentKey = "") {
  const cleanedAnswers = removeHiddenAnswers(ruleSet, answers);
  const questions = visibleQuestions(ruleSet, cleanedAnswers);
  const currentQuestion = questions.find((item) => item.key === currentKey) || questions[0] || null;
  const currentIndex = currentQuestion ? questions.findIndex((item) => item.key === currentQuestion.key) : -1;
  return {
    answers: cleanedAnswers,
    questions,
    currentQuestion,
    previousQuestion: currentIndex > 0 ? questions[currentIndex - 1] : null,
    nextQuestion: currentIndex >= 0 ? questions[currentIndex + 1] || null : null,
    summary: evaluateRuleSet(ruleSet, caseType, cleanedAnswers)
  };
}
