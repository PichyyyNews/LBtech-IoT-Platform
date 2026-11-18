import { Client } from 'ssh2'
import fs from 'fs'
import path from 'path'

const rootDir = path.resolve(import.meta.dirname, '..')
const distBuf = fs.readFileSync(path.join(rootDir, 'dist.tar.gz'))
const backendTarBuf = fs.readFileSync(path.join(rootDir, 'backend_update.tar.gz'))
const nginxConfBuf = fs.readFileSync(path.join(rootDir, 'iot-portal', 'nginx.conf'))

const conn = new Client()

conn.on('ready', () => {
  console.log('SSH connection ready.')
  conn.sftp((err, sftp) => {
    if (err) throw err

    const ws1 = sftp.createWriteStream('/tmp/dist.tar.gz')
    ws1.on('close', () => {
      console.log('Uploaded /tmp/dist.tar.gz')
      const ws2 = sftp.createWriteStream('/tmp/backend_update.tar.gz')
      ws2.on('close', () => {
        console.log('Uploaded /tmp/backend_update.tar.gz')
        const ws3 = sftp.createWriteStream('/tmp/nginx.conf')
        ws3.on('close', () => {
          console.log('Uploaded /tmp/nginx.conf')

          const cmd = `echo "07072569" | sudo -S pct push 108 /tmp/dist.tar.gz /tmp/dist.tar.gz && \
echo "07072569" | sudo -S pct push 108 /tmp/backend_update.tar.gz /tmp/backend_update.tar.gz && \
echo "07072569" | sudo -S pct push 108 /tmp/nginx.conf /tmp/nginx.conf && \
echo "07072569" | sudo -S pct exec 108 -- bash -c "mkdir -p /tmp/dist_unpacked && rm -rf /tmp/dist_unpacked/* && tar -xzf /tmp/dist.tar.gz -C /tmp/dist_unpacked && docker cp /tmp/dist_unpacked/. iot-portal:/usr/share/nginx/html/ && docker cp /tmp/nginx.conf iot-portal:/etc/nginx/conf.d/default.conf && docker exec iot-portal nginx -s reload && mkdir -p /tmp/backend_unpacked && rm -rf /tmp/backend_unpacked/* && tar -xzf /tmp/backend_update.tar.gz -C /tmp/backend_unpacked && docker cp /tmp/backend_unpacked/. iot-backend:/app/ && docker restart iot-backend && rm -rf /tmp/dist.tar.gz /tmp/backend_update.tar.gz /tmp/nginx.conf /tmp/dist_unpacked /tmp/backend_unpacked"`

          conn.exec(cmd, (execErr, stream) => {
            if (execErr) throw execErr
            stream.on('close', (code) => {
              console.log('Fast deploy finished with exit code:', code)
              conn.end()
            })
            stream.on('data', d => process.stdout.write(d))
            stream.stderr.on('data', d => process.stderr.write(d))
          })
        })
        ws3.end(nginxConfBuf)
      })
      ws2.end(backendTarBuf)
    })
    ws1.end(distBuf)
  })
}).on('error', err => console.error('SSH Error:', err)).connect({
  host: '100.125.250.85',
  port: 22,
  username: 'tc-admin',
  password: '07072569'
})
