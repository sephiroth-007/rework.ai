const toB64 = (blob) => new Promise((res, rej) => {
  const r = new FileReader()
  r.onload = () => res(String(r.result).split(',')[1])
  r.onerror = () => rej(new Error('Could not read the image'))
  r.readAsDataURL(blob)
})

// In-app generation. Needs a key and project that are allowed to use image models (billing). Callers fall back to the assisted flow on error.
export async function generateKeyframe(apiKey, model, prompt, refUrl) {
  const parts = []
  if (refUrl) {
    const b = await (await fetch(refUrl)).blob()
    parts.push({ inline_data: { mime_type: b.type || 'image/jpeg', data: await toB64(b) } })
  }
  parts.push({ text: prompt })
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'] } }) }
  )
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json?.error?.message || `Gemini error ${res.status}`)
  const part = (json.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData || p.inline_data)
  const d = part?.inlineData || part?.inline_data
  if (!d) throw new Error('No image returned')
  const bin = atob(d.data); const arr = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i)
  return new Blob([arr], { type: d.mimeType || d.mime_type || 'image/png' })
}
