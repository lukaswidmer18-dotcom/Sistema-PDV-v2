param(
  [Parameter(Mandatory=$true)][ValidatePattern('^[0-9a-fA-F-]{36}$')][string]$ControlDatabaseId,
  [Parameter(Mandatory=$true)][ValidatePattern('^[0-9a-fA-F-]{36}$')][string]$CompanyId,
  [Parameter(Mandatory=$true)][uri]$WorkerUrl,
  [Parameter(Mandatory=$true)][string]$MasterUsername,
  [Parameter(Mandatory=$true)][string]$MasterEmail,
  [string]$AccessFile = '.scratch/staging-master-access.txt'
)

$ErrorActionPreference = 'Stop'
$accessFile = Join-Path (Get-Location) $AccessFile

function New-RandomBytes([int]$Length) {
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $bytes = New-Object byte[] $Length
  $rng.GetBytes($bytes)
  $rng.Dispose()
  return ,$bytes
}

function ConvertTo-SqlLiteral([string]$Value) { return "'$( $Value.Replace("'", "''") )'" }

function Get-Totp([string]$Secret) {
  $alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  $decoded = [Collections.Generic.List[byte]]::new()
  $buffer = 0; $bits = 0
  foreach ($character in $Secret.ToUpperInvariant().ToCharArray()) {
    $digit = $alphabet.IndexOf($character)
    if ($digit -lt 0) { throw 'Invalid TOTP secret' }
    $buffer = (($buffer -shl 5) -bor $digit) -band 0x7fffffff
    $bits += 5
    if ($bits -ge 8) {
      $bits -= 8
      $decoded.Add([byte](($buffer -shr $bits) -band 255))
      $buffer = $buffer -band ((1 -shl $bits) - 1)
    }
  }
  $counter = New-Object byte[] 8
  $step = [UInt64][Math]::Floor([DateTimeOffset]::UtcNow.ToUnixTimeSeconds() / 30)
  for ($index = 7; $index -ge 0; $index--) { $counter[$index] = [byte]($step -band 255); $step = $step -shr 8 }
  $hmac = [System.Security.Cryptography.HMACSHA1]::new($decoded.ToArray())
  try { $digest = $hmac.ComputeHash($counter) } finally { $hmac.Dispose() }
  $offset = $digest[19] -band 15
  $code = ((($digest[$offset] -band 127) -shl 24) -bor (($digest[$offset + 1] -band 255) -shl 16) -bor (($digest[$offset + 2] -band 255) -shl 8) -bor ($digest[$offset + 3] -band 255)) % 1000000
  return ([int]$code).ToString('D6')
}

function Invoke-Api($Session, [string]$Path, [string]$Method = 'GET', $Body = $null) {
  $parameters = @{ Uri = ([uri]::new($WorkerUrl, $Path)); Method = $Method; WebSession = $Session }
  if ($null -ne $Body) { $parameters.ContentType = 'application/json'; $parameters.Body = ($Body | ConvertTo-Json -Depth 8 -Compress) }
  return Invoke-RestMethod @parameters
}

# Rotate the temporary staging Master password and retain it only in the local
# hand-off file. The account and all copied operational data are staging only.
$masterPassword = [Convert]::ToBase64String((New-RandomBytes 24))
$salt = New-RandomBytes 16
$derive = [System.Security.Cryptography.Rfc2898DeriveBytes]::new($masterPassword, $salt, 100000, [System.Security.Cryptography.HashAlgorithmName]::SHA256)
try { $passwordHash = 'pbkdf2$100000$' + [Convert]::ToBase64String($salt) + '$' + [Convert]::ToBase64String($derive.GetBytes(32)) } finally { $derive.Dispose() }
$masterKey = ($MasterUsername.Trim().ToLowerInvariant())
$sql = "UPDATE master_users SET password_hash=$(ConvertTo-SqlLiteral $passwordHash) WHERE username_key=$(ConvertTo-SqlLiteral $masterKey) AND mfa_enabled=0"
$query = & cf d1 query $ControlDatabaseId --sql $sql --quiet 2>$null
if ($LASTEXITCODE -ne 0) { throw 'Could not set the staging Master password.' }
$queryResult = ($query -join "`n") | ConvertFrom-Json
if ($queryResult[0].meta.changes -ne 1) { throw 'The staging Master account is unavailable or MFA is already enrolled.' }
Set-Content -LiteralPath $accessFile -Value "Primor staging Master: $MasterUsername <$MasterEmail>`r`nTemporary password: $masterPassword" -Encoding utf8

$firstSession = [Microsoft.PowerShell.Commands.WebRequestSession]::new()
$login = Invoke-Api $firstSession '/api/master/login' 'POST' @{ username = $MasterUsername; password = $masterPassword }
if (-not $login.mfaSetupRequired) { throw 'The Master did not enter MFA enrollment.' }
$setup = Invoke-Api $firstSession '/api/master/mfa/setup' 'POST' @{}
  $env:PRIMOR_TOTP_SECRET = $setup.secret
  $totpCode = (& node scripts/totp-code.mjs).Trim()
  Remove-Item Env:\PRIMOR_TOTP_SECRET
  if ($LASTEXITCODE -ne 0 -or $totpCode -notmatch '^\d{6}$') { throw 'Could not calculate the staging TOTP code.' }
$enrollment = Invoke-Api $firstSession '/api/master/mfa/confirm' 'POST' @{ code = $totpCode }
if ($enrollment.recoveryCodes.Count -ne 10) { throw 'MFA recovery codes were not created.' }
$recoveryCodes = @($enrollment.recoveryCodes)
$enrollmentContent = @("Primor staging Master: $MasterUsername <$MasterEmail>", "Temporary password: $masterPassword", "TOTP seed: $($setup.secret)", 'Recovery codes (each is one-use):', ($recoveryCodes -join "`r`n"))
Set-Content -LiteralPath $accessFile -Value ($enrollmentContent -join "`r`n") -Encoding utf8

# A fresh login with a recovery code verifies the one-time backup flow too.
$masterSession = [Microsoft.PowerShell.Commands.WebRequestSession]::new()
$verifiedLogin = Invoke-Api $masterSession '/api/master/login' 'POST' @{ username = $MasterUsername; password = $masterPassword; otp = $enrollment.recoveryCodes[0] }
if ($verifiedLogin.mfaSetupRequired) { throw 'Recovery-code login did not verify MFA.' }
$recoveryCodes = @($enrollment.recoveryCodes | Select-Object -Skip 1)
$enrollmentContent = @("Primor staging Master: $MasterUsername <$MasterEmail>", "Temporary password: $masterPassword", "TOTP seed: $($setup.secret)", 'Recovery codes remaining (each is one-use):', ($recoveryCodes -join "`r`n"))
Set-Content -LiteralPath $accessFile -Value ($enrollmentContent -join "`r`n") -Encoding utf8

$company = (Invoke-Api $masterSession '/api/master/companies').companies | Where-Object { $_.id -eq $CompanyId }
if (-not $company) { throw 'The staging company is missing from the control database.' }
if (-not $company.d1_provisioned) {
  [void](Invoke-Api $masterSession "/api/master/companies/$CompanyId/provision" 'POST' @{})
}
$company = (Invoke-Api $masterSession '/api/master/companies').companies | Where-Object { $_.id -eq $CompanyId }
if (-not $company.d1_provisioned) { throw 'The company D1 was not marked as provisioned.' }

$adminPassword = $null; $adminUsername = $null
if (-not $company.has_admin) {
  $adminUsername = 'Admin Homologação'
  $admin = Invoke-Api $masterSession "/api/master/companies/$CompanyId/admin" 'POST' @{ username = $adminUsername; email = '' }
  $adminPassword = $admin.temporaryPassword
}

$support = Invoke-Api $masterSession '/api/master/support/start' 'POST' @{ companyId = $CompanyId; reason = 'Verificação técnica do D1 dedicado de staging' }
$me = Invoke-Api $masterSession '/api/me'
if (-not $me.user.support -or $me.user.companyId -ne $CompanyId) { throw 'Support session did not route to the company database.' }
$regions = (Invoke-Api $masterSession '/api/regions').regions.Count
$pdvs = (Invoke-Api $masterSession '/api/pdvs').pdvs.Count
$products = (Invoke-Api $masterSession '/api/products').products.Count
$routes = (Invoke-Api $masterSession '/api/routes').routes.Count
[void](Invoke-Api $masterSession '/api/master/support/end' 'POST' @{})
[void](Invoke-Api $masterSession '/api/master/logout' 'POST' @{})
[void](Invoke-Api $firstSession '/api/master/logout' 'POST' @{})

$codes = $recoveryCodes
$content = @(
  'Primor · acesso de homologação (staging)',
  "Master: $MasterUsername <$MasterEmail>",
  "Senha temporária Master: $masterPassword",
  "Chave TOTP para cadastrar no autenticador: $($setup.secret)",
  'Códigos de recuperação restantes (guarde em local seguro):',
  ($codes -join "`r`n"),
  '',
  "Empresa: $($company.name)",
  "D1 provisionado: $($company.d1_provisioned)",
  "Contagens lidas pelo suporte: regiões=$regions, PDVs=$pdvs, produtos=$products, rotas=$routes",
  "Admin já existente: $([bool]$company.has_admin)"
)
if ($adminPassword) { $content += "Admin novo: $adminUsername / senha provisória: $adminPassword" }
Set-Content -LiteralPath $accessFile -Value ($content -join "`r`n") -Encoding utf8
Write-Output "STAGING_CUTOVER_OK=true MFA_ENROLLMENT_OK=true RECOVERY_LOGIN_OK=true COMPANY_D1_OK=true SUPPORT_ROUTING_OK=true REGIONS=$regions PDVS=$pdvs PRODUCTS=$products ROUTES=$routes ADMIN_EXISTED=$([bool]$company.has_admin) ACCESS_FILE=$accessFile"
