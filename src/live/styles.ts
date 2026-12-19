import { parse } from 'postcss';

// CSS can initiate requests without JavaScript. Apply the same policy to JSX style values.
export function checkStyle(css: string) {
  if (/\\|<\/|(?:url|src|(?:-webkit-)?image(?:-set)?|(?:-moz-)?element|paint|cross-fade|var-url|expression)\s*\(|@(?:import|font-face|namespace|property)|(?:https?|data|javascript):/i.test(css.replace(/\/\*[\s\S]*?\*\//g, ''))) {
    throw Error('Use local CSS without imports, URLs or escapes.');
  }
}

export function validateStyles(css: string) {
  checkStyle(css);
  const sheet = parse(css);
  sheet.walkAtRules(node => {
    if (!/^(media|container|supports|keyframes|layer)$/i.test(node.name)) throw Error('Unsupported CSS rule @' + node.name);
  });
  if (sheet.nodes.some(n => n.type === 'decl')) throw Error('Wrap CSS declarations in a selector.');
}
