$content = Get-Content 'lib/files/file-query-engine.ts' -Raw
$chars = $content.ToCharArray()
$oBrace = 0
$cBrace = 0
$oParen = 0
$cParen = 0
$oBracket = 0
$cBracket = 0

foreach ($c in $chars) {
    if ($c -eq '{') { $oBrace++ }
    elseif ($c -eq '}') { $cBrace++ }
    elseif ($c -eq '(') { $oParen++ }
    elseif ($c -eq ')') { $cParen++ }
    elseif ($c -eq '[') { $oBracket++ }
    elseif ($c -eq ']') { $cBracket++ }
}

Write-Output "Braces: $oBrace open, $cBrace close"
Write-Output "Parens: $oParen open, $cParen close"
Write-Output "Brackets: $oBracket open, $cBracket close"

if ($oBrace -eq $cBrace -and $oParen -eq $cParen -and $oBracket -eq $cBracket) {
    Write-Output "STATUS: PERFECTLY BALANCED"
} else {
    Write-Output "STATUS: UNBALANCED"
}
