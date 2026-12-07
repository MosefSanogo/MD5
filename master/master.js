// Master : serveur WebSocket (port 3000) + API HTTP (port 4000)
import express from 'express'

const HTTP_PORT = Number(process.env.HTTP_PORT || 4000)
const SLAVE_URL = process.env.SLAVE_URL || 'http://slave:5000'

const log = {
  info: (...a) => console.log('INFO:master:', ...a),
  warn: (...a) => console.warn('WARNING:master:', ...a),
  error: (...a) => console.error('ERROR:master:', ...a)
}

const tasks = []
const results = {}

function removeTask(hash) {
  const i = tasks.indexOf(hash)
  if (i !== -1) tasks.splice(i, 1)
}

async function processHash(hash) {
  log.info(`📨 Processing: ${hash}`)
  tasks.push(hash)

  try {
    log.info(`🔨 Appel slave pour: ${hash}`)
    const response = await fetch(`${SLAVE_URL}/crack`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hash }),
      signal: AbortSignal.timeout(60_000) // Timeout pour brute-force 4 caractères max
    })
    const result = (await response.json()).result ?? null
    log.info(`📬 Réponse slave: ${result}`)

    removeTask(hash)
    results[hash] = result

    return result
  } catch (e) {
    log.error(`Error: ${e.message}`)
    removeTask(hash)
    return null
  }
}

// ========== HTTP ==========

const app = express()
app.use(express.json())

app.get('/health', (req, res) => res.json({ status: 'healthy' }))

app.post('/submit', async (req, res) => {
  const data = req.body
  if (!data || !data.hash) return res.status(400).json({ error: 'hash required' })
  const result = await processHash(data.hash)
  res.json({ hash: data.hash, result })
})

app.get('/', (req, res) => res.json({ status: 'running', queue: tasks.length }))

log.info('🚀 Démarrage Master')
app.listen(HTTP_PORT, '0.0.0.0', () => log.info(`🌐 HTTP server sur port ${HTTP_PORT}`))
