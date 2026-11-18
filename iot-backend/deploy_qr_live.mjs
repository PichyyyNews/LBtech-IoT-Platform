import { Client } from 'ssh2'
import fs from 'fs'
import path from 'path'

const portalTarPath = path.resolve('../portal_src.tar.gz')
const backendTarPath = path.resolve('../backend.tar.gz')

console.log('Reading archives...')
const portalBuf = fs.readFileSync(portalTarPath)
const backendBuf = fs.readFileSync(backendTarPath)

const conn = new Client()

conn.on('ready', () => {
  console.log('SSH connection established to Proxmox (100.125.250.85)')
  conn.sftp((err, sftp) => {
    if (err) throw err

    console.log('Uploading portal_src.tar.gz to PVE /tmp/...')
    const ws1 = sftp.createWriteStream('/tmp/portal_src.tar.gz')
    ws1.on('close', () => {
      console.log('Uploaded portal_src.tar.gz. Uploading backend.tar.gz...')
      const ws2 = sftp.createWriteStream('/tmp/backend.tar.gz')
      ws2.on('close', () => {
        console.log('Uploaded all archives. Executing deploy on CT 108...')
        
        const cmd = `echo "07072569" | sudo -S pct push 108 /tmp/portal_src.tar.gz /tmp/portal_src.tar.gz && \
echo "07072569" | sudo -S pct push 108 /tmp/backend.tar.gz /tmp/backend.tar.gz && \
echo "07072569" | sudo -S pct exec 108 -- bash -c "tar -xzf /tmp/portal_src.tar.gz -C /opt/iot-stack/iot-portal && tar -xzf /tmp/backend.tar.gz -C /opt/iot-stack/iot-backend && cd /opt/iot-stack && docker compose build backend portal && docker compose up -d backend portal && rm /tmp/portal_src.tar.gz /tmp/backend.tar.gz"`

        conn.exec(cmd, (execErr, stream) => {
          if (execErr) throw execErr

          stream.on('close', (code) => {
            console.log(`\nDeployment finished with exit code ${code}`)
            conn.end()
          })
          stream.on('data', (d) => process.stdout.write(d))
          stream.stderr.on('data', (d) => process.stderr.write(d))
        })
      })
      ws2.end(backendBuf)
    })
    ws1.end(portalBuf)
  })
}).on('error', (err) => {
  console.error('SSH Error:', err)
}).connect({
  host: '100.125.250.85',
  port: 22,
  username: 'tc-admin',
  password: '07072569'
})
