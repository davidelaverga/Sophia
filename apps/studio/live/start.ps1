# Asks for the OpenAI key in a window that doesn't show it, keeps it only in the running program, and opens the page (start.mjs).
# With a key for Google too, driving times, trains and photos are Google's; without it the way and the weather are the free services'.
param([string]$Board = $env:SOPHIA_BOARD, [switch]$WithoutGoogle)
$ErrorActionPreference = 'Stop'

function Read-Key([string]$Title, [string]$Says, [string]$Without) {
  Add-Type -AssemblyName System.Windows.Forms, System.Drawing
  $form = New-Object System.Windows.Forms.Form -Property @{
    Text = $Title; ClientSize = '460,150'; StartPosition = 'CenterScreen'; FormBorderStyle = 'FixedDialog'
    MaximizeBox = $false; MinimizeBox = $false; TopMost = $true; Font = New-Object System.Drawing.Font('Segoe UI', 10)
  }
  $label = New-Object System.Windows.Forms.Label -Property @{ Text = $Says; Location = '16,14'; Size = '428,48' }
  $box = New-Object System.Windows.Forms.TextBox -Property @{ UseSystemPasswordChar = $true; Location = '16,66'; Size = '428,26' }
  $ok = New-Object System.Windows.Forms.Button -Property @{ Text = 'Start'; DialogResult = 'OK'; Location = '344,106'; Size = '100,30' }
  $no = New-Object System.Windows.Forms.Button -Property @{ Text = $Without; DialogResult = 'Cancel'; Location = '196,106'; Size = '140,30' }
  $form.Controls.AddRange(@($label, $box, $ok, $no))
  $form.AcceptButton = $ok
  $form.CancelButton = $no
  $form.Add_Shown({ $box.Focus() })
  $is = $form.ShowDialog()
  $key = if ($is -eq 'OK') { $box.Text.Trim() } else { '' }
  $box.Clear()
  $form.Dispose()
  return $key
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node 22 or later is needed: https://nodejs.org' }
if ($Board) { $env:SOPHIA_BOARD = $Board }
try {
  $says = 'OpenAI key. It stays in the running program and is not saved.'
  while ($true) {
    if (-not $env:OPENAI_API_KEY) { $env:OPENAI_API_KEY = Read-Key 'Sophia' $says 'Cancel' }
    if (-not $env:OPENAI_API_KEY) { return }
    if (-not $env:GOOGLE_MAPS_API_KEY -and -not $WithoutGoogle) {
      $env:GOOGLE_MAPS_API_KEY = Read-Key 'Sophia: trips' 'Google Maps key, for real driving times, trains and photos of places. All else works without it.' 'Without Google'
      $WithoutGoogle = $true
    }
    node (Join-Path $PSScriptRoot 'start.mjs')
    # The key itself was wrong: it is asked for once more.
    if ($LASTEXITCODE -ne 2) { return }
    $env:OPENAI_API_KEY = $null
    $says = 'OpenAI did not take that key. Paste it once more. It is not saved.'
  }
}
finally {
  $env:OPENAI_API_KEY = $null
  $env:GOOGLE_MAPS_API_KEY = $null
}
