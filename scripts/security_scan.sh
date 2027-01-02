#!/usr/bin/env bash
# Verificações de segurança em modo relatório: achados não reprovam; falha da ferramenta reprova.
# Repositório público (DETALHES != true): o log mostra só contagens, nunca arquivo, linha ou valor.
set -euo pipefail
REPO="$PWD"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
SUMMARY="${GITHUB_STEP_SUMMARY:-/dev/null}"
DETALHES="${DETALHES:-false}"
case "$(uname -m)" in
  x86_64)  GA=x64;   OA=amd64; GS=551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb; OS=57f5f728d1d2e5fe74c38e9e900d3ce707316b206360cfc3a798eb997d183b1f ;;
  aarch64) GA=arm64; OA=arm64; GS=e4a487ee7ccd7d3a7f7ec08657610aa3606637dab924210b3aee62570fb4b080; OS=883a9bd165b837e92a745ec87d7a307d663420009f553d1a78415a399a7d63fc ;;
  *) echo "Arquitetura não suportada"; exit 1 ;;
esac

cd "$T"
curl -sSfL -o gl.tgz "https://github.com/gitleaks/gitleaks/releases/download/v8.30.1/gitleaks_8.30.1_linux_${GA}.tar.gz"
curl -sSfL -o osv "https://github.com/google/osv-scanner/releases/download/v2.8.1/osv-scanner_linux_${OA}"
echo "$GS  gl.tgz" | sha256sum -c --quiet
echo "$OS  osv" | sha256sum -c --quiet
tar xzf gl.tgz gitleaks; chmod +x osv
python3 -m venv sg
./sg/bin/pip install -q semgrep==1.190.0
git init -q rules
git -C rules fetch -q --depth 1 https://github.com/semgrep/semgrep-rules 58d30412abfcfc47500ad2c6ffd5915741b18916
git -C rules checkout -q FETCH_HEAD

./gitleaks git --redact=100 --no-banner --log-level=error --exit-code=0 -f json -r gl.json "$REPO"

rc=0; ./osv scan source -r "$REPO" --format json --output-file osv.json >/dev/null 2>osv.log || rc=$?
# 0 = limpo, 1 = vulnerabilidades, 128 = nenhum manifesto de dependências
case $rc in 0|1|128) ;; *) echo "OSV-Scanner falhou (código $rc)"; [ "$DETALHES" = true ] && tail -20 osv.log; exit 1 ;; esac

SEMGREP_SEND_METRICS=off ./sg/bin/semgrep scan --metrics=off --disable-version-check --quiet \
  --config rules/javascript --config rules/typescript --config rules/python \
  --config rules/yaml/github-actions --config rules/generic/secrets \
  --exclude vendor --exclude '*.min.js' --exclude 'supabase-*.js' \
  --json --output sg.json "$REPO" >/dev/null 2>&1 || { echo "Semgrep falhou"; exit 1; }

DETALHES="$DETALHES" OSV_RC="$rc" REPO="$REPO" python3 -I - <<'PY' | tee -a "$SUMMARY"
import json, os, collections
detalhes = os.environ['DETALHES'] == 'true'
repo = os.environ['REPO'] + '/'
gl = json.load(open('gl.json'))
sg = json.load(open('sg.json'))
vulns = []
if os.environ['OSV_RC'] != '128':
    for r in json.load(open('osv.json')).get('results') or []:
        for p in r.get('packages', []):
            for v in p.get('vulnerabilities', []):
                vulns.append((p['package']['name'], p['package']['version'], v['id']))
sev = collections.Counter(x['extra']['severity'] for x in sg['results'])
print('## Verificações de segurança (somente relatório)\n')
print(f'- Gitleaks: {len(gl)} possíveis segredos no histórico (inclui chaves públicas)')
print('- OSV-Scanner: ' + ('nenhum manifesto encontrado' if os.environ['OSV_RC'] == '128' else f'{len(vulns)} vulnerabilidades'))
print(f"- Semgrep: {len(sg['results'])} achados {dict(sev)}; {len(sg['errors'])} erros de leitura")
if detalhes:
    print('\n### Detalhes\n```')
    for f in gl: print('segredo', f['RuleID'], f"{f['File']}:{f['StartLine']}", f['Commit'][:8])
    for v in vulns: print('dependencia', *v)
    for x in sg['results']:
        if x['extra']['severity'] == 'ERROR':
            print('codigo', x['check_id'].split('.')[-1], f"{x['path'].replace(repo, '')}:{x['start']['line']}")
    print('```')
PY
