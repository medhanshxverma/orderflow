"""Build the public, self-contained edition of the seven measured engineering studies."""
import html, json, re, shutil
from pathlib import Path
root=Path(__file__).resolve().parents[1]
media=root/'public/assets/figures'
media.mkdir(exist_ok=True)
def link(match):
    label,target=match.groups()
    if not target.startswith('https://'):
        path=(root/'perf'/target).resolve()
        if not path.is_file():raise FileNotFoundError(path)
        target='https://github.com/medhanshxverma/orderflow/blob/main/'+path.relative_to(root).as_posix()
    return '<a href="'+html.escape(target,quote=True)+'">'+label+'</a>'
def content(paragraph):
    if paragraph.startswith('!['):
        alt,src=re.fullmatch(r'!\[(.*?)\]\((figures/[^)]+)\)',paragraph).groups()
        source=root/'perf'/src
        shutil.copyfile(source,media/source.name)
        return '<figure><img loading="lazy" alt="'+html.escape(alt,quote=True)+'" src="assets/figures/'+source.name+'"></figure>'
    text=html.escape(paragraph)
    text=re.sub(r'\*\*(.+?)\*\*',r'<strong>\1</strong>',text)
    text=re.sub(r'`([^`]+)`',r'<code>\1</code>',text)
    return '<p>'+re.sub(r'\[([^\]]+)\]\(([^)]+)\)',link,text)+'</p>'
records=[]
for section in (root/'perf/JOURNAL.md').read_text().split('\n## ')[1:]:
    title,body=section.split('\n',1)
    records.append({'title':title,'content':''.join(content(p.strip()) for p in body.strip().split('\n\n') if p.strip())})
assert len(records)==7
(root/'public/data/journal.json').write_text(json.dumps(records,ensure_ascii=False,separators=(',',':'))+'\n')

