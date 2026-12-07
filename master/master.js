// Master : serveur WebSocket (port 3000) + API HTTP (port 4000)
import express from 'express'
import { WebSocketServer } from 'ws'
import Docker from 'dockerode'

const WS_PORT = Number(process.env.WS_PORT || 3000)
const HTTP_PORT = Number(process.env.HTTP_PORT || 4000)
const SLAVE_URL = process.env.SLAVE_URL || 'http://slave:5000'
const SLAVE_SERVICE = process.env.SLAVE_SERVICE || 'md5_slave'

const log = {
  info: (...a) => console.log('INFO:master:', ...a),
  warn: (...a) => console.warn('WARNING:master:', ...a),
  error: (...a) => console.error('ERROR:master:', ...a)
}

// Client Docker (via /var/run/docker.sock)
let docker = null
try {
  docker = new Docker({ socketPath: '/var/run/docker.sock' })
  log.info('✅ Docker OK')
} catch {
  log.warn('⚠️ Docker unavailable')
}

const tasks = []
const results = {}

function removeTask(hash) {
  const i = tasks.indexOf(hash)
  if (i !== -1) tasks.splice(i, 1)
}

async function scaleSlaves(count) {
  if (!docker) return
  try {
    const service = docker.getService(SLAVE_SERVICE)
    const info = await service.inspect()
    const current = info.Spec?.Mode?.Replicated?.Replicas
    if (current !== count) {
      await service.update({
        version: info.Version.Index,
        ...info.Spec,
        Mode: { Replicated: { Replicas: count } }
      })
      log.info(`🔄 Scaled: ${current} → ${count}`)
    }
  } catch (e) {
    log.error(`Scale error: ${e.message}`)
  }
}

async function processHash(hash) {
  log.info(`📨 Processing: ${hash}`)
  tasks.push(hash)

  if (tasks.length > 2) scaleSlaves(3)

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

    if (tasks.length === 0) scaleSlaves(1)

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

// ========== WEBSOCKET ==========

const wss = new WebSocketServer({ port: WS_PORT, host: '0.0.0.0' })

wss.on('connection', (socket) => {
  log.info('✅ Client WS connecté')
  let clientType = null // 'client' ou 'slave'

  socket.on('message', async (raw) => {
    const message = raw.toString()
    log.info(`📥 WS reçu: [${message}]`)

    // Identification du client ou slave
    if (message === 'client') {
      log.info('✓ Client (Dude) identifié')
      clientType = 'client'
      return
    }
    if (message === 'slave') {
      log.info('✓ Slave (Worker) identifié')
      clientType = 'slave'
      return
    }

    // Traiter les commandes search : "search HASH [START END]"
    if (message.startsWith('search ')) {
      const parts = message.split(/\s+/)
      if (parts.length < 2) {
        log.warn(`Format search invalide: ${message}`)
        return
      }
      const hash = parts[1]
      log.info(`🔐 Hash à chercher: ${hash}`)

      const result = await processHash(hash)

      let response
      if (result) {
        response = `found ${hash} ${result}`
        log.info(`✅ Hash cassé: ${result}`)
      } else {
        response = `notfound ${hash}`
        log.info('❌ Hash non cassé')
      }

      if (socket.readyState === socket.OPEN) {
        log.info(`📤 Envoi WS: [${response}]`)
        socket.send(response)
        log.info('✓ Réponse envoyée')
      }
      return
    }

    if (message === 'exit') {
      log.info('Client demande exit')
      socket.close()
      return
    }

    if (message === 'stop') {
      log.info('Stop reçu (noop)')
      return
    }

    log.warn(`Message non géré: [${message}]`)
  })

  socket.on('close', () => log.info(`❌ Connexion fermée (${clientType ?? 'inconnu'})`))
  socket.on('error', (e) => log.error(`WS Error: ${e.message}`))
})

log.info('🚀 Démarrage Master')
log.info(`🔌 WebSocket server sur port ${WS_PORT}`)
app.listen(HTTP_PORT, '0.0.0.0', () => log.info(`🌐 HTTP server sur port ${HTTP_PORT}`))
