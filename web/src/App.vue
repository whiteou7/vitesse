<script setup>
import { computed, ref, onMounted, onUnmounted } from 'vue'

const status = ref({ device_online: false, velocity: 0 })
const preview = ref(null)
const cameraReady = ref(false)
const recording = ref(false)
const busy = ref('') // what is running right now, shown on the button
const error = ref('')
const session = ref(null) // { id, reps }
const renderedUrl = ref('')
const load = ref('')
const fullReps = computed(() => (session.value?.reps ?? []).filter((r) => !r.partial))

let stream, recorder, chunks, startRequest, statusTimer

async function api(path, options) {
  const res = await fetch('/api' + path, options)
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText)
  return res.json()
}

const post = (path, body) =>
  api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) })

async function run(label, fn) {
  busy.value = label
  error.value = ''
  try {
    await fn()
  } catch (e) {
    error.value = e.message
  } finally {
    busy.value = ''
  }
}

onMounted(async () => {
  statusTimer = setInterval(async () => {
    try {
      status.value = await api('/status')
    } catch {
      status.value = { device_online: false, velocity: 0 }
    }
  }, 500)
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
    preview.value.srcObject = stream
    cameraReady.value = true
  } catch (e) {
    error.value = 'Camera unavailable: ' + e.message
  }
})

onUnmounted(() => {
  clearInterval(statusTimer)
  stream?.getTracks().forEach((t) => t.stop())
})

function startRecording() {
  error.value = ''
  session.value = null
  renderedUrl.value = ''
  chunks = []
  recorder = new MediaRecorder(stream)
  recorder.ondataavailable = (e) => chunks.push(e.data)
  // The server marks video time 0 when this request arrives.
  recorder.onstart = () => (startRequest = post('/sessions/start'))
  recorder.start()
  recording.value = true
}

function stopRecording() {
  recording.value = false
  const stopped = new Promise((resolve) => (recorder.onstop = resolve))
  recorder.stop()
  run('Analyzing', async () => {
    const { id } = await startRequest
    session.value = await post(`/sessions/${id}/stop`)
    await stopped
    busy.value = 'Uploading video'
    const type = recorder.mimeType || 'video/webm'
    const form = new FormData()
    form.append('video', new Blob(chunks, { type }), type.includes('mp4') ? 'video.mp4' : 'video.webm')
    session.value = await api(`/sessions/${id}/video`, { method: 'POST', body: form })
  })
}

function renderVideo() {
  run('Rendering', async () => {
    const { url } = await post(`/sessions/${session.value.id}/render`, { load: load.value })
    renderedUrl.value = url + '?t=' + Date.now() // bust the cache after a re-render
  })
}

const fmt = (n, digits = 2) => n.toFixed(digits)
</script>

<template>
  <div class="app">
    <div class="container">
      <header class="header">
        <h1 class="title">Bar Velocity Tracker</h1>
      </header>

      <div class="card status-card">
        <span class="dot" :class="{ online: status.device_online }"></span>
        <span class="muted">{{ status.device_online ? 'Tracker connected' : 'Tracker offline' }}</span>
        <span class="live mono">{{ fmt(Math.max(status.velocity, 0)) }} <span class="unit">m/s</span></span>
      </div>

      <div class="card video-card">
        <video ref="preview" class="preview" autoplay muted playsinline></video>
        <div class="input-row">
          <button v-if="!recording" class="btn btn-primary" :disabled="!!busy || !cameraReady" @click="startRecording">
            {{ busy || 'Record set' }}
          </button>
          <button v-else class="btn btn-danger" @click="stopRecording">Stop</button>
          <span v-if="recording" class="muted rec">● Recording</span>
        </div>
      </div>

      <div v-if="error" class="card error">{{ error }}</div>

      <div v-if="session" class="results">
        <div class="results-header">
          <p class="summary">
            Reps <span class="value mono">{{ fullReps.length }}</span>
          </p>
          <p v-if="fullReps.length" class="summary">
            Best <span class="value mono">{{ fmt(Math.max(...fullReps.map((r) => r.mean_velocity))) }}</span>
            <span class="unit">m/s</span>
          </p>
        </div>

        <div class="card table-card">
          <table class="reps-table">
            <thead>
              <tr>
                <th class="col-num">#</th>
                <th>Mean m/s</th>
                <th>Peak m/s</th>
                <th>ROM cm</th>
                <th>Time s</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(rep, i) in session.reps" :key="i" class="row" :class="{ partial: rep.partial }">
                <td class="col-num">{{ i + 1 }}</td>
                <td class="mono accent">{{ fmt(rep.mean_velocity) }}</td>
                <td class="mono">{{ fmt(rep.peak_velocity) }}</td>
                <td class="mono">
                  {{ fmt(rep.rom * 100, 0) }}
                  <span v-if="rep.partial" class="tag">short</span>
                </td>
                <td class="mono muted">{{ fmt(rep.start, 1) }}</td>
              </tr>
              <tr v-if="!session.reps.length">
                <td colspan="5" class="muted">No reps found in this recording.</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="card render-card">
          <div class="input-row">
            <input v-model="load" class="input" placeholder="Load, e.g. 100 kg" maxlength="20" />
            <button class="btn btn-primary" :disabled="!!busy" @click="renderVideo">
              {{ busy || 'Render video' }}
            </button>
            <a v-if="renderedUrl" class="btn btn-secondary" :href="renderedUrl" download>Download</a>
          </div>
          <video v-if="renderedUrl" class="preview rendered" :src="renderedUrl" controls playsinline></video>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.app {
  --bg: #0d0e11;
  --surface: #16171c;
  --surface-raised: #1b1c22;
  --border: #2a2c34;
  --text: #e3e4e8;
  --text-muted: #82869a;
  --accent: #5aa9a3;
  --accent-text: #0d0e11;
  --danger: #cf7a7a;
  --danger-bg: rgba(207, 122, 122, 0.08);
  --radius: 3px;

  min-height: 100vh;
  background: var(--bg);
  color: var(--text);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
  padding: 2.5rem 1rem 4rem;
}

.mono {
  font-family: ui-monospace, "SF Mono", "Cascadia Code", Menlo, Consolas, monospace;
}

.muted {
  color: var(--text-muted);
  font-size: 0.875rem;
}

.accent {
  color: var(--accent);
}

.container {
  max-width: 900px;
  width: 100%;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  min-width: 0;
}

.header {
  padding-bottom: 1.25rem;
  border-bottom: 1px solid var(--border);
}

.title {
  font-size: 1.35rem;
  font-weight: 600;
  margin: 0;
}

.card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 1rem 1.25rem;
}

.status-card {
  display: flex;
  align-items: center;
  gap: 0.6rem;
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--danger);
}

.dot.online {
  background: var(--accent);
}

.live {
  margin-left: auto;
  color: var(--accent);
  font-size: 1.35rem;
  font-weight: 600;
}

.unit {
  color: var(--text-muted);
  font-size: 0.8rem;
  font-weight: 500;
}

.video-card {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.preview {
  display: block;
  width: 100%;
  max-height: 70vh;
  background: #000;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  object-fit: contain;
}

.rendered {
  margin-top: 0.75rem;
}

.rec {
  color: var(--danger);
}

.input-row {
  display: flex;
  gap: 0.6rem;
  align-items: center;
  flex-wrap: wrap;
}

.input {
  padding: 0.55rem 0.75rem;
  width: 200px;
  max-width: 100%;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg);
  color: var(--text);
  font-size: 0.9rem;
  transition: border-color 0.15s;
}

.input::placeholder {
  color: var(--text-muted);
}

.input:focus {
  outline: none;
  border-color: var(--accent);
}

.btn {
  padding: 0.55rem 1rem;
  border: 1px solid transparent;
  border-radius: var(--radius);
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  text-decoration: none;
  transition: background-color 0.15s, border-color 0.15s;
}

.btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.btn-primary {
  background: var(--accent);
  color: var(--accent-text);
}

.btn-primary:not(:disabled):hover {
  background: #6bb8b2;
}

.btn-secondary {
  background: transparent;
  color: var(--text);
  border-color: var(--border);
}

.btn-secondary:hover {
  border-color: var(--text-muted);
}

.btn-danger {
  background: var(--danger);
  color: var(--accent-text);
}

.error {
  color: var(--danger);
  border-color: rgba(207, 122, 122, 0.3);
  background: var(--danger-bg);
  font-size: 0.875rem;
}

.results {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  min-width: 0;
}

.results-header {
  display: flex;
  align-items: center;
  gap: 1.5rem;
}

.summary {
  margin: 0;
  font-size: 1rem;
  font-weight: 500;
  color: var(--text-muted);
}

.value {
  color: var(--accent);
  font-size: 1.35rem;
  font-weight: 600;
}

.table-card {
  overflow-x: auto;
  padding: 0;
}

.reps-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.875rem;
}

.reps-table th {
  text-align: left;
  padding: 0.7rem 1rem;
  background: var(--surface-raised);
  color: var(--text-muted);
  font-weight: 600;
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  border-bottom: 1px solid var(--border);
}

.reps-table td {
  padding: 0.55rem 1rem;
  border-bottom: 1px solid var(--border);
}

.reps-table .row:hover {
  background: var(--surface-raised);
}

.reps-table .partial td {
  opacity: 0.55;
}

.tag {
  margin-left: 0.4rem;
  color: var(--text-muted);
  font-size: 0.7rem;
}

.col-num {
  width: 2.5rem;
  text-align: center;
  color: var(--text-muted);
}
</style>
