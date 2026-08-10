function unique(values = []) {
  return [...new Set(values.filter(Boolean))];
}

function allowed(values, configuredValues, excludedValues = new Set()) {
  const configured = new Set(configuredValues || []);
  return unique(values).filter((value) => !excludedValues.has(value) && (!configured.size || configured.has(value)));
}

export function buildCaseTasks(caseType = {}, recommendation = {}, manualSelection = {}, options = {}) {
  const excludedInformationKeys = options.excludedInformationKeys || new Set();
  const availableInformationKeys = caseType.information_field_keys || [];
  const availableDocumentIds = caseType.document_ids || [];
  const generatedInformationFieldKeys = allowed(recommendation.informationFieldKeys, availableInformationKeys, excludedInformationKeys);
  const generatedDocumentIds = allowed(recommendation.documentIds, availableDocumentIds);
  const selectedInformation = manualSelection.enabledInformationFieldKeys ?? generatedInformationFieldKeys;
  const selectedDocuments = manualSelection.enabledDocumentIds ?? generatedDocumentIds;

  return {
    informationFieldKeys: allowed(selectedInformation, availableInformationKeys, excludedInformationKeys),
    documentIds: allowed(selectedDocuments, availableDocumentIds),
    generatedInformationFieldKeys,
    generatedDocumentIds
  };
}

export function replaceCurrentRequirementFile(files = [], requirementId, newFile, sharedFileIds = new Set()) {
  return [
    ...files.filter((file) => file.requirement_id !== requirementId || sharedFileIds.has(file.id)),
    newFile
  ];
}
