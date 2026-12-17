import { useState } from "react";
import MultiSelect from "./multi-select";

export default function SelectField({ label, caption, options, value, onChange, help, disabled, placeholder, other, ready = true, clearable = true }) {
  const [enterOther, setEnterOther] = useState(false);
  const choices = options.map(item => typeof item === "object" ? { ...item, value: String(item.value), label: String(item.label) } : { value: String(item), label: String(item) });
  const text = String(value ?? "");
  const match = choices.find(item => item.value.toLowerCase() === text.toLowerCase());
  const custom = Boolean(other && (enterOther || (ready && text && !match)));
  if (text && !match && !custom) choices.unshift({ value: text, label: text });
  if (other) choices.unshift({ value: "", label: other });

  return <div className="select-field">
    <MultiSelect label={label} caption={caption} options={choices} values={custom ? [""] : text ? [match?.value ?? text] : []}
      single disabled={disabled} placeholder={placeholder} help={help} clearable={clearable} onChange={selected => {
        const useOther = Boolean(other && selected.length && selected[0] === "");
        setEnterOther(useOther);
        onChange(selected[0] || "");
      }}/>
    {custom && <label className="field custom-choice"><span>Enter {label.toLowerCase()}</span>
      <input value={text} disabled={disabled} onChange={event => onChange(event.target.value)}/>
    </label>}
  </div>;
}
