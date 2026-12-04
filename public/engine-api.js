// i64 IDs cross the ABI as BigInt and leave it as decimal strings.
export async function matcher(bytes){
    const mod=await WebAssembly.compile(bytes);
    const imports={wasi_snapshot_preview1:{}};
    for(const {module,name} of WebAssembly.Module.imports(mod)){
        if(module!=='wasi_snapshot_preview1')throw Error('Unexpected WASM import');
        imports[module][name]=()=>{throw Error('Engine requested unsupported host capability: '+name)};
    }
    const {exports:e}=await WebAssembly.instantiate(mod,imports);
    e._initialize(); e.reset();
    const decoder=new TextDecoder();
    return {reset:()=>e.reset(), submit(c){
        const [cmd,op,id,side,price,qty,tif,peak]=c;
        const isId=v=>/^[1-9][0-9]{0,18}$|^0$/.test(String(v)) && BigInt(v)<=9223372036854775807n && (typeof v!=='number'||Number.isSafeInteger(v));
        if(c.length!==8 || !isId(cmd)||!isId(id)||![op,side,price,qty,tif,peak].every(v=>Number.isInteger(v)&&v>=-2147483648&&v<=2147483647))throw Error('Invalid command encoding');
        const ptr=e.submit(BigInt(cmd),op,BigInt(id),side,price,qty,tif,peak);
        return JSON.parse(decoder.decode(new Uint8Array(e.memory.buffer,ptr,e.size())));
    }};
}

