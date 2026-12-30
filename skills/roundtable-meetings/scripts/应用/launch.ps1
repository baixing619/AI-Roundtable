#requires -Version 5.1
param([switch]$NoOpen)

$ErrorActionPreference = 'Stop'
$hallRoot = Split-Path -Parent $PSScriptRoot
$temporaryDirectory = Join-Path $hallRoot '临时'
$runtimeDirectory = Join-Path $hallRoot '运行'
$nodePreference = Join-Path $runtimeDirectory 'node.path'
$bootstrap = Join-Path $PSScriptRoot 'boot.cjs'

function Confirm-LocalWritePath {
    param([string]$Path)

    $entry = [IO.Path]::GetFullPath($Path)
    while ($entry) {
        if ([IO.Path]::GetPathRoot($entry) -ieq 'C:\') {
            throw '请将开会板放到非 C 盘后重新打开。'
        }
        $item = Get-Item -LiteralPath $entry -Force -ErrorAction SilentlyContinue
        if ($item -and ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw "请将开会板放到普通的非 C 盘目录后重新打开。当前路径经过重解析点 $entry"
        }
        $entry = [IO.Path]::GetDirectoryName($entry)
    }
}

function Invoke-NodeProcess {
    param([string]$Executable, [string]$Arguments)

    $process = [Diagnostics.Process]::new()
    try {
        $process.StartInfo.FileName = $Executable
        $process.StartInfo.Arguments = $Arguments
        $process.StartInfo.WorkingDirectory = $hallRoot
        $process.StartInfo.UseShellExecute = $false
        $process.StartInfo.CreateNoWindow = $true
        $process.StartInfo.RedirectStandardOutput = $true
        $process.StartInfo.RedirectStandardError = $true
        $process.StartInfo.StandardOutputEncoding = [Text.Encoding]::UTF8
        $process.StartInfo.StandardErrorEncoding = [Text.Encoding]::UTF8
        [void]$process.Start()
        $stdout = $process.StandardOutput.ReadToEndAsync()
        $stderr = $process.StandardError.ReadToEndAsync()
        $process.WaitForExit()
        [pscustomobject]@{
            ExitCode = $process.ExitCode
            StandardOutput = $stdout.GetAwaiter().GetResult()
            StandardError = $stderr.GetAwaiter().GetResult()
        }
    } finally {
        $process.Dispose()
    }
}

function Find-CompatibleNode {
    param([string[]]$Candidates)

    foreach ($candidate in $Candidates | Select-Object -Unique) {
        if (-not $candidate) { continue }
        $candidate = $candidate.Trim().Trim('"')
        if ($candidate -notmatch '^[A-Z]:[\\/]') { continue }
        try {
            if ([IO.Path]::GetFileName($candidate) -ine 'node.exe' -or
                -not (Test-Path -LiteralPath $candidate -PathType Leaf)) { continue }
            $version = Invoke-NodeProcess $candidate '--version'
            $match = [regex]::Match($version.StandardOutput, '\Av([1-9][0-9]*)\.[0-9]+\.[0-9]+(?:[-+][0-9A-Za-z.+-]+)?(?:\r?\n)?\z')
            if ($version.ExitCode -eq 0 -and $match.Success -and [int]$match.Groups[1].Value -ge 20) {
                return [IO.Path]::GetFullPath($candidate)
            }
        } catch {
            continue
        }
    }
}

function Select-NodeFile {
    Add-Type -AssemblyName System.Windows.Forms
    $dialog = [Windows.Forms.OpenFileDialog]::new()
    try {
        $dialog.Title = '选择已有的 Node.js 20 或更新版本的 node.exe'
        $dialog.Filter = 'Node.js (node.exe)|node.exe'
        $dialog.CheckFileExists = $true
        $dialog.RestoreDirectory = $true
        if ($dialog.ShowDialog() -eq [Windows.Forms.DialogResult]::OK) {
            return $dialog.FileName
        }
    } finally {
        $dialog.Dispose()
    }
}

try {
    if (-not (Test-Path -LiteralPath $bootstrap -PathType Leaf)) {
        throw '启动文件 应用\boot.cjs 缺失。请将开会板文件完整放在同一目录后重试。'
    }

    Confirm-LocalWritePath $temporaryDirectory
    [void][IO.Directory]::CreateDirectory($temporaryDirectory)
    $env:TEMP = $temporaryDirectory
    $env:TMP = $temporaryDirectory
    $env:TMPDIR = $temporaryDirectory
    $env:NODE_DISABLE_COMPILE_CACHE = '1'
    Remove-Item -LiteralPath Env:NODE_OPTIONS,Env:NODE_COMPILE_CACHE,Env:NODE_V8_COVERAGE -ErrorAction SilentlyContinue

    $nodeHelp = '请安装 Node.js 20 或更新版本 https://nodejs.org/zh-cn/download/，也可把便携版 node.exe 放在开会板目录。'
    if ($env:RESEARCH_HALL_NODE) {
        $node = Find-CompatibleNode @($env:RESEARCH_HALL_NODE)
        if (-not $node) {
            throw "RESEARCH_HALL_NODE 未指向可用的 Node.js 20+ 的 node.exe。请修正或清除该设置后重试。$nodeHelp"
        }
    } else {
        $candidates = @()
        if (Test-Path -LiteralPath $nodePreference -PathType Leaf) {
            try { $candidates += [IO.File]::ReadAllText($nodePreference) } catch {}
        }
        $candidates += (Join-Path $hallRoot 'node.exe'), (Join-Path $hallRoot 'node\node.exe')
        $candidates += (Get-Command node.exe -CommandType Application -All -ErrorAction SilentlyContinue).Source
        foreach ($folder in @($env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:ProgramW6432)) {
            if ($folder) { $candidates += Join-Path $folder 'nodejs\node.exe' }
        }
        if ($env:LOCALAPPDATA) { $candidates += Join-Path $env:LOCALAPPDATA 'Programs\nodejs\node.exe' }
        $node = Find-CompatibleNode $candidates
        if (-not $node -and -not $NoOpen) {
            [Console]::Error.WriteLine("未找到 Node.js 20 或更新版本。若已安装，请在打开的窗口中选择 node.exe。$nodeHelp")
            $node = Find-CompatibleNode @(Select-NodeFile)
            if ($node) {
                try {
                    Confirm-LocalWritePath $nodePreference
                    [void][IO.Directory]::CreateDirectory($runtimeDirectory)
                    [IO.File]::WriteAllText($nodePreference, "$node`r`n", [Text.UTF8Encoding]::new($false))
                } catch {
                    [Console]::Error.WriteLine('本次可以启动，但无法保存 Node.js 位置。请检查开会板目录的写入权限。')
                }
            }
        }
        if (-not $node) {
            throw "没有可用的 Node.js 20 或更新版本。$nodeHelp"
        }
    }

    $result = Invoke-NodeProcess $node ('"' + $bootstrap + '"')
    if ($result.ExitCode -ne 0) {
        if ($result.StandardError) { [Console]::Error.WriteLine($result.StandardError.TrimEnd()) }
        [Console]::Error.WriteLine("开会板启动失败，退出码 $($result.ExitCode)。")
        exit $result.ExitCode
    }

    $addressMatch = [regex]::Match($result.StandardOutput, '\A(http://127\.0\.0\.1:([1-9][0-9]{0,4})/)(?:\r?\n)?\z')
    if (-not $addressMatch.Success -or [int]$addressMatch.Groups[2].Value -gt 65535) {
        throw '启动程序返回的地址无效。开会板只接受本机 127.0.0.1 上的有效 HTTP 地址。'
    }
    $address = $addressMatch.Groups[1].Value
    if (-not $NoOpen) {
        try {
            Start-Process -FilePath $address
        } catch {
            throw "开会板已启动。无法打开系统浏览器，请手动访问 $address"
        }
    }
    [Console]::Out.WriteLine($address)
    exit 0
} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
}
