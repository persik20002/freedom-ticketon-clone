import sys, struct, re, math

def u16(b,o): return struct.unpack_from('<H', b, o)[0]
def u32(b,o): return struct.unpack_from('<I', b, o)[0]

def entropy(b):
    if not b: return 0.0
    c = [0]*256
    for x in b: c[x]+=1
    e=0.0
    n=len(b)
    for v in c:
        if v:
            p=v/n
            e -= p*math.log2(p)
    return e

def pe_info(path, show_imports=True):
    data = open(path,'rb').read()
    print("=== PE", path, "size", len(data))
    if data[:2] != b'MZ':
        print("not MZ"); return
    e_lfanew = u32(data, 0x3C)
    print("e_lfanew", hex(e_lfanew), "sig", data[e_lfanew:e_lfanew+4])
    machine = u16(data, e_lfanew+4)
    nsec = u16(data, e_lfanew+6)
    ts = u32(data, e_lfanew+8)
    opt_size = u16(data, e_lfanew+20)
    chars = u16(data, e_lfanew+22)
    print("machine", hex(machine), "nsec", nsec, "timestamp", ts, "opt_size", opt_size, "chars", hex(chars))
    opt = e_lfanew+24
    magic = u16(data, opt)
    print("opt magic", hex(magic))
    if magic == 0x20b:
        dd_off = opt + 112
    elif magic == 0x10b:
        dd_off = opt + 96
    else:
        dd_off = None
    names = ["export","import","resource","exception","security","basereloc","debug","architecture","globalptr","tls","load_config","bound_import","iat","delay_import","clr","reserved"]
    if dd_off:
        for i,n in enumerate(names):
            rva = u32(data, dd_off+i*8); sz = u32(data, dd_off+i*8+4)
            if rva or sz: print("dir", n, hex(rva), sz)
    sec_off = opt + opt_size
    secs=[]
    for i in range(nsec):
        o = sec_off + i*40
        name = data[o:o+8].rstrip(b'\0').decode('latin1')
        vsize = u32(data,o+8); vaddr=u32(data,o+12); rsize=u32(data,o+16); roff=u32(data,o+20)
        ent = entropy(data[roff:roff+rsize]) if rsize else 0
        secs.append((name,vaddr,vsize,roff,rsize))
        print("sec", repr(name), "vaddr", hex(vaddr), "vsize", vsize, "roff", hex(roff), "rsize", rsize, "entropy", round(ent,2))
    def rva2off(rva):
        for name,va,vs,ro,rs in secs:
            if va <= rva < va + max(vs,rs):
                return ro + (rva-va)
        return None
    if show_imports and dd_off:
        imp_rva = u32(data, dd_off+8)
        if imp_rva:
            off = rva2off(imp_rva)
            print("imports:")
            cnt=0
            while off and off < len(data) and cnt < 200:
                orig = u32(data, off); name_rva = u32(data, off+12); first = u32(data, off+16)
                if not orig and not name_rva and not first: break
                no = rva2off(name_rva) if name_rva else None
                dll = data[no:data.find(b'\0',no)].decode('latin1') if no else '?'
                print("  dll", dll)
                t = rva2off(orig or first)
                if t:
                    for j in range(400):
                        if magic==0x20b:
                            val = struct.unpack_from('<Q', data, t+j*8)[0]
                            flag = 1<<63
                        else:
                            val = u32(data,t+j*4)
                            flag = 0x80000000
                        if not val: break
                        if val & flag: continue
                        fn = rva2off(val & 0x7fffffff)
                        if fn:
                            s = data[fn+2:data.find(b'\0',fn+2)].decode('latin1','replace')
                            print("     ", s)
                off += 20; cnt += 1
        clr_rva = u32(data, dd_off+14*8)
        print("clr rva", hex(clr_rva) if clr_rva else 0)

def strings(path, keywords, minlen=5, maxout=600):
    data = open(path,'rb').read()
    print("=== STRINGS", path)
    kw = [k.lower() for k in keywords]
    found = []
    seen = set()
    # ascii
    for m in re.finditer(rb'[\x20-\x7e]{%d,}' % minlen, data):
        s = m.group().decode('latin1')
        sl = s.lower()
        if any(k in sl for k in kw):
            key = ('a', s)
            if key not in seen:
                seen.add(key); found.append((m.start(), 'A', s))
    # utf-16le
    pat = re.compile(rb'(?:[\x20-\x7e]\x00){%d,}' % minlen)
    for m in pat.finditer(data):
        s = m.group().decode('utf-16le', 'replace')
        sl = s.lower()
        if any(k in sl for k in kw):
            key = ('w', s)
            if key not in seen:
                seen.add(key); found.append((m.start(), 'W', s))
    found.sort()
    print("matched", len(found))
    for off, t, s in found[:maxout]:
        print(f"{off:08x} {t} {s}")

if __name__ == '__main__':
    path = sys.argv[1]
    mode = sys.argv[2] if len(sys.argv)>2 else 'pe'
    if mode == 'pe':
        pe_info(path)
    else:
        kws = sys.argv[3:] if len(sys.argv)>3 else []
        strings(path, kws)
