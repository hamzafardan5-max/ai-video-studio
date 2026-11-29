#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { pathToFileURL } from 'node:url'
import process from 'node:process'
import puppeteer from 'puppeteer'

const PRESETS = {
  '1080p': { width: 1080, height: 1920 },
  '2k': { width: 1440, height: 2560 },
}
const args = process.argv.slice(2)
const resArg = args.find((arg) => arg.startsWith('--res='))?.split('=')[1] ?? '1080p'
const compArg = args.find((arg) => arg.startsWith('--comp='))?.split('=')[1] ?? 'BallAnimation1'
if (!PRESETS[resArg]) throw new Error('Usage: node scripts/render.js [--res=1080p|--res=2k] [--comp=CompositionID]')
const preset = PRESETS[resArg]
const fps = 60
const projectRoot = process.cwd()
const outputDir = process.env.OUTPUT_DIR ?? `${projectRoot}/output`
const frameCountArg = args.find((arg) => arg.startsWith('--frames='))?.split('=')[1]
const frameLimit = frameCountArg ? Number(frameCountArg) : Infinity

function run(command, commandArgs, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, commandArgs, { stdio: 'inherit', ...options })
    child.once('error', reject)
    child.once('exit', (code, signal) => {
      if (code === 0) resolve()
      else reject(new Error(`${command} exited with ${code ?? signal}`))
    })
  })
}

async function freePort() {
  const server = createServer()
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject))
  const { port } = server.address()
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  return port
}

async function main() {
  const { mkdir, writeFile, rm } = await import('node:fs/promises')
  await mkdir(outputDir, { recursive: true })
  await run('npm', ['run', 'build'], { cwd: projectRoot })

  const port = await freePort()
  const server = spawn('npm', ['run', 'preview', '--', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: projectRoot,
    stdio: 'inherit',
  })
  let browser
  let ffmpeg
  const rawVideo = `${outputDir}/${compArg}_${resArg}-silent.mp4`
  const wavPath = `${outputDir}/${compArg}_${resArg}.wav`
  const mp4Path = `${outputDir}/${compArg}_${resArg}.mp4`
  const stopServer = () => { if (!server.killed) server.kill('SIGTERM') }
  process.once('SIGINT', stopServer)
  process.once('SIGTERM', stopServer)

  try {
    const url = `http://127.0.0.1:${port}?comp=${compArg}&res=${resArg}`
    let ready = false
    for (let attempt = 0; attempt < 60; attempt++) {
      try {
        const response = await fetch(url)
        if (response.ok) { ready = true; break }
      } catch {}
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
    if (!ready) throw new Error('Vite preview did not become ready on its local port.')

    browser = await puppeteer.launch({
      headless: true,
      args: [
        '--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage',
        '--enable-webgl', '--enable-gpu', '--ignore-gpu-blocklist',
        '--use-gl=angle', '--use-angle=gl-egl',
        '--disable-features=VizDisplayCompositor',
      ],
    })
    const page = await browser.newPage({ viewport: { ...preset, deviceScaleFactor: 1 } })
    page.on('console', (message) => { if (message.type() === 'error') console.error('[browser]', message.text()) })
    page.on('pageerror', (error) => console.error('[pageerror]', error))
    await page.goto(url, { waitUntil: 'networkidle0' })

    const gpu = await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl')
      if (!gl) return null
      const ext = gl.getExtension('WEBGL_debug_renderer_info')
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
    })
    if (!gpu) throw new Error('WebGL is unavailable in headless Chromium. Enable a compatible Colab GPU runtime/driver or use a Chromium build with EGL/WebGL support.')
    console.log(`WebGL renderer: ${gpu}`)

    const init = await page.evaluate(async (compName) => {
      if (typeof window.initRenderMode !== 'function' || typeof window.stepFrame !== 'function' || typeof window.renderOfflineAudio !== 'function') {
        throw new Error('App must implement window.initRenderMode, window.stepFrame, and window.renderOfflineAudio.')
      }
      const config = await window.initRenderMode(compName)
      const audio = await window.renderOfflineAudio()
      const frames = config?.frameCount ?? window.FRAME_COUNT ?? window.simulationFrameCount
      let audioBase64
      if (typeof audio === 'string') audioBase64 = audio
      else {
        const bytes = audio instanceof ArrayBuffer ? new Uint8Array(audio) : audio
        let binary = ''
        for (let offset = 0; offset < bytes.length; offset += 0x8000) {
          binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
        }
        audioBase64 = btoa(binary)
      }
      return { audio: audioBase64, frames }
    }, compArg)

    if (!init.frames || !Number.isInteger(init.frames) || init.frames < 1) {
      throw new Error('Expose a positive integer frameCount from initRenderMode() or window.FRAME_COUNT.')
    }
    const totalFrames = Math.min(init.frames, frameLimit)
    if (!(typeof init.audio === 'string' || init.audio instanceof Uint8Array || init.audio instanceof ArrayBuffer)) {
      throw new Error('renderOfflineAudio() must return WAV bytes as ArrayBuffer/Uint8Array or base64 string.')
    }
    let wavBytes
    if (typeof init.audio === 'string') {
      const base64 = init.audio.replace(/^data:audio\/wav;base64,/, '')
      wavBytes = Buffer.from(base64, 'base64')
    } else {
      wavBytes = Buffer.from(init.audio instanceof ArrayBuffer ? new Uint8Array(init.audio) : init.audio)
    }
    if (wavBytes.toString('ascii', 0, 4) !== 'RIFF' || wavBytes.toString('ascii', 8, 12) !== 'WAVE') {
      throw new Error('renderOfflineAudio returned data without a valid RIFF/WAVE header.')
    }
    await writeFile(wavPath, wavBytes)

    ffmpeg = spawn('ffmpeg', [
      '-y', '-f', 'image2pipe', '-vcodec', 'png', '-r', String(fps), '-i', 'pipe:0',
      '-an', '-c:v', 'libx264', '-crf', '16', '-preset', 'slow', '-pix_fmt', 'yuv420p',
      '-frames:v', String(totalFrames), rawVideo,
    ], { stdio: ['pipe', 'inherit', 'inherit'] })
    const ffmpegExit = new Promise((resolve, reject) => {
      ffmpeg.once('error', reject)
      ffmpeg.once('exit', (code) => code === 0 ? resolve() : reject(new Error(`FFmpeg frame encoder exited with ${code}`)))
    })

    for (let i = 0; i < totalFrames; i++) {
      const result = await page.evaluate((frame) => window.stepFrame(frame), i)
      const canvas = await page.$('canvas')
      if (!canvas) throw new Error('No canvas found; make the renderer canvas accessible in the page.')
      const png = await canvas.screenshot({ type: 'png' })
      if (!ffmpeg.stdin.write(png)) await new Promise((resolve) => ffmpeg.stdin.once('drain', resolve))
      if (i % 120 === 0) console.log(`Rendered frame ${i}/${totalFrames}`)
      if (result?.done && i + 1 < totalFrames) break
    }
    ffmpeg.stdin.end()
    await ffmpegExit

    await run('ffmpeg', [
      '-y', '-i', rawVideo, '-i', wavPath, '-map', '0:v:0', '-map', '1:a:0',
      '-c:v', 'copy', '-c:a', 'aac', '-b:a', '320k', '-shortest',
      '-movflags', '+faststart', mp4Path,
    ])
    console.log(`Finished: ${mp4Path}`)
  } finally {
    if (ffmpeg && ffmpeg.exitCode === null) ffmpeg.kill('SIGTERM')
    if (browser) await browser.close()
    stopServer()
    await new Promise((resolve) => server.once('exit', resolve))
    if (process.env.KEEP_INTERMEDIATE !== '1') await rm(rawVideo, { force: true })
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => { console.error(error); process.exitCode = 1 })
}