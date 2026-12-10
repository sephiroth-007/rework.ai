export const MAX_INLINE_MB = 14 // inline requests must stay under about 20 MB total after base64

const PROMPT = `You are a film-analysis assistant. Watch this video and reverse-engineer how it appears to have been made.
Split it into scenes at natural cuts. Each scene must be 10 seconds or shorter.
Use inferential wording such as "appears to be" or "consistent with". Never claim exact original prompts, equipment or settings.
Return ONLY valid JSON in exactly this shape:
{
 "summary": "one or two sentences",
 "characters": [{"id":"c1","name":"short label","description":"look, clothing, age range, distinguishing features"}],
 "scenes": [{
   "start": 0.0, "end": 0.0,
   "description": "what happens",
   "camera": "angle, framing, movement (pan, tilt, zoom, push-in, static)",
   "lighting": "direction, intensity, color, mood",
   "style": "art or animation style, textures, color palette",
   "characters": ["c1"],
   "motion": "how characters and objects move",
   "confidence": "low|medium|high",
   "prompt": "a complete, self-contained text-to-video prompt for recreating this scene, including camera and lighting"
 }]
}
Times are in seconds from the start of the video.`

const toBase64 = (file) => new Promise((res, rej) => {
  const r = new FileReader()
  r.onload = () => res(String(r.result).split(',')[1])
  r.onerror = () => rej(new Error('Could not read the video file'))
  r.readAsDataURL(file)
})

export async function analyzeVideo(file, apiKey, model) {
  const data = await toBase64(file)
  const body = {
    contents: [{ parts: [
      { inline_data: { mime_type: file.type || 'video/mp4', data } },
      { text: PROMPT },
    ] }],
    generationConfig: { responseMimeType: 'application/json', temperature: 0.4 },
  }
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }, body: JSON.stringify(body) }
  )
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json?.error?.message || `Gemini error ${res.status}`)
  const text = (json.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('')
  const clean = text.replace(/^```json\s*|```$/g, '').trim()
  let out
  try { out = JSON.parse(clean) } catch { throw new Error('Gemini returned something that was not valid JSON. Try again.') }
  if (!Array.isArray(out.scenes) || out.scenes.length === 0) throw new Error('No scenes came back. Try again.')
  return out
}
