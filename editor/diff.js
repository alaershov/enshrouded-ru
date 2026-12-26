// Keep markup and placeholders intact. The letter distinguishes identical %k tokens.
function words(parts) {
  return parts.flatMap(p=>p.token ? [{...p}] :
    (p.text.match(/[\p{L}\p{N}\p{M}_]+|\s+|./gu)??[]).map(text=>({text})))
}

export function diffParts(official,preview) {
  const a=words(official), b=words(preview)
  const equal=(i,j)=>a[i].text===b[j].text && a[i].letter===b[j].letter
  let start=0, endA=a.length, endB=b.length
  while(start<endA && start<endB && equal(start,start)) start++
  while(endA>start && endB>start && equal(endA-1,endB-1)) { endA--; endB-- }
  const n=endA-start, m=endB-start
  for(let i=start;i<endA;i++) a[i].changed=true
  for(let i=start;i<endB;i++) b[i].changed=true
  // Bound work on long pasted drafts. Keep the common prefix and suffix unmarked.
  if(n && m && n*m<=250000) {
    const lengths=Array.from({length:n+1},()=>new Uint32Array(m+1))
    for(let i=n-1;i>=0;i--) for(let j=m-1;j>=0;j--) {
      lengths[i][j]=equal(start+i,start+j) ? 1+lengths[i+1][j+1] :
        Math.max(lengths[i+1][j],lengths[i][j+1])
    }
    let i=0,j=0
    while(i<n && j<m) {
      if(equal(start+i,start+j)) {
        a[start+i].changed=b[start+j].changed=false
        i++; j++
      } else if(lengths[i+1][j]>=lengths[i][j+1]) i++
      else j++
    }
  }
  return [a,b]
}
