const fs = require("node:fs/promises");
const path = require("node:path");
const { gunzipSync } = require("node:zlib");

const release = "v6.4.0-export.1";
const source = "https://github.com/dr5hn/countries-states-cities-database";
const output = path.join(__dirname, "..", "data", "locations");
const names = rows => [...new Set(rows.map(row => row.name))].sort((a, b) => a.localeCompare(b, "en"));

async function main() {
  const response = await fetch(`${source}/releases/download/${release}/json-countries+states+cities.json.gz`);
  if (!response.ok) throw new Error(`Location dataset returned HTTP ${response.status}`);
  const countries = JSON.parse(gunzipSync(Buffer.from(await response.arrayBuffer())));
  const catalog = [];
  const cities = {};
  for (const country of countries) {
    catalog.push([country.iso2, country.name, country.nationality, country.subregion]);
    cities[country.iso2] = Object.fromEntries([
      ["", names(country.cities)],
      ...country.states.map(state => [state.name, names(state.cities)])
    ]);
  }
  catalog.sort((a, b) => a[1].localeCompare(b[1], "en"));
  await fs.mkdir(output, { recursive: true });
  await fs.writeFile(path.join(output, "countries.json"), JSON.stringify(catalog) + "\n");
  await fs.writeFile(path.join(output, "cities.json"), "{\n" + Object.entries(cities).map(([key, value]) => `${JSON.stringify(key)}:${JSON.stringify(value)}`).join(",\n") + "\n}\n");
  const license = await fetch(`${source}/raw/master/LICENSE`);
  if (!license.ok) throw new Error(`Location license returned HTTP ${license.status}`);
  const licenseText = (await license.text()).replace(/[ \t]+(?=\r?$)/gm, "");
  await fs.writeFile(path.join(output, "LICENSE.md"), `Derived from [Countries States Cities Database](${source}), release ${release}.\n\n${licenseText}`);
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
