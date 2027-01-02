'use strict';
// Builds the single-file pairings.html and tournaments.html from src/. Edit the files in src/, then run: npm run build
const fs = require('node:fs'), path = require('node:path'), { execFileSync } = require('node:child_process');
// Windows editors and Git may save CRLF line endings; the markers and the output use LF
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8').replace(/\r\n?/g, '\n');

function page(html, script, content) {
  const css = execFileSync(process.execPath, [require.resolve('tailwindcss/lib/cli.js'), '-c', 'tailwind.config.js', '-i', '-', '--minify', '--content', content],
    { cwd: __dirname, input: '@tailwind base;@tailwind components;@tailwind utilities;', encoding: 'utf8', stdio: ['pipe', 'pipe', 'inherit'] });
  // Tailwind comes after the page's own styles, the order the old CDN script produced
  return html
    .replace('/* build:styles */\n', () => read('src/styles.css'))
    .replace('build:font', () => 'data:font/woff2;base64,' + fs.readFileSync(path.join(__dirname, 'src/jersey-15.woff2')).toString('base64'))
    .replace('/* build:tailwind */', () => css.trim())
    .replace('/* build:script */\n', () => script);
}

function build() {
  const script = fs.readdirSync(path.join(__dirname, 'src/js')).filter(f => f.endsWith('.js')).sort()
    // A file without a final newline must not run into the next one
    .map(f => read('src/js/' + f).replace(/\n?$/, '\n')).join('');
  return page(read('src/index.html'), script, './src/index.html,./src/js/*.js');
}

// The public list of tournaments. It takes the themes and the web font from the pairings page, so that both look the same.
function buildTournaments() {
  const main = read('src/index.html'), theme = main.slice(main.indexOf('<script>'), main.indexOf('    <style>')).trimEnd();
  return page(read('src/tournaments/index.html').replace('<!-- build:theme -->', () => theme), fs.readdirSync(path.join(__dirname, 'src/tournaments')).filter(f => f.endsWith('.js')).sort().map(f => read('src/tournaments/' + f).replace(/\n?$/, '\n')).join(''), './src/tournaments/*');
}

module.exports = build;
module.exports.tournaments = buildTournaments;
if (require.main === module) {
  fs.writeFileSync(path.join(__dirname, 'pairings.html'), build());
  fs.writeFileSync(path.join(__dirname, 'tournaments.html'), buildTournaments());
  console.log('Built pairings.html and tournaments.html');
}
