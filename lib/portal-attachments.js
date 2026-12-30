import { contributionUploads } from "./contribution-files";

export const maxProjectImages = 10;
const images = ".png,.jpg,.jpeg";

export const attachmentRules = {
  certificate: { megabytes:10, extensions:`${images},.pdf` },
  "project-image": { megabytes:5, extensions:images },
  "feedback-screenshot": { megabytes:4, extensions:images },
  "profile-photo": { megabytes:5, extensions:images }
};

export const uploadRules = {...attachmentRules,...contributionUploads,prefill:{extensions:".pdf,.docx",megabytes:10,count:1}};

export function attachmentIds(value) {
  return typeof value === "string" ? [...new Set(value.split(",").filter(Boolean))] : [];
}
