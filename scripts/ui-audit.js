const fs = require('fs');
const path = require('path');

const WEB_SRC = path.join(__dirname, '..', 'apps', 'web', 'src');
const APP_DIR = path.join(WEB_SRC, 'app');

const IGNORE_FILES = ['globals.css', 'layout.tsx', '.DS_Store'];

function walk(dir, callback) {
  fs.readdirSync(dir).forEach(f => {
    let dirPath = path.join(dir, f);
    let isDirectory = fs.statSync(dirPath).isDirectory();
    isDirectory ? walk(dirPath, callback) : callback(path.join(dir, f));
  });
}

const issues = [];
const routes = new Set();

// 1. Map available routes
function mapRoutes(dir, base = '') {
  fs.readdirSync(dir).forEach(f => {
    const fullPath = path.join(dir, f);
    if (fs.statSync(fullPath).isDirectory()) {
      if (f.startsWith('[') && f.endsWith(']')) {
        // Dynamic route, we'll treat it as a wildcard for audit
        routes.add(base + '/*');
      } else {
        routes.add(base + '/' + f);
        mapRoutes(fullPath, base + '/' + f);
      }
    }
  });
}

routes.add('/');
mapRoutes(APP_DIR);

console.log('--- UI/UX Automated Audit ---');
console.log(`Detected ${routes.size} routes.`);

// 2. Audit files for broken links and buttons
walk(WEB_SRC, (filePath) => {
  if (!filePath.endsWith('.tsx') && !filePath.endsWith('.ts')) return;
  
  const content = fs.readFileSync(filePath, 'utf8');
  const relPath = path.relative(WEB_SRC, filePath);

  // Check for <a> tags that should be <Link>
  const aTags = content.match(/<a\s+[^>]*href=['"]([^'"]*)['"]/g);
  if (aTags) {
    aTags.forEach(tag => {
      const hrefMatch = tag.match(/href=['"]([^'"]*)['"]/);
      if (hrefMatch && !hrefMatch[1].startsWith('http') && !hrefMatch[1].startsWith('mailto')) {
        issues.push({
          file: relPath,
          type: 'SEO/Performance',
          detail: `Found <a> tag with internal href "${hrefMatch[1]}". Should use <Link> component.`
        });
      }
    });
  }

  // Check for broken Link hrefs
  const linkMatches = content.match(/href=\{?['"]([^'"`\}]*)['"]\}?/g);
  if (linkMatches) {
    linkMatches.forEach(match => {
      let href = match.match(/['"]([^'"]*)['"]/)[1];
      if (href && !href.startsWith('http') && !href.startsWith('#') && !href.startsWith('/') && !href.includes('$') && !href.includes(':')) {
         // Relative path in href is risky in Next.js
         issues.push({
           file: relPath,
           type: 'Potential Broken Link',
           detail: `Found relative href "${href}". Prefer absolute paths starting with "/".`
         });
      }
    });
  }

  // Check for buttons without onClick or type="submit"
  // This is a rough check
  const buttons = content.match(/<button[^>]*>/g);
  if (buttons) {
    buttons.forEach(tag => {
      if (!tag.includes('onClick') && !tag.includes('type="submit"') && !tag.includes('type=\'submit\'') && !tag.includes('disabled')) {
        // Might be a wrapper, but often a missed handler
        if (!tag.includes('...')) { // skip spread props
           issues.push({
             file: relPath,
             type: 'UX/Functional',
             detail: `Button might be missing action: ${tag}`
           });
        }
      }
    });
  }

  // Check for common typos in UI copy
  const typos = [
    { word: 'techincals', fix: 'technicals' },
    { word: 'analys ', fix: 'analysis ' },
    { word: 'alasys', fix: 'analysis' },
    { word: 'componets', fix: 'components' }
  ];

  typos.forEach(t => {
    if (content.toLowerCase().includes(t.word)) {
      issues.push({
        file: relPath,
        type: 'Typos/UX',
        detail: `Found typo "${t.word}". Should be "${t.fix}".`
      });
    }
  });
});

console.log(`\nAudit complete. Found ${issues.length} potential issues.\n`);

if (issues.length > 0) {
  issues.forEach((issue, i) => {
    console.log(`${i + 1}. [${issue.type}] ${issue.file}`);
    console.log(`   ${issue.detail}\n`);
  });
} else {
  console.log('No obvious UI/UX issues found via static analysis.');
}
