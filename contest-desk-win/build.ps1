$ErrorActionPreference="Stop"
node -e "require('tesseract.js');require.resolve('@tesseract.js-data/chi_sim/4.0.0_best_int/chi_sim.traineddata.gz')"
if($LASTEXITCODE){throw 'OCR component missing'}
node tests/local.cjs
if($LASTEXITCODE){throw 'Local checks failed'}
