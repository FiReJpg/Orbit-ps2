const fs=require('node:fs/promises')
const {createWriteStream,constants}=require('node:fs')
const {randomUUID}=require('node:crypto')
const {pipeline}=require('node:stream/promises')
const {Transform}=require('node:stream')
const {crc32}=require('node:zlib')
const path=require('node:path')
const yauzl=require('yauzl')
const {execFile,spawn}=require('node:child_process')
const {promisify}=require('node:util')
const {once}=require('node:events')
const bsdtar=process.platform==='win32'?path.join(process.env.SystemRoot||'C:\\Windows','System32','tar.exe'):'/usr/bin/bsdtar'

const max=12*1024**3
const disc=/\.(iso|chd|cso|zso|bin|mdf)$/i
function filename(name){
  const cleaned=path.win32.basename(name).replace(/[<>:"/\\|?*\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,'_').trim()
  if(!cleaned || cleaned.startsWith('.') || /^(con|prn|aux|nul|com\d|lpt\d)\./i.test(cleaned) ||
     (!disc.test(cleaned)&&!/\.(zip|7z|rar|iso\.gz)$/i.test(cleaned)))throw Error('Choose a PS2 disc image or game archive.')
  if(Buffer.byteLength(cleaned)>230)throw Error('The file name is too long.')
  return cleaned
}
async function checkImage(file,name){
  const handle=await fs.open(file,'r')
  try{
    const b=Buffer.alloc(65536)
    const {bytesRead}=await handle.read(b,0,b.length,0)
    if(bytesRead<8 || (disc.test(name)&&bytesRead<b.length) || b.toString('ascii',0,2)==='MZ'||/^\s*</.test(b.toString('utf8',0,100)))throw Error('The file is not a disc image.')
    if(/\.iso$/i.test(name)&&!['CD001','BEA01','NSR02','NSR03'].includes(b.toString('ascii',32769,32774)))throw Error('Invalid ISO header. Check the download source.')
    if(/\.chd$/i.test(name)&&b.toString('ascii',0,8)!=='MComprHD')throw Error('Invalid CHD file.')
    if(/\.[cz]so$/i.test(name)&&!['CISO','ZISO'].includes(b.toString('ascii',0,4)))throw Error('Invalid compressed disc.')
    if(/\.7z$/i.test(name)&&b.toString('hex',0,6)!=='377abcaf271c')throw Error('Invalid 7z file.')
    if(/\.rar$/i.test(name)&&b.toString('ascii',0,4)!=='Rar!')throw Error('Invalid RAR file.')
    if(/\.gz$/i.test(name)&&b.readUInt16BE()!==0x1f8b)throw Error('Invalid gzip file.')
  }finally{await handle.close()}
}
async function publish(source,folder,name){
  const target=path.join(folder,filename(name))
  try{
    // Publish a completed file atomically and never replace an existing game.
    try{await fs.link(source,target)}
    catch(e){
      if(!['EPERM','ENOTSUP','EOPNOTSUPP','ENOSYS'].includes(e.code))throw e
      await fs.copyFile(source,target,constants.COPYFILE_EXCL)
    }
  }catch(e){if(e.code==='EEXIST')throw Error('That file already exists in your games folder.');throw e}
  return target
}
async function unpack7z(source,name,folder,signal,progress){
  const manual=async()=>({file:await publish(source,folder,name),archive:true})
  let listing
  try{
    listing=(await promisify(execFile)(bsdtar,['-tf',source],{signal,windowsHide:true,timeout:30000,maxBuffer:262144})).stdout
  }catch(e){
    signal.throwIfAborted()
    if(e.code==='ENOENT')return manual()
    throw Error('Could not read the 7z archive.')
  }
  const entries=listing.split(/\r?\n/).filter(s=>s&&!s.endsWith('/'))
  const discs=entries.filter(s=>disc.test(s))
  if(!discs.length)throw Error('No supported disc image in this 7z archive.')
  if(discs.length!==1)return manual()
  const discName=filename(discs[0])
  const tmp=path.join(folder,'.orbit-'+randomUUID()+'.part')
  // Stream stdout into our own filename. Never unpack remote paths onto disk.
  const args=['-xOf',source]
  if(entries.length>1){
    if(/[*?[\]\\]/.test(discs[0]))return manual()
    args.push('--',discs[0])
  }
  const child=spawn(bsdtar,args,{stdio:['ignore','pipe','ignore'],signal,windowsHide:true})
  let bytes=0
  try{
    const [[code]]=await Promise.all([once(child,'close'),pipeline(child.stdout,new Transform({
      transform(chunk,enc,done){
        bytes+=chunk.length
        if(bytes>max)return done(Error('Disc size exceeds the limit.'))
        progress(bytes,0)
        done(null,chunk)
      }
    }),createWriteStream(tmp,{flags:'wx'}),{signal})])
    if(code!==0)throw Error('Could not extract the 7z file. Check its integrity.')
    await checkImage(tmp,discName)
    signal.throwIfAborted()
    return {file:await publish(tmp,folder,discName),archive:false}
  }finally{
    if(child.exitCode===null)child.kill()
    await fs.rm(tmp,{force:true}).catch(()=>{})
  }
}
async function install(source,name,folder,signal,progress){
  name=filename(name)
  signal.throwIfAborted()
  if(!/\.zip$/i.test(name)){
    await checkImage(source,name)
    signal.throwIfAborted()
    if(/\.7z$/i.test(name))return unpack7z(source,name,folder,signal,progress)
    return {file:await publish(source,folder,name),archive:/\.(7z|rar)$/i.test(name)}
  }
  const zip=await yauzl.openPromise(source,{autoClose:false})
  const tmp=path.join(folder,'.orbit-'+randomUUID()+'.part')
  try{
    if(zip.entryCount>3000)throw Error('Too many files in the archive.')
    const images=[]
    for await(const entry of zip.eachEntry()){
      signal.throwIfAborted()
      if(disc.test(entry.fileName))images.push(entry)
    }
    if(!images.length)throw Error('No supported PS2 image found inside the ZIP.')
    if(images.length>1)return {file:await publish(source,folder,name),archive:true}
    const entry=images[0]
    const discName=filename(entry.fileName)
    if(entry.uncompressedSize>max||entry.isEncrypted())throw Error('This ZIP is too large or encrypted.')
    let bytes=0,sum=0
    const reader=await zip.openReadStreamPromise(entry)
    await pipeline(reader,new Transform({transform(chunk,encoding,done){
      bytes+=chunk.length
      if(bytes>max)return done(Error('Disc size exceeds the limit.'))
      sum=crc32(chunk,sum)
      progress(bytes,entry.uncompressedSize)
      done(null,chunk)
    }}),createWriteStream(tmp,{flags:'wx'}),{signal})
    if(sum!==entry.crc32||bytes!==entry.uncompressedSize)throw Error('Incomplete or corrupt ZIP. Please retry.')
    await checkImage(tmp,discName)
    signal.throwIfAborted()
    return {file:await publish(tmp,folder,discName),archive:false}
  }finally{
    zip.close()
    await fs.rm(tmp,{force:true})
  }
}

// Keep transient downloads outside the library scanner's supported extensions.
function transfer(item,folder,report){
  const name=filename(item.getFilename())
  if(item.getTotalBytes()>max)throw Error('This file exceeds the 12 GiB limit.')
  const tmp=path.join(folder,'.orbit-'+randomUUID()+'.part')
  const control=new AbortController()
  let finished=false,limit=false,last=0
  const emit=(state,received=0,total=0,extra={})=>report({name,state,received,total,...extra})
  item.setSavePath(tmp)
  function updated(){
    const received=item.getReceivedBytes()
    if(received>max){limit=true;item.cancel();return}
    emit('downloading',received,item.getTotalBytes(),{speed:item.getCurrentBytesPerSecond()})
  }
  item.on('updated',updated)
  item.once('done',async(_,state)=>{
    finished=true
    try{
      if(limit)throw Error('This file exceeds the 12 GiB limit.')
      if(state==='cancelled'||control.signal.aborted)return emit('cancelled')
      if(state!=='completed')throw Error('Transfer interrupted. Please retry.')
      emit('checking')
      const result=await install(tmp,name,folder,control.signal,(received,total)=>{
        if(Date.now()-last>150){emit('extracting',received,total);last=Date.now()}
      })
      emit(result.archive?'archive':'complete',0,0,{file:result.file})
    }catch(e){
      if(control.signal.aborted)emit('cancelled')
      else emit('error',0,0,{error:e.message})
    }finally{await fs.rm(tmp,{force:true}).catch(()=>{})}
  })
  updated()
  return ()=>{control.abort();if(!finished)item.cancel()}
}
module.exports={transfer,install,filename}
