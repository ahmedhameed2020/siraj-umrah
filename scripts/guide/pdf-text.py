"""
Makes the booklets' Arabic text searchable, selectable and copyable (ADR-014).

Chrome writes Arabic glyph by glyph in drawing order, and ligatures (لا، ين) as one code for two letters. PDFium (Chrome,
Android) and Poppler then return broken words, so a search for «حين» finds nothing. This keeps the drawn glyphs exactly as
they are, hides them from text extraction, and adds over each run the same letters, undrawn, in reading order.

  python3 scripts/guide/pdf-text.py in.pdf out.pdf      needs: pip install pikepdf
"""
import sys,re,unicodedata,pikepdf
from pikepdf import Name,Dictionary,Array,Stream,Operator
src,out=sys.argv[1:3]
pdf=pikepdf.open(src,allow_overwriting_input=True)
def dec(b): return bytes(b)[2:].decode('utf-16-be') if bytes(b)[:2]==b'\xfe\xff' else bytes(b).decode('latin1')
def cmap(f):
    s=f.ToUnicode.read_bytes().decode('latin1'); m={}
    for blk in re.findall(r'beginbfchar(.*?)endbfchar',s,re.S):
        for a,b in re.findall(r'<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>',blk): m[int(a,16)]=bytes.fromhex(b).decode('utf-16-be')
    for blk in re.findall(r'beginbfrange(.*?)endbfrange',s,re.S):
        for a,b,c in re.findall(r'<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>',blk):
            base=bytes.fromhex(c).decode('utf-16-be')
            for i in range(int(a,16),int(b,16)+1): m[i]=base[:-1]+chr(ord(base[-1])+i-int(a,16))
    return m
def widths(f):
    d=f.DescendantFonts[0]; w={}; a=list(d.get('/W',[])); i=0
    while i<len(a):
        c=int(a[i])
        if isinstance(a[i+1],Array):
            for k,x in enumerate(a[i+1]): w[c+k]=float(x)
            i+=2
        else:
            for k in range(c,int(a[i+1])+1): w[k]=float(a[i+2])
            i+=3
    return w,float(d.get('/DW',1000))
Z='0020' # a code for "nothing to read here"; PDFium guesses letters for glyphs with no code
def blank(gs):
    gs=sorted(gs); out=[]
    for i in range(0,len(gs),100): k=gs[i:i+100]; out.append(f'{len(k)} beginbfchar\n'+'\n'.join(f'<{g:04X}> <{Z}>' for g in k)+'\nendbfchar')
    return pdf.make_stream(('/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /N def /CMapType 2 def 1 begincodespacerange <0000> <FFFF> endcodespacerange\n'+'\n'.join(out)+'\nendcmap end end').encode())
used={}
cache={}
def info(f):
    k=f.objgen
    if k not in cache: cache[k]=(cmap(f) if '/ToUnicode' in f else {},*widths(f))
    return cache[k]
codes={}
def code(ch):
    if ch not in codes: codes[ch]=len(codes)+1
    assert len(codes)<255; return codes[ch]
tx=pdf.make_indirect(Dictionary())
def process(holder):
    fonts=holder.Resources.get('/Font',{}) if '/Resources' in holder else {}
    if not fonts: return
    new=[]; late=[]; ctm=pikepdf.Matrix(); fill=([0],Operator('g')); stack=[]; page='/Contents' in holder; run=None; actual=None; depth=[]; font=None; size=0; x=y=0; rtl=False; outer=False
    for ops,op in pikepdf.parse_content_stream(holder):
        o=str(op)
        if o=='BMC' and str(ops[0])=='/ReversedChars': depth.append('rev'); rtl=True; continue
        if o=='BDC' and str(ops[0])=='/Span' and isinstance(ops[1],Dictionary) and '/ActualText' in ops[1]: depth.append('act'); actual=[dec(ops[1].ActualText.__bytes__() if hasattr(ops[1].ActualText,'__bytes__') else ops[1].ActualText),None]; continue
        if o in('BMC','BDC'): depth.append('x')
        if o=='EMC':
            k=depth.pop()
            if k=='act': run is not None and len(actual)>2 and run.append((actual[0],actual[1],actual[2])); actual=None; continue
            if k=='rev': rtl=False; continue
        if o=='q': stack.append((ctm,fill))
        if o=='Q' and stack: ctm,fill=stack.pop()
        if o=='cm': ctm=pikepdf.Matrix(*[float(v) for v in ops])@ctm
        if o in('rg','g','k'): fill=(list(ops),op)
        if o=='BT': run=[]; new.append(([Name('/Span'),Dictionary(ActualText=pikepdf.String(''))],Operator('BDC')))
        if o=='Tf': fname=str(ops[0]); font=fonts[fname]; size=float(ops[1])
        if o=='Tm': tm=[float(v) for v in ops]; x,y=tm[4],tm[5]; ys=[]
        if o=='Td': x+=float(ops[0])*tm[0]; y+=float(ops[1])*tm[3]
        if o=='Tj':
            ys.append(round(y,3)); cm,w,dw=info(font); b=bytes(ops[0]); px=x
            for i in range(0,len(b),2):
                g=b[i]<<8|b[i+1]; used.setdefault(font.objgen,set()).add(g); adv=w.get(g,dw)/1000*size
                if actual is not None: actual[1:]=[px if actual[1] is None else min(px,actual[1]),px+adv] if len(actual)<3 else [min(px,actual[1]),max(actual[2],px+adv)]
                else: run.append((cm.get(g,''),px,px+adv))
                px+=adv
        # A raised or lowered mark makes PDFium start a new line in the middle of a sentence, so marks are drawn last.
        if o=='Tj' and page and abs(y-tm[5])>.5*abs(size)*.2:
            late+=[([],Operator('q')),([round(float(v),6) for v in ctm.shorthand],Operator('cm')),fill,([],Operator('BT')),([Name(fname),size],Operator('Tf')),([tm[0],0,0,tm[3],round(x,4),round(y,4)],Operator('Tm')),(ops,op),([],Operator('ET')),([],Operator('Q'))]; continue
        new.append((ops,op))
        if o=='ET': new.append(([],Operator('EMC')))
        if o=='ET' and run:
            if run and any(t.strip() for t,_,_ in run):
                cl=sorted([r for r in run],key=lambda r:r[1]); x0=min(r[1] for r in cl); x1=max(r[2] for r in cl)
                is_rtl=any(unicodedata.bidirectional(c) in('R','AL') for t,_,_ in cl for c in t)
                # marks sit inside their base: keep the drawing order for equal places
                seq=[r[0] for r in (reversed(run) if is_rtl else run)]
                base=max(set(ys),key=ys.count) # marks are raised or lowered; the letters are not
                text=unicodedata.normalize('NFC',''.join(seq)); n=len(text)
                if n and x1>x0:
                    sx=(x1-x0)/n; m=[-sx,0,0,-size,x1,base] if is_rtl else [sx,0,0,-size,x0,base]
                    new+=[([],Operator('BT')),([Name('/GTX'),1],Operator('Tf')),([round(v,4) for v in m],Operator('Tm')),([pikepdf.String(bytes(code(c) for c in text))],Operator('Tj')),([],Operator('ET'))]
            run=None
    return [([],Operator('q'))]+new+[([],Operator('Q'))]+late if late else new
for o in list(pdf.objects):
    if isinstance(o,Stream) and o.get('/Subtype')==Name.Form:
        n=process(o)
        if n: o.write(pikepdf.unparse_content_stream(n)); o.Resources.Font['/GTX']=tx
for pg in pdf.pages:
    n=process(pg.obj)
    if n: pg.obj.Contents=pdf.make_stream(pikepdf.unparse_content_stream(n)); pg.obj.Resources.Font['/GTX']=tx
for f in {o.objgen:o for o in pdf.objects if isinstance(o,Dictionary) and o.get('/Subtype')==Name.Type0}.values():
    if '/ToUnicode' in f: f.ToUnicode=blank(used.get(f.objgen,{0}))
glyph=pdf.make_stream(b'1 0 0 0 1 1 d1\n')
items=sorted(codes.items(),key=lambda x:x[1])
body='\n'.join(f'<{c:02X}> <{ch.encode("utf-16-be").hex().upper()}>' for ch,c in items)
chunks=[body.split('\n')[i:i+100] for i in range(0,len(items),100)]
tu='/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /GTX def /CMapType 2 def 1 begincodespacerange <00> <FF> endcodespacerange\n'+'\n'.join(f'{len(k)} beginbfchar\n'+'\n'.join(k)+'\nendbfchar' for k in chunks)+'\nendcmap end end'
for k,v in dict(Type=Name.Font,Subtype=Name.Type3,FontBBox=Array([0,0,1,1]),FontMatrix=Array([1,0,0,1,0,0]),FirstChar=0,LastChar=len(items),Widths=Array([1]*(len(items)+1)),Resources=Dictionary(),CharProcs=Dictionary(g=glyph),Encoding=Dictionary(Type=Name.Encoding,Differences=Array([0]+[Name('/g')]*(len(items)+1))),ToUnicode=pdf.make_stream(tu.encode())).items(): tx['/'+k]=v
pdf.save(out,compress_streams=True,object_stream_mode=pikepdf.ObjectStreamMode.generate)
