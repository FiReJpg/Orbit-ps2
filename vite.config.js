// The single-bundle preview can also be opened via file:// in a normal browser.
export default {
  base:'./',
  build:{rollupOptions:{output:{format:'iife',inlineDynamicImports:true}}},
  plugins:[{
    name:'offline-preview',
    apply:'build',
    transformIndexHtml:{order:'post',handler:html=>html.replace('type="module"','defer').replaceAll(' crossorigin','')}
  }]
}
