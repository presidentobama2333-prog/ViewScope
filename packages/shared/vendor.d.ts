declare module 'json-bigint' { const JSONbig: (options?:Record<string,unknown>)=>{parse:(s:string)=>any;stringify:(v:unknown)=>string}; export default JSONbig; }
declare module 'virtual:assets' { export const assets:Record<string,{body:string;type:string}>; }
