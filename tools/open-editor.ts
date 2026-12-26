import { execFile } from 'node:child_process'
import { editorPort, makeEditor } from './editor.ts'

const url = 'http://127.0.0.1:'+editorPort+'/'
const server = makeEditor()
function open() {
  console.log('Enshrouded RU — ' + url)
  execFile('rundll32.exe',['url.dll,FileProtocolHandler',url],{windowsHide:true},error=>{
    if (error) console.log('Open the URL above in a browser.')
  })
}
server.on('error',async (error:NodeJS.ErrnoException)=>{
  if (error.code === 'EADDRINUSE') {
    try {
      const response=await fetch(url,{signal:AbortSignal.timeout(2500),redirect:'error'})
      if (response.ok && (await response.text()).includes('Enshrouded RU</title>')) {
        const module=await fetch(url+'catalog.js',{signal:AbortSignal.timeout(2500),redirect:'error'})
        if(module.ok && (await module.text()).includes('function makeCatalog')) return open()
      }
    } catch {}
  }
  console.error(error.message)
  process.exitCode=1
})
server.on('listening',()=>{
  console.log('Keep this window open while editing. Press Ctrl+C to stop.')
  open()
})
server.listen(editorPort,'127.0.0.1')
