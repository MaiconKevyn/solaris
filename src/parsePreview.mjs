// Keep the number of nodes bounded even for a file consisting only of separators.
export function csvPreview(text) {
  const line = text.split(/\r?\n/,1)[0];
  const delimiter = [",",";","\t"].sort((a,b) => line.split(b).length-line.split(a).length)[0];
  const rows = [];
  let row = [], value = "", quoted = false, clipped = false;
  for (let i=0; i<=text.length; i++) {
    const ch = text[i];
    if (quoted && ch === '"' && text[i+1] === '"') { value += '"'; i++; continue; }
    if (ch === '"' && (quoted || !value)) { quoted = !quoted; continue; }
    if (i===text.length || (!quoted && [delimiter,"\r","\n"].includes(ch))) {
      if (i===text.length && !value && !row.length) break;
      if (row.length<32) row.push(value.slice(0,2048));
      else clipped = true;
      if (value.length>2048) clipped = true;
      value = "";
      if (ch!==delimiter) {
        if (ch==="\r" && text[i+1]==="\n") i++;
        rows.push(row);
        row = [];
        if (rows.length===200 && i<text.length-1) { clipped=true; break; }
      }
    } else value+=ch;
  }
  return { rows, clipped, invalid:quoted };
}
export function preview(name, text, truncated) {
  if (/\.csv$/i.test(name)) return csvPreview(text);
  if (/\.json$/i.test(name) && !truncated) {
    try {
      const data=JSON.parse(text);
      const stack=[[data,0]];
      while (stack.length) {
        const [entry,depth]=stack.pop();
        if (depth>32) return { text, clipped:true };
        if (entry && typeof entry==="object")
          for (const child of Object.values(entry)) stack.push([child, depth+1]);
      }
      // Preserve large numbers, duplicate keys and the original representation.
      return { text };
    } catch { return { text, invalid:true }; }
  }
  return { text };
}
