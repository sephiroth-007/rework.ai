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

const FALLBACKS = ['gemini-3.6-flash', 'gemini-3.5-flash'] // tried in order if the chosen model is busy or missing
const RETRY = new Set([429, 500, 502, 503, 504])
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function parseResult(json) {
  const text = (json.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('')
  const clean = text.replace(/^```json\s*|```$/g, '').trim()
  const out = JSON.parse(clean)
  if (!Array.isArray(out.scenes) || out.scenes.length === 0) throw new Error('No scenes came back')
  return out
}

export async function analyzeVideo(file, apiKey, model) {
  const data = await toBase64(file) // encode once, reuse for every retry
  const body = JSON.stringify({
    contents: [{ parts: [
      { inline_data: { mime_type: file.type || 'video/mp4', data } },
      { text: PROMPT },
    ] }],
    generationConfig: { responseMimeType: 'application/json', temperature: 0.4 },
  })
  const models = [model, ...FALLBACKS.filter((m) => m !== model)]
  let lastErr = 'Gemini is busy right now. Please try again in a minute.'
  let fatal = null
  for (const m of models) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`,
          { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }, body }
        )
        const json = await res.json().catch(() => ({}))
        if (res.ok) return parseResult(json)
        lastErr = json?.error?.message || `Gemini error ${res.status}`
        if (res.status === 404) break // this model name does not exist, try the next one
        if (!RETRY.has(res.status)) { fatal = new Error(lastErr); throw fatal } // bad key, too large, etc.
      } catch (e) {
        if (e === fatal) throw e
        lastErr = e.message || lastErr // network error or invalid JSON: retry
      }
      if (attempt < 2) await sleep(2500 * (attempt + 1))
    }
  }
  throw new Error(lastErr)
}
