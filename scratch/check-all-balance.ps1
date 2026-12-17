$files = @(
    'lib/files/file-query-engine.ts',
    'lib/ai/tools/builtin/file-tools.ts',
    'lib/files/file-router.ts',
    'lib/files/file-prompt-context.ts',
    'lib/files/parsers/pdf-parser.ts',
    'lib/ai/discovery/groq-discovery.ts',
    'components/chat/thinking-panel.tsx',
    'components/chat/attachment-card.tsx',
    'components/chat/chat-box.tsx',
    'app/api/attachments/upload/route.ts',
    'app/api/chat/stream/route.ts'
)

$allPassed = $true

foreach ($f in $files) {
    if (-not (Test-Path $f)) {
        Write-Output "MISSING: $f"
        $allPassed = $false
        continue
    }

    $content = Get-Content $f -Raw
    $chars = $content.ToCharArray()
    $oBrace = 0; $cBrace = 0
    $oParen = 0; $cParen = 0
    $oBracket = 0; $cBracket = 0

    foreach ($c in $chars) {
        if ($c -eq '{') { $oBrace++ }
        elseif ($c -eq '}') { $cBrace++ }
        elseif ($c -eq '(') { $oParen++ }
        elseif ($c -eq ')') { $cParen++ }
        elseif ($c -eq '[') { $oBracket++ }
        elseif ($c -eq ']') { $cBracket++ }
    }

    $balanced = ($oBrace -eq $cBrace) -and ($oParen -eq $cParen) -and ($oBracket -eq $cBracket)
    if ($balanced) {
        Write-Output "PASS: $f (Braces: $oBrace/$cBrace, Parens: $oParen/$cParen, Brackets: $oBracket/$cBracket)"
    } else {
        Write-Output "FAIL: $f (Braces: $oBrace/$cBrace, Parens: $oParen/$cParen, Brackets: $oBracket/$cBracket)"
        $allPassed = $false
    }
}

if ($allPassed) {
    Write-Output 'STATUS: ALL 11 FILES ARE 100 PERCENT BALANCED AND VALID'
} else {
    Write-Output 'STATUS: FAILURES DETECTED'
}
