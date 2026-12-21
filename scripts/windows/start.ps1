# 오케스트라 켜기 (윈도우). start-windows.bat 을 두 번 누르면 실행돼요.
$ErrorActionPreference = 'Continue'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Set-Location -LiteralPath $root

function Stop-With([string]$message) { Write-Host ''; Write-Host $message -ForegroundColor Yellow; exit 1 }
function Test-Docker { docker info *> $null; return ($LASTEXITCODE -eq 0) }
function New-Secret {
  $bytes = New-Object byte[] 32
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $rng.GetBytes($bytes); $rng.Dispose()
  return (($bytes | ForEach-Object { $_.ToString('x2') }) -join '')
}

Write-Host '오케스트라를 켜는 중이에요.' -ForegroundColor Cyan
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  Start-Process 'https://www.docker.com/products/docker-desktop/'
  Stop-With 'Docker Desktop이 필요해요. 열린 페이지에서 설치하고 한 번 켠 다음, 이 파일을 다시 눌러 주세요.'
}
if (-not (Test-Docker)) {
  $desktop = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
  if (Test-Path -LiteralPath $desktop) { Write-Host 'Docker를 켜고 있어요. 1~2분 걸릴 수 있어요.'; Start-Process -FilePath $desktop }
  for ($i = 0; $i -lt 60 -and -not (Test-Docker); $i++) { Start-Sleep -Seconds 3 }
  if (-not (Test-Docker)) { Stop-With 'Docker가 아직 켜지지 않았어요. Docker Desktop을 연 뒤 다시 눌러 주세요.' }
}

# 처음 한 번만: 비밀 설정 파일을 만든다 (이미 있으면 절대 바꾸지 않는다)
$envFile = Join-Path $root '.env.local'
if (-not (Test-Path -LiteralPath $envFile)) {
  if (docker volume ls -q --filter 'name=orchestra-local-db') {
    Stop-With '예전에 쓰던 데이터가 있는데 .env.local 파일이 없어요. 예전 폴더의 .env.local 을 이 폴더로 복사한 뒤 다시 눌러 주세요. (새로 만들면 예전 데이터를 열 수 없어요)'
  }
  $lines = "POSTGRES_PASSWORD=$(New-Secret)", "APP_DB_PASSWORD=$(New-Secret)", "APP_SECRET=$(New-Secret)"
  [System.IO.File]::WriteAllText($envFile, ($lines -join "`n") + "`n", (New-Object System.Text.UTF8Encoding($false)))
  Write-Host '비밀 설정 파일(.env.local)을 만들었어요. 지우거나 남에게 보내지 마세요.'
}

Write-Host '앱을 준비하고 있어요. 처음에는 5~10분 걸려요.'
docker compose -f docker-compose.local.yml --env-file .env.local up -d --build
if ($LASTEXITCODE -ne 0) { Stop-With '켜지 못했어요. 위의 빨간 글을 찍어서 보내 주시면 도와드릴게요.' }
for ($i = 0; $i -lt 60; $i++) {
  try { if ((Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 'http://localhost:3000/api/health').StatusCode -eq 200) {
    Start-Process 'http://localhost:3000'
    Write-Host '다 됐어요! 브라우저에서 http://localhost:3000 이 열려요.' -ForegroundColor Green
    Write-Host '끌 때는 stop-windows.bat 을 눌러 주세요. 데이터는 그대로 남아요.'
    exit 0
  } } catch {}
  Start-Sleep -Seconds 2
}
Stop-With '앱이 아직 준비되지 않았어요. 1분 뒤 브라우저에서 http://localhost:3000 을 열어 보세요.'
