import {
  groupZh,
  informationCategories,
  repeatZh,
  sectionMeta,
  zhForField,
  zhForOption
} from "./information-translations.js";

export function informationSectionCatalog(makeField) {
  const options = (values) => values.map((value) => ({ value, label_en: value, label_zh: zhForOption(value) }));
  const yesNo = options(["Yes", "No"]);
  const sex = options(["Female", "Male", "Unknown", "Another gender"]);
  const status = options(["Citizen", "Permanent resident", "Visitor", "Worker", "Student", "Protected person", "Refugee claimant", "Foreign national", "Other"]);
  const canadaStatus = options(["Permanent resident", "Citizen", "Visitor", "Student", "Worker", "Other"]);
  const marital = options(["Single", "Married", "Common-law", "Annulled marriage", "Divorced", "Legally separated", "Unknown", "Widowed"]);
  const studyLevels = options([
    "Primary school", "Secondary school", "PTC / TCST / DVS / AVS", "CEGEP - Pre-university",
    "CEGEP - Technical", "College - Certificate", "College - Diploma", "College - Applied degree",
    "University - Bachelor's degree", "University - Master's degree", "University - Doctorate",
    "University - Other studies", "ESL / FSL", "ESL / FSL and College", "ESL / FSL and University",
    "Other studies", "Not applicable"
  ]);
  const group = (name) => ({ subsection_en: name, subsection_zh: groupZh[name] || name });
  const cond = (controller, value) => ({ condition_field: controller, condition_value: value });
  const repeat = (code, label, baseKey, max = 10) => ({
    repeat_group: code,
    repeat_label_en: label,
    repeat_label_zh: repeatZh[label] || label,
    repeat_base_key: baseKey,
    repeat_min: 1,
    repeat_max: max
  });
  const f = (key, title, type, sort, extras = {}) => makeField(key, title, zhForField(key, title), type, true, sort, {
    ...extras,
    help_zh: extras.help_zh || extras.help_en || ""
  });
  const section = (id, code, title, description, sortOrder, fields) => ({
    category_code: sectionMeta[id]?.[0] || "federal-1",
    category_en: informationCategories[sectionMeta[id]?.[0] || "federal-1"]?.title_en || "Federal Information",
    category_zh: informationCategories[sectionMeta[id]?.[0] || "federal-1"]?.title_zh || "联邦信息",
    category_sort_order: informationCategories[sectionMeta[id]?.[0] || "federal-1"]?.sort_order || 1,
    id,
    code,
    title_en: title,
    title_zh: sectionMeta[id]?.[1] || title,
    description_en: description,
    description_zh: sectionMeta[id]?.[2] || description,
    is_repeatable: false,
    is_active: true,
    sort_order: sortOrder,
    fields
  });

  const sections = [
    section("sec-personal", "personal_information", "Personal Information", "Legal name, birth details, citizenship, and marital status.", 1, [
      f("last_name", "Last name", "text", 1, { ...group("Legal name"), help_en: "Enter your legal name exactly as shown on your passport." }),
      f("first_name", "Given name(s)", "text", 2, { ...group("Legal name"), help_en: "Enter all given names exactly as shown on your passport." }),
      f("used_other_name", "Have you ever used any other name?", "yes_no", 3, { ...group("Other names"), help_en: "Examples include a nickname, maiden name, alias, or previous legal name.", options_json: yesNo }),
      f("other_last_name", "Other last name", "text", 4, { ...group("Other names"), ...cond("used_other_name", "Yes") }),
      f("other_first_name", "Other given name(s)", "text", 5, { ...group("Other names"), ...cond("used_other_name", "Yes") }),
      f("sex", "Sex", "select", 6, { ...group("Birth and identity"), options_json: sex }),
      f("date_of_birth", "Date of birth", "date", 7, { ...group("Birth and identity") }),
      f("birth_city", "City or town of birth", "text", 8, { ...group("Birth and identity") }),
      f("birth_country", "Country or territory of birth", "text", 9, { ...group("Birth and identity") }),
      f("citizenship", "Citizenship", "text", 10, { ...group("Birth and identity") }),
      f("marital_status", "Current marital status", "select", 11, { ...group("Birth and identity"), options_json: marital })
    ]),

    section("sec-contact", "contact_information", "Contact Information", "Residential address, mailing address, telephone, and email.", 2, [
      f("residential_apt", "Apartment or unit", "text", 1, group("Current residential address")),
      f("residential_street_no", "Street number", "text", 2, group("Current residential address")),
      f("residential_street_name", "Street name", "text", 3, group("Current residential address")),
      f("residential_city", "City or town", "text", 4, group("Current residential address")),
      f("residential_country", "Country or territory", "text", 5, group("Current residential address")),
      f("residential_province", "Province or state", "text", 6, group("Current residential address")),
      f("residential_post_code", "Postal code", "text", 7, group("Current residential address")),
      f("residential_district", "District", "text", 8, group("Current residential address")),
      f("mailing_same_as_residential", "Is your mailing address the same as your residential address?", "yes_no", 9, { ...group("Mailing address"), options_json: yesNo }),
      f("mailing_apt", "Mailing apartment or unit", "text", 10, { ...group("Mailing address"), ...cond("mailing_same_as_residential", "No") }),
      f("mailing_street_no", "Mailing street number", "text", 11, { ...group("Mailing address"), ...cond("mailing_same_as_residential", "No") }),
      f("mailing_street_name", "Mailing street name", "text", 12, { ...group("Mailing address"), ...cond("mailing_same_as_residential", "No") }),
      f("mailing_city", "Mailing city or town", "text", 13, { ...group("Mailing address"), ...cond("mailing_same_as_residential", "No") }),
      f("mailing_country", "Mailing country or territory", "text", 14, { ...group("Mailing address"), ...cond("mailing_same_as_residential", "No") }),
      f("mailing_province", "Mailing province or state", "text", 15, { ...group("Mailing address"), ...cond("mailing_same_as_residential", "No") }),
      f("mailing_post_code", "Mailing postal code", "text", 16, { ...group("Mailing address"), ...cond("mailing_same_as_residential", "No") }),
      f("mailing_district", "Mailing district", "text", 17, { ...group("Mailing address"), ...cond("mailing_same_as_residential", "No") }),
      f("phone_type", "Telephone type", "select", 18, { ...group("Telephone and email"), options_json: options(["Residential", "Cellular", "Business"]) }),
      f("phone_number", "Telephone number", "text", 19, group("Telephone and email")),
      f("has_fax", "Do you have a fax number?", "yes_no", 20, { ...group("Telephone and email"), options_json: yesNo }),
      f("fax_number", "Fax number", "text", 21, { ...group("Telephone and email"), ...cond("has_fax", "Yes") }),
      f("email", "Email address", "text", 22, group("Telephone and email"))
    ]),

    section("sec-residence-family", "residence_and_family", "Residence and Family", "Current status, previous residence history, and spouse or partner details.", 3, [
      f("current_residence_country", "Current country or territory of residence", "text", 1, group("Current residence status")),
      f("current_residence_status", "Status in your current country or territory", "select", 2, { ...group("Current residence status"), options_json: status }),
      f("current_residence_status_other", "Other status", "text", 3, { ...group("Current residence status"), ...cond("current_residence_status", "Other") }),
      f("current_status_from", "Current status valid from", "date", 4, { ...group("Current residence status"), ...cond("current_residence_status", "Visitor|Worker|Student") }),
      f("current_status_to", "Current status valid to", "date", 5, { ...group("Current residence status"), ...cond("current_residence_status", "Visitor|Worker|Student") }),
      f("lived_other_country_5_years", "During the past five years, have you lived in another country or territory for more than six months?", "yes_no", 6, { ...group("Previous residence history"), options_json: yesNo }),
      f("previous_residence_1_country", "Previous residence 1 - country or territory", "text", 7, { ...group("Previous residence history"), ...cond("lived_other_country_5_years", "Yes"), ...repeat("previous_residence", "Previous residence", "country", 10) }),
      f("previous_residence_1_status", "Previous residence 1 - status", "select", 8, { ...group("Previous residence history"), options_json: status, ...cond("lived_other_country_5_years", "Yes"), ...repeat("previous_residence", "Previous residence", "status", 10) }),
      f("previous_residence_1_status_other", "Previous residence 1 - other status", "text", 9, { ...group("Previous residence history"), ...cond("lived_other_country_5_years", "Yes"), ...repeat("previous_residence", "Previous residence", "status_other", 10), repeat_condition_base_key: "status", repeat_condition_value: "Other" }),
      f("previous_residence_1_from", "Previous residence 1 - from", "date", 10, { ...group("Previous residence history"), ...cond("lived_other_country_5_years", "Yes"), ...repeat("previous_residence", "Previous residence", "from", 10) }),
      f("previous_residence_1_to", "Previous residence 1 - to", "date", 11, { ...group("Previous residence history"), ...cond("lived_other_country_5_years", "Yes"), ...repeat("previous_residence", "Previous residence", "to", 10) }),
      f("marital_status_detail", "Current marital status", "select", 12, { ...group("Current spouse or partner"), options_json: marital }),
      f("current_relationship_date", "Date married or common-law relationship began", "date", 13, { ...group("Current spouse or partner"), ...cond("marital_status_detail", "Married|Common-law") }),
      f("current_partner_last_name", "Spouse or partner last name", "text", 14, { ...group("Current spouse or partner"), ...cond("marital_status_detail", "Married|Common-law") }),
      f("current_partner_first_name", "Spouse or partner given name(s)", "text", 15, { ...group("Current spouse or partner"), ...cond("marital_status_detail", "Married|Common-law") }),
      f("had_previous_relationship", "Have you previously been married or in a common-law relationship?", "yes_no", 16, { ...group("Previous spouse or partner"), options_json: yesNo }),
      f("previous_partner_1_last_name", "Previous relationship 1 - family name", "text", 17, { ...group("Previous spouse or partner"), ...cond("had_previous_relationship", "Yes"), ...repeat("previous_partner", "Previous relationship", "last_name", 6) }),
      f("previous_partner_1_first_name", "Previous relationship 1 - given name(s)", "text", 18, { ...group("Previous spouse or partner"), ...cond("had_previous_relationship", "Yes"), ...repeat("previous_partner", "Previous relationship", "first_name", 6) }),
      f("previous_partner_1_dob", "Previous relationship 1 - date of birth", "date", 19, { ...group("Previous spouse or partner"), ...cond("had_previous_relationship", "Yes"), ...repeat("previous_partner", "Previous relationship", "dob", 6) }),
      f("previous_partner_1_type", "Previous relationship 1 - relationship type", "select", 20, { ...group("Previous spouse or partner"), options_json: options(["Married", "Common-law"]), ...cond("had_previous_relationship", "Yes"), ...repeat("previous_partner", "Previous relationship", "type", 6) }),
      f("previous_partner_1_from", "Previous relationship 1 - from", "date", 21, { ...group("Previous spouse or partner"), ...cond("had_previous_relationship", "Yes"), ...repeat("previous_partner", "Previous relationship", "from", 6) }),
      f("previous_partner_1_to", "Previous relationship 1 - to", "date", 22, { ...group("Previous spouse or partner"), ...cond("had_previous_relationship", "Yes"), ...repeat("previous_partner", "Previous relationship", "to", 6) })
    ]),

    section("sec-passport", "identity_documents_language", "Identity Documents and Language", "Passport, national identity document, U.S. permanent residence, and language details.", 4, [
      f("passport_number", "Passport number", "text", 1, group("Passport")),
      f("passport_country", "Country or territory of issue", "text", 2, group("Passport")),
      f("passport_issue_date", "Issue date", "date", 3, group("Passport")),
      f("passport_expiry_date", "Expiry date", "date", 4, group("Passport")),
      f("taiwan_mofa_passport", "Will you use a Taiwan Ministry of Foreign Affairs passport containing your personal identification number?", "yes_no", 5, { ...group("Passport"), options_json: yesNo }),
      f("israeli_national_passport", "Will you use a national Israeli passport?", "yes_no", 6, { ...group("Passport"), options_json: yesNo }),
      f("has_national_id", "Do you have a national identity document?", "yes_no", 7, { ...group("National identity document"), options_json: yesNo }),
      f("national_id_number", "National identity document number", "text", 8, { ...group("National identity document"), ...cond("has_national_id", "Yes") }),
      f("national_id_country", "Country or territory of issue", "text", 9, { ...group("National identity document"), ...cond("has_national_id", "Yes") }),
      f("national_id_issue_date", "Issue date", "date", 10, { ...group("National identity document"), ...cond("has_national_id", "Yes") }),
      f("national_id_expiry_date", "Expiry date", "date", 11, { ...group("National identity document"), ...cond("has_national_id", "Yes") }),
      f("us_permanent_resident", "Are you a lawful permanent resident of the United States with a valid green card?", "yes_no", 12, { ...group("U.S. permanent resident card"), options_json: yesNo }),
      f("us_pr_document_number", "Green card document number", "text", 13, { ...group("U.S. permanent resident card"), ...cond("us_permanent_resident", "Yes") }),
      f("us_pr_expiry_date", "Green card expiry date", "date", 14, { ...group("U.S. permanent resident card"), ...cond("us_permanent_resident", "Yes") }),
      f("native_language", "Native language or mother tongue", "text", 15, group("Language")),
      f("official_language_ability", "Can you communicate in English and/or French?", "select", 16, { ...group("Language"), options_json: options(["English", "French", "Both", "Neither"]) }),
      f("language_most_at_ease", "Which language are you most at ease using?", "select", 17, { ...group("Language"), options_json: options(["English", "French"]), ...cond("official_language_ability", "Both") }),
      f("has_language_test", "Have you taken a designated English or French language test?", "yes_no", 18, { ...group("Language"), options_json: yesNo })
    ]),

    section("sec-education", "education_history", "Education History", "Highest post-secondary education and school details.", 5, [
      f("has_post_secondary", "Have you had any post-secondary education, including university, college, or apprenticeship training?", "yes_no", 1, { ...group("Post-secondary education"), options_json: yesNo }),
      f("education_from", "From", "date", 2, { ...group("Highest post-secondary education"), ...cond("has_post_secondary", "Yes") }),
      f("education_to", "To", "date", 3, { ...group("Highest post-secondary education"), ...cond("has_post_secondary", "Yes") }),
      f("education_field", "Field of study", "text", 4, { ...group("Highest post-secondary education"), ...cond("has_post_secondary", "Yes") }),
      f("education_city", "City or town", "text", 5, { ...group("Highest post-secondary education"), ...cond("has_post_secondary", "Yes") }),
      f("education_school", "School or facility name", "text", 6, { ...group("Highest post-secondary education"), ...cond("has_post_secondary", "Yes") }),
      f("education_country", "Country or territory", "text", 7, { ...group("Highest post-secondary education"), ...cond("has_post_secondary", "Yes") }),
      f("education_province", "Province or state", "text", 8, { ...group("Highest post-secondary education"), ...cond("has_post_secondary", "Yes") })
    ]),

    section("sec-employment", "employment_history", "Work and Activity History", "All employment and activities for the past 10 years with no gaps.", 6, [
      f("activity_1_from", "Activity 1 - from", "date", 1, { ...group("Past 10 years"), help_en: "Include employment, education, unemployment, retirement, and any government positions. Do not leave gaps.", ...repeat("activity", "Activity", "from", 20) }),
      f("activity_1_to", "Activity 1 - to", "date", 2, { ...group("Past 10 years"), ...repeat("activity", "Activity", "to", 20) }),
      f("activity_1_occupation", "Activity 1 - activity or occupation", "text", 3, { ...group("Past 10 years"), ...repeat("activity", "Activity", "occupation", 20) }),
      f("activity_1_employer", "Activity 1 - company, employer, or facility", "text", 4, { ...group("Past 10 years"), ...repeat("activity", "Activity", "employer", 20) }),
      f("activity_1_city", "Activity 1 - city or town", "text", 5, { ...group("Past 10 years"), ...repeat("activity", "Activity", "city", 20) }),
      f("activity_1_country", "Activity 1 - country or territory", "text", 6, { ...group("Past 10 years"), ...repeat("activity", "Activity", "country", 20) }),
      f("activity_1_province", "Activity 1 - province or state", "text", 7, { ...group("Past 10 years"), ...repeat("activity", "Activity", "province", 20) })
    ]),

    section("sec-background", "background_information", "Background Questions", "Medical, immigration, criminal, military, and security questions.", 7, [
      f("tb_contact", "Within the past two years, have you or a family member had lung tuberculosis or close contact with a person with tuberculosis?", "yes_no", 1, { ...group("Medical history"), options_json: yesNo }),
      f("medical_services_needed", "Do you have a physical or mental disorder that would require social or health services during a stay in Canada, other than medication?", "yes_no", 2, { ...group("Medical history"), options_json: yesNo }),
      f("medical_details", "Provide medical details and the family member's name, if applicable", "textarea", 3, { ...group("Medical history"), ...cond("tb_contact,medical_services_needed", "Yes") }),
      f("unauthorized_stay_study_work", "Have you ever overstayed, studied without authorization, or worked without authorization in Canada?", "yes_no", 4, { ...group("Immigration history"), options_json: yesNo }),
      f("visa_refusal_or_removal", "Have you ever been refused a visa or permit, denied entry, or ordered to leave Canada or another country or territory?", "yes_no", 5, { ...group("Immigration history"), options_json: yesNo }),
      f("previous_canada_application", "Have you previously applied to enter or remain in Canada?", "yes_no", 6, { ...group("Immigration history"), options_json: yesNo }),
      f("immigration_history_details", "Provide details of the immigration history selected above", "textarea", 7, { ...group("Immigration history"), ...cond("unauthorized_stay_study_work,visa_refusal_or_removal,previous_canada_application", "Yes") }),
      f("criminal_offence", "Have you ever committed, been arrested for, been charged with, or convicted of a criminal offence in any country or territory?", "yes_no", 8, { ...group("Criminal history"), options_json: yesNo }),
      f("criminal_offence_details", "Provide details of the criminal offence", "textarea", 9, { ...group("Criminal history"), ...cond("criminal_offence", "Yes") }),
      f("military_or_security_service", "Have you served in a military, militia, civil defence, security organization, or police force?", "yes_no", 10, { ...group("Military and security"), options_json: yesNo }),
      f("military_service_details", "Provide dates, organization, role, and countries or territories of service", "textarea", 11, { ...group("Military and security"), ...cond("military_or_security_service", "Yes") }),
      f("violent_or_criminal_organization", "Have you been a member of or associated with a political or other organization connected to violence or criminal activity?", "yes_no", 12, { ...group("Military and security"), options_json: yesNo }),
      f("ill_treatment_or_looting", "Have you witnessed or participated in the ill-treatment of prisoners or civilians, looting, or desecration of religious buildings?", "yes_no", 13, { ...group("Military and security"), options_json: yesNo }),
      f("security_background_details", "Provide details of the organization or activity selected above", "textarea", 14, { ...group("Military and security"), ...cond("violent_or_criminal_organization,ill_treatment_or_looting", "Yes") }),
      f("future_contact_consent", "Do you consent to be contacted by IRCC or an organization at IRCC's request in the future?", "yes_no", 15, { ...group("Consent"), options_json: yesNo })
    ]),

    section("sec-visit-details", "visit_details", "Visit Details", "Purpose, planned dates, and people or institutions to be visited in Canada.", 8, [
      f("visit_purpose", "Purpose of visit", "select", 1, { ...group("Purpose and dates"), options_json: options(["Business", "Tourism", "Short-term studies", "Returning student", "Returning worker", "Super Visa - Parents or Grandparents", "Family visit", "Visit", "Other"]) }),
      f("visit_purpose_other", "Other purpose of visit", "text", 2, { ...group("Purpose and dates"), ...cond("visit_purpose", "Other") }),
      f("visit_from", "Planned stay from", "date", 3, group("Purpose and dates")),
      f("visit_to", "Planned stay to", "date", 4, group("Purpose and dates")),
      f("visit_contact_1_name", "Contact 1 - name", "text", 5, { ...group("People or institutions to visit"), ...repeat("visit_contact", "Contact", "name", 10) }),
      f("visit_contact_1_relationship", "Contact 1 - relationship to you", "text", 6, { ...group("People or institutions to visit"), ...repeat("visit_contact", "Contact", "relationship", 10) }),
      f("visit_contact_1_address", "Contact 1 - address in Canada", "textarea", 7, { ...group("People or institutions to visit"), ...repeat("visit_contact", "Contact", "address", 10) })
    ]),

    section("sec-canada-entry", "canada_entry_history", "Canada Entry History", "Original and most recent entries to Canada.", 9, [
      f("original_entry_date", "Date of original entry to Canada", "date", 1, group("Original entry")),
      f("original_entry_city", "City of original entry to Canada", "text", 2, group("Original entry")),
      f("original_entry_purpose", "Original purpose for coming to Canada", "select", 3, { ...group("Original entry"), options_json: options(["Business", "Tourism", "Study", "Work", "Family visit", "Other"]) }),
      f("original_entry_purpose_other", "Other original purpose", "text", 4, { ...group("Original entry"), ...cond("original_entry_purpose", "Other") }),
      f("latest_entry_different", "Is your most recent entry different from your original entry?", "yes_no", 5, { ...group("Most recent entry"), options_json: yesNo }),
      f("latest_entry_date", "Date of most recent entry to Canada", "date", 6, { ...group("Most recent entry"), ...cond("latest_entry_different", "Yes") }),
      f("latest_entry_city", "City of most recent entry to Canada", "text", 7, { ...group("Most recent entry"), ...cond("latest_entry_different", "Yes") })
    ]),

    section("sec-study-details", "study_details_canada", "Study Plans in Canada", "School, program, costs, available funds, and permit details.", 10, [
      f("study_school_name", "Name of school", "text", 1, group("School and program")),
      f("study_level", "Level of study", "select", 2, { ...group("School and program"), options_json: studyLevels }),
      f("study_field", "Field of study", "text", 3, group("School and program")),
      f("study_school_province", "School province", "text", 4, group("School address")),
      f("study_school_city", "School city or town", "text", 5, group("School address")),
      f("study_school_address", "School address", "textarea", 6, group("School address")),
      f("study_dli_number", "Designated Learning Institution number", "text", 7, group("School and program")),
      f("study_student_id", "Student ID number", "text", 8, group("School and program")),
      f("study_from", "Expected study start date", "date", 9, group("Study period and costs")),
      f("study_to", "Expected study end date", "date", 10, group("Study period and costs")),
      f("study_tuition", "Tuition cost in CAD", "number", 11, group("Study period and costs")),
      f("study_room_board", "Room and board cost in CAD", "number", 12, group("Study period and costs")),
      f("study_other_cost", "Other study costs in CAD", "number", 13, group("Study period and costs")),
      f("study_available_funds", "Funds available for your stay in CAD", "number", 14, group("Funding and permits")),
      f("study_expenses_paid_by", "Who will pay your expenses in Canada?", "select", 15, { ...group("Funding and permits"), options_json: options(["Myself", "Parents", "Other"]) }),
      f("study_expenses_paid_by_other", "Other person or organization paying expenses", "text", 16, { ...group("Funding and permits"), ...cond("study_expenses_paid_by", "Other") }),
      f("also_applying_work_permit", "Are you also applying for a work permit?", "yes_no", 17, { ...group("Funding and permits"), options_json: yesNo }),
      f("work_permit_type", "Type of work permit", "select", 18, { ...group("Funding and permits"), options_json: options(["Co-op work permit", "Open work permit", "Post-graduation work permit"]), ...cond("also_applying_work_permit", "Yes") }),
      f("has_pal_tal", "Have you been issued a PAL or TAL?", "yes_no", 19, { ...group("PAL or TAL"), options_json: yesNo }),
      f("pal_tal_document_number", "PAL or TAL document number", "text", 20, { ...group("PAL or TAL"), ...cond("has_pal_tal", "Yes") }),
      f("pal_tal_expiry_date", "PAL or TAL expiry date", "date", 21, { ...group("PAL or TAL"), ...cond("has_pal_tal", "Yes") })
    ]),

    section("sec-family-information", "federal_family_information", "Family Information", "Spouse or partner, parents, children, siblings, and parent status in Canada.", 11, [
      f("has_spouse_partner", "Do you have a spouse or common-law partner?", "yes_no", 1, { ...group("Spouse or common-law partner"), options_json: yesNo }),
      f("spouse_last_name", "Spouse or partner last name", "text", 2, { ...group("Spouse or common-law partner"), ...cond("has_spouse_partner", "Yes") }),
      f("spouse_first_name", "Spouse or partner given name(s)", "text", 3, { ...group("Spouse or common-law partner"), ...cond("has_spouse_partner", "Yes") }),
      f("spouse_dob", "Spouse or partner date of birth", "date", 4, { ...group("Spouse or common-law partner"), ...cond("has_spouse_partner", "Yes") }),
      f("spouse_relationship", "Relationship type", "select", 5, { ...group("Spouse or common-law partner"), options_json: options(["Spouse", "Common-law"]), ...cond("has_spouse_partner", "Yes") }),
      f("spouse_present_address", "Spouse or partner present address", "textarea", 6, { ...group("Spouse or common-law partner"), ...cond("has_spouse_partner", "Yes") }),
      f("spouse_marital_status", "Spouse or partner marital status", "select", 7, { ...group("Spouse or common-law partner"), options_json: marital, ...cond("has_spouse_partner", "Yes") }),
      f("mother_last_name", "Mother last name", "text", 7, group("Mother")),
      f("mother_first_name", "Mother given name(s)", "text", 8, group("Mother")),
      f("mother_dob", "Mother date of birth", "date", 9, group("Mother")),
      f("mother_birth_country", "Mother country or territory of birth", "text", 10, group("Mother")),
      f("mother_present_address", "Mother present address", "textarea", 11, group("Mother")),
      f("mother_marital_status", "Mother marital status", "select", 12, { ...group("Mother"), options_json: marital }),
      f("father_last_name", "Father last name", "text", 13, group("Father")),
      f("father_first_name", "Father given name(s)", "text", 14, group("Father")),
      f("father_dob", "Father date of birth", "date", 15, group("Father")),
      f("father_birth_country", "Father country or territory of birth", "text", 16, group("Father")),
      f("father_present_address", "Father present address", "textarea", 17, group("Father")),
      f("father_marital_status", "Father marital status", "select", 18, { ...group("Father"), options_json: marital }),
      f("has_children", "Do you have any children?", "yes_no", 19, { ...group("Children"), options_json: yesNo }),
      f("child_1_last_name", "Child 1 - last name", "text", 20, { ...group("Children"), ...cond("has_children", "Yes"), ...repeat("child", "Child", "last_name", 12) }),
      f("child_1_first_name", "Child 1 - given name(s)", "text", 21, { ...group("Children"), ...cond("has_children", "Yes"), ...repeat("child", "Child", "first_name", 12) }),
      f("child_1_relationship", "Child 1 - relationship", "select", 22, { ...group("Children"), options_json: options(["Son", "Daughter", "Stepchild", "Adopted child"]), ...cond("has_children", "Yes"), ...repeat("child", "Child", "relationship", 12) }),
      f("child_1_dob", "Child 1 - date of birth", "date", 23, { ...group("Children"), ...cond("has_children", "Yes"), ...repeat("child", "Child", "dob", 12) }),
      f("child_1_birth_country", "Child 1 - country or territory of birth", "text", 24, { ...group("Children"), ...cond("has_children", "Yes"), ...repeat("child", "Child", "birth_country", 12) }),
      f("child_1_present_address", "Child 1 - present address", "textarea", 25, { ...group("Children"), ...cond("has_children", "Yes"), ...repeat("child", "Child", "present_address", 12) }),
      f("child_1_marital_status", "Child 1 - marital status", "select", 26, { ...group("Children"), options_json: marital, ...cond("has_children", "Yes"), ...repeat("child", "Child", "marital_status", 12) }),
      f("has_siblings", "Do you have any brothers or sisters?", "yes_no", 27, { ...group("Siblings"), options_json: yesNo }),
      f("sibling_1_last_name", "Sibling 1 - last name", "text", 28, { ...group("Siblings"), ...cond("has_siblings", "Yes"), ...repeat("sibling", "Sibling", "last_name", 20) }),
      f("sibling_1_first_name", "Sibling 1 - given name(s)", "text", 29, { ...group("Siblings"), ...cond("has_siblings", "Yes"), ...repeat("sibling", "Sibling", "first_name", 20) }),
      f("sibling_1_relationship", "Sibling 1 - relationship", "select", 30, { ...group("Siblings"), options_json: options(["Brother", "Sister", "Half-brother", "Half-sister", "Stepbrother", "Stepsister"]), ...cond("has_siblings", "Yes"), ...repeat("sibling", "Sibling", "relationship", 20) }),
      f("sibling_1_dob", "Sibling 1 - date of birth", "date", 31, { ...group("Siblings"), ...cond("has_siblings", "Yes"), ...repeat("sibling", "Sibling", "dob", 20) }),
      f("sibling_1_birth_country", "Sibling 1 - country or territory of birth", "text", 32, { ...group("Siblings"), ...cond("has_siblings", "Yes"), ...repeat("sibling", "Sibling", "birth_country", 20) }),
      f("sibling_1_present_address", "Sibling 1 - present address", "textarea", 33, { ...group("Siblings"), ...cond("has_siblings", "Yes"), ...repeat("sibling", "Sibling", "present_address", 20) }),
      f("sibling_1_marital_status", "Sibling 1 - marital status", "select", 34, { ...group("Siblings"), options_json: marital, ...cond("has_siblings", "Yes"), ...repeat("sibling", "Sibling", "marital_status", 20) }),
      f("mother_in_canada", "Is your mother currently in Canada?", "yes_no", 35, { ...group("Parent status in Canada"), options_json: yesNo }),
      f("mother_canada_status", "Mother status in Canada", "select", 36, { ...group("Parent status in Canada"), options_json: canadaStatus, ...cond("mother_in_canada", "Yes") }),
      f("father_in_canada", "Is your father currently in Canada?", "yes_no", 37, { ...group("Parent status in Canada"), options_json: yesNo }),
      f("father_canada_status", "Father status in Canada", "select", 38, { ...group("Parent status in Canada"), options_json: canadaStatus, ...cond("father_in_canada", "Yes") })
    ]),

    section("sec-caq-details", "caq_study_financial_details", "CAQ Study and Financial Details", "Quebec study, funding, accompanying family, minor applicant, and parent details.", 12, [
      f("caq_applied_before", "Have you applied for a CAQ before?", "yes_no", 1, { ...group("Previous CAQ and Quebec studies"), options_json: yesNo }),
      f("caq_previous_level", "Level of your most recent CAQ", "select", 2, { ...group("Previous CAQ and Quebec studies"), options_json: options(["Elementary school", "Secondary school", "Secondary vocational", "College", "CEGEP", "University", "Master's", "PhD"]), ...cond("caq_applied_before", "Yes") }),
      f("caq_studied_quebec_six_months", "Have you studied at a school in Quebec during the past six months?", "yes_no", 3, { ...group("Previous CAQ and Quebec studies"), options_json: yesNo }),
      f("caq_changed_program_school", "Have you changed your program of study or educational institution in this application?", "yes_no", 4, { ...group("Previous CAQ and Quebec studies"), options_json: yesNo }),
      f("caq_school_name", "Name of accepted school", "text", 5, group("Accepted school and study plan")),
      f("caq_study_level", "Level of study", "select", 6, { ...group("Accepted school and study plan"), options_json: studyLevels }),
      f("caq_study_field", "Field of study", "text", 7, group("Accepted school and study plan")),
      f("caq_study_from", "Expected study start date", "date", 8, group("Accepted school and study plan")),
      f("caq_study_to", "Expected study end date", "date", 9, group("Accepted school and study plan")),
      f("caq_tuition_cost", "Tuition cost in CAD", "number", 10, group("Accepted school and study plan")),
      f("caq_living_expense", "Living expenses in CAD", "number", 11, group("Accepted school and study plan")),
      f("caq_funds_owner", "Whose name is the proof of funds under?", "select", 12, { ...group("Proof of funds and sponsor"), options_json: options(["Myself", "Father", "Mother", "Other"]) }),
      f("sponsor_last_name", "Sponsor last name", "text", 13, { ...group("Proof of funds and sponsor"), ...cond("caq_funds_owner", "Father|Mother|Other") }),
      f("sponsor_first_name", "Sponsor given name(s)", "text", 14, { ...group("Proof of funds and sponsor"), ...cond("caq_funds_owner", "Father|Mother|Other") }),
      f("sponsor_used_other_name", "Has the sponsor ever used another name?", "yes_no", 15, { ...group("Proof of funds and sponsor"), options_json: yesNo, ...cond("caq_funds_owner", "Father|Mother|Other") }),
      f("sponsor_other_last_name", "Sponsor other last name", "text", 16, { ...group("Proof of funds and sponsor"), ...cond("sponsor_used_other_name", "Yes") }),
      f("sponsor_other_first_name", "Sponsor other given name(s)", "text", 17, { ...group("Proof of funds and sponsor"), ...cond("sponsor_used_other_name", "Yes") }),
      f("sponsor_sex", "Sponsor sex", "select", 18, { ...group("Proof of funds and sponsor"), options_json: sex, ...cond("caq_funds_owner", "Father|Mother|Other") }),
      f("sponsor_citizenship", "Sponsor citizenship", "text", 19, { ...group("Proof of funds and sponsor"), ...cond("caq_funds_owner", "Father|Mother|Other") }),
      f("sponsor_relationship", "Sponsor relationship to applicant", "text", 20, { ...group("Proof of funds and sponsor"), ...cond("caq_funds_owner", "Father|Mother|Other") }),
      f("sponsor_lives_canada", "Does the sponsor live in Canada?", "yes_no", 21, { ...group("Proof of funds and sponsor"), options_json: yesNo, ...cond("caq_funds_owner", "Father|Mother|Other") }),
      f("sponsor_canada_status", "Sponsor status in Canada", "select", 22, { ...group("Proof of funds and sponsor"), options_json: canadaStatus, ...cond("sponsor_lives_canada", "Yes") }),
      f("sponsor_canada_status_other", "Other sponsor status", "text", 23, { ...group("Proof of funds and sponsor"), ...cond("sponsor_canada_status", "Other") }),
      f("sponsor_address", "Sponsor residential address", "textarea", 24, { ...group("Proof of funds and sponsor"), ...cond("caq_funds_owner", "Father|Mother|Other") }),
      f("sponsor_phone", "Sponsor telephone number", "text", 25, { ...group("Proof of funds and sponsor"), ...cond("caq_funds_owner", "Father|Mother|Other") }),
      f("sponsor_email", "Sponsor email address", "text", 26, { ...group("Proof of funds and sponsor"), ...cond("caq_funds_owner", "Father|Mother|Other") }),
      f("sponsor_previous_people_count", "Number of people the sponsor has previously sponsored", "number", 27, { ...group("Proof of funds and sponsor"), ...cond("caq_funds_owner", "Father|Mother|Other") }),
      f("sponsor_quebec_family_count", "Number of family members currently living with the sponsor in Quebec", "number", 28, { ...group("Proof of funds and sponsor"), ...cond("caq_funds_owner", "Father|Mother|Other") }),
      f("has_accompanying_family_canada", "Do you have accompanying family members in Canada?", "yes_no", 29, { ...group("Accompanying family in Canada"), options_json: yesNo }),
      f("caq_family_1_relationship", "Family member 1 - relationship", "select", 30, { ...group("Accompanying family in Canada"), options_json: options(["Parent", "Child", "Spouse", "Brother", "Sister", "Other"]), ...cond("has_accompanying_family_canada", "Yes"), ...repeat("caq_family", "Family member", "relationship", 10) }),
      f("caq_family_1_status", "Family member 1 - current status", "select", 31, { ...group("Accompanying family in Canada"), options_json: canadaStatus, ...cond("has_accompanying_family_canada", "Yes"), ...repeat("caq_family", "Family member", "status", 10) }),
      f("caq_family_1_status_other", "Family member 1 - other status", "text", 32, { ...group("Accompanying family in Canada"), ...cond("has_accompanying_family_canada", "Yes"), ...repeat("caq_family", "Family member", "status_other", 10), repeat_condition_base_key: "status", repeat_condition_value: "Other" }),
      f("caq_family_1_dob", "Family member 1 - date of birth", "date", 33, { ...group("Accompanying family in Canada"), ...cond("has_accompanying_family_canada", "Yes"), ...repeat("caq_family", "Family member", "dob", 10) }),
      f("caq_family_1_address", "Family member 1 - residential address", "textarea", 34, { ...group("Accompanying family in Canada"), ...cond("has_accompanying_family_canada", "Yes"), ...repeat("caq_family", "Family member", "address", 10) }),
      f("applicant_18_or_older", "Is the applicant 18 years of age or older?", "yes_no", 35, { ...group("Minor applicant"), options_json: yesNo }),
      f("minor_has_family_canada", "Does the minor applicant have a family member in Canada with valid long-term immigration status?", "yes_no", 36, { ...group("Minor applicant"), options_json: yesNo, ...cond("applicant_18_or_older", "No") }),
      f("minor_relative_last_name", "Relative last name", "text", 37, { ...group("Minor applicant"), ...cond("minor_has_family_canada", "Yes") }),
      f("minor_relative_first_name", "Relative given name(s)", "text", 38, { ...group("Minor applicant"), ...cond("minor_has_family_canada", "Yes") }),
      f("minor_relative_dob", "Relative date of birth", "date", 39, { ...group("Minor applicant"), ...cond("minor_has_family_canada", "Yes") }),
      f("minor_relative_status", "Relative status in Canada", "select", 40, { ...group("Minor applicant"), options_json: canadaStatus, ...cond("minor_has_family_canada", "Yes") }),
      f("minor_relative_relationship", "Relative relationship to applicant", "text", 41, { ...group("Minor applicant"), ...cond("minor_has_family_canada", "Yes") }),
      f("minor_custodian_plan", "Describe the proposed custodian arrangement", "textarea", 42, { ...group("Minor applicant"), help_en: "Your consultant may also request a separate custodian information form.", ...cond("minor_has_family_canada", "No") }),
      f("parent_outside_quebec", "Is one parent currently not residing in Quebec?", "yes_no", 43, { ...group("Non-accompanying parent"), options_json: yesNo, ...cond("applicant_18_or_older", "No") }),
      f("non_accompanying_parent_last_name", "Non-accompanying parent last name", "text", 44, { ...group("Non-accompanying parent"), ...cond("parent_outside_quebec", "Yes") }),
      f("non_accompanying_parent_first_name", "Non-accompanying parent given name(s)", "text", 45, { ...group("Non-accompanying parent"), ...cond("parent_outside_quebec", "Yes") }),
      f("non_accompanying_parent_used_other_name", "Has the non-accompanying parent used another name?", "yes_no", 46, { ...group("Non-accompanying parent"), options_json: yesNo, ...cond("parent_outside_quebec", "Yes") }),
      f("non_accompanying_parent_other_last_name", "Other last name", "text", 47, { ...group("Non-accompanying parent"), ...cond("non_accompanying_parent_used_other_name", "Yes") }),
      f("non_accompanying_parent_other_first_name", "Other given name(s)", "text", 48, { ...group("Non-accompanying parent"), ...cond("non_accompanying_parent_used_other_name", "Yes") }),
      f("non_accompanying_parent_sex", "Sex", "select", 49, { ...group("Non-accompanying parent"), options_json: sex, ...cond("parent_outside_quebec", "Yes") }),
      f("non_accompanying_parent_dob", "Date of birth", "date", 50, { ...group("Non-accompanying parent"), ...cond("parent_outside_quebec", "Yes") }),
      f("non_accompanying_parent_birth_city", "City or town of birth", "text", 51, { ...group("Non-accompanying parent"), ...cond("parent_outside_quebec", "Yes") }),
      f("non_accompanying_parent_birth_country", "Country or territory of birth", "text", 52, { ...group("Non-accompanying parent"), ...cond("parent_outside_quebec", "Yes") }),
      f("non_accompanying_parent_citizenship", "Citizenship", "text", 53, { ...group("Non-accompanying parent"), ...cond("parent_outside_quebec", "Yes") }),
      f("non_accompanying_parent_passport", "Passport number", "text", 54, { ...group("Non-accompanying parent"), ...cond("parent_outside_quebec", "Yes") }),
      f("non_accompanying_parent_passport_from", "Passport valid from", "date", 55, { ...group("Non-accompanying parent"), ...cond("parent_outside_quebec", "Yes") }),
      f("non_accompanying_parent_passport_expiry", "Passport expiry date", "date", 56, { ...group("Non-accompanying parent"), ...cond("parent_outside_quebec", "Yes") }),
      f("non_accompanying_parent_address", "Residential address", "textarea", 57, { ...group("Non-accompanying parent"), ...cond("parent_outside_quebec", "Yes") }),
      f("non_accompanying_parent_phone", "Telephone number", "text", 58, { ...group("Non-accompanying parent"), ...cond("parent_outside_quebec", "Yes") }),
      f("non_accompanying_parent_email", "Email address", "text", 59, { ...group("Non-accompanying parent"), ...cond("parent_outside_quebec", "Yes") })
    ])
  ];

  const sectionRefs = {
    "sec-personal": ["1.1"],
    "sec-contact": ["1.2"],
    "sec-education": ["2.1"],
    "sec-employment": ["2.2"],
    "sec-visit-details": ["4.1"],
    "sec-canada-entry": ["4.2"],
    "sec-study-details": ["4.3"]
  };
  const subsectionRefs = {
    "sec-residence-family": {
      "Current residence status": ["1.3"],
      "Previous residence history": ["1.3"],
      "Current spouse or partner": ["1.4"],
      "Previous spouse or partner": ["1.4"]
    },
    "sec-passport": {
      Passport: ["1.5"],
      "National identity document": ["1.6"],
      "U.S. permanent resident card": ["1.7"],
      Language: ["1.8"]
    },
    "sec-background": {
      "Medical history": ["3.1"],
      "Immigration history": ["3.2"],
      "Criminal history": ["3.3"],
      "Military and security": ["3.4", "3.5", "3.6"],
      Consent: ["3.7"]
    },
    "sec-family-information": {
      "Spouse or common-law partner": ["5.1"],
      Mother: ["5.2"],
      Father: ["5.3"],
      Children: ["5.4"],
      Siblings: ["5.5"]
    },
    "sec-caq-details": {
      "Previous CAQ and Quebec studies": ["A1.1"],
      "Accepted school and study plan": ["A1.2"],
      "Proof of funds and sponsor": ["A1.3"],
      "Accompanying family in Canada": ["A1.4"],
      "Non-accompanying parent": ["A1.5"],
      "Minor applicant": ["A1.6"]
    }
  };
  const fieldRefs = {
    caq_living_expense: [],
    father_in_canada: ["5.6.1"],
    father_canada_status: ["5.6.1"],
    mother_in_canada: ["5.6.2"],
    mother_canada_status: ["5.6.2"]
  };

  sections.forEach((sectionItem) => {
    (sectionItem.fields || []).forEach((fieldItem) => {
      fieldItem.source_refs = [...new Set([
        ...(fieldItem.source_refs || []),
        ...(sectionRefs[sectionItem.id] || []),
        ...(subsectionRefs[sectionItem.id]?.[fieldItem.subsection_en] || []),
        ...(fieldRefs[fieldItem.field_key] || [])
      ])].filter((reference) => fieldItem.field_key !== "caq_living_expense" || reference !== "A1.2");
    });
  });

  return sections;
}
