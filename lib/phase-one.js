export const sections = {
  Intro: ["First name*", "Last name*", "Profile photo", "Total years*", "Impact sector years*", "Country*", "State", "City*", "Nationalities", "Work authorisation", "Languages and proficiency*", "Alternate email", "Mobile with country code*", "WhatsApp", "LinkedIn URL or none*", "Website"],
  About: ["Professional summary*"],
  "Work experience": ["Job title*", "Organisation*", "Employment type*", "Start month*", "End month or current*", "Country", "State", "City", "Location", "Description", "Sectors*", "Functional expertise*", "Countries covered*"],
  "Education and certifications": ["Degree or diploma*", "Institution*", "Field of study", "Start year", "End year", "Country", "Certifications", "Certificate", "Publications", "Awards"],
  Memberships: ["Organisation*", "Organisation type*", "Role*", "Membership level", "From year*", "To year or current*", "Link"],
  Expertise: ["Sectors*", "Primary sector*", "Functional expertise*", "Top functional areas*", "Proficiency", "Sustainable Development Goals", "Regions", "Countries covered", "Tools"],
  Projects: ["Project title*", "Industry*", "Project category*", "Countries covered*", "Project value band*", "Project currency", "Client*", "Can client be named?*", "Functional expertise", "Dates", "Your role", "Description*", "Project reference", "Project image", "Video link", "Project link"],
  References: ["Name*", "Designation*", "Organisation*", "Email*", "Phone*", "Relationship", "Linked project"]
};
export const repeatable = ["Work experience", "Education and certifications", "Memberships", "Projects", "References"];
export const contributions = {
  "Thought leadership": { interest: ["Formats*", "Topics*", "Sectors"], response: ["Format*", "Title*", "Summary*", "Article body or session details*", "Links"] },
  "Case studies": { interest: ["Projects you could write up*", "Sectors*", "How many case studies"], response: ["Title*", "Summary*", "Challenge, approach and result*", "Sectors*", "Project category*", "Client*", "Reference name*", "Reference title*", "Reference email*", "Reference mobile*", "Linked project", "Links"] },
  Proposals: { interest: ["Proposal types*", "Description*", "Sectors*"], response: ["Your experience*", "Your role in this work*", "Team structure", "Methodology", "Anything else"] },
  "Client calls": { interest: ["Interested in client calls*", "How you would help*", "Topics and sectors*"], response: ["Confirmed time slot*"] },
  "Grow the Circle": { interest: ["Introductions you can make*", "Regions", "Anything else"], response: ["Referral type*", "Name*", "Title*", "Organisation", "Contact number", "Email*", "Brief description*"] }
};
export const referralTypes = ["Client, Catalyst-led","Client, introduced to Impact Beacon","Other Catalysts","Partners","Others"];
export const selfService = ["Case studies","Grow the Circle"];
export const topicRoutes = ["Write it","Talk it through","Voice note","Session details"];
export const topicFields = {
  "Write it":["Title*"],
  "Talk it through":["Confirmed time slot*","Notes"],
  "Voice note":["Suggested title","Notes"],
  "Session details":["Proposed date*","Duration*","Audience*","Recording link"]
};
export const stages = {
  "Thought leadership": ["submitted","in review","changes requested","rejected","approved","published"],
  "Case studies": ["submitted","in review","changes requested","rejected","approved","published"],
  Proposals: ["proposal submitted","interview","won","not won"],
  "Client calls": ["client call held","outcome"],
  "Grow the Circle": ["in conversation","proposal stage","won","not progressed","closed"]
};
export const feedbackCategories = ["Working with Impact Beacon","Projects and engagements","Proposals and bids","Communication and support","The Catalyst Portal","Other","Testimonial","Talk to other Catalysts"];
export const feeBasis = ["Hourly","Daily","Fixed fee per project","Retainer","Open to discuss"];
export const currencies = ["USD","GBP","EUR","CAD","AED","INR","Other"];
export const sectionTitle = section => section === "Expertise" ? "Sectoral and Functional Expertise" : section === "Memberships" ? "Memberships & Affiliations" : section;
export const hourBands = ["1–2","3–5","6–10","10–15","15–20","20+"];
export const labelOf = (field) => field.replace(/\*$/, "");
export const masterType = name => /(^| )sector(s)?$|^industry$/i.test(name) ? "sector" : /expertise|functional areas/i.test(name) ? "skill" : name === "Project category" ? "service_category" : "";
export const isMasterMultiSelect = name => Boolean(masterType(name)) && !["Primary sector", "Industry", "Project category"].includes(name);

export function visibleMasterSelections(name, value, masters) {
  if (!value || !isMasterMultiSelect(name)) return value;
  const type = masterType(name);
  return value.split(",").filter(id => masters.some(item => item.id === id && item.type === type && item.active)).join(",");
}

export function cleanFields(input, fields) {
  return Object.fromEntries(fields.map((field) => {
    const label = labelOf(field);
    return [label, typeof input?.[label] === "string" ? input[label].trim().slice(0, 12000) : ""];
  }));
}

export function missingProfile(profile, fees, masters, count = {complete:0,total:0}) {
  const missing = [];
  for (const [section, fields] of Object.entries(sections)) {
    const rows = repeatable.includes(section) ? (profile[section] || []) : [profile[section] || {}];
    const minimum = section === "Memberships" ? 0 : section === "References" ? 2 : 1;
    if (rows.length < minimum) {
      missing.push({ section, text: minimum === 2 ? "Add two professional references" : `Add ${section.toLowerCase()}` });
      count.total += (minimum - rows.length) * fields.filter(field=>field.endsWith("*")).length;
    }
    rows.forEach((row, index) => fields.filter(field => field.endsWith("*")).forEach(field => {
      const name = labelOf(field);
      count.total++;
      if (!visibleMasterSelections(name, row[name], masters)) {
        missing.push({ section, text: `Add ${name.toLowerCase()}${repeatable.includes(section) ? ` (entry ${index + 1})` : ""}` });
      } else count.complete++;
    }));
  }
  const intro = profile.Intro || {};
  const total = Number(intro["Total years"]);
  const impact = Number(intro["Impact sector years"]);
  if (!Number.isFinite(total) || !Number.isFinite(impact) || impact < 0 || total < impact) {
    missing.push({section:"Intro",text:"Enter valid experience totals. Impact years cannot exceed total years."});
  }
  const feeChecks = [hourBands.includes(fees.hours), Boolean(fees.basis?.length), Boolean(fees.currency), Boolean(fees.flexibility)];
  count.total += feeChecks.length;
  count.complete += feeChecks.filter(Boolean).length;
  if (feeChecks.some(valid=>!valid)) missing.push({section:"Fees",text:"Complete weekly hours and fee preferences"});
  for (const basis of ["Hourly","Daily"]) {
    if (!fees.basis?.includes(basis)) continue;
    const [min,max] = fees[basis] || [];
    count.total++;
    if (!min || !max || !Number.isFinite(+min) || !Number.isFinite(+max) || +min < 0 || +min > +max) missing.push({section:"Fees",text:`Enter a valid ${basis.toLowerCase()} range`});
    else count.complete++;
  }
  return missing;
}
