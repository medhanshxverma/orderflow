"""Inspect every blob reachable from the proposed public commit, including public artifacts."""
import re,subprocess,sys
from pathlib import PurePosixPath
def git(*args):return subprocess.check_output(['git',*args])
seen=set();issues=[]
patterns=[rb'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----',rb'gh[pousr]_[A-Za-z0-9]{30,}',rb'github_pat_[A-Za-z0-9_]{40,}',rb'AKIA[A-Z0-9]{16}',rb'sk-(?:proj-)?[A-Za-z0-9_-]{35,}',rb'/Users/[^ /]+/(?:Documents|\.codex)/']
blocked={'.sqlite','.sqlite3','.db','.pcap','.gz','.zip','.7z','.pem','.key','.parquet','.pkl','.pt','.bin'}
for line in git('rev-list','--objects','HEAD').decode().splitlines():
    oid,_,name=line.partition(' ')
    if not name or oid in seen:continue
    seen.add(oid)
    if git('cat-file','-t',oid).strip()!=b'blob':continue
    p=PurePosixPath(name); data=git('cat-file','blob',oid)
    if p.suffix in blocked or p.name=='.env' or 'node_modules' in p.parts or '__pycache__' in p.parts:issues.append(name+' restricted path')
    if any(re.search(pattern,data) for pattern in patterns):issues.append(name+' credential or private path pattern')
    if name.startswith('public/') and re.search(rb'https://(?:paper-api|api)\.alpaca\.markets',data):issues.append(name+' broker endpoint in public build')
for line in git('log','--format=%ae%n%ce','HEAD').decode().splitlines():
    if not line.endswith('@users.noreply.github.com'):issues.append('Private author metadata requires review')
if issues:print(*issues,sep='\n');sys.exit(1)
print('Audited reachable history through',git('rev-parse','--short','HEAD').decode().strip(),'; no configured patterns or restricted paths found.')

