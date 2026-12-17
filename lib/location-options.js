import catalog from "@/data/locations/countries.json";

const options = values => [...new Set(values.filter(Boolean))].sort((a,b) => a.localeCompare(b,"en"));
export const countries = catalog.map(([code, name]) => ({value:name,label:name,code,searchText:`${name} ${code}`}));
export const nationalities = options(catalog.flatMap(([, , names]) => names?.split(", ") || []));
export const regions = options([
  ...catalog.map(([, , , region]) => region),
  "Africa", "Asia", "Europe", "Latin America and the Caribbean", "Middle East", "North America", "Oceania", "South Asia", "Southeast Asia", "Global"
]);
export function countryCode(value) {
  const label = value?.trim().toLowerCase();
  return countries.find(country => label === country.value.toLowerCase() || label === country.code.toLowerCase())?.code;
}

export const listValues = value => (value || "").split(value?.includes("|") ? "|" : /,\s*/).filter(Boolean);

export function displayField(label, value) {
  return ["Countries covered", "Nationalities", "Regions", "Sustainable Development Goals", "Formats"].includes(label)
    ? listValues(value).join(", ") : value;
}
