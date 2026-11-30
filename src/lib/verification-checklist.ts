export type ChecklistResult = "pass" | "fail" | "not_applicable";

export const verificationSteps = [
  {
    key: "completeness",
    label: "1. Completeness",
    items: [
      { key: "required_documents_present", label: "All required documents are present" },
      { key: "files_readable", label: "Files open and are readable" },
      { key: "images_unobstructed", label: "Images are not blurred or cropped" },
      { key: "passport_expiry_checked", label: "Passport expiry checked when a passport is provided" },
      { key: "no_duplicate_documents", label: "No duplicate copies of the same document" },
    ],
  },
  {
    key: "identity",
    label: "2. Identity data",
    items: [
      { key: "identity_name_matches", label: "Applicant name matches available identity documents" },
      { key: "identity_dob_matches", label: "Date of birth matches identity documents" },
      { key: "identity_numbers_match", label: "Masked ID numbers and last-four values match Aadhaar, PAN and passport" },
    ],
  },
  {
    key: "consistency",
    label: "3. Cross-document consistency",
    items: [
      { key: "cross_document_names", label: "Name is consistent across identity, bank proof and certificates (note acceptable initials/spelling differences)" },
      { key: "cross_document_dob", label: "Date of birth is consistent across available documents" },
      { key: "cross_document_photo", label: "Photo appears to be the same person across documents" },
    ],
  },
  {
    key: "formats",
    label: "4. Format checks",
    items: [
      { key: "format_hints_reviewed", label: "Automatic format and expiry hints reviewed (hints are not final decisions)" },
    ],
  },
  {
    key: "education",
    label: "5. Education",
    items: [
      { key: "education_institutions", label: "Institutions and qualifications match certificates" },
      { key: "education_years_percentages", label: "Completion years and percentages match certificates" },
      { key: "education_gaps", label: "Education gaps are documented or explained" },
    ],
  },
  {
    key: "fraud",
    label: "6. Duplicate and fraud signals",
    items: [
      { key: "duplicate_id_signal_reviewed", label: "ID last-four and name duplicate signal reviewed" },
      { key: "duplicate_bank_signal_reviewed", label: "Bank last-four and name duplicate signal reviewed" },
      { key: "duplicate_contact_signal_reviewed", label: "Phone and email duplicate signals reviewed" },
      { key: "duplicate_file_signal_reviewed", label: "Reused document file signal reviewed" },
    ],
  },
  {
    key: "bank",
    label: "7. Bank proof",
    items: [
      { key: "bank_holder_matches", label: "Bank account holder name matches the applicant" },
      { key: "bank_ifsc_matches", label: "Bank IFSC is valid and matches bank proof" },
    ],
  },
  {
    key: "decision",
    label: "8. Decision",
    items: [
      { key: "decision_review_complete", label: "I completed this checklist and have a reason for the selected decision" },
    ],
  },
] as const;

export const verificationChecklistKeys = verificationSteps.flatMap((step) => step.items.map((item) => item.key));
