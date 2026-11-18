import { Client } from 'ssh2'
import fs from 'fs'
import path from 'path'

const distPath = path.resolve('../iot-portal/dist.tar.gz')
console.log('Reading dist from:', distPath)
const distBuffer = fs.readFileSync(distPath)

const conn = new Client()

conn.on('ready', () => {
  console.log('SSH connection ready.')
  conn.sftp((err, sftp) => {
    if (err) {
      console.error('SFTP error:', err)
      conn.end()
      return
    }

    console.log('Uploading dist.tar.gz to Proxmox /tmp/...')
    const ws = sftp.createWriteStream('/tmp/dist.tar.gz')
    ws.on('close', () => {
      console.log('Uploaded /tmp/dist.tar.gz, running deploy on CT 108...')

      const cmd = `echo "07072569" | sudo -S pct push 108 /tmp/dist.tar.gz /tmp/dist.tar.gz && echo "07072569" | sudo -S pct exec 108 -- bash -c "mkdir -p /tmp/dist_unpacked && rm -rf /tmp/dist_unpacked/* && tar -xzf /tmp/dist.tar.gz -C /tmp/dist_unpacked && docker cp /tmp/dist_unpacked/. iot-portal:/usr/share/nginx/html/ && docker exec iot-portal nginx -s reload && rm -rf /tmp/dist.tar.gz /tmp/dist_unpacked && echo '[SUCCESS_LIVE_RELOAD]'"`

      conn.exec(cmd, (execErr, stream) => {
        if (execErr) {
          console.error('Exec error:', execErr)
          conn.end()
          return
        }

        stream.on('close', (code) => {
          console.log('\nDeployment finished with code:', code)
          conn.end()
        })
        stream.on('data', d => process.stdout.write(d))
        stream.stderr.on('data', d => process.stderr.write(d))
      })
    })
    ws.end(distBuffer)
  })
}).on('error', err => {
  console.error('SSH Error:', err)
}).connect({
  host: '100.125.250.85',
  port: 22,
  username: 'tc-admin',
  password: '07072569',
  readyTimeout: 60000,
  keepaliveInterval: 10000
})
