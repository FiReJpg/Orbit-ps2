const fs=require('node:fs/promises')
const path=require('node:path')
const {createHash}=require('node:crypto')
const {editBinding}=require('./library.cjs')

function profileDir(data,exe){
  return path.join(data,'profiles',createHash('sha256').update(exe).digest('hex').slice(0,16))
}
function field(ini,section,key) {
  const body=ini.split('['+section+']')[1]?.split(/\r?\n\[/)[0]||''
  return body.split(/\r?\n/).find(line=>line.split('=')[0].trim()===key)?.split('=').slice(1).join('=').trim()
}
async function regionBios(dir,serial){
  const region=/^S[LC]US/.test(serial)?'A':/^S[LC]ES/.test(serial)?'E':/^S[LC]PS|^SLPM/.test(serial)?'J':''
  if(!region)return
  for(const file of await fs.readdir(dir)){
    if(!/\.(bin|rom)$/i.test(file))continue
    const p=path.join(dir,file)
    if((await fs.stat(p)).size!==4194304)continue
    const version=(await fs.readFile(p)).toString('latin1').match(/\d{4}([A-Z])C\d{8}/)
    if(version?.[1]===region)return file
  }
}
async function profileIni(ini,root,serial,guide,fullBoot) {
  const biosDir=path.resolve(root,field(ini,'Folders','Bios')||'bios')
  const bios=fullBoot?await regionBios(biosDir,serial).catch(()=>null):null
  let section=''
  const lines=ini.split(/\r?\n/).map(line=>{
    if(line.startsWith('['))section=line.trim()
    if(section==='[Folders]' && /^[A-Za-z]+\s*=/.test(line)){
      const [key,...segments]=line.split('=')
      const dir=segments.join('=').trim()
      if(dir && !['Cache','Logs'].includes(key.trim()))return key.trim()+' = '+path.resolve(root,dir)
    }
    if(bios && section==='[Filenames]' && /^BIOS\s*=/.test(line))return 'BIOS = '+bios
    if(section==='[UI]' && /^HideMouseCursor\s*=/.test(line))return 'HideMouseCursor = true'
    return line
  }).join('\r\n')
  if(!guide)return lines
  const bound=editBinding(lines)
  // A short Escape tap can also activate Back on the menu's opening frame.
  // Reserve a separate menu key only when the player hasn't assigned it.
  if(/Keyboard\/F10\b/i.test(bound))return bound
  return bound.replace(/^OpenPauseMenu\s*=\s*SDL-0\/Guide$/m,
    '$&\r\nOpenPauseMenu = Keyboard/F10')
}
// Older portable PCSX2 installations have no -datapath switch. Isolate Orbit's
// settings in a separate runtime directory while using the original save paths.
async function prepareProfile({data,exe,ini,serial,guide,fullBoot}) {
  const src=path.dirname(exe)
  const dest=profileDir(data,exe)
  const original=await fs.readFile(ini,'utf8')
  const configured=await profileIni(original,path.dirname(path.dirname(ini)),serial,guide,fullBoot)
  await fs.mkdir(path.join(dest,'inis'),{recursive:true})
  async function sync(from,to){
    const info=await fs.lstat(from)
    if(info.isSymbolicLink())return
    if(info.isDirectory()){
      await fs.mkdir(to,{recursive:true})
      for(const name of await fs.readdir(from))await sync(path.join(from,name),path.join(to,name))
    }else if(info.isFile()){
      const copy=await fs.stat(to).catch(()=>null)
      if(!copy||copy.size!==info.size||Math.abs(copy.mtimeMs-info.mtimeMs)>5){
        await fs.copyFile(from,to)
        await fs.utimes(to,info.atime,info.mtime)
      }
    }
  }
  for(const name of await fs.readdir(src)){
    if(name===path.basename(exe)||/\.dll$|^qt\.conf$|^(resources|QtPlugins|translations|gamesettings)$/i.test(name)){
      await sync(path.join(src,name),path.join(dest,name))
    }
  }
  await fs.writeFile(path.join(dest,'portable.txt'),'')
  await fs.writeFile(path.join(dest,'inis','PCSX2.ini'),configured)
  return path.join(dest,path.basename(exe))
}
module.exports={profileDir,profileIni,prepareProfile,field,regionBios}
