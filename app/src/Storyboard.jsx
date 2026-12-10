import { useEffect, useRef, useState } from 'react'
import { supabase } from './lib/supabase'
import { getKey, getImageModel } from './lib/key'
import { generateKeyframe } from './lib/image'
import { extractFrames } from './lib/frames'

const fmt = (s) => `${Math.floor((s || 0) / 60)}:${String(Math.floor((s || 0) % 60)).padStart(2, '0')}`
const pub = (p) => (p ? supabase.storage.from('keyframes').getPublicUrl(p).data.publicUrl : '')

const kfPrompt = (d, look) => `Create one cinematic still image: the key frame of this scene.
Scene: ${d.description}
Camera and framing: ${d.camera}
Lighting: ${d.lighting}
Visual style: ${d.style}
Motion to imply: ${d.motion}
${look ? `Creative changes to apply: ${look}. Keep the same camera angle, framing and composition.` : 'Match the look of the attached reference frame.'}
Use the attached reference frame for composition. No text, captions or watermarks.`

function Frame({ label, src }) {
  return (
    <figure className="frame">
      <figcaption>{label}</figcaption>
      {src ? <img src={src} alt={label} loading="lazy" /> : <div className="empty">Not yet</div>}
    </figure>
  )
}

export default function Storyboard({ job }) {
  const [scenes, setScenes] = useState([])
  const [url, setUrl] = useState('')
  const [copied, setCopied] = useState('')
  const [look, setLook] = useState('')
  const [busyId, setBusyId] = useState('')
  const [note, setNote] = useState('')
  const [extracting, setExtracting] = useState(false)
  const video = useRef()

  useEffect(() => {
    setScenes([]); setUrl(''); setNote('')
    supabase.from('scenes').select('*').eq('job_id', job.id).order('idx').then(({ data }) => setScenes(data || []))
    supabase.storage.from('videos').createSignedUrl(job.file_path, 3600).then(({ data }) => setUrl(data?.signedUrl || ''))
    const ch = supabase.channel('scenes-' + job.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'scenes', filter: `job_id=eq.${job.id}` },
        (p) => setScenes((prev) => [...prev.filter((s) => s.id !== p.new.id), p.new].sort((a, b) => a.idx - b.idx)))
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [job.id])

  const copy = async (id, text) => {
    try { await navigator.clipboard.writeText(text) } catch {}
    setCopied(id); setTimeout(() => setCopied(''), 1200)
  }
  const seek = (t) => { if (video.current) { video.current.currentTime = t || 0; video.current.play() } }
  const patch = async (id, fields) => {
    const { data } = await supabase.from('scenes').update(fields).eq('id', id).select().single()
    if (data) setScenes((prev) => prev.map((s) => (s.id === id ? data : s)))
  }
  const uploadNew = async (s, file) => {
    if (!file) return
    const ext = (file.name.split('.').pop() || 'png').toLowerCase()
    const path = `${job.id}/${s.id}-new-${Date.now()}.${ext}`
    const up = await supabase.storage.from('keyframes').upload(path, file, { upsert: true })
    if (up.error) return setNote(up.error.message)
    await patch(s.id, { new_keyframe_path: path })
  }
  const download = async (src, name) => {
    const b = await (await fetch(src)).blob()
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click()
  }
  // One click for Veo: copy the prompt, then download the three frames named 1, 2, 3 in prompt order.
  const useInVeo = async (s, i) => {
    await copy('v' + s.id, s.prompt)
    const f = (s.data || {}).frames || {}
    const list = [['start', 1], ['mid', 2], ['end', 3]].filter(([k]) => f[k] || (k === 'start' && s.keyframe_path))
    for (const [k, n] of list) {
      await download(pub(f[k] || s.keyframe_path), `scene-${i + 1}-image-${n}-${k === 'mid' ? 'middle' : k === 'end' ? 'ending' : 'starting'}.jpg`)
      await new Promise((r) => setTimeout(r, 400))
    }
  }
  const generate = async (s) => {
    setBusyId(s.id); setNote('')
    try {
      const blob = await generateKeyframe(getKey(), getImageModel(), kfPrompt(s.data || {}, look), pub(s.keyframe_path))
      await uploadNew(s, new File([blob], 'generated.png', { type: blob.type || 'image/png' }))
    } catch (e) {
      setNote(`In-app image generation is not available for this key (${String(e.message).slice(0, 100)}). Use Copy image prompt, generate in the Gemini app, then Upload result.`)
    }
    setBusyId('')
  }
  // Re-captures the start, middle and end frames from the stored video (for older jobs or if the first attempt failed).
  const getFrames = async () => {
    setNote(''); setExtracting(true)
    try {
      const blob = await (await fetch(url)).blob()
      await extractFrames(blob, job.id, scenes)
      const { data } = await supabase.from('scenes').select('*').eq('job_id', job.id).order('idx')
      setScenes(data || [])
    } catch (e) { setNote('Frame capture failed: ' + (e.message || e)) }
    setExtracting(false)
  }
  const missing = scenes.length > 0 && scenes.some((s) => !s.data?.frames?.mid || !s.data?.frames?.end)
  const working = job.status === 'analyzing' || job.status === 'uploaded'

  return (
    <section className="board">
      <h2>Storyboard</h2>
      {url && <video ref={video} className="player" src={url} controls playsInline />}
      {job.summary && <p className="sub left">{job.summary}</p>}
      {Array.isArray(job.characters) && job.characters.length > 0 && (
        <div className="chips">{job.characters.map((c) => <span className="chip" key={c.id} title={c.description}>{c.name}</span>)}</div>
      )}
      <div className="glass look">
        <label>Creative change (optional)</label>
        <input type="text" value={look} onChange={(e) => setLook(e.target.value)} placeholder="e.g. claymation style, the hero is a red fox, neon night" />
        <p className="muted">Added to every image prompt below. Camera and framing stay locked to the original.</p>
      </div>
      {missing && (
        <div className="glass look">
          <p className="muted">Some scenes are missing their start, middle or end frame.</p>
          <button className="pill small" disabled={extracting || !url} onClick={getFrames}>{extracting ? 'Capturing…' : 'Get frames'}</button>
        </div>
      )}
      {note && <p className="error">{note}</p>}
      {working && scenes.length === 0 && <div className="glass skeleton">Analyzing scenes…</div>}
      {job.status === 'failed' && <p className="error">{job.error}</p>}
      <div className="scenes">
        {scenes.map((s, i) => {
          const d = s.data || {}
          return (
            <article className="glass scene" key={s.id}>
              <header>
                <b>Scene {i + 1}</b>
                <span className="muted">{fmt(s.start_s)} to {fmt(s.end_s)} · {Math.round((s.end_s - s.start_s) * 10) / 10}s</span>
                {d.confidence && <span className="chip">{d.confidence} confidence</span>}
                <button className="ghost small" onClick={() => seek(s.start_s)}>Play</button>
              </header>
              <div className="trio">
                <Frame label="Image 1 · Starting shot" src={pub(d.frames?.start || s.keyframe_path)} />
                <Frame label="Image 2 · Middle shot" src={pub(d.frames?.mid)} />
                <Frame label="Image 3 · Ending shot" src={pub(d.frames?.end)} />
              </div>
              {s.new_keyframe_path && <div className="pair"><Frame label="Recreated keyframe" src={pub(s.new_keyframe_path)} /></div>}
              <p>{d.description}</p>
              <dl>
                <dt>Camera</dt><dd>{d.camera}</dd>
                <dt>Lighting</dt><dd>{d.lighting}</dd>
                <dt>Style</dt><dd>{d.style}</dd>
                <dt>Motion</dt><dd>{d.motion}</dd>
              </dl>
              <div className="actions">
                <button className="pill small" onClick={() => useInVeo(s, i)}>{copied === 'v' + s.id ? 'Copied · downloading frames' : 'Use in Veo'}</button>
                <button className="ghost small" onClick={() => copy('k' + s.id, kfPrompt(d, look))}>{copied === 'k' + s.id ? 'Copied' : 'Copy image prompt'}</button>
                
                <a className="ghost small" href="https://gemini.google.com/app" target="_blank" rel="noreferrer">Open Gemini</a>
                <label className="ghost small">Upload result<input type="file" accept="image/*" hidden onChange={(e) => { uploadNew(s, e.target.files[0]); e.target.value = '' }} /></label>
                <button className="ghost small" disabled={busyId === s.id} onClick={() => generate(s)}>{busyId === s.id ? 'Generating…' : 'Generate here'}</button>
              </div>
              <div className="prompt">
                <p className="vprompt">{s.prompt}</p>
                <button className="ghost small" onClick={() => copy(s.id, s.prompt)}>{copied === s.id ? 'Copied' : 'Copy Veo prompt'}</button>
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}
