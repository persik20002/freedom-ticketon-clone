import sys, struct

def u16(b,o): return struct.unpack_from('<H', b, o)[0]
def u32(b,o): return struct.unpack_from('<I', b, o)[0]
def u64(b,o): return struct.unpack_from('<Q', b, o)[0]

def main(path):
    data = open(path,'rb').read()
    print("=== ", path, len(data))
    e = u32(data, 0x3C)
    nsec = u16(data, e+6)
    optsz = u16(data, e+20)
    opt = e+24
    magic = u16(data, opt)
    dd = opt + (112 if magic==0x20b else 96)
    secs=[]
    so = opt+optsz
    for i in range(nsec):
        o=so+i*40
        name=data[o:o+8].rstrip(b'\0').decode('latin1')
        vs=u32(data,o+8); va=u32(data,o+12); rs=u32(data,o+16); ro=u32(data,o+20)
        secs.append((name,va,vs,ro,rs))
    def rva2off(rva):
        for name,va,vs,ro,rs in secs:
            if va <= rva < va+max(vs,rs):
                return ro+(rva-va)
        return None
    # sections first bytes
    print("--- section first bytes")
    for name,va,vs,ro,rs in secs:
        if rs:
            print(name, hex(ro), data[ro:ro+32].hex())
    # exports
    exp_rva=u32(data, dd+0); exp_sz=u32(data, dd+4)
    print("--- export", hex(exp_rva), exp_sz)
    if exp_rva:
        o=rva2off(exp_rva)
        if o:
            nfun=u32(data,o+20); nnames=u32(data,o+24); afun=u32(data,o+28); anames=u32(data,o+32); aord=u32(data,o+36)
            print("dllname", data[rva2off(u32(data,o+12)):].split(b'\0')[0])
            print("nfun", nfun, "nnames", nnames)
            for i in range(min(nnames,50)):
                no=rva2off(u32(data, rva2off(anames)+i*4))
                if no:
                    print("  ", data[no:].split(b'\0')[0].decode('latin1','replace'))
    # debug
    dbg_rva=u32(data, dd+6*8); dbg_sz=u32(data, dd+6*8+4)
    print("--- debug", hex(dbg_rva), dbg_sz)
    if dbg_rva:
        o=rva2off(dbg_rva)
        if o:
            for i in range(dbg_sz//28):
                eo=o+i*28
                typ=u32(data,eo+12); sz=u32(data,eo+16); addr=u32(data,eo+20); ptr=u32(data,eo+24)
                print("  type",typ,"size",sz,"addr",hex(addr),"ptr",hex(ptr))
                if typ==2 and ptr:
                    print("  codeview", data[ptr:ptr+min(sz,200)])
    # tls
    tls_rva=u32(data, dd+9*8); tls_sz=u32(data, dd+9*8+4)
    print("--- tls", hex(tls_rva), tls_sz)
    if tls_rva:
        o=rva2off(tls_rva)
        if o:
            print("  raw", data[o:o+40].hex())
            cb_va=u64(data,o+24); cb_rva=cb_va-0x140000000
            print("  callbacks va", hex(cb_va), "rva", hex(cb_rva))
            co=rva2off(cb_rva)
            if co:
                for i in range(10):
                    v=u64(data,co+i*8)
                    if not v: break
                    print("   cb", hex(v))
    # search packer strings
    print("--- packer strings")
    for kw in [b'Themida',b'WinLicense',b'VMProtect',b'Enigma',b'Obsidium',b'ASProtect',b'PECompact',b'UPX',b'MPRESS',b'Oreans',b'SecureEngine',b'BoxedApp',b'.vmp',b'VMP',b'umbpk',b'Umbrella']:
        idx=data.find(kw)
        if idx>=0:
            print(kw.decode('latin1'), hex(idx), data[max(0,idx-40):idx+80])

if __name__=='__main__':
    main(sys.argv[1])
