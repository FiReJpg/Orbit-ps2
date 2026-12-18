const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('consoleApp',{
  shop:(command,value)=>ipcRenderer.invoke('shop',command,value),
  onShop:callback=>{
    const receive=(_,data)=>callback(data)
    ipcRenderer.on('shop-state',receive)
    return ()=>ipcRenderer.removeListener('shop-state',receive)
  },
  library:()=>ipcRenderer.invoke('library'),
  pick:kind=>ipcRenderer.invoke('pick',kind),
  bind:()=>ipcRenderer.invoke('bind'),
  launch:(id,full)=>ipcRenderer.invoke('launch',id,full),
  fullscreen:()=>ipcRenderer.invoke('fullscreen'),
  quit:()=>ipcRenderer.send('quit')
})
