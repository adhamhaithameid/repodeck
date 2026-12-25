import { escape } from '../site/render.mjs';

/** One page of facts from codebase-index, next to the graph that it draws itself. */
export function renderIndexViewer(stats, map) {
  const number = (/** @type {number} */ value) => new Intl.NumberFormat('en').format(value ?? 0);
  const languages = stats.treesitter_coverage ?? [];
  const modules = map.communities ?? [];
  const hubs = map.god_nodes ?? [];
  const links = map.surprising ?? [];
  const most = Math.max(1, ...languages.map((l) => l.files));
  const node = (n) => `<code>${escape(n.name)}</code><small>${escape(n.path)}</small>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Codebase index</title>
<style>
:root{color-scheme:light dark;--bg:light-dark(#edf0f2,#10171d);--card:light-dark(#fff,#1a242c);--ink:light-dark(#15202b,#edf2f5);--muted:light-dark(#51606e,#a3b1bc);--line:light-dark(#d3dade,#2c3942);--bar:light-dark(#0b5c8a,#ffcf33)}
*{box-sizing:border-box}body{margin:0 auto;max-width:1080px;padding:40px 20px 64px;background:var(--bg);color:var(--ink);font:1rem/1.5 system-ui,sans-serif}
h1{margin:0;font-size:1.75rem;letter-spacing:-.02em}h2{margin:40px 0 12px;font-size:1.125rem}p{margin:4px 0 0;color:var(--muted)}a{color:inherit;text-underline-offset:3px}
dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:1px;margin:24px 0 0;border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--line)}dl div{padding:16px;background:var(--card)}dt{color:var(--muted);font-size:.875rem}dd{margin:0;font-size:1.5rem;font-weight:700;font-variant-numeric:tabular-nums}
.box{overflow-x:auto;border:1px solid var(--line);border-radius:12px;background:var(--card)}table{width:100%;border-collapse:collapse;font-size:.9375rem}th,td{padding:10px 16px;text-align:left;vertical-align:top;border-bottom:1px solid var(--line)}tr:last-child td{border:0}th{color:var(--muted);font-size:.8125rem;font-weight:600}.n{text-align:right;font-variant-numeric:tabular-nums}
code{font:.875em ui-monospace,Menlo,monospace}small{display:block;color:var(--muted);overflow-wrap:anywhere}i{display:block;height:8px;min-width:3px;border-radius:4px;background:var(--bar)}
input{width:100%;min-height:44px;margin-bottom:12px;padding:0 14px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:inherit;font:inherit}:focus-visible{outline:3px solid var(--bar);outline-offset:2px}
</style></head><body>
<h1>Codebase index</h1>
<p>Built ${escape(String(stats.built_at ?? '').replace('T', ' at ').replace('Z', ' UTC'))}. <a href="graph.html">Open the graph</a></p>
<dl><div><dt>Files</dt><dd>${number(stats.files)}</dd></div><div><dt>Symbols</dt><dd>${number(stats.symbols)}</dd></div><div><dt>Connections</dt><dd>${number(map.edge_count)}</dd></div><div><dt>Modules</dt><dd>${number(map.community_count)}</dd></div></dl>
${languages.length ? `<h2>Languages</h2><div class="box"><table><thead><tr><th>Language</th><th>Share of files</th><th class="n">Files</th><th class="n">Symbols</th></tr></thead><tbody>${languages.map((l) => `<tr><td>${escape(l.lang)}</td><td width="45%"><i style="width:${(l.files / most) * 100}%"></i></td><td class="n">${number(l.files)}</td><td class="n">${number(l.symbols)}</td></tr>`).join('')}</tbody></table></div>` : ''}
${hubs.length ? `<h2>Busiest hubs</h2><div class="box"><table><thead><tr><th>Name</th><th>Kind</th><th class="n">Connections</th></tr></thead><tbody>${hubs.map((h) => `<tr><td>${node(h)}</td><td>${escape(h.kind)}</td><td class="n">${number(h.degree)}</td></tr>`).join('')}</tbody></table></div>` : ''}
${modules.length ? `<h2>Modules</h2><input type="search" aria-label="Filter modules" placeholder="Filter by folder, file or symbol"><div class="box"><table id="modules"><thead><tr><th>Module</th><th>Main parts</th><th class="n">Size</th></tr></thead><tbody>${modules.map((m) => `<tr><td>${escape(m.label)}</td><td>${m.top_nodes.slice(0, 3).map(node).join('')}</td><td class="n">${number(m.size)}</td></tr>`).join('')}</tbody></table></div>` : ''}
${links.length ? `<h2>Links between distant modules</h2><div class="box"><table><thead><tr><th>From</th><th>To</th></tr></thead><tbody>${links.map((l) => `<tr><td>${node(l.from)}</td><td>${node(l.to)}</td></tr>`).join('')}</tbody></table></div>` : ''}
<script>document.querySelector('input')?.addEventListener('input',e=>{const q=e.target.value.toLowerCase();document.querySelectorAll('#modules tbody tr').forEach(r=>{r.hidden=!r.textContent.toLowerCase().includes(q)})})</script>
</body></html>`;
}
