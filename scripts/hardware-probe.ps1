# NEXORA 3D STUDIO v17k.4 - hardware probe for Windows (no Python needed). Free, offline, changes nothing.
# Easiest: double-click scripts\hardware-probe.bat. Or in PowerShell:  powershell -ExecutionPolicy Bypass -File scripts\hardware-probe.ps1
# Writes hardware-report.json next to this file and shows a short report. Anything it cannot measure is "unknown".
$ErrorActionPreference = 'SilentlyContinue'
function GB($b) { if ($b) { [math]::Round($b / 1GB, 1) } else { $null } }

$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$os = Get-CimInstance Win32_OperatingSystem
$ramTotal = GB ($os.TotalVisibleMemorySize * 1KB); $ramFree = GB ($os.FreePhysicalMemory * 1KB)
$drive = (Get-Item $PSScriptRoot).PSDrive.Name; $disk = Get-PSDrive $drive
$gpus = @()

# NVIDIA: real dedicated VRAM and CUDA version from nvidia-smi (installed with the NVIDIA driver)
$smi = (Get-Command nvidia-smi -ErrorAction SilentlyContinue).Source
if (-not $smi -and (Test-Path "$env:SystemRoot\System32\nvidia-smi.exe")) { $smi = "$env:SystemRoot\System32\nvidia-smi.exe" }
$cuda = $null
if ($smi) {
  $head = & $smi 2>$null | Out-String
  if ($head -match 'CUDA Version:\s*([\d.]+)') { $cuda = $Matches[1] }
  foreach ($l in (& $smi --query-gpu=name,memory.total,memory.free,driver_version --format=csv,noheader,nounits 2>$null)) {
    $p = $l -split ',\s*'
    if ($p.Count -ge 4) { $gpus += [pscustomobject]@{ name = $p[0]; vendor = 'NVIDIA'; dedicatedVRAMGB = [math]::Round([double]$p[1] / 1024, 1); freeVRAMGB = [math]::Round([double]$p[2] / 1024, 1); driver = $p[3]; source = 'nvidia-smi' } }
  }
}
# Other GPUs (Intel/AMD). AdapterRAM stops at 4 GB, so the registry value is used for real dedicated memory.
$reg = Get-ItemProperty 'HKLM:\SYSTEM\ControlSet001\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}\0*'
foreach ($c in Get-CimInstance Win32_VideoController) {
  if ($gpus.name -contains $c.Name) { continue }
  $mem = ($reg | Where-Object { $_.DriverDesc -eq $c.Name } | Select-Object -First 1).'HardwareInformation.qwMemorySize'
  $vendor = if ($c.Name -match 'NVIDIA') { 'NVIDIA' } elseif ($c.Name -match 'AMD|Radeon') { 'AMD' } elseif ($c.Name -match 'Intel') { 'Intel' } else { $null }
  $integrated = ($vendor -eq 'Intel') -or ($c.Name -match 'Radeon\(TM\) Graphics|Vega \d|UHD|Iris')
  $gpus += [pscustomobject]@{ name = $c.Name; vendor = $vendor; dedicatedVRAMGB = $(if ($integrated -or -not $mem) { $null } else { GB ([uint64]$mem) }); integrated = $integrated; driver = $c.DriverVersion; source = 'Windows' }
}

$best = ($gpus | Where-Object { $_.vendor -eq 'NVIDIA' } | Measure-Object dedicatedVRAMGB -Maximum).Maximum; if (-not $best) { $best = 0 }
$models = @(
  @{ id = 'templates'; name = 'NEXORA deterministic templates'; need = 0; licence = 'NEXORA' },
  @{ id = 'triposr'; name = 'TripoSR (image to 3D)'; need = 6; licence = 'MIT' },
  @{ id = 'hunyuan3d-21-shape'; name = 'Hunyuan3D-2.1 shape only'; need = 10; licence = 'Tencent Hunyuan community licence' },
  @{ id = 'trellis'; name = 'Microsoft TRELLIS'; need = 16; licence = 'MIT (code)' },
  @{ id = 'hunyuan3d-21-full'; name = 'Hunyuan3D-2.1 shape + texture'; need = 29; licence = 'Tencent Hunyuan community licence' }
)
$verdicts = foreach ($m in $models) {
  if ($m.need -eq 0) { $v = 'YES'; $why = 'no GPU needed' }
  elseif (-not $cuda) { $v = 'NO'; $why = 'needs an NVIDIA GPU with CUDA; none found' }
  elseif ($best -ge $m.need + 1) { $v = 'LIKELY'; $why = "$best GB VRAM >= $($m.need) GB needed (prove with a real test run)" }
  elseif ($best -ge $m.need) { $v = 'TIGHT'; $why = "$best GB VRAM, $($m.need) GB needed: may run out of memory" }
  else { $v = 'NO'; $why = "$best GB VRAM < $($m.need) GB needed" }
  if (($v -eq 'LIKELY' -or $v -eq 'TIGHT') -and $ramTotal -lt 16) { $why += "; only $ramTotal GB system RAM" }
  [pscustomobject]@{ id = $m.id; name = $m.name; needsVRAMGB = $m.need; licence = $m.licence; verdict = $v; why = $why }
}
$report = [pscustomobject]@{
  tool = 'NEXORA hardware probe v17k.4 (PowerShell)'; os = "$($os.Caption) $($os.Version)"
  cpu = [pscustomobject]@{ model = $cpu.Name.Trim(); physicalCores = $cpu.NumberOfCores; logicalCores = $cpu.NumberOfLogicalProcessors }
  ram = [pscustomobject]@{ totalGB = $ramTotal; availableGB = $ramFree }
  disk = [pscustomobject]@{ freeGB = GB $disk.Free; drive = $drive }
  gpus = $gpus; cudaDriverVersion = $cuda
  sharedGPUMemoryGB = [math]::Round($ramTotal / 2, 1); sharedGPUMemoryNote = 'Windows lets the GPU borrow up to half of system RAM. This is NOT dedicated VRAM.'
  models = $verdicts
}
$out = Join-Path $PSScriptRoot 'hardware-report.json'
$report | ConvertTo-Json -Depth 5 | Set-Content -Encoding UTF8 $out

Write-Host "NEXORA hardware probe - $($report.os)"
Write-Host "CPU: $($report.cpu.model) ($($report.cpu.physicalCores) cores / $($report.cpu.logicalCores) threads)"
Write-Host "RAM: $ramTotal GB total, $ramFree GB free now   Disk $drive`: $($report.disk.freeGB) GB free"
if (-not $gpus) { Write-Host 'GPU: none found' }
foreach ($g in $gpus) { Write-Host ("GPU: {0} - dedicated VRAM: {1}" -f $g.name, $(if ($null -ne $g.dedicatedVRAMGB) { "$($g.dedicatedVRAMGB) GB" } else { 'none (integrated) or unknown' })) }
Write-Host "Shared GPU memory (not VRAM): up to $($report.sharedGPUMemoryGB) GB"
Write-Host "CUDA (driver): $(if ($cuda) { $cuda } else { 'not found' })"
Write-Host 'Free AI 3D models on this computer:'
foreach ($m in $verdicts) { Write-Host ("  {0,-7} {1}: {2}" -f $m.verdict, $m.name, $m.why) }
Write-Host "Saved: $out  (send this file to Claude)"
