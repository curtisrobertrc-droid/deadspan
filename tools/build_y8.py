#!/usr/bin/env python3
"""Build the Y8 archive. The repository root stays the GitHub Pages / itch / Telegram build.

Paste the Y8 app id and game id into Y8_APP_ID and Y8_GAME_ID below (Y8 Developer Portal,
SDK Initialization). Leave both blank until Deadspan has a listing. While either is blank
the zip still loads the SDK script, and the game does not call showAd.

Writes dist/y8/ and dist/deadspan-y8.zip. index.html is at the zip root.
Does not modify source files and does not write the itch zip (that is scripts/pack-itch.mjs).
"""
import re
import shutil
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'dist' / 'y8'
ZIP = ROOT / 'dist' / 'deadspan-y8.zip'
SDK = 'https://cdn.y8.com/minimal-sdk/2-0/y8.min.js'

# --- paste the listing ids here -------------------------------------------------
# Y8 Developer Portal → your Deadspan game → SDK Initialization.
# app id is the hex appId, game id is the numeric gameId. Both stay empty for now.
Y8_APP_ID = ''
Y8_GAME_ID = ''
# -------------------------------------------------------------------------------

SKIP_ASSET_DIRS = {'telegram', 'store'}
ROOT_FILES = ('index.html', 'style.css', 'privacy.html', 'credits.html', 'CREDITS.md', '.nojekyll')
BANNED = (
    'telegram.org',
    'adsgram',
    'googletag',
    'google-analytics',
    'gtag(',
    'play.google.com',
    'play.google',
    'billing.google',
    'digitalgoods',
    'openinvoice',
    'createinvoice',
    'facebook.net',
    'hotjar',
    'mixpanel',
    'doubleclick',
    'googleadservices',
    'mc.yandex',
)

PAYMENTS_JS = """\
// Y8 build. Telegram Stars, Play Billing and every other payment path are removed.
export const Payments = {
  enabled() { return false; },
  async claim() { return {}; },
  async buy() { return { ok: false, reason: 'disabled' }; },
};
"""

ADS_JS = """\
// Rewarded ads for the Y8 build. Only Y8's SDK, and only through portal.js.
// The itch / web / Telegram file is js/ads.js in the repository, which this zip replaces.
import { DEV_FAKE_ADS } from './config.js';
import { IS_PORTAL, PortalAds } from './portal.js?v3';

export const Ads = {
  available() { return (IS_PORTAL && PortalAds.available()) || DEV_FAKE_ADS; },
  async preload() {},
  async showRewarded(name) {
    if (IS_PORTAL && PortalAds.available()) return PortalAds.rewarded(name);
    if (DEV_FAKE_ADS) return fakeAd();
    return false;
  },
};

function fakeAd() {
  return new Promise(res => {
    const d = document.createElement('div');
    d.className = 'fakead';
    d.innerHTML = '<div>TEST AD<br><small>(dev mode, no real ad)</small></div>';
    document.body.appendChild(d);
    setTimeout(() => { d.remove(); res(true); }, 1500);
  });
}
"""

PRIVACY_HTML = """\
<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Deadspan: privacy policy</title>
<style>body{font-family:system-ui,sans-serif;max-width:720px;margin:0 auto;padding:24px;line-height:1.55;background:#14121c;color:#eee}a{color:#7ec850}h1{color:#7ec850}</style></head><body>
<h1>Deadspan privacy policy</h1>
<p><em>Last updated: 14 December 2026. This copy is the Y8 build.</em></p>
<p>Deadspan is a free arcade game. This build does not load Telegram, does not offer purchases, and does not include a chat. We keep data to the minimum needed for the game to work.</p>
<h2>What we store</h2>
<ul>
<li><b>Game progress:</b> your level, coins, upgrades, daily-reward streak and sound setting. These stay on this device (browser localStorage). A separate flag on this device records that the first-run coach has been shown. That flag is not sent anywhere.</li>
<li><b>Shared ranks:</b> when a run ends, the game may send a score, how long the run took, the platform name <code>y8</code>, and a nickname. The nickname is two words you pick from a list. You cannot type your own name. There is no open chat. If the ranks service is unreachable, the score stays on your device and play continues.</li>
</ul>
<h2>What we don't do</h2>
<ul>
<li>We do not ask for your name, email, phone number or location.</li>
<li>We do not use cookies, analytics trackers, or an advertising network other than Y8's own SDK.</li>
<li>We do not sell your data. There is nothing to buy in this build.</li>
</ul>
<h2>Advertising</h2>
<p>When this game has a Y8 listing, optional breaks can be shown by Y8's SDK: a full-screen break on the result screen, and a rewarded break only if you tap a button that says what you get (double coins, revive, or a doubled daily reward). Until the listing ids are filled in, no ad is requested. You can finish the game without watching an ad.</p>
<h2>Children</h2>
<p>Deadspan contains cartoon zombie violence and is intended for players aged 13 and over.</p>
<h2>Deleting your data</h2>
<p>To delete your local progress, clear the site data for this game in your browser.</p>
<p><a href="./">Back to the game</a></p>
</body></html>
"""

CREDITS_HTML = """\
<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Deadspan: credits</title>
<style>body{font-family:system-ui,sans-serif;max-width:720px;margin:0 auto;padding:24px;line-height:1.55;background:#14121c;color:#eee}h1{color:#7ec850}</style></head><body>
<h1>Deadspan credits</h1>
<ul>
<li>Game design and code: Deadspan Arcade. The bridge, water, sky and props are procedural.</li>
<li>Characters (squad, zombies, brutes, boss): Ultimate Animated Character Pack by Quaternius, CC0. Models used: Soldier, Zombie and Goblin, with Walk, Shoot, Punch, hit and defeat clips. See CREDITS.md.</li>
<li>Shop thumbnails and the store key art are original Deadspan art.</li>
<li>3D engine: three.js by the three.js authors, MIT licence. A copy of the licence is in vendor/LICENSE-three.txt.</li>
<li>Type: Russo One and Outfit, SIL Open Font Licence. The font files are self-hosted. Licences are in assets/fonts/.</li>
<li>Sound: synthesised live with the Web Audio API. No audio files and no analytics.</li>
<li>This Y8 build can request ads only through Y8's SDK, and only after the app id and game id are set. It does not load Telegram or a payment service.</li>
</ul>
<p><a href="./">Back to the game</a></p>
</body></html>
"""


def js_id(value, label):
    if not isinstance(value, str):
        raise SystemExit(f'{label} must be a string')
    if any(c in value for c in ("'", '\\', '<', '>', '"', '\n')):
        raise SystemExit(f'{label} has a character that cannot go in the snippet')
    return value


def copy_game(dest: Path) -> None:
    if dest.exists():
        shutil.rmtree(dest)
    dest.mkdir(parents=True)
    for name in ROOT_FILES:
        shutil.copy2(ROOT / name, dest / name)
    shutil.copytree(ROOT / 'js', dest / 'js')
    shutil.copytree(ROOT / 'vendor', dest / 'vendor')
    (dest / 'assets').mkdir()
    for src in (ROOT / 'assets').iterdir():
        if src.name in SKIP_ASSET_DIRS:
            continue
        target = dest / 'assets' / src.name
        if src.is_dir():
            shutil.copytree(src, target)
        else:
            shutil.copy2(src, target)


def strip_for_y8() -> None:
    html_path = OUT / 'index.html'
    html = html_path.read_text()
    if 'y8.min.js' in html or 'window.PORTAL' in html:
        raise SystemExit('refusing to inject: source index.html already mentions Y8')
    telegram = '<script src="https://telegram.org/js/telegram-web-app.js"></script>\n'
    if telegram not in html:
        raise SystemExit('expected the Telegram script tag in source index.html')
    html = html.replace(telegram, '', 1)
    app_id = js_id(Y8_APP_ID, 'Y8_APP_ID')
    game_id = js_id(Y8_GAME_ID, 'Y8_GAME_ID')
    snippet = (
        '<head>\n'
        '<script>window.PORTAL=\'y8\';'
        f"window.Y8_APP_ID='{app_id}';window.Y8_GAME_ID='{game_id}';</script>\n"
        f'<script src="{SDK}" async></script>\n'
    )
    if html.count('<head>') != 1:
        raise SystemExit('index.html head tag was not unique')
    html = html.replace('<head>', snippet, 1)
    html_path.write_text(html)
    if html.count('y8.min.js') != 1 or html.count("window.PORTAL='y8'") != 1:
        raise SystemExit('SDK snippet did not land once')
    if 'telegram.org' in html:
        raise SystemExit('Telegram script survived in the Y8 index.html')

    (OUT / 'js' / 'payments.js').write_text(PAYMENTS_JS)
    (OUT / 'js' / 'ads.js').write_text(ADS_JS)
    (OUT / 'privacy.html').write_text(PRIVACY_HTML)
    (OUT / 'credits.html').write_text(CREDITS_HTML)

    config_path = OUT / 'js' / 'config.js'
    config = config_path.read_text()
    config = re.sub(
        r"\n  // AdsGram rewarded block id \(from partner\.adsgram\.ai\)\. Empty = rewarded ads disabled\.\n"
        r"  ADSGRAM_BLOCK_ID: '[^']*',\n"
        r"  ADSGRAM_DEBUG: false,[^\n]*\n",
        "\n  // This build does not load a third-party ad network. Y8 ads use window.Y8_APP_ID.\n",
        config,
        count=1,
    )
    if 'adsgram' in config.lower():
        raise SystemExit('staged config.js still mentions a third-party ad network')
    config_path.write_text(config)


def local_refs(text: str) -> list:
    found = []
    for raw in re.findall(r'''(?:src|href)=["']([^"']+)["']''', text):
        found.append(raw)
    for raw in re.findall(r'''url\(\s*['"]?([^'")]+)['"]?\s*\)''', text):
        found.append(raw)
    return found


def collect_refs() -> set:
    refs = {'js/coach.js', 'js/daily.js', 'assets/chars/cast.json', 'assets/chars/cast.bin'}
    js_root = OUT / 'js'

    def push(spec, rel_dir):
        spec = spec.split('?', 1)[0].split('#', 1)[0]
        if not spec or spec.startswith(('http:', 'https:', '//', 'data:', '#')):
            return
        if spec.startswith('./') or spec.startswith('../'):
            path = (rel_dir / spec).resolve()
            try:
                rel = path.relative_to(OUT.resolve()).as_posix()
            except ValueError:
                return
            if not rel.endswith('.js'):
                rel += '.js'
            refs.add(rel)
            return
        refs.add(spec.lstrip('./'))

    for path in js_root.rglob('*.js'):
        text = path.read_text(errors='replace')
        rel_dir = path.parent
        for spec in re.findall(r'''from\s+['"](\.[^'"]+)['"]''', text):
            push(spec, rel_dir)
        for spec in re.findall(r'''assets/[\w./-]+\.(?:webp|png|svg|json|bin|woff2)''', text):
            refs.add(spec)
        for spec in re.findall(r'''new URL\(['"]([^'"]+)['"]''', text):
            if spec.startswith('.'):
                continue
            # cast.json / cast.bin resolve against assets/chars/
            if spec in ('cast.json', 'cast.bin'):
                refs.add('assets/chars/' + spec)
    html = (OUT / 'index.html').read_text()
    for spec in local_refs(html):
        push(spec, OUT)
    css = (OUT / 'style.css').read_text()
    for spec in local_refs(css):
        push(spec, OUT)
    assets_js = (OUT / 'js' / 'assets.js').read_text()
    listed = re.search(r'const LIST = \[([^\]]+)\]', assets_js)
    if not listed:
        raise SystemExit('could not read the sprite list')
    for name in re.findall(r"'([^']+)'", listed.group(1)):
        refs.add('assets/img/' + name + '.webp')
    return refs


def make_zip(src: Path, dest: Path):
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists():
        dest.unlink()
    with zipfile.ZipFile(dest, 'w', compression=zipfile.ZIP_DEFLATED) as zf:
        for path in sorted(src.rglob('*')):
            if path.is_file() and path.name != '.DS_Store':
                zf.write(path, path.relative_to(src).as_posix())
    with zipfile.ZipFile(dest) as zf:
        names = zf.namelist()
        if 'index.html' not in names:
            raise SystemExit(f'{dest.name} is missing index.html at the root')
        bad = [n for n in names if n.startswith('/') or n.startswith(('y8/', 'dist/', 'web/', 'tools/', 'backend/'))]
        if bad:
            raise SystemExit(f'{dest.name} paths are not rooted at index.html: {bad[:5]}')
        html = zf.read('index.html').decode('utf-8')
        blob = []
        for name in names:
            if name.endswith(('.js', '.html', '.css', '.mjs')) and not name.startswith('vendor/'):
                blob.append(zf.read(name).decode('utf-8', 'replace').lower())
        joined = '\n'.join(blob)
        for word in BANNED:
            if word in joined:
                raise SystemExit(f'{dest.name} still contains {word}')
    return names, html


if __name__ == '__main__':
    source_html = (ROOT / 'index.html').read_text()
    if 'y8.min.js' in source_html or 'window.PORTAL' in source_html:
        raise SystemExit('source index.html must stay free of Y8')
    copy_game(OUT)
    strip_for_y8()
    names, html = make_zip(OUT, ZIP)
    if html.count('y8.min.js') != 1 or html.count("window.PORTAL='y8'") != 1:
        raise SystemExit('Y8 zip is missing the SDK snippet')
    if f"window.Y8_APP_ID='{Y8_APP_ID}'" not in html or f"window.Y8_GAME_ID='{Y8_GAME_ID}'" not in html:
        raise SystemExit('Y8 id placeholders did not land')
    name_set = set(names)
    missing = sorted(r for r in collect_refs() if r not in name_set)
    if missing:
        raise SystemExit('Y8 zip is missing ' + ', '.join(missing))
    if any(n.startswith('assets/telegram/') or n.startswith('assets/store/') for n in names):
        raise SystemExit('Y8 zip included telegram or store art')
    print(f'wrote {OUT}')
    print(f'wrote {ZIP} ({ZIP.stat().st_size} bytes, {len(names)} files)')
    if not Y8_APP_ID or not Y8_GAME_ID:
        print('Y8_APP_ID and Y8_GAME_ID are blank, so this zip will not request ads')
