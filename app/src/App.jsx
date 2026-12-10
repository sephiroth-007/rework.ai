import { useEffect, useRef, useState } from 'react'
import { supabase } from './lib/supabase'
import { getKey, saveKey, clearKey, getModel, saveModel, DEFAULT_MODEL, getImageModel, saveImageModel, DEFAULT_IMAGE_MODEL } from './lib/key'
import { extractFrames } from './lib/frames'
import { analyzeVideo, MAX_INLINE_MB } from './lib/gemini'
import Storyboard from './Storyboard'
import Landing from './Landing'

function Settings({ onClose }) {
  const [val, setVal] = useState(getKey())
  const [model, setModel] = useState(getModel())
  const [imgModel, setImgModel] = useState(getImageModel())
  const [show, setShow] = useState(false)
  return (
    <div className="scrim" onClick={onClose}>
      <div className="glass sheet" onClick={(e) => e.stopPropagation()}>
        <h3>Settings</h3>
        <label>Your Gemini API key</label>
        <div className="row">
          <input type={show ? 'text' : 'password'} value={val} onChange={(e) => setVal(e.target.value)} placeholder="Paste key" />
          <button className="ghost" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
        </div>
        <label>Model</label>
        <input type="text" value={model} onChange={(e) => setModel(e.target.value)} placeholder={DEFAULT_MODEL} />
        <label>Image model (only works with a billed key)</label>
        <input type="text" value={imgModel} onChange={(e) => setImgModel(e.target.value)} placeholder={DEFAULT_IMAGE_MODEL} />
        <p className="muted">Key and model are stored only in this browser. If you get a "model not found" error, copy a current model name from AI Studio.</p>
        <div className="row">
          <button className="pill" onClick={() => { saveKey(val); saveModel(model); saveImageModel(imgModel); onClose() }}>Save</button>
          <button className="ghost" onClick={() => { clearKey(); setVal('') }}>Clear key</button>
        </div>
      </div>
    </div>
  )
}

export default function App() {
  const [jobs, setJobs] = useState([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [settings, setSettings] = useState(false)
  const [selected, setSelected] = useState(null)
  const input = useRef()

  useEffect(() => {
    supabase.from('jobs').select('*').order('created_at', { ascending: false }).limit(10)
      .then(({ data }) => setJobs(data || []))
    const ch = supabase.channel('jobs-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jobs' }, (p) => {
        setJobs((prev) => {
          if (p.eventType === 'DELETE') return prev.filter((j) => j.id !== p.old.id)
          return [p.new, ...prev.filter((j) => j.id !== p.new.id)]
        })
      }).subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [])

  const setStatus = (id, patch) => supabase.from('jobs').update(patch).eq('id', id)

  async function upload(file) {
    if (!file) return
    setErr('')
    const key = getKey()
    if (!key) { setErr('Add your Gemini API key in Settings first.'); setSettings(true); return }
    if (file.size > MAX_INLINE_MB * 1024 * 1024) { setErr(`Please use a clip under ${MAX_INLINE_MB} MB for now.`); return }
    setBusy(true)
    let jobId
    try {
      const path = `${crypto.randomUUID()}/${file.name.replace(/[^\w.\-]/g, '_')}`
      const up = await supabase.storage.from('videos').upload(path, file)
      if (up.error) throw up.error
      const ins = await supabase.from('jobs').insert({ file_path: path, file_name: file.name }).select().single()
      if (ins.error) throw ins.error
      jobId = ins.data.id
      setSelected(jobId)
      await setStatus(jobId, { status: 'analyzing' })
      const result = await analyzeVideo(file, key, getModel())
      const rows = result.scenes.map((s, i) => ({ job_id: jobId, idx: i, start_s: s.start, end_s: s.end, data: s, prompt: s.prompt }))
      const sc = await supabase.from('scenes').insert(rows).select()
      if (sc.error) throw sc.error
      await setStatus(jobId, { status: 'done', summary: result.summary, characters: result.characters })
      await extractFrames(file, jobId, sc.data).catch((e) => setErr('Scenes saved, but frames failed: ' + e.message + ' (open the storyboard and press Get frames)'))
    } catch (e) {
      const msg = e.message || 'Something went wrong'
      setErr(msg)
      if (jobId) await setStatus(jobId, { status: 'failed', error: msg })
    }
    setBusy(false)
  }

  async function remove(j) {
    if (!confirm('Delete this video and its scenes?')) return
    await supabase.storage.from('videos').remove([j.file_path])
    const { data: kf } = await supabase.storage.from('keyframes').list(j.id)
    if (kf?.length) await supabase.storage.from('keyframes').remove(kf.map((f) => `${j.id}/${f.name}`))
    await supabase.from('jobs').delete().eq('id', j.id)
    setJobs((prev) => prev.filter((x) => x.id !== j.id))
    if (selected === j.id) setSelected(null)
  }
  const selectedJob = jobs.find((j) => j.id === selected)

  return (
    <>
      <header className="nav glass">
        <b>Blueprint</b>
        <button className="ghost" onClick={() => setSettings(true)}>Settings</button>
      </header>
      <Landing />
      <main>
        <section className="hero" id="upload">
          <p className="tag">See how any AI video was made</p>
          <h2>TRY IT ON A CLIP</h2>
          <p className="sub">Upload a clip. Get a scene-by-scene blueprint with camera, lighting, style and prompts you can remix.</p>
          <button className="pill" disabled={busy} onClick={() => input.current.click()}>
            <span className="arrow">→</span>{busy ? 'WORKING…' : 'UPLOAD VIDEO'}
          </button>
          <input ref={input} type="file" accept="video/*" hidden onChange={(e) => { upload(e.target.files[0]); e.target.value = '' }} />
          {err && <p className="error">{err}</p>}
        </section>
        <section className="glass list">
          <h3>Recent jobs</h3>
          {jobs.length === 0 && <p className="muted">Nothing yet. Upload a short video to begin.</p>}
          {jobs.map((j) => (
            <div className={'job' + (j.id === selected ? ' active' : '')} key={j.id}>
              <button className="link" onClick={() => setSelected(j.id)}>{j.file_name}</button>
              <em>{j.status}{j.status === 'failed' && j.error ? `: ${j.error.slice(0, 40)}` : ''}</em>
              <button className="ghost small danger" onClick={() => remove(j)}>Delete</button>
            </div>
          ))}
        </section>
        {selectedJob && <Storyboard job={selectedJob} />}
      </main>
      {settings && <Settings onClose={() => setSettings(false)} />}
    </>
  )
}
