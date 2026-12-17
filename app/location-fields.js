import { useEffect, useState } from "react";
import { countries, countryCode } from "@/lib/location-options";
import SelectField from "./select-field";

function useLocations(country, state) {
  const [result, setResult] = useState(null);
  const url = country ? `/api/locations?${new URLSearchParams({country,...(state ? {state} : {})})}` : null;

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    fetch(url, {signal:controller.signal}).then(response => {
      if (!response.ok) throw new Error("Could not load locations.");
      return response.json();
    }).then(data => setResult({url,data})).catch(error => {
      if (error.name !== "AbortError") setResult({url,error:true});
    });
    return () => controller.abort();
  }, [url]);

  return result?.url === url ? result : {loading:Boolean(url)};
}

export default function LocationFields({ values, change, caption, help, includeState, includeCity }) {
  const country = countryCode(values.Country);
  const countryResult = useLocations(includeState || includeCity ? country : null);
  const states = countryResult.data?.states || [];
  const state = states.find(name => name.toLowerCase() === values.State?.toLowerCase());
  const stateResult = useLocations(state ? country : null, state);
  const cityResult = state ? stateResult : values.State ? {} : countryResult;
  const canonicalCountry = countries.find(item => item.code === country)?.value;
  const hasCountry = Boolean(values.Country);
  const stateHint = countryResult.loading ? "Loading states…" : !hasCountry ? "Select a country first" : "Select a state or province";
  const cityHint = cityResult.loading ? "Loading cities…" : !hasCountry ? "Select a country first" : "Select a city";

  return <>
    <SelectField label="Country" caption={caption("Country")} options={countries} value={canonicalCountry || values.Country}
      other="Other country" help={help.Country} onChange={value => {
        if (value !== (canonicalCountry || values.Country)) change("Country",value,{State:"",City:""});
      }}/>
    {includeState && <SelectField key={`state-${country || hasCountry}`} label="State" caption={caption("State")} options={states} value={values.State}
      ready={!countryResult.loading} disabled={!hasCountry && !values.State} placeholder={stateHint} other="Other state or province"
      help={countryResult.error ? "State options are unavailable. Choose Other to enter a state." : help.State}
      onChange={value => {if(value !== values.State) change("State",value,{City:""});}}/>}
    {includeCity && <SelectField key={`city-${country || hasCountry}-${state || Boolean(values.State)}`} label="City" caption={caption("City")}
      options={cityResult.data?.cities || []} value={values.City} ready={!countryResult.loading && !cityResult.loading}
      disabled={!hasCountry && !values.City} placeholder={cityHint} other="Other city"
      help={cityResult.error ? "City options are unavailable. Choose Other to enter a city." : help.City || (hasCountry && states.length > 0 && !values.State ? "Select a state to see its cities, or choose Other city." : undefined)}
      onChange={value => change("City",value)}/>}
  </>;
}
