// Builds assets/tailwind.css for the shop pages: npm run css
// The colours and fonts are shared with the admin, which reads the same file.
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');

const tailwind = {};
runInNewContext(readFileSync(`${__dirname}/assets/tailwind-config.js`, 'utf8'), { tailwind });

module.exports = {
  ...tailwind.config,
  content: ['./*.html', '!./admin.html', './assets/main.js', './assets/site-content.js'].map((path) => path.replace('./', `${__dirname}/`)),
};
