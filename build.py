"""Render static setup guides from a sibling studio scripts checkout (markdown-it-py)."""
from pathlib import Path
from html import escape
import re
import sys
from markdown_it import MarkdownIt

src = Path(sys.argv[1])
out = Path(__file__).resolve().parent / 'docs'
repo = 'https://github.com/mconstant/frog-garageband-studio'
md = MarkdownIt().enable('table')
def bundle(filename):
    return f'{repo}/blob/main/{filename}?raw=true'

def page(filename, title, content):
    html = f"""<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{escape(title)} · FROG Studio</title><link rel="stylesheet" href="style.css"><body>
<header><a class="brand" href="index.html#studio" target="_top">🐴 FROG Studio</a><nav aria-label="Studio guides"><a href="tutor.html">Studio tutor</a><a href="garageband.html">GarageBand</a><a href="reason.html">Reason 14</a></nav></header>
<main>{content}</main><footer>FROG Studio &nbsp; / &nbsp; Mac setup</footer></body></html>"""
    (out/filename).write_text(html)
for slug, filename, archive in [('reason','Reason 14 Guide.md','Reason-14-Studio-Setup.zip'),('garageband','Studio Guide.md','GarageBand-Studio-Setup.zip')]:
    headings = []
    def heading(m):
        level, name = m.groups()
        anchor = re.sub(r'[^a-z0-9]+','-',name.lower()).strip('-')
        headings.append((anchor,name))
        return f'<h{level} id="{anchor}">{name}</h{level}>'
    guide = re.sub(r'<h([23])>([^<]+)</h[23]>',heading,md.render((src/filename).read_text()))
    for source, target in [('Grid%20Instruments.md','grid.html'),('Sampler%20Chops.md','chops.html'),('Controller%20Maps.md','maps.html')]:
        guide = guide.replace(source,target)
    guide = guide.replace('</h1>', '</h1><p>Using the browser grid? Select a profile and an output in <a href="index.html#studio" target="_top">FROG Studio</a> and record the virtual MIDI port on your DAW track. The numbered controls below refer to the Mac launcher.</p>',1)
    if slug=='reason':
        guide = guide.replace('<h3 id="write-steps-into-a-redrum-rack-pattern">', '<p>In the browser studio, enable <strong>Auto-switch from DAW</strong> and choose the MIDI input carrying Reason Remote messages. CC80 selects melodic mode and CC81 returns to drums.</p><h3 id="write-steps-into-a-redrum-rack-pattern">')
    toc = ''.join(f'<li><a href="#{a}">{n}</a></li>' for a,n in headings)
    guide = guide.replace('</h1>',f'</h1><details class="toc"><summary>Jump to a setup task</summary><ul>{toc}</ul></details>',1)
    page(slug+'.html',filename[:-3],f'<article>{guide}<p><a href="{bundle(archive)}">Download this DAW profile</a> · GitHub sign-in required</p></article>')
for slug, filename in [('grid','Grid Instruments.md'),('maps','Controller Maps.md'),('chops','Sampler Chops.md')]:
    page(slug+'.html',filename[:-3],'<article>'+md.render((src/filename).read_text())+'</article>')
lights = ''.join('<i class="'+('warm' if i in (56,59) else 'on' if i in (0,4,12,16,18,20,22,48,57) else '')+'"></i>' for i in range(64))
page('setup.html','Studio setup',f"""
<div class="hero"><div><h1>Studio setup</h1><p>Install the Mac mini launcher, connect your instruments, and set up a session in Reason or GarageBand.</p><a class="button" href="{repo}/releases/latest/download/FROG-Studio.dmg">Download the Mac app ↓</a><p class="small">Sign in with a GitHub account that has access to the studio scripts.</p></div><div class="gridbox" aria-hidden="true">{lights}</div></div>
<section><h2>First launch</h2><ol><li>Open <strong>FROG-Studio.dmg</strong> and drag <strong>FROG Studio</strong> to Applications.</li><li>Connect your instruments. Install serialosc for the monome, then open the app and choose a grid instrument.</li><li>Choose your DAW below to configure its inputs. For the interactive Terminal profiles, use the <a href="{bundle('FROG-Studio-Installer.zip')}">script installer</a>.</li></ol></section>
<section><h2>Studio tutor</h2><p>Make a beat, perform a loop or build a melody. Submit your take for a grade and try a revision.</p><a class="button" href="tutor.html">Choose an assignment →</a></section>
<section><h2>DAW guides</h2><div class="cards"><a class="card" href="garageband.html"><strong>GarageBand ↗</strong><span>Audio inputs, Trigger Finger drums and MIDI recording.</span></a><a class="card" href="reason.html"><strong>Reason 14 ↗</strong><span>Redrum, Kong, sequencer capture and clocked slice cutting.</span></a></div></section>
<section><h2>Hardware &amp; controls</h2><div class="quick"><a href="grid.html">Kong, Circuit &amp; mlr</a><a href="maps.html">Monologue &amp; Battery maps</a><a href="chops.html">Sample chopping</a><a href="reason.html#switch-from-drums-to-a-synth">Chords &amp; frets</a><a href="garageband.html#roland-fp-10-over-bluetooth-midi">FP-10 Bluetooth</a><a href="garageband.html#restore-trigger-finger-presets">Trigger Finger SysEx</a><a href="reason.html#record-the-hardware">External synth routing</a></div><p>Playing the Artiphon INSTRUMENT 1? Connect it over USB, then choose <strong>4</strong> in the master menu to find its MIDI port. Select a software instrument in your DAW, or use profile option <strong>7</strong> to play a hardware synth.</p></section>
<section><h2>Software downloads</h2><div class="quick"><a href="https://www.python.org/downloads/macos/">Python for Mac</a><a href="https://monome.org/docs/serialosc/setup/">monome serialosc</a><a href="https://apps.apple.com/us/app/garageband/id682658836">GarageBand</a><a href="https://www.reasonstudios.com/download/reason">Reason</a><a href="https://www.uaudio.com/downloads">Universal Audio</a></div></section>""")
