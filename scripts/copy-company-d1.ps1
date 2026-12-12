param(
  [Parameter(Mandatory=$true)][ValidatePattern('^[0-9a-fA-F-]{36}$')][string]$SourceDatabaseId,
  [Parameter(Mandatory=$true)][ValidatePattern('^[0-9a-fA-F-]{36}$')][string]$TargetDatabaseId,
  [Parameter(Mandatory=$true)][ValidatePattern('^[0-9a-fA-F-]{36}$')][string]$CompanyId,
  [switch]$Apply
)

$ErrorActionPreference = 'Stop'

function Invoke-D1Query([string]$DatabaseId, [string]$Sql) {
  $output = & cf d1 query $DatabaseId --sql $Sql --quiet 2>$null
  if ($LASTEXITCODE -ne 0) { throw "D1 query failed for database $DatabaseId" }
  $payload = ($output -join "`n") | ConvertFrom-Json
  if (-not $payload[0].success) { throw "D1 query returned an unsuccessful result for database $DatabaseId" }
  return ,@($payload[0].results)
}

function Sql-Literal($Value) {
  if ($null -eq $Value) { return 'NULL' }
  if ($Value -is [bool]) { return $(if ($Value) { '1' } else { '0' }) }
  if ($Value -is [byte] -or $Value -is [int16] -or $Value -is [int32] -or $Value -is [int64] -or $Value -is [single] -or $Value -is [double] -or $Value -is [decimal]) {
    return ([string]::Format([Globalization.CultureInfo]::InvariantCulture, '{0}', $Value))
  }
  $text = ([string]$Value).Replace("'", "''")
  return "'$text'"
}

function Copy-Table([string]$Label, [string]$SelectSql) {
  $rows = Invoke-D1Query $SourceDatabaseId $SelectSql
  if ($rows.Count -eq 0) { Write-Output "$Label`: 0"; return }
  $statements = [Collections.Generic.List[string]]::new()
  foreach ($row in $rows) {
    $columns = @($row.PSObject.Properties.Name)
    $names = ($columns | ForEach-Object { '"' + $_.Replace('"','""') + '"' }) -join ','
    $values = ($columns | ForEach-Object { Sql-Literal $row.$_ }) -join ','
    $statements.Add("INSERT OR IGNORE INTO `"$Label`" ($names) VALUES ($values)")
  }
  if ($Apply) {
    for ($offset = 0; $offset -lt $statements.Count; $offset += 20) {
      $end = [Math]::Min($offset + 20, $statements.Count)
      $batch = ($statements.GetRange($offset, $end - $offset) -join ';')
      [void](Invoke-D1Query $TargetDatabaseId $batch)
    }
  }
  $state = if ($Apply) { 'copiados' } else { 'prontos para cópia' }
  Write-Output ("${Label}: $($rows.Count) $state")
}

$sourceCompany = Invoke-D1Query $SourceDatabaseId "SELECT id,name FROM companies WHERE id='$CompanyId'"
if ($sourceCompany.Count -ne 1) { throw 'The source must contain exactly the requested company.' }
$targetCompany = Invoke-D1Query $TargetDatabaseId "SELECT id FROM companies WHERE id='$CompanyId'"
if ($targetCompany.Count -gt 0) { throw 'The target already contains this company; use a clean tenant database.' }

$companyLiteral = Sql-Literal $CompanyId
$sourceCustomer = Invoke-D1Query $SourceDatabaseId "SELECT customer_id FROM companies WHERE id='$CompanyId'"
$customerId = $sourceCustomer[0].customer_id
$customerIdEscaped = ([string]$customerId).Replace("'", "''")
$customerWhere = if ($null -eq $customerId) { "id='legacy-$CompanyId'" } else { "id='$customerIdEscaped'" }

if ($null -ne $customerId) { Copy-Table 'customers' "SELECT * FROM customers WHERE $customerWhere" }
Copy-Table 'companies' "SELECT * FROM companies WHERE id='$CompanyId'"
Copy-Table 'regions' "SELECT * FROM regions WHERE company_id='$CompanyId'"
Copy-Table 'users' "SELECT * FROM users WHERE company_id='$CompanyId'"
Copy-Table 'products' "SELECT * FROM products WHERE company_id='$CompanyId'"
Copy-Table 'pdvs' "SELECT * FROM pdvs WHERE company_id='$CompanyId'"
Copy-Table 'product_pdvs' "SELECT pp.* FROM product_pdvs pp JOIN products pr ON pr.id=pp.product_id JOIN pdvs p ON p.id=pp.pdv_id WHERE pr.company_id='$CompanyId' AND p.company_id='$CompanyId'"
Copy-Table 'checklist_versions' "SELECT * FROM checklist_versions WHERE company_id='$CompanyId'"
Copy-Table 'checklist_items' "SELECT * FROM checklist_items WHERE company_id='$CompanyId'"
Copy-Table 'routes' "SELECT * FROM routes WHERE company_id='$CompanyId'"
Copy-Table 'route_stops' "SELECT rs.* FROM route_stops rs JOIN routes r ON r.id=rs.route_id WHERE r.company_id='$CompanyId'"
Copy-Table 'journeys' "SELECT * FROM journeys WHERE company_id='$CompanyId'"
Copy-Table 'visits' "SELECT * FROM visits WHERE company_id='$CompanyId'"
Copy-Table 'visit_events' "SELECT * FROM visit_events WHERE company_id='$CompanyId'"
Copy-Table 'visit_checklist_answers' "SELECT * FROM visit_checklist_answers WHERE company_id='$CompanyId'"
Copy-Table 'visit_validities' "SELECT * FROM visit_validities WHERE company_id='$CompanyId'"
Copy-Table 'visit_stockouts' "SELECT * FROM visit_stockouts WHERE company_id='$CompanyId'"
Copy-Table 'visit_price_checks' "SELECT * FROM visit_price_checks WHERE company_id='$CompanyId'"
Copy-Table 'visit_photos' "SELECT * FROM visit_photos WHERE company_id='$CompanyId'"
Copy-Table 'visit_review_flags' "SELECT * FROM visit_review_flags WHERE company_id='$CompanyId'"
Copy-Table 'live_locations' "SELECT * FROM live_locations WHERE company_id='$CompanyId'"
Copy-Table 'location_access_log' "SELECT * FROM location_access_log WHERE company_id='$CompanyId'"

if (-not $Apply) { Write-Output 'Dry run only. Re-run with -Apply to copy these rows.' }
