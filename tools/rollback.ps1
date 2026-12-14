$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$backupRoot = Join-Path $ProjectRoot ".patch_backups"

Write-Host "=========================================" -ForegroundColor Yellow
Write-Host "  MyPaint 直前の状態へロールバック" -ForegroundColor Yellow
Write-Host "=========================================" -ForegroundColor Yellow

if (-not (Test-Path -LiteralPath $backupRoot)) {
    Write-Host "バックアップが見つかりません。" -ForegroundColor Red
    exit 1
}

$latest = Get-ChildItem -LiteralPath $backupRoot -Directory | Sort-Object Name -Descending | Select-Object -First 1
if (-not $latest) {
    Write-Host "復元できるバックアップがありません。" -ForegroundColor Red
    exit 1
}

$metaPath = Join-Path $latest.FullName "meta.json"
if (-not (Test-Path -LiteralPath $metaPath)) {
    Write-Host "meta.json が見つかりません: $($latest.FullName)" -ForegroundColor Red
    exit 1
}

$meta = [System.IO.File]::ReadAllText($metaPath, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
Write-Host "復元対象のバックアップ: $($meta.timestamp)" -ForegroundColor White
Write-Host "取り消すパッチ内容    : $($meta.description)" -ForegroundColor White
Write-Host ""

$ans = Read-Host "このパッチを適用する直前の状態に戻しますか？ (Y/N)"
if ($ans -notmatch "^[Yy]$") {
    Write-Host "キャンセルしました。" -ForegroundColor Gray
    exit 0
}

$filesDir = Join-Path $latest.FullName "files"

# バックアップしたファイルを復元
foreach ($rel in @($meta.backedUpFiles)) {
    if ([string]::IsNullOrWhiteSpace($rel)) { continue }
    $src = Join-Path $filesDir $rel
    $dest = Join-Path $ProjectRoot $rel
    if (Test-Path -LiteralPath $src) {
        $destParent = Split-Path -Parent $dest
        if (-not (Test-Path -LiteralPath $destParent)) {
            New-Item -ItemType Directory -Path $destParent -Force | Out-Null
        }
        Copy-Item -LiteralPath $src -Destination $dest -Force
        Write-Host "  復元: $rel" -ForegroundColor Cyan
    }
}

# パッチで新規作成されたファイルを削除
foreach ($rel in @($meta.createdFiles)) {
    if ([string]::IsNullOrWhiteSpace($rel)) { continue }
    $target = Join-Path $ProjectRoot $rel
    if (Test-Path -LiteralPath $target) {
        Remove-Item -LiteralPath $target -Force
        Write-Host "  新規作成を取り消し(削除): $rel" -ForegroundColor DarkYellow
    }
}

# 使い終わったバックアップを削除（これでさらに1つ前へ連続ロールバックも可能）
Remove-Item -LiteralPath $latest.FullName -Recurse -Force

Write-Host ""
Write-Host "ロールバックが完了しました！" -ForegroundColor Green
