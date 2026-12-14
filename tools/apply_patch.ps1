param(
    [string]$PatchPath = ""
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path

Write-Host "=========================================" -ForegroundColor Cyan
Write-Host "  MyPaint 差分パッチ適用ツール" -ForegroundColor Cyan
Write-Host "=========================================" -ForegroundColor Cyan
Write-Host "プロジェクト: $ProjectRoot"
Write-Host ""

# パッチファイルが指定されていなければファイル選択ダイアログを開く
if ([string]::IsNullOrWhiteSpace($PatchPath)) {
    Add-Type -AssemblyName System.Windows.Forms
    $dialog = New-Object System.Windows.Forms.OpenFileDialog
    $dialog.Title = "適用するパッチファイル (.json) を選択してください"
    $dialog.Filter = "JSONパッチ (*.json)|*.json|すべてのファイル (*.*)|*.*"
    $dialog.InitialDirectory = $ProjectRoot
    if ($dialog.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) {
        Write-Host "キャンセルされました。" -ForegroundColor Yellow
        exit 0
    }
    $PatchPath = $dialog.FileName
}

if (-not (Test-Path -LiteralPath $PatchPath)) {
    Write-Host "[エラー] パッチファイルが見つかりません: $PatchPath" -ForegroundColor Red
    exit 1
}

function Normalize-Newlines([string]$text) {
    if ($null -eq $text) { return "" }
    return $text.Replace("`r`n", "`n").Replace("`r", "`n")
}

function Count-Substring([string]$text, [string]$needle) {
    if ([string]::IsNullOrEmpty($needle)) { return 0 }
    $count = 0
    $idx = 0
    while (($pos = $text.IndexOf($needle, $idx, [System.StringComparison]::Ordinal)) -ge 0) {
        $count++
        $idx = $pos + $needle.Length
    }
    return $count
}

function Resolve-SafeTargetPath([string]$relPath) {
    if ([string]::IsNullOrWhiteSpace($relPath)) {
        throw "ファイルパスが空です。"
    }
    $cleanRel = $relPath.Replace("/", "\").TrimStart("\")
    $full = [System.IO.Path]::GetFullPath((Join-Path $ProjectRoot $cleanRel))
    $rootNorm = $ProjectRoot.TrimEnd("\") + "\"
    if (-not $full.StartsWith($rootNorm, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "プロジェクトフォルダ外のパスは操作できません: $relPath"
    }
    return @{ Relative = $cleanRel; Full = $full }
}

# JSON読み込み
try {
    $rawJson = [System.IO.File]::ReadAllText($PatchPath, [System.Text.Encoding]::UTF8)
    $patch = $rawJson | ConvertFrom-Json
} catch {
    Write-Host "[エラー] JSONの読み込みに失敗しました: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

$description = if ($patch.description) { [string]$patch.description } else { "Apply patch" }
$operations = @($patch.operations)

if ($operations.Count -eq 0) {
    Write-Host "[エラー] operations が空です。" -ForegroundColor Red
    exit 1
}

Write-Host "パッチ内容: $description" -ForegroundColor White
Write-Host "操作件数  : $($operations.Count) 件" -ForegroundColor White
Write-Host ""
Write-Host "[1/3] 事前チェック（ドライラン）を実行中..." -ForegroundColor Yellow

# 仮想ファイル状態で全件検証（1つでも失敗したら実ファイルは一切触らない）
$virtualFiles = @{}      # RelativePath -> string (null means deleted)
$touchedFiles = New-Object System.Collections.Generic.List[string]
$originalExisted = @{}   # RelativePath -> bool

function Track-File([string]$rel, [string]$full) {
    if (-not $touchedFiles.Contains($rel)) {
        $touchedFiles.Add($rel)
    }
    if (-not $originalExisted.ContainsKey($rel)) {
        $exists = Test-Path -LiteralPath $full
        $originalExisted[$rel] = $exists
        if ($exists) {
            $virtualFiles[$rel] = Normalize-Newlines ([System.IO.File]::ReadAllText($full, [System.Text.Encoding]::UTF8))
        } else {
            $virtualFiles[$rel] = $null
        }
    }
}

$errors = New-Object System.Collections.Generic.List[string]
$stepNo = 0

foreach ($op in $operations) {
    $stepNo++
    try {
        $target = Resolve-SafeTargetPath ([string]$op.file)
        $rel = $target.Relative
        $full = $target.Full
        $action = ([string]$op.action).ToLower()
        Track-File $rel $full

        switch ($action) {
            "replace" {
                if ($null -eq $virtualFiles[$rel]) {
                    $errors.Add("[$stepNo] $rel が存在しません (replace)。")
                    break
                }
                $find = Normalize-Newlines ([string]$op.find)
                $rep = Normalize-Newlines ([string]$op.replace)
                $cnt = Count-Substring $virtualFiles[$rel] $find
                if ($cnt -eq 0) {
                    $errors.Add("[$stepNo] $rel 内で変更前コード(find)が見つかりませんでした。手動編集でズレた可能性があります。")
                } elseif ($cnt -gt 1) {
                    $errors.Add("[$stepNo] $rel 内で変更前コード(find)が $cnt 箇所一致しました。1箇所に特定できないため停止します。")
                } else {
                    $pos = $virtualFiles[$rel].IndexOf($find, [System.StringComparison]::Ordinal)
                    $virtualFiles[$rel] = $virtualFiles[$rel].Substring(0, $pos) + $rep + $virtualFiles[$rel].Substring($pos + $find.Length)
                    Write-Host "  OK [$stepNo] replace       : $rel" -ForegroundColor Green
                }
            }
            "insert_after" {
                if ($null -eq $virtualFiles[$rel]) {
                    $errors.Add("[$stepNo] $rel が存在しません (insert_after)。")
                    break
                }
                $anchor = Normalize-Newlines ([string]$op.anchor)
                $content = Normalize-Newlines ([string]$op.content)
                $cnt = Count-Substring $virtualFiles[$rel] $anchor
                if ($cnt -ne 1) {
                    $errors.Add("[$stepNo] $rel 内で目印(anchor)が $cnt 箇所一致しました (1箇所のみ許可)。")
                } else {
                    $pos = $virtualFiles[$rel].IndexOf($anchor, [System.StringComparison]::Ordinal)
                    $insertPos = $pos + $anchor.Length
                    $virtualFiles[$rel] = $virtualFiles[$rel].Substring(0, $insertPos) + $content + $virtualFiles[$rel].Substring($insertPos)
                    Write-Host "  OK [$stepNo] insert_after  : $rel" -ForegroundColor Green
                }
            }
            "insert_before" {
                if ($null -eq $virtualFiles[$rel]) {
                    $errors.Add("[$stepNo] $rel が存在しません (insert_before)。")
                    break
                }
                $anchor = Normalize-Newlines ([string]$op.anchor)
                $content = Normalize-Newlines ([string]$op.content)
                $cnt = Count-Substring $virtualFiles[$rel] $anchor
                if ($cnt -ne 1) {
                    $errors.Add("[$stepNo] $rel 内で目印(anchor)が $cnt 箇所一致しました (1箇所のみ許可)。")
                } else {
                    $pos = $virtualFiles[$rel].IndexOf($anchor, [System.StringComparison]::Ordinal)
                    $virtualFiles[$rel] = $virtualFiles[$rel].Substring(0, $pos) + $content + $virtualFiles[$rel].Substring($pos)
                    Write-Host "  OK [$stepNo] insert_before : $rel" -ForegroundColor Green
                }
            }
            "create" {
                $content = Normalize-Newlines ([string]$op.content)
                $virtualFiles[$rel] = $content
                Write-Host "  OK [$stepNo] create/write  : $rel" -ForegroundColor Green
            }
            "delete" {
                if ($null -eq $virtualFiles[$rel]) {
                    $errors.Add("[$stepNo] 削除対象の $rel が見つかりません。")
                } else {
                    $virtualFiles[$rel] = $null
                    Write-Host "  OK [$stepNo] delete        : $rel" -ForegroundColor Green
                }
            }
            default {
                $errors.Add("[$stepNo] 未対応のactionです: $action")
            }
        }
    } catch {
        $errors.Add("[$stepNo] $($_.Exception.Message)")
    }
}

if ($errors.Count -gt 0) {
    Write-Host ""
    Write-Host "=========================================" -ForegroundColor Red
    Write-Host "  事前チェックでエラーが見つかりました" -ForegroundColor Red
    Write-Host "  安全のため、ファイルは1つも変更していません。" -ForegroundColor Red
    Write-Host "=========================================" -ForegroundColor Red
    foreach ($err in $errors) {
        Write-Host "  - $err" -ForegroundColor Red
    }
    exit 1
}

# 自動バックアップ作成
Write-Host ""
Write-Host "[2/3] 自動バックアップを作成中..." -ForegroundColor Yellow
$timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$backupRoot = Join-Path $ProjectRoot ".patch_backups"
$backupDir = Join-Path $backupRoot $timestamp
$backupFilesDir = Join-Path $backupDir "files"
New-Item -ItemType Directory -Path $backupFilesDir -Force | Out-Null

$backedUpList = New-Object System.Collections.Generic.List[string]
$createdList = New-Object System.Collections.Generic.List[string]

foreach ($rel in $touchedFiles) {
    $full = Join-Path $ProjectRoot $rel
    if ($originalExisted[$rel]) {
        $dest = Join-Path $backupFilesDir $rel
        $destParent = Split-Path -Parent $dest
        if (-not (Test-Path -LiteralPath $destParent)) {
            New-Item -ItemType Directory -Path $destParent -Force | Out-Null
        }
        Copy-Item -LiteralPath $full -Destination $dest -Force
        $backedUpList.Add($rel)
    } else {
        $createdList.Add($rel)
    }
}

$meta = @{
    timestamp = $timestamp
    description = $description
    patchFile = [System.IO.Path]::GetFileName($PatchPath)
    backedUpFiles = @($backedUpList)
    createdFiles = @($createdList)
}
$metaJson = $meta | ConvertTo-Json -Depth 5
[System.IO.File]::WriteAllText((Join-Path $backupDir "meta.json"), $metaJson, $utf8NoBom)
Write-Host "  バックアップ完了: .patch_backups\$timestamp" -ForegroundColor Gray

# 実ファイルへ書き込み
Write-Host ""
Write-Host "[3/3] 変更を適用中..." -ForegroundColor Yellow
foreach ($rel in $touchedFiles) {
    $full = Join-Path $ProjectRoot $rel
    if ($null -eq $virtualFiles[$rel]) {
        if (Test-Path -LiteralPath $full) {
            Remove-Item -LiteralPath $full -Force
            Write-Host "  削除: $rel" -ForegroundColor DarkYellow
        }
    } else {
        $parent = Split-Path -Parent $full
        if (-not (Test-Path -LiteralPath $parent)) {
            New-Item -ItemType Directory -Path $parent -Force | Out-Null
        }
        [System.IO.File]::WriteAllText($full, $virtualFiles[$rel], $utf8NoBom)
        Write-Host "  更新: $rel" -ForegroundColor Cyan
    }
}

Write-Host ""
Write-Host "=========================================" -ForegroundColor Green
Write-Host "  パッチの適用が完了しました！" -ForegroundColor Green
Write-Host "  元に戻したい時は tools\rollback.bat を実行してください。" -ForegroundColor Gray
Write-Host "=========================================" -ForegroundColor Green

# Git 自動 commit & push 確認（Gitリポジトリ内かつgitコマンドがある場合のみ）
$gitCmd = Get-Command git -ErrorAction SilentlyContinue
$gitDir = Join-Path $ProjectRoot ".git"
if ($gitCmd -and (Test-Path -LiteralPath $gitDir)) {
    Push-Location $ProjectRoot
    try {
        Write-Host ""
        Write-Host "--- Git 変更状況 ---" -ForegroundColor White
        git status -s
        Write-Host ""
        $ans = Read-Host "このまま GitHub へ commit & push しますか？ (Y/N)"
        if ($ans -match "^[Yy]$") {
            $customMsg = Read-Host "コミットメッセージ (Enterで '$description' を使用)"
            $commitMsg = if ([string]::IsNullOrWhiteSpace($customMsg)) { $description } else { $customMsg }
            git add -A
            git commit -m $commitMsg
            git push
            Write-Host "GitHub への push が完了しました！" -ForegroundColor Green
        } else {
            Write-Host "Git push はスキップしました（あとで手動またはVS Codeからpushできます）。" -ForegroundColor Gray
        }
    } catch {
        Write-Host "[注意] Git操作でエラーが発生しました: $($_.Exception.Message)" -ForegroundColor Yellow
        Write-Host "ファイル自体の更新は完了しています。" -ForegroundColor Gray
    } finally {
        Pop-Location
    }
}
