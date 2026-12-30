import mammoth from "mammoth";
import { extractText } from "unpdf";

export async function documentText(name,contents) {
  const buffer = Buffer.isBuffer(contents) ? contents : Buffer.from(contents);
  if (/\.pdf$/i.test(name) && buffer.subarray(0,5).toString()==="%PDF-") {
    const {text} = await extractText(new Uint8Array(buffer),{mergePages:false});
    return text.join("\n\n").trim();
  }
  if (/\.docx$/i.test(name) && buffer.subarray(0,2).toString()==="PK") {
    const {value} = await mammoth.extractRawText({buffer});
    return value.trim();
  }
  return null;
}
