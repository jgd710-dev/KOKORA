"""Local candidate ZIP packing/install. No hooks, network, registry or credentials."""
import hashlib, json, math, os, pathlib, re, shutil, stat, sys, tempfile, zipfile, time, subprocess

METRICS={"hashBytes":0,"hashFiles":0,"zipEntryReads":0,"zipExpandedBytes":0,"writtenBytes":0,"copiedFiles":0,"directoryScans":0,"extractedFiles":0}
_PHASE=None
_PHASE_AT=None

def check_cancel():
    marker=os.environ.get("KOKORA_PACKAGE_CANCEL_FILE")
    if marker and pathlib.Path(marker).is_file(): raise ValueError("PACKAGE_CANCELLED")

def digest(p):
    check_cancel();h=hashlib.sha256();METRICS['hashFiles']+=1
    with pathlib.Path(p).open('rb') as source:
        while b:=source.read(1024*1024):
            check_cancel();h.update(b);METRICS['hashBytes']+=len(b)
    return h.hexdigest()

def safe_name(name):
    parts = name.split('/')
    if not name or '\\' in name or name.startswith('/') or any(x in ('', '.', '..') or re.search(r'[<>:"|?*\x00-\x1f]', x) or x.endswith((' ', '.')) for x in parts):
        raise ValueError('Unsafe archive path: '+name)
    for x in parts:
        if x.split('.')[0].upper() in ['CON','PRN','AUX','NUL']+[f'{p}{i}' for p in ['COM','LPT'] for i in range(1,10)]:
            raise ValueError('Reserved Windows path')
    if any(x.lower() in ['.git','.godot','node_modules','unsorted','rejected'] for x in parts):
        raise ValueError('Forbidden runtime/source directory')
    return name

def phase(name):
    global _PHASE,_PHASE_AT
    now=time.perf_counter()
    if _PHASE is not None:
        print('KOKORA_PACKAGE_METRIC '+json.dumps({'phase':_PHASE,'ms':(now-_PHASE_AT)*1000,**METRICS}),file=sys.stderr,flush=True)
    _PHASE=name;_PHASE_AT=now
    print("KOKORA_PACKAGE_PHASE "+name,file=sys.stderr,flush=True)
    check_cancel()

def validate_template_v2(m,index,closure=None,assembly=None):
    # Existing archive/path/hash checks remain mandatory before invoking the frozen Node contract.
    check_cancel()
    root=pathlib.Path(__file__).resolve().parents[2]
    node=os.environ.get('KOKORA_PACKAGE_NODE')
    if not node:
        node=next((str(p) for p in [root/'runtime/node/node.exe',root/'vendor/locked/node.exe'] if p.is_file()),None)
    if not node:raise ValueError('Template validator unavailable')
    result=subprocess.run([node,str(root/'integrations/packages/validate-template-v2.mjs')],input=json.dumps({'manifest':m,'index':index,'closure':closure,'assembly':assembly}),text=True,encoding='utf-8',capture_output=True,timeout=15)
    check_cancel()
    if result.returncode:raise ValueError('Invalid V2 manifest: '+result.stderr.strip())


def validate(zip_path, expected, extract_to=None):
    phase("SHA256_ARCHIVE")
    if digest(zip_path) != expected:
        raise ValueError('Untrusted ZIP digest')
    with zipfile.ZipFile(zip_path) as z:
        phase("ZIP_STRUCTURE")
        infos=z.infolist()
        if len(infos)>5000 or sum(i.file_size for i in infos)>512*1024*1024:
            raise ValueError('Archive limits exceeded')
        seen=set()
        for i in infos:
            safe_name(i.filename)
            if i.filename.casefold() in seen or stat.S_ISLNK(i.external_attr >> 16):
                raise ValueError('Duplicate or symlink')
            seen.add(i.filename.casefold())
            if i.file_size>32*1024*1024 or i.file_size/max(1,i.compress_size)>300:
                raise ValueError('Entry limits exceeded')
        index_bytes=z.read('integrity.json');METRICS['zipEntryReads']+=1;METRICS['zipExpandedBytes']+=len(index_bytes)
        index=json.loads(index_bytes)
        expected_files={f['path']:f for f in index['files']}
        if set(expected_files)|{'integrity.json'} != {i.filename for i in infos}:
            raise ValueError('Unindexed or missing files')
        phase("CONTENT_HASH_AND_EXTRACT" if extract_to is not None else "CONTENT_HASH")
        headers={};manifest_bytes=None;folders=set()
        # ZipExtFile checks CRC at EOF. Hash and (only in our unpublished stage)
        # write the same stream, rather than testzip + read + extract passes.
        for n,f in expected_files.items():
            check_cancel();safe_name(n);h=hashlib.sha256();size=0;header=b'';parts=[];output=None
            if extract_to is not None:
                target=extract_to/n
                if target.parent not in folders:target.parent.mkdir(parents=True,exist_ok=True);folders.add(target.parent)
                output=target.open('xb')
            try:
                METRICS['zipEntryReads']+=1
                with z.open(n) as stream:
                    while b:=stream.read(1024*1024):
                        check_cancel();h.update(b);size+=len(b);METRICS['zipExpandedBytes']+=len(b)
                        if len(header)<24:header=(header+b)[:24]
                        if n=='manifest.json':parts.append(b)
                        if output is not None:output.write(b);METRICS['writtenBytes']+=len(b)
                if size!=f['bytes'] or h.hexdigest()!=f['sha256']:raise ValueError('File integrity failure: '+n)
                if output is not None:METRICS['extractedFiles']+=1
                headers[n]=header
                if n=='manifest.json':manifest_bytes=b''.join(parts)
            finally:
                if output is not None:output.close()
        if extract_to is not None:
            data=index_bytes;(extract_to/'integrity.json').write_bytes(data);METRICS['writtenBytes']+=len(data);METRICS['extractedFiles']+=1
        m=json.loads(manifest_bytes)
        if m.get('schemaVersion')=='0.2.0':
            closure=z.read(safe_name(m.get('starter',{}).get('closure',''))).decode('utf-8-sig') if m.get('packageType')=='toolkit' else None
            assembly=json.loads(z.read(safe_name(m.get('assembly',{}).get('ref','')))) if m.get('packageType')=='demo' else None
            validate_template_v2(m,index,closure,assembly)
            return m,index
        asset_pack=m.get('packageType')=='asset_pack'
        schema=json.loads(pathlib.Path('docs/game-packages/'+('asset-pack-manifest.schema.json' if asset_pack else 'package-manifest.schema.json')).read_text())
        if m.get('schemaVersion') and m['schemaVersion']!='0.1.0':
            raise ValueError('Unsupported package schema')
        if not set(schema['required'])<=set(m) or set(m)-set(schema['properties']):
            raise ValueError('Manifest fields do not match existing schema')
        for key, rule in schema['properties'].items():
            value=m.get(key)
            if rule.get('type') == 'array':
                if not isinstance(value,list) or any(not isinstance(x,dict) or not isinstance(x.get('id'),str) or not x['id'] for x in value):
                    raise ValueError('Invalid manifest list: '+key)
            elif 'type' in rule:
                nullable=isinstance(rule['type'],list) and 'null' in rule['type']
                if not (value is None and nullable) and (not isinstance(value,str) or len(value)<rule.get('minLength',0)):
                    raise ValueError('Invalid manifest string: '+key)
            if 'enum' in rule and value not in rule['enum']: raise ValueError('Invalid enum: '+key)
            if 'const' in rule and value != rule['const']: raise ValueError('Invalid constant: '+key)
            if 'pattern' in rule and (not isinstance(value,str) or not re.fullmatch(rule['pattern'],value)): raise ValueError('Invalid version')
        if asset_pack:
            validate_asset_pack(m,expected_files,z,headers)
            return m,index
        for key in ['kokoraMinVersion','starter','qaProfile','editionProfile','licenses','provenance']:
            if not m.get(key): raise ValueError('Missing candidate requirement: '+key)
        if m['schemaVersion']!='0.1.0' or m['edition']!='basic' or m['releaseStatus']!='CANDIDATE' or m['godotVersion']!='4.7.2':
            raise ValueError('Unsupported candidate compatibility')
        for key in ['starter','qaProfile','editionProfile']:
            safe_name(m[key])
            if key!='starter' and m[key] not in expected_files:
                raise ValueError('Missing manifest dependency')
        if m['starter']+'/project.godot' not in expected_files:
            raise ValueError('Missing Starter')
        for key in ['assets','thumbnails','adapters','examples','licenses','provenance']:
            for entry in m[key]:
                for field in ['ref','profile']:
                    if field in entry:
                        safe_name(entry[field])
                        if entry[field] not in expected_files: raise ValueError('Missing manifest dependency')
        if len(m['dependencies'])!=1 or any(d['id']!='godot' or d.get('version')!='4.7.2' for d in m['dependencies']):
            raise ValueError('Missing supported dependency')
        return m,index

def validate_asset_pack(m,files,z,headers=None):
    # Resource-only identity; never requires or executes a game, Skill or installer.
    def resource(ref):
        safe_name(ref)
        if ref not in files: raise ValueError('Missing manifest dependency')
        return files[ref]
    def vector(v):
        return isinstance(v,list) and len(v)==2 and all(type(x) in (int,float) and math.isfinite(x) for x in v)
    for field in ['assets','thumbnails','licenses','provenance']:
        entries=m[field]
        if not entries or len({e['id'] for e in entries})!=len(entries): raise ValueError('Empty or duplicate asset manifest list')
        for e in entries: resource(e.get('ref',''))
    for e in m['assets']:
        if 'resourceRef' in e: resource(e['resourceRef'])
        clips=e.get('animationStates',[])
        if not isinstance(clips,list): raise ValueError('Invalid animation states')
        names=set()
        for c in clips:
            name=c.get('name')
            if not isinstance(name,str) or not name or name in names: raise ValueError('Invalid or duplicate animation name')
            names.add(name)
            if type(c.get('fps')) not in (int,float) or not math.isfinite(c['fps']) or not 0<c['fps']<=240 or type(c.get('loop')) is not bool: raise ValueError('Invalid animation timing')
            if not isinstance(c.get('frames'),list) or not c['frames']: raise ValueError('Missing animation frames')
            for f in c['frames']:
                if 'duration' in f and (type(f['duration']) not in (int,float) or not math.isfinite(f['duration']) or f['duration']<=0): raise ValueError('Invalid animation duration')
                record=resource(f.get('ref',''))
                if f.get('sha256',record['sha256'])!=record['sha256']: raise ValueError('Animation frame integrity mismatch')
                b=headers[f['ref']] if headers is not None else z.read(f['ref'])
                if not f['ref'].lower().endswith('.png') or len(b)<24 or b[:8]!=b'\x89PNG\r\n\x1a\n': raise ValueError('Invalid animation PNG')
                size=[int.from_bytes(b[16:20],'big'),int.from_bytes(b[20:24],'big')]
                if f.get('size',size)!=size: raise ValueError('Animation size mismatch')
                if not vector(f.get('pivot',c.get('pivot',e.get('pivot')))): raise ValueError('Missing animation pivot')

def pack(source, output):
    source=pathlib.Path(source).resolve();output=pathlib.Path(output)
    if output.exists(): raise ValueError('Preserve existing artifact')
    index=json.loads((source/'integrity.json').read_text())
    with zipfile.ZipFile(output,'x',zipfile.ZIP_DEFLATED,compresslevel=7) as z:
        for n in [f['path'] for f in index['files']]+['integrity.json']:
            safe_name(n);p=source/n
            if p.is_symlink() or not p.resolve().is_relative_to(source): raise ValueError('Source escape')
            z.write(p,n)
    h=digest(output);m,i=validate(output,h)
    return {'zip':str(output.resolve()),'sha256':h,'files':len(i['files'])+1,'compressedBytes':output.stat().st_size,'uncompressedBytes':sum(f['bytes'] for f in i['files'])+(source/'integrity.json').stat().st_size}

def install(archive, expected, destination, staging_parent=None):
    dest=pathlib.Path(destination).absolute()
    if dest.exists() or dest.parent.resolve()!=dest.parent:raise ValueError('Existing target or symlink parent')
    parent=dest.parent;owner_file=None
    if staging_parent is not None:
        requested=pathlib.Path(staging_parent).absolute()
        if requested.resolve()!=requested or not requested.is_dir():raise ValueError('Unsafe staging parent')
        # A cross-volume workspace configuration keeps the prior same-volume
        # destination staging path. It never degrades atomic rename into copy.
        if requested.stat().st_dev==dest.parent.stat().st_dev:parent=requested
        owner_file=requested/'.kokora-stage-process.json'
        with owner_file.open('x') as stream:json.dump({'pid':os.getpid()},stream)
    stage=pathlib.Path(tempfile.mkdtemp(prefix='basic-install-',dir=parent))
    try:
        m,index=validate(archive,expected,stage)
        verify_installed(stage)
        check_cancel();phase('PUBLISH')
        stage.rename(dest)
        phase('PUBLISHED')
    finally:
        if stage.exists() and stage.parent.resolve()==parent.resolve():shutil.rmtree(stage)
        if owner_file is not None and owner_file.exists():owner_file.unlink()
    return {'installed':str(dest),'packageId':m['packageId'],'version':m['packageVersion'],'files':len(index['files'])+1,'hooksExecuted':0}

def verify_installed(installed):
    phase("INSTALLED_HASH")
    installed=pathlib.Path(installed).resolve()
    index=json.loads((installed/'integrity.json').read_text())
    needed={};dirs=set()
    for f in index['files']:
        n=safe_name(f['path'])
        if n in needed:raise ValueError('Duplicate indexed file')
        needed[n]=f
        parts=n.split('/')
        for i in range(1,len(parts)):dirs.add('/'.join(parts[:i]))
    seen=set()
    def walk(folder,prefix=''):
        check_cancel();METRICS['directoryScans']+=1
        with os.scandir(folder) as entries:
            for entry in entries:
                rel=prefix+entry.name
                if rel not in needed and rel not in dirs:continue
                info=entry.stat(follow_symlinks=False)
                if entry.is_symlink() or getattr(info,'st_file_attributes',0)&0x400:raise ValueError('Unsafe installed symlink or reparse path')
                if rel in dirs:
                    if not stat.S_ISDIR(info.st_mode):raise ValueError('Installed package integrity failure')
                    walk(pathlib.Path(entry.path),rel+'/')
                elif not stat.S_ISREG(info.st_mode) or info.st_size!=needed[rel]['bytes'] or digest(entry.path)!=needed[rel]['sha256']:
                    raise ValueError('Installed package integrity failure')
                else:seen.add(rel)
    walk(installed)
    if seen!=set(needed):raise ValueError('Installed package integrity failure')
    manifest=json.loads((installed/'manifest.json').read_text())
    if manifest.get('schemaVersion')=='0.2.0':
        closure=(installed/safe_name(manifest.get('starter',{}).get('closure',''))).read_text(encoding='utf-8-sig') if manifest.get('packageType')=='toolkit' else None
        assembly=json.loads((installed/safe_name(manifest.get('assembly',{}).get('ref',''))).read_text(encoding='utf-8-sig')) if manifest.get('packageType')=='demo' else None
        validate_template_v2(manifest,index,closure,assembly)
    return manifest,index

def repair_missing(archive, expected, destination):
    m,index=validate(archive,expected)
    dest=pathlib.Path(destination).absolute()
    if not dest.is_dir() or dest.resolve()!=dest: raise ValueError('Unsafe repair destination')
    missing=[]
    # Inspect every existing indexed file before adding anything. Never overwrite local changes.
    for entry in index['files']:
        safe_name(entry['path']);p=dest/entry['path']
        if p.is_symlink() or not p.resolve().is_relative_to(dest): raise ValueError('Unsafe repair path')
        if p.exists():
            if not p.is_file() or p.stat().st_size!=entry['bytes'] or digest(p)!=entry['sha256']:
                raise ValueError('Existing resource differs; manual reconciliation required')
        else: missing.append(entry)
    if (dest/'integrity.json').read_bytes()!=zipfile.ZipFile(archive).read('integrity.json'):
        raise ValueError('Existing resource differs; manual reconciliation required')
    phase('REPAIR_MISSING')
    with zipfile.ZipFile(archive) as z:
        for entry in missing:
            target=dest/entry['path'];target.parent.mkdir(parents=True,exist_ok=True)
            if target.parent.resolve()!=target.parent: raise ValueError('Unsafe repair parent')
            fd,name=tempfile.mkstemp(prefix='.kokora-repair-',suffix='.tmp',dir=target.parent)
            temp=pathlib.Path(name)
            try:
                with os.fdopen(fd,'wb') as stream: stream.write(z.read(entry['path']))
                if digest(temp)!=entry['sha256']: raise ValueError('Installed package integrity failure')
                if target.exists(): raise ValueError('Existing resource differs; manual reconciliation required')
                # On Windows rename refuses an existing destination; concurrent edits stay protected.
                temp.rename(target)
            finally:
                if temp.exists(): temp.unlink()
    verify_installed(dest)
    return {'repairedMissing':len(missing),'packageId':m['packageId'],'version':m['packageVersion']}

def create(installed, destination):
    installed=pathlib.Path(installed).resolve(); dest=pathlib.Path(destination).absolute()
    if dest.exists() or dest.parent.resolve()!=dest.parent:
        raise ValueError('Requires a new target under a real parent')
    manifest,index=verify_installed(installed)
    if manifest.get('packageType') in ('asset_pack','demo','vfx_recipes'): raise ValueError('Only a toolkit has a direct Starter; Demo requires the Hub dependency assembler')
    dest.mkdir();folders=set()
    for f in index['files']:
        check_cancel()
        starter=manifest['starter'];starter=starter['root'] if isinstance(starter,dict) else starter
        prefix='' if starter=='.' else starter+'/'
        if not f['path'].startswith(prefix):continue
        relative=f['path'][len(prefix):];safe_name(relative)
        output=dest/relative
        if output.parent not in folders:output.parent.mkdir(parents=True,exist_ok=True);folders.add(output.parent)
        with (installed/f['path']).open('rb') as source,output.open('xb') as target:
            while b:=source.read(1024*1024):check_cancel();target.write(b);METRICS['writtenBytes']+=len(b)
        METRICS['copiedFiles']+=1
    return {'projectRoot':str(dest),'source':'installed package starter','modelCalls':0,'registration':'use existing Workbench project bindings'}

if __name__=='__main__':
    action,*args=sys.argv[1:]
    result=(pack(*args) if action=='pack' else install(*args) if action=='install' else create(*args) if action=='create' else repair_missing(*args) if action=='repair-missing' else verify_installed(*args)[0] if action=='verify' else validate(*args)[0])
    phase('COMPLETE')
    print(json.dumps(result,ensure_ascii=False))
