export const MAX_INLINE_MB = 14 // inline requests must stay under about 20 MB total after base64

const PROMPT = `You are a film-analysis and AI-video-prompt expert. Watch this video, reverse-engineer how it appears to have been made, and write production-ready prompts for Google Veo.
Split the video at natural cuts so that every scene is ONE continuous camera shot of 8 seconds or less. If a single shot runs longer than 8 seconds, split it into consecutive scenes.
In the description, camera, lighting, style and motion fields use inferential wording such as "appears to be" or "consistent with". Never claim exact original prompts, equipment or settings.
Return ONLY valid JSON in exactly this shape:
{
 "summary": "one or two sentences",
 "characters": [{"id":"c1","name":"short label","description":"exact look: face or helm, hair, clothing, armor, colors, props, build, age range, distinguishing marks"}],
 "scenes": [{
   "start": 0.0, "end": 0.0,
   "description": "what happens",
   "camera": "angle, framing, movement, lens change",
   "lighting": "direction, intensity, color, mood",
   "style": "art or animation style, textures, color palette",
   "characters": ["c1"],
   "motion": "how characters, cloth, grass, particles and light move",
   "confidence": "low|medium|high",
   "prompt": "the full Veo prompt described below"
 }]
}
Times are in seconds from the start of the video.

THE "prompt" FIELD. Each scene's prompt is a complete, self-contained Veo prompt. The user will attach three frames taken from the scene (start, middle, end) as reference images, then paste the prompt. Be specific and concrete: name the real subjects, props, colors and places you see. Never write placeholders. Use real line breaks (written as \\n inside the JSON string) between sections, in this order and with these section names:
1. Reference images: "Use the attached reference images in the order named. Images 1, 2 and 3 show the SAME scene at the SAME moment, from three framings." Then "Image 1 is the STARTING SHOT: ..." describing exactly the first frame, "Image 2 is the MIDDLE SHOT: ..." and "Image 3 is the ENDING SHOT: ...". End with "keep [list the exact costume, armor, hair, props, proportions] exactly as shown."
2. "SCALE (never changes):" the real-world size and proportions of every character or key object (for example height in meters, head-to-body ratio) and that they never shrink, grow or change proportions as the camera moves. Say what they are not (for example not a child, no oversized head).
3. "IMPORTANT:" this is ONE continuous camera shot with no transition, dissolve, crossfade, morph, fade, cut or scene change at any point. State how the first frame connects to the last frame (the same object or person), and describe the camera move in plain physical terms.
4. "Style:" the visual style, texture, linework, mood, color palette and light. Say what it is not (for example no photorealism, no 3D render look).
5. "Camera:" the exact move, its speed, direction, height, lens change (for example 85mm to 28mm), and that it never shakes, stops or cuts. Say it takes the entire scene duration.
6. "Timeline:" three time ranges that cover the scene duration (for example 0-2.5s, 2.5-5.5s, 5.5-8s), each describing what is visible and what happens, matching Images 1, 2 and 3. Use the scene's real duration.
7. "MOVEMENT (natural and slow):" every element that moves: cloth, hair, grass, water, mist, particles, light, breathing, blinking.
8. "Fixed (never changes):" what stays put and what the subject never does (does not walk, turn, speak, look at the camera, and so on). Say no other characters unless the scene has them.
9. A final negatives line, for example: "No explosions, no fast motion, no new characters, no text or subtitles, no dialogue, no music." Adapt it to the scene.
If the scene has real motion that the template above would forbid (a character walking, a cut inside the shot), describe the real motion in the Timeline and Fixed sections instead of forbidding it.`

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
    generationConfig: { responseMimeType: 'application/json', temperature: 0.4, maxOutputTokens: 32768 },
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
