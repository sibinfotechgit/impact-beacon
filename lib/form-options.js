import { countries, nationalities, regions } from "./location-options";
import { currencies } from "./phase-one";

const goals = ["No poverty", "Zero hunger", "Good health and well-being", "Quality education", "Gender equality", "Clean water and sanitation", "Affordable and clean energy", "Decent work and economic growth", "Industry, innovation and infrastructure", "Reduced inequalities", "Sustainable cities and communities", "Responsible consumption and production", "Climate action", "Life below water", "Life on land", "Peace, justice and strong institutions", "Partnerships for the goals"];
const yesNo = ["Yes", "No"];

export const fieldOptions = {
  "Project value band": ["Under 25,000","25,000 to 100,000","100,000 to 500,000","Over 500,000","Not known"],
  "Project currency": currencies,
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
  "Tools": ["ODK","NVivo","Power BI","Stata","Advanced Excel","KoboToolbox","SurveyCTO","SPSS","R","Python","Atlas.ti","Tableau","ArcGIS / QGIS","Salesforce","Mailchimp","WordPress"],
  "Proposal types": ["Strategic planning and facilitation","Fundraising and capital campaigns","Communications and branding","Monitoring and evaluation","Research","Feasibility studies","Websites and digital","Training and capacity building","HR and organisational development","Finance and accounting","Other"],
  "Countries covered": countries,
  "Nationalities": nationalities,
  "Regions": regions,
  "Sustainable Development Goals": goals.map((goal, index) => `SDG ${index + 1} · ${goal}`),
  "Formats": fieldOptions.Format
};
