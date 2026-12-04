/**
 * Wilga: a small Polish text-to-speech model (lion-ai/wilga on Hugging Face, CC BY-NC 4.0)
 * that runs in the browser on ONNX Runtime Web. The Polish model is about 24 MB, downloaded
 * once and kept in the browser's cache, so after the first visit Smoczek talks offline too.
 *
 * Everything here is loaded lazily from Hugging Face; nothing is bundled. If loading fails
 * (no network, old browser) speak.ts keeps using the browser's own voices.
 */

const REPO = 'https://huggingface.co/lion-ai/wilga/resolve/main/'
const SCRIPT = `${REPO}web/wilga.js`

/** The seven Polish voices, with how the model card describes them. */
export const WILGA_VOICES: { id: string; label: string }[] = [
  { id: 'kuba', label: 'Kuba · młody chłopak' },
  { id: 'zosia', label: 'Zosia · młoda kobieta' },
  { id: 'marta', label: 'Marta · ciepły głos' },
  { id: 'nela', label: 'Nela · młoda, spokojna' },
  { id: 'dorota', label: 'Dorota · dojrzała kobieta' },
  { id: 'tomasz', label: 'Tomasz · baryton' },
  { id: 'jerzy', label: 'Jerzy · starszy pan' },
]
export const WILGA_DEFAULT_VOICE = 'kuba'

/** The parts of wilga.js we use. */
interface WilgaTTS {
  voices: string[]
  sampleRate: number
  speak(
    text: string,
    opts?: { voice?: string; speed?: number; pitchShift?: number; pitchRange?: number; sentenceGap?: number },
  ): Promise<Float32Array>
}

export type WilgaStatus = 'idle' | 'loading' | 'ready' | 'failed'

let status: WilgaStatus = 'idle'
let progress = 0
let loading: Promise<WilgaTTS | null> | null = null
let tts: WilgaTTS | null = null
const watchers = new Set<() => void>()
const notify = () => watchers.forEach((fn) => fn())

export const wilgaStatus = () => ({ status, progress })
export function onWilgaStatus(fn: () => void) {
  watchers.add(fn)
  return () => void watchers.delete(fn)
}
export const wilgaReady = () => tts

/**
 * Start loading Wilga (once). Resolves to null if it cannot run here.
 * wilga.js is fetched as text and imported from a blob URL, so the module loads
 * whatever content type the host sends; it fetches its model and ONNX Runtime by absolute URLs.
 */
export function loadWilga(): Promise<WilgaTTS | null> {
  if (loading) return loading
  if (typeof window === 'undefined' || typeof WebAssembly === 'undefined' || typeof fetch === 'undefined') {
    status = 'failed'
    return (loading = Promise.resolve(null))
  }
  status = 'loading'
  notify()
  loading = (async () => {
    try {
      const res = await fetch(SCRIPT)
      if (!res.ok) throw new Error(`wilga.js: ${res.status}`)
      const url = URL.createObjectURL(new Blob([await res.text()], { type: 'text/javascript' }))
      const mod = await import(/* @vite-ignore */ url)
      URL.revokeObjectURL(url)
      tts = (await mod.loadWilga('pl', {
        threads: 1,
        onProgress: (stage: string, f: number) => {
          // The front end is small; the model is most of the download.
          progress = stage === 'model' ? 0.1 + f * 0.9 : f * 0.1
          notify()
        },
      })) as WilgaTTS
      status = 'ready'
      progress = 1
    } catch (err) {
      console.warn('[wilga] could not load, using the browser voice', err)
      status = 'failed'
      tts = null
    }
    notify()
    return tts
  })()
  return loading
}

let ctx: AudioContext | null = null
export function audioContext(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null
  if (!ctx) ctx = new AudioContext()
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

// Browsers only allow sound after a tap or key press: wake the audio on the first one.
if (typeof window !== 'undefined') {
  const unlock = () => {
    audioContext()
    window.removeEventListener('pointerdown', unlock)
    window.removeEventListener('keydown', unlock)
  }
  window.addEventListener('pointerdown', unlock)
  window.addEventListener('keydown', unlock)
}

/** How a friend's voice is tuned: speed and pitch on top of the chosen voice. */
export interface WilgaTuning {
  voice: string
  speed: number
  /** About 0.058 per semitone. */
  pitchShift: number
}

export async function synth(text: string, t: WilgaTuning): Promise<AudioBuffer | null> {
  const model = tts
  const ac = audioContext()
  if (!model || !ac) return null
  const voice = model.voices.includes(t.voice) ? t.voice : undefined
  const samples = await model.speak(text, { voice, speed: t.speed, pitchShift: t.pitchShift })
  if (!samples.length) return null
  const buf = ac.createBuffer(1, samples.length, model.sampleRate)
  buf.copyToChannel(samples as Float32Array<ArrayBuffer>, 0)
  return buf
}
