import { useEffect } from "react"

export function useControls(key: (key: string) => void) {
  useEffect(() => {
    const mouse=()=>document.body.classList.remove('pad')
    document.addEventListener('pointerdown',mouse)
    const keyboard = (e:KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement && !['Escape','ArrowDown','ArrowUp','Enter'].includes(e.key)) return
      if(e.altKey || e.ctrlKey || e.metaKey) return
      if (['ArrowUp','ArrowDown','ArrowRight','ArrowLeft','Escape','Enter',' ','F11','ContextMenu','o','/'].includes(e.key)){
        e.preventDefault()
        if (!e.repeat || e.key.startsWith('Arrow')) key(e.key)
      }
    }
    document.addEventListener('keydown',keyboard)
    return ()=>{document.removeEventListener('keydown',keyboard);document.removeEventListener('pointerdown',mouse)}
  },[key])
  useEffect(()=>{
    let previous='', next=0
    const poll=window.setInterval(()=>{
      if(!document.hasFocus())return
      let action=''
      for(const pad of navigator.getGamepads()){
        if(!pad)continue
        const b=(i:number)=>pad.buttons[i]?.pressed
        action=b(0)?'Enter':b(1)?'Escape':b(9)||b(2)?'ContextMenu':b(16)?'Home':
          b(12)||pad.axes[1]<-.58?'ArrowUp':b(13)||pad.axes[1]>.58?'ArrowDown':
          b(14)||pad.axes[0]<-.58?'ArrowLeft':b(15)||pad.axes[0]>.58?'ArrowRight':''
        if(action)break
      }
      const time=performance.now()
      if(action && (action!==previous || (action.startsWith('Arrow') && time>next))){
        next=time+(action===previous?135:390)
        document.body.classList.add('pad')
        document.dispatchEvent(new KeyboardEvent('keydown',{key:action==='Home'?'Escape':action}))
      }
      previous=action
    },25)
    return ()=>clearInterval(poll)
  },[])
}
