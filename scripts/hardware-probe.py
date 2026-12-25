#!/usr/bin/env python3
# NEXORA 3D STUDIO v17k.4 — hardware probe for local AI 3D generation. Free, offline, changes nothing on the computer.
#   python scripts/hardware-probe.py            prints a readable report
#   python scripts/hardware-probe.py --json     prints JSON (also saved as hardware-report.json next to this script)
# Works on Windows, Linux and macOS with plain Python 3.8+. Uses psutil, nvidia-smi and torch only if they are already
# installed; nothing is downloaded. Every value it cannot measure is reported as null ("unknown"), never guessed.
import json, os, platform, re, shutil, subprocess, sys

def run(cmd, timeout=20):
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, shell=isinstance(cmd, str))
        return r.stdout.strip() if r.returncode == 0 else None
    except Exception:
        return None

def gb(n): return None if n is None else round(n / 1024 ** 3, 1)

def cpu_info():
    name = None
    if sys.platform == 'win32':
        name = run(['powershell', '-NoProfile', '-Command', '(Get-CimInstance Win32_Processor | Select-Object -First 1).Name'])
    elif sys.platform == 'darwin':
        name = run(['sysctl', '-n', 'machdep.cpu.brand_string'])
    else:
        try:
            for line in open('/proc/cpuinfo'):
                if line.lower().startswith('model name'): name = line.split(':', 1)[1].strip(); break
        except Exception: pass
    phys = logical = None
    try:
        import psutil; phys, logical = psutil.cpu_count(logical=False), psutil.cpu_count(logical=True)
    except Exception: logical = os.cpu_count()
    return {'model': name or platform.processor() or None, 'physicalCores': phys, 'logicalCores': logical, 'arch': platform.machine()}

def ram_info():
    try:
        import psutil; v = psutil.virtual_memory(); return {'totalGB': gb(v.total), 'availableGB': gb(v.available)}
    except Exception: pass
    if sys.platform.startswith('linux'):
        try:
            m = {l.split(':')[0]: int(l.split()[1]) * 1024 for l in open('/proc/meminfo')}
            return {'totalGB': gb(m.get('MemTotal')), 'availableGB': gb(m.get('MemAvailable'))}
        except Exception: pass
    if sys.platform == 'win32':
        out = run(['powershell', '-NoProfile', '-Command', '$o=Get-CimInstance Win32_OperatingSystem; "$($o.TotalVisibleMemorySize) $($o.FreePhysicalMemory)"'])
        if out:
            t, f = (int(x) * 1024 for x in out.split()); return {'totalGB': gb(t), 'availableGB': gb(f)}
    return {'totalGB': None, 'availableGB': None}

def disk_info(path='.'):
    try:
        u = shutil.disk_usage(os.path.abspath(path)); return {'freeGB': gb(u.free), 'totalGB': gb(u.total), 'path': os.path.abspath(path)}
    except Exception: return {'freeGB': None, 'totalGB': None, 'path': os.path.abspath(path)}

def gpus():
    found = []
    # NVIDIA: nvidia-smi gives real dedicated VRAM and the driver's CUDA version
    smi = shutil.which('nvidia-smi') or (r'C:\Windows\System32\nvidia-smi.exe' if sys.platform == 'win32' and os.path.exists(r'C:\Windows\System32\nvidia-smi.exe') else None)
    cuda_driver = None
    if smi:
        out = run([smi, '--query-gpu=name,memory.total,memory.free,driver_version', '--format=csv,noheader,nounits'])
        head = run([smi]) or ''
        m = re.search(r'CUDA Version:\s*([\d.]+)', head); cuda_driver = m.group(1) if m else None
        for line in (out or '').splitlines():
            p = [x.strip() for x in line.split(',')]
            if len(p) >= 4:
                found.append({'name': p[0], 'vendor': 'NVIDIA', 'dedicatedVRAMGB': round(int(p[1]) / 1024, 1), 'freeVRAMGB': round(int(p[2]) / 1024, 1),
                              'driver': p[3], 'cudaDriverVersion': cuda_driver, 'source': 'nvidia-smi'})
    # Every GPU the system lists (Intel/AMD too). On Windows, AdapterRAM is capped at 4 GB and is unreliable, so
    # dedicated VRAM for non-NVIDIA cards comes from the registry value qwMemorySize where it exists.
    if sys.platform == 'win32':
        ps = r'''$r=@(); Get-CimInstance Win32_VideoController | ForEach-Object { $r += [pscustomobject]@{name=$_.Name; ram=$_.AdapterRAM; drv=$_.DriverVersion} };
$q=@(); Get-ItemProperty 'HKLM:\SYSTEM\ControlSet001\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}\0*' -ErrorAction SilentlyContinue | ForEach-Object { if ($_.'HardwareInformation.qwMemorySize') { $q += [pscustomobject]@{name=$_.DriverDesc; mem=[uint64]$_.'HardwareInformation.qwMemorySize'} } };
[pscustomobject]@{controllers=$r; registry=$q} | ConvertTo-Json -Depth 4 -Compress'''
        out = run(['powershell', '-NoProfile', '-Command', ps], timeout=30)
        try:
            d = json.loads(out) if out else {}
            ctrl = d.get('controllers') or []; ctrl = ctrl if isinstance(ctrl, list) else [ctrl]
            reg = d.get('registry') or []; reg = reg if isinstance(reg, list) else [reg]
            for c in ctrl:
                if any(g['name'] == c.get('name') for g in found): continue
                mem = next((r['mem'] for r in reg if r.get('name') == c.get('name')), None)
                vendor = 'NVIDIA' if 'nvidia' in (c.get('name') or '').lower() else 'AMD' if re.search(r'amd|radeon', c.get('name') or '', re.I) else 'Intel' if 'intel' in (c.get('name') or '').lower() else None
                integrated = vendor == 'Intel' or bool(re.search(r'\b(Vega \d|Radeon\(TM\) Graphics|UHD|Iris)\b', c.get('name') or ''))
                found.append({'name': c.get('name'), 'vendor': vendor, 'dedicatedVRAMGB': None if integrated or not mem else gb(mem),
                              'integrated': integrated, 'driver': c.get('drv'), 'source': 'Windows (registry/CIM)'})
        except Exception: pass
    elif sys.platform.startswith('linux') and shutil.which('lspci'):
        for line in (run(['lspci']) or '').splitlines():
            if re.search(r'VGA|3D controller|Display', line) and not any(g['vendor'] == 'NVIDIA' and 'NVIDIA' in line for g in found):
                found.append({'name': line.split(': ', 1)[-1], 'vendor': None, 'dedicatedVRAMGB': None, 'source': 'lspci'})
    elif sys.platform == 'darwin':
        out = run(['system_profiler', 'SPDisplaysDataType'])
        for m in re.finditer(r'Chipset Model:\s*(.+)', out or ''):
            found.append({'name': m.group(1).strip(), 'vendor': 'Apple' if 'Apple' in m.group(1) else None, 'dedicatedVRAMGB': None,
                          'note': 'Apple silicon shares system memory; CUDA models do not run here', 'source': 'system_profiler'})
    # Windows shared GPU memory is about half of system RAM; reported separately so it is never mistaken for VRAM
    return found, cuda_driver

def torch_info():
    try:
        import torch
        ok = torch.cuda.is_available()
        return {'installed': True, 'version': torch.__version__, 'cudaAvailable': ok, 'cudaBuild': torch.version.cuda,
                'device': torch.cuda.get_device_name(0) if ok else None}
    except Exception:
        return {'installed': False}

# What each free model needs, from each project's own published requirements (GPU memory, not system RAM).
MODELS = [
    {'id': 'templates', 'name': 'NEXORA deterministic templates', 'needsVRAMGB': 0, 'needsCUDA': False, 'licence': 'NEXORA (own code)', 'what': 'the 5 validated products and the template library; always available'},
    {'id': 'triposr', 'name': 'TripoSR (image to 3D)', 'needsVRAMGB': 6, 'needsCUDA': True, 'licence': 'MIT', 'what': 'one picture to a rough 3D shape; about 6 GB GPU memory per its README'},
    {'id': 'hunyuan3d-21-shape', 'name': 'Hunyuan3D-2.1 shape only', 'needsVRAMGB': 10, 'needsCUDA': True, 'licence': 'Tencent Hunyuan community licence (check territory and use terms before selling)', 'what': 'picture to detailed shape; about 10 GB GPU memory'},
    {'id': 'trellis', 'name': 'Microsoft TRELLIS', 'needsVRAMGB': 16, 'needsCUDA': True, 'licence': 'MIT per repo, but its project page says research use only: unclear for selling', 'what': 'text or picture to 3D; at least 16 GB GPU memory, tested on Linux'},
    {'id': 'hunyuan3d-21-full', 'name': 'Hunyuan3D-2.1 shape + texture', 'needsVRAMGB': 29, 'needsCUDA': True, 'licence': 'Tencent Hunyuan community licence', 'what': 'shape plus PBR textures; about 29 GB GPU memory'},
]

def verdicts(report):
    best = max((g.get('dedicatedVRAMGB') or 0 for g in report['gpus'] if g.get('vendor') == 'NVIDIA'), default=0)
    cuda = bool(report['cudaDriverVersion']) or report['torch'].get('cudaAvailable')
    ram = report['ram']['totalGB'] or 0; disk = report['disk']['freeGB']
    out = []
    for m in MODELS:
        if m['needsVRAMGB'] == 0: v, why = 'YES', 'no GPU needed'
        elif not cuda: v, why = 'NO', 'needs an NVIDIA GPU with CUDA; none found'
        elif best >= m['needsVRAMGB'] + 1: v, why = 'LIKELY', f'{best} GB VRAM >= {m["needsVRAMGB"]} GB needed (still to be proven by a real test run)'
        elif best >= m['needsVRAMGB']: v, why = 'TIGHT', f'{best} GB VRAM, {m["needsVRAMGB"]} GB needed: may run out of memory'
        else: v, why = 'NO', f'{best} GB VRAM < {m["needsVRAMGB"]} GB needed'
        if v in ('LIKELY', 'TIGHT') and ram < 16: why += f'; only {ram} GB system RAM, loading weights may swap'
        if v in ('LIKELY', 'TIGHT') and disk is not None and disk < 20: why += f'; only {disk} GB free disk'
        out.append({**{k: m[k] for k in ('id', 'name', 'licence', 'what', 'needsVRAMGB')}, 'verdict': v, 'why': why})
    return out

def probe():
    g, cuda = gpus()
    rep = {'tool': 'NEXORA hardware probe v17k.4', 'os': f'{platform.system()} {platform.release()} ({platform.version()})', 'python': platform.python_version(),
           'cpu': cpu_info(), 'ram': ram_info(), 'disk': disk_info(), 'gpus': g, 'cudaDriverVersion': cuda, 'torch': torch_info()}
    if sys.platform == 'win32' and rep['ram']['totalGB']:
        rep['sharedGPUMemoryGB'] = round(rep['ram']['totalGB'] / 2, 1)
        rep['sharedGPUMemoryNote'] = 'Windows lets the GPU borrow up to half of system RAM. This is NOT dedicated VRAM and AI 3D models cannot rely on it.'
    rep['models'] = verdicts(rep)
    rep['recommendation'] = recommend(rep)
    return rep

def recommend(rep):
    ok = [m for m in rep['models'] if m['verdict'] in ('LIKELY', 'TIGHT') and m['id'] != 'templates']
    if not ok:
        return ('No local AI 3D model fits this computer. Use NEXORA templates here; for AI, run a model on a stronger PC '
                '(for example the office PC) and connect to it from NEXORA over a private, password-protected link.')
    top = max(ok, key=lambda m: m['needsVRAMGB'])
    return f'Best local model to try first: {top["name"]} ({top["verdict"]}). Start with TripoSR if it is listed: it is the smallest and MIT licensed.'

def readable(r):
    L = [f"NEXORA hardware probe — {r['os']}", f"CPU: {r['cpu']['model']} ({r['cpu']['physicalCores']} cores / {r['cpu']['logicalCores']} threads)",
         f"RAM: {r['ram']['totalGB']} GB total, {r['ram']['availableGB']} GB free now", f"Disk free here: {r['disk']['freeGB']} GB"]
    if not r['gpus']: L.append('GPU: none found')
    for g in r['gpus']:
        L.append(f"GPU: {g['name']} — dedicated VRAM: {g.get('dedicatedVRAMGB') if g.get('dedicatedVRAMGB') is not None else 'unknown / none (integrated)'} GB")
    if r.get('sharedGPUMemoryGB'): L.append(f"Shared GPU memory (not VRAM): up to {r['sharedGPUMemoryGB']} GB")
    L.append(f"CUDA (driver): {r['cudaDriverVersion'] or 'not found'};  PyTorch: {r['torch'].get('version', 'not installed')}{' with CUDA' if r['torch'].get('cudaAvailable') else ''}")
    L.append('Free AI 3D models on this computer:')
    for m in r['models']: L.append(f"  {m['verdict']:7} {m['name']}: {m['why']}")
    L.append('Advice: ' + r['recommendation'])
    return '\n'.join(L)

if __name__ == '__main__':
    r = probe()
    try: json.dump(r, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'hardware-report.json'), 'w'), indent=2)
    except Exception: pass
    print(json.dumps(r, indent=2) if '--json' in sys.argv else readable(r))
