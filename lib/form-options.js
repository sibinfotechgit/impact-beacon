import { countries, nationalities, regions } from "./location-options";

const goals = ["No poverty", "Zero hunger", "Good health and well-being", "Quality education", "Gender equality", "Clean water and sanitation", "Affordable and clean energy", "Decent work and economic growth", "Industry, innovation and infrastructure", "Reduced inequalities", "Sustainable cities and communities", "Responsible consumption and production", "Climate action", "Life below water", "Life on land", "Peace, justice and strong institutions", "Partnerships for the goals"];
const yesNo = ["Yes", "No"];

export const fieldOptions = {
  "Employment type": ["Full-time", "Part-time", "Self-employed", "Freelance", "Contract", "Internship", "Volunteer", "Other"],
  "Degree or diploma": ["Certificate", "Diploma", "Associate degree", "Bachelor’s degree", "Master’s degree", "Doctorate", "Professional qualification"],
  "Organisation type": ["Professional association", "Nonprofit", "Network", "Academic institution", "Government", "Private sector", "Other"],
  "Membership level": ["Member", "Associate member", "Fellow", "Board member", "Honorary member", "Other"],
  "Proficiency": ["Beginner", "Intermediate", "Advanced", "Expert"],
  "Can client be named?": yesNo,
  "Interested in client calls": yesNo,
  "Relationship": ["Client", "Colleague", "Manager", "Direct report", "Project partner", "Other"],
  "Format": ["Article / Blog", "Webinar", "Podcast", "Video", "Other"]
};

export const multiFieldOptions = {
  "Countries covered": countries,
  "Nationalities": nationalities,
  "Regions": regions,
  "Sustainable Development Goals": goals.map((goal, index) => `SDG ${index + 1} · ${goal}`),
  "Formats": fieldOptions.Format
};
