import { supabase } from './supabase'

// Grabs three real frames per scene (start, middle, end) in the browser, in the order the Veo prompt refers to them as Image 1, 2, 3.
export async function extractFrames(file, jobId, scenes) {
  const url = URL.createObjectURL(file)
  const v = document.createElement('video')
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url
  try {
    await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = () => rej(new Error('Could not read the video for frames')) })
    const w = Math.min(960, v.videoWidth || 960)
    const h = Math.round((w * (v.videoHeight || 540)) / (v.videoWidth || 960))
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const ctx = c.getContext('2d')
    const last = Math.max(v.duration - 0.05, 0)
    let lastErr = ''
    for (const s of scenes) {
      const a = s.start_s || 0, b = Math.max(s.end_s || last, a + 0.1)
      const points = [['start', a + 0.15], ['mid', (a + b) / 2], ['end', b - 0.15]]
      const frames = {}
      for (const [name, raw] of points) {
        const t = Math.min(Math.max(raw, a), Math.max(b - 0.05, a), last)
        await new Promise((r) => { v.onseeked = r; v.currentTime = t; setTimeout(r, 2500) })
        ctx.drawImage(v, 0, 0, w, h)
        const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85))
        if (!blob) continue
        const path = `${jobId}/${s.id}-${name}.jpg`
        const up = await supabase.storage.from('keyframes').upload(path, blob, { contentType: 'image/jpeg', upsert: true })
        if (up.error) lastErr = up.error.message; else frames[name] = path
      }
      if (!frames.start) throw new Error(lastErr || 'Could not capture a frame from the video')
      const upd = await supabase.from('scenes').update({ keyframe_path: frames.start, data: { ...(s.data || {}), frames } }).eq('id', s.id)
      if (upd.error) throw new Error(upd.error.message)
    }
  } finally { URL.revokeObjectURL(url) }
}
